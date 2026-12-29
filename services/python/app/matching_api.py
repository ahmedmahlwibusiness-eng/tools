"""Authenticated internal API routes for the Python reconciliation engine."""
from __future__ import annotations

import json
import logging
import re
import threading
import time
import uuid
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, Header, HTTPException, Response, UploadFile
from starlette.concurrency import run_in_threadpool

from app.matching.engine import reconcile, run
from app.matching.readers import NeedsMapping, read
from app.matching.readers import preview as inspect
from app.matching.report import export
from app.matching.validation import mapping_and_rows, settings

router = APIRouter(prefix="/v1/matching", tags=["matching"])
JOBS: dict[str, dict[str, Any]] = {}
JOB_LOCK = threading.RLock()
JOB_TTL_SECONDS = 3600
MAX_FILE_BYTES = 20 * 1024 * 1024
MAX_TOTAL_BYTES = 50 * 1024 * 1024
MAX_FILES = 40
MAX_JOBS = 40
MAX_ACTIVE_PER_USER = 3
ALLOWED_EXTENSIONS = {".xlsx", ".xls", ".csv"}


def _principal(value: str | None) -> str:
    value = (value or "").strip().lower()
    if not re.fullmatch(r"[0-9a-f]{64}", value):
        raise HTTPException(status_code=401, detail={
            "code": "matching_principal_required",
            "message": "تعذّر التحقق من هوية صاحب عملية المطابقة.",
        })
    return value


def _safe(value: Any) -> Any:
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(key): _safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_safe(item) for item in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


async def _read_uploads(files_a: list[UploadFile], files_b: list[UploadFile]):
    if not files_a or not files_b:
        raise HTTPException(422, detail={
            "code": "both_sides_required",
            "message": "ارفع ملفاً واحداً على الأقل لكل طرف.",
        })
    if len(files_a) + len(files_b) > MAX_FILES:
        raise HTTPException(413, detail={
            "code": "too_many_files",
            "message": f"الحد الأقصى {MAX_FILES} ملفاً للعملية الواحدة.",
        })
    output: list[tuple[str, str, bytes]] = []
    total = 0
    for side, uploads in (("A", files_a), ("B", files_b)):
        side_names: set[str] = set()
        for upload in uploads:
            name = Path(upload.filename or "").name.strip()
            extension = Path(name).suffix.lower()
            if not name or extension not in ALLOWED_EXTENSIONS:
                await upload.close()
                raise HTTPException(415, detail={
                    "code": "unsupported_file",
                    "message": f"صيغة الملف «{name or 'غير معروف'}» غير مدعومة. استخدم XLSX أو XLS أو CSV.",
                })
            if name in side_names:
                await upload.close()
                raise HTTPException(422, detail={
                    "code": "duplicate_filename",
                    "message": f"اسم الملف «{name}» مكرر في الطرف نفسه.",
                })
            side_names.add(name)
            try:
                data = await upload.read(MAX_FILE_BYTES + 1)
            finally:
                await upload.close()
            if len(data) > MAX_FILE_BYTES:
                raise HTTPException(413, detail={
                    "code": "file_too_large",
                    "message": f"الملف «{name}» يتجاوز حد 20 ميغابايت.",
                })
            total += len(data)
            if total > MAX_TOTAL_BYTES:
                raise HTTPException(413, detail={
                    "code": "total_upload_too_large",
                    "message": "مجموع أحجام الملفات يتجاوز 50 ميغابايت.",
                })
            output.append((side, name, data))
    return output


def _json_object(field: str, raw: str) -> dict[str, Any]:
    try:
        value = json.loads(raw)
    except (ValueError, RecursionError) as error:
        raise HTTPException(422, detail={
            "code": "invalid_json",
            "message": f"{field}: يجب إدخال JSON صالح.",
        }) from error
    if not isinstance(value, dict):
        raise HTTPException(422, detail={
            "code": "invalid_mapping",
            "message": f"{field}: يجب أن تكون البيانات كائناً.",
        })
    return value


@router.post("/preview")
async def matching_preview(
    files_a: Annotated[list[UploadFile], File()],
    files_b: Annotated[list[UploadFile], File()],
    mapping: Annotated[str, Form()] = "{}",
    x_tools_principal: Annotated[str | None, Header(alias="X-Tools-Principal")] = None,
):
    _principal(x_tools_principal)
    files = await _read_uploads(files_a, files_b)
    mapping_object = _json_object("mapping", mapping)

    def build_preview():
        output = []
        for side, filename, data in files:
            try:
                sheets_preview = inspect(filename, data, mapping_object, side)
            except NeedsMapping as error:
                raise HTTPException(422, detail={
                    "code": "mapping_required",
                    "message": str(error),
                    "issues": error.issues,
                }) from error
            except ValueError as error:
                raise HTTPException(422, detail={
                    "code": "file_preview_failed",
                    "message": f"تعذرت معاينة الملف «{filename}»: {error}",
                }) from error
            output.append({
                "side": side,
                "file": filename,
                "sheets": sheets_preview,
            })
        return {"files": output}

    return await run_in_threadpool(build_preview)


class Cancelled(Exception):
    pass


def _cleanup_jobs() -> None:
    now = time.time()
    expired = [key for key, job in JOBS.items() if now - job["created"] > JOB_TTL_SECONDS]
    for key in expired:
        JOBS.pop(key, None)


def _do_work(job: dict[str, Any], records, excluded, config) -> None:
    def progress(value: int):
        if job["cancel"].is_set():
            raise Cancelled()
        job["progress"] = max(int(job["progress"]), int(value))

    try:
        if {record.side for record in records} != {"A", "B"}:
            raise ValueError("لم تُقرأ سجلات صالحة من الطرفين.")
        results = run(records, config, progress)
        reconciliation = reconcile(records, results, config, excluded)
        report_bytes = export(records, excluded, results, reconciliation)

        def record_payload(record):
            return {
                "side": record.side,
                "file": record.file,
                "sheet": record.sheet,
                "row": record.row,
                "name": record.name,
                "ref": record.ref,
                "account": record.account,
                "account_name": record.account_name,
                "analytic": record.analytic,
                "description": record.description,
                "cost_center": record.cost_center,
                "date": record.date.isoformat() if record.date else None,
                "currency": record.currency,
                "amount": str(record.amount),
                "errors": list(record.errors),
                "columns": record.columns,
                "raw": _safe(record.raw),
            }

        result_payload = []
        for item in results:
            result_payload.append({
                **{key: _safe(value) for key, value in item.items() if key not in {"a", "b", "difference"}},
                "a": [record_payload(record) for record in item["a"]],
                "b": [record_payload(record) for record in item["b"]],
                "difference": None if item["difference"] is None else str(item["difference"]),
            })
        job.update(
            result={
                "results": result_payload,
                "reconciliation": _safe(reconciliation),
                "excluded": _safe(excluded),
                "record_count": len(records),
            },
            report=report_bytes,
            progress=100,
            status="done",
        )
    except Cancelled:
        job.update(status="cancelled", progress=job["progress"])
    except ValueError as error:
        job.update(status="failed", error=str(error)[:500])
    except Exception as error:
        logging.error("matching job failed: %s", type(error).__name__)
        job.update(status="failed", error="تعذرت معالجة الملفات. راجع سلامة البيانات وحاول مجدداً.")


@router.post("/jobs")
async def create_matching_job(
    files_a: Annotated[list[UploadFile], File()],
    files_b: Annotated[list[UploadFile], File()],
    direction: Annotated[str, Form()],
    tolerance: Annotated[str, Form()] = "0",
    days: Annotated[str, Form()] = "3",
    max_group: Annotated[str, Form()] = "4",
    aliases: Annotated[str, Form()] = "{}",
    mapping: Annotated[str, Form()] = "{}",
    confirmed: Annotated[str, Form()] = "[]",
    transactions: Annotated[str, Form()] = "[]",
    x_tools_principal: Annotated[str | None, Header(alias="X-Tools-Principal")] = None,
):
    principal = _principal(x_tools_principal)
    files = await _read_uploads(files_a, files_b)

    try:
        config = settings(direction, tolerance, days, max_group, aliases)
        mapping_value, confirmed_rows, transaction_rows = mapping_and_rows(
            mapping, confirmed, transactions, files
        )

        def parse_uploaded_files():
            records, excluded, issues = [], [], []
            for side, filename, data in files:
                try:
                    read_records, read_excluded = read(
                        side, filename, data, mapping_value, confirmed_rows, transaction_rows
                    )
                    records.extend(read_records)
                    excluded.extend(read_excluded)
                except NeedsMapping as error:
                    issues.extend(error.issues)
            if issues:
                raise NeedsMapping(issues)
            return records, excluded

        records, excluded = await run_in_threadpool(parse_uploaded_files)
    except NeedsMapping as error:
        raise HTTPException(422, detail={
            "code": "mapping_required",
            "message": str(error),
            "issues": error.issues,
        }) from error
    except ValueError as error:
        raise HTTPException(422, detail={
            "code": "invalid_matching_request",
            "message": str(error),
        }) from error

    with JOB_LOCK:
        _cleanup_jobs()
        active = [job for job in JOBS.values()
                  if job["owner"] == principal and job["status"] == "running"]
        if len(active) >= MAX_ACTIVE_PER_USER or len(JOBS) >= MAX_JOBS:
            raise HTTPException(429, detail={
                "code": "matching_job_limit",
                "message": "لديك عمليات مطابقة قيد التنفيذ. انتظر انتهاء إحداها ثم أعد المحاولة.",
            })
        job_id = uuid.uuid4().hex
        job = {
            "owner": principal,
            "status": "running",
            "progress": 5,
            "created": time.time(),
            "cancel": threading.Event(),
        }
        JOBS[job_id] = job
        thread = threading.Thread(target=_do_work, args=(job, records, excluded, config), daemon=True)
        thread.start()
    return {"job_id": job_id, "status": "running"}


def _get_job(job_id: str, principal: str) -> dict[str, Any]:
    if not re.fullmatch(r"[0-9a-f]{32}", job_id or ""):
        raise HTTPException(404, detail={"code": "matching_job_not_found", "message": "عملية المطابقة غير موجودة."})
    with JOB_LOCK:
        _cleanup_jobs()
        job = JOBS.get(job_id)
        if not job or job["owner"] != principal:
            raise HTTPException(404, detail={"code": "matching_job_not_found", "message": "عملية المطابقة غير موجودة."})
        return job


@router.get("/jobs/{job_id}/status")
def matching_status(
    job_id: str,
    x_tools_principal: Annotated[str | None, Header(alias="X-Tools-Principal")] = None,
):
    job = _get_job(job_id, _principal(x_tools_principal))
    return {key: job.get(key) for key in ("status", "progress", "error")}


@router.get("/jobs/{job_id}/result")
def matching_result(
    job_id: str,
    x_tools_principal: Annotated[str | None, Header(alias="X-Tools-Principal")] = None,
):
    job = _get_job(job_id, _principal(x_tools_principal))
    if job["status"] == "running":
        raise HTTPException(409, detail={"code": "matching_still_running", "message": "المطابقة ما زالت قيد التنفيذ."})
    if job["status"] != "done":
        raise HTTPException(409, detail={"code": "matching_not_complete", "message": job.get("error") or job["status"]})
    return job["result"]


@router.get("/jobs/{job_id}/report")
def matching_report(
    job_id: str,
    x_tools_principal: Annotated[str | None, Header(alias="X-Tools-Principal")] = None,
):
    job = _get_job(job_id, _principal(x_tools_principal))
    if job["status"] != "done":
        raise HTTPException(409, detail={"code": "matching_not_complete", "message": job.get("error") or job["status"]})
    return Response(
        content=job["report"],
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="matching-report.xlsx"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/jobs/{job_id}/cancel")
def cancel_matching(
    job_id: str,
    x_tools_principal: Annotated[str | None, Header(alias="X-Tools-Principal")] = None,
):
    job = _get_job(job_id, _principal(x_tools_principal))
    if job["status"] != "running":
        raise HTTPException(409, detail={"code": "matching_not_running", "message": "عملية المطابقة ليست قيد التنفيذ."})
    job["cancel"].set()
    return {"ok": True}
