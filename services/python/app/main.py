"""Authenticated, bounded document-processing service."""

from __future__ import annotations

import hmac
import json
import os
from io import BytesIO
from typing import Annotated, Any

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.concurrency import run_in_threadpool

from app.reconciliation import (
    MAX_RECORDS_PER_RECONCILIATION,
    build_report,
    parse_statement,
    reconcile_records,
)

SERVICE_NAME = "document-processing"
API_VERSION = "v1"
MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_REQUEST_BYTES = 25 * 1024 * 1024
MAX_NEW_FILES = 8

app = FastAPI(
    title="Tools Document Processing Service",
    version="0.2.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


@app.exception_handler(HTTPException)
async def http_exception_handler(
    _request: Request, exc: HTTPException
) -> JSONResponse:
    """Return a stable, non-leaking error envelope for all HTTP errors."""
    detail: Any = exc.detail
    if not isinstance(detail, dict):
        detail = {"code": "request_error", "message": str(detail)}
    return JSONResponse(status_code=exc.status_code, content={"error": detail})


def require_service_token(
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    """Fail closed when the internal token is missing or does not match."""
    expected = os.environ.get("PYTHON_SERVICE_TOKEN", "").strip()
    if not expected:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "service_not_configured",
                "message": "The internal service credential is not configured.",
            },
        )

    scheme, separator, supplied = (authorization or "").partition(" ")
    if (
        not separator
        or scheme.lower() != "bearer"
        or not supplied
        or not hmac.compare_digest(supplied, expected)
    ):
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "A valid service credential is required."},
            headers={"WWW-Authenticate": "Bearer"},
        )


async def _read_upload(upload: UploadFile, remaining: int) -> bytes:
    filename = upload.filename or "uploaded.xlsx"
    if not filename.lower().endswith(".xlsx"):
        raise HTTPException(400, detail={"code": "invalid_file_type", "message": "يُقبل ملف Excel بصيغة .xlsx فقط."})
    chunks: list[bytes] = []
    size = 0
    while True:
        chunk = await upload.read(64 * 1024)
        if not chunk:
            break
        size += len(chunk)
        if size > MAX_FILE_BYTES or size > remaining:
            raise HTTPException(413, detail={"code": "file_too_large", "message": "تجاوز الملف الحد المسموح لحجم الرفع."})
        chunks.append(chunk)
    return b"".join(chunks)


def _validate_string_list(raw: str | None, expected: int, *, field_name: str) -> list[str | None]:
    if raw is None or not raw.strip():
        return [None] * expected
    try:
        value = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(400, detail={"code": "invalid_metadata", "message": f"حقل {field_name} يجب أن يكون قائمة JSON."}) from exc
    if not isinstance(value, list) or len(value) != expected:
        raise HTTPException(400, detail={"code": "invalid_metadata", "message": f"عدد عناصر {field_name} يجب أن يساوي عدد الملفات الجديدة."})
    cleaned: list[str | None] = []
    for item in value:
        if item is None or not str(item).strip():
            cleaned.append(None)
        elif len(str(item).strip()) > 100:
            raise HTTPException(400, detail={"code": "invalid_metadata", "message": f"قيمة {field_name} طويلة أكثر من اللازم."})
        else:
            cleaned.append(str(item).strip())
    return cleaned


def _process_reconciliation(old_bytes: bytes, old_label: str, old_currency: str | None,
                            new_payloads: list[tuple[str, bytes, str | None]],
                            regions: list[str | None]) -> bytes:
    old_statement = parse_statement(old_bytes, label=old_label, default_currency=old_currency)
    parsed_new = []
    new_regions: dict[str, list[dict[str, Any]]] = {}
    region_keys: set[str] = set()
    for index, (label, data, currency) in enumerate(new_payloads):
        region = regions[index] or label.rsplit("/", 1)[-1].rsplit("\\", 1)[-1].removesuffix(".xlsx")
        region_key = " ".join(region.casefold().split())
        if not region_key or region_key in region_keys:
            raise ValueError("اسم الإقليم مكرر أو فارغ؛ يجب إعطاء كل ملف اسم إقليم مختلف.")
        region_keys.add(region_key)
        statement = parse_statement(data, label=label, default_currency=currency)
        parsed_new.append(statement)
        new_regions[region] = statement.records
    total_records = len(old_statement.records) + sum(len(item.records) for item in parsed_new)
    if total_records > MAX_RECORDS_PER_RECONCILIATION:
        raise ValueError(
            f"إجمالي سجلات الكشوف تجاوز الحد الآمن لمعالجة الطلب ({MAX_RECORDS_PER_RECONCILIATION:,} سجل)"
        )
    results = reconcile_records(old_statement.records, new_regions)
    return build_report([old_statement, *parsed_new], results)


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    """Liveness check; intentionally returns no configuration or secret state."""
    return {"status": "ok", "service": SERVICE_NAME, "api_version": API_VERSION}


@app.get("/v1/capabilities", dependencies=[Depends(require_service_token)])
async def capabilities() -> dict[str, Any]:
    """Versioned feature discovery endpoint used by the authenticated Worker adapter."""
    return {
        "service": SERVICE_NAME,
        "api_version": API_VERSION,
        "status": "ready",
        "operations": [
            {
                "id": "reconcile-opening-balances",
                "version": "1.0",
                "description": "مطابقة أرصدة الحسابات بين كشف قديم وملفات أقاليم متعددة مع كشف التحذيرات والفوارق",
            }
        ],
    }


@app.post("/v1/reconcile/balances", dependencies=[Depends(require_service_token)])
async def reconcile_balances(
    old_file: UploadFile = File(...),  # noqa: B008
    new_files: list[UploadFile] = File(...),  # noqa: B008
    regions: str | None = Form(None),  # noqa: B008
    old_currency: str | None = Form(None),  # noqa: B008
    new_currencies: str | None = Form(None),  # noqa: B008
) -> StreamingResponse:
    """Reconcile one old XLSX against one or more regional opening-balance XLSX files."""
    if not new_files or len(new_files) > MAX_NEW_FILES:
        raise HTTPException(400, detail={"code": "invalid_file_count", "message": f"أرفق ملفاً جديداً واحداً على الأقل وبحد أقصى {MAX_NEW_FILES} ملفات."})

    region_names = _validate_string_list(regions, len(new_files), field_name="regions")
    currency_values = _validate_string_list(new_currencies, len(new_files), field_name="new_currencies")
    total = 0
    old_bytes = await _read_upload(old_file, MAX_REQUEST_BYTES)
    total += len(old_bytes)
    new_payloads = []
    for index, upload in enumerate(new_files):
        data = await _read_upload(upload, MAX_REQUEST_BYTES - total)
        total += len(data)
        if total > MAX_REQUEST_BYTES:
            raise HTTPException(413, detail={"code": "request_too_large", "message": "تجاوز مجموع الملفات الحد المسموح للطلب."})
        new_payloads.append((upload.filename or f"new-{index + 1}.xlsx", data, currency_values[index]))

    try:
        report = await run_in_threadpool(
            _process_reconciliation,
            old_bytes,
            old_file.filename or "old.xlsx",
            old_currency,
            new_payloads,
            region_names,
        )
    except ValueError as exc:
        raise HTTPException(422, detail={"code": "statement_processing_error", "message": str(exc)}) from exc

    headers = {"Content-Disposition": 'attachment; filename="balance-reconciliation.xlsx"', "Cache-Control": "no-store"}
    return StreamingResponse(
        BytesIO(report),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers=headers,
    )
