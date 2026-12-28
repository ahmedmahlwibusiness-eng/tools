"""Browser-only orchestration for the isolated reconciliation engine v2.3.7."""
from __future__ import annotations

import json
import time
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

import openpyxl


def _json_value(value: Any) -> Any:
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    return str(value)


def _row_preview(row: Any) -> dict[str, Any]:
    return {
        "category": row.category,
        "region": row.region,
        "currency": row.currency,
        "p1_code": row.p1_no,
        "p1_name": row.p1_name,
        "p1_debit": _json_value(row.p1_debit),
        "p1_credit": _json_value(row.p1_credit),
        "p2_code": row.p2_no,
        "p2_name": row.p2_name,
        "p2_debit": _json_value(row.p2_debit),
        "p2_credit": _json_value(row.p2_credit),
        "diff_debit": _json_value(row.diff_debit),
        "diff_credit": _json_value(row.diff_credit),
        "diff_net": _json_value(row.diff_net),
        "status": row.status,
        "classification": row.classification,
        "note": row.note,
        "p1_sources": row.p1_sources,
        "p2_sources": row.p2_sources,
        "decision_mode": row.decision_mode,
        "search_completed": row.search_completed,
    }


def run_reconciliation(request_json: str, report_path: str) -> str:
    """Run the complete file-ingestion pipeline and return a compact UI summary."""
    try:
        import tg_reconcile_v237_engine as engine
    except ModuleNotFoundError:
        import reconcile_engine_v2_3_7 as engine

    request = json.loads(request_json)
    folders = request.get("folders") or {}
    p1_folder = Path(str(folders.get("P1") or ""))
    p2_folder = Path(str(folders.get("P2") or ""))
    if not p1_folder.is_dir() or not p2_folder.is_dir():
        raise ValueError("لم يتم تجهيز مجلدي الطرفين بصورة صحيحة.")
    if not any(p1_folder.iterdir()) or not any(p2_folder.iterdir()):
        raise ValueError("اختر ملفاً واحداً على الأقل في كل طرف.")

    settings = request.get("settings") or {}
    config = dict(engine.DEFAULT_CONFIG)
    period = str(settings.get("target_period") or "closing").strip().lower()
    if period not in {"opening", "closing", "movement"}:
        raise ValueError("نوع الفترة المحدد غير صالح.")
    config["TARGET_PERIOD"] = period

    tolerance_raw = str(settings.get("tolerance") or "0.05").strip()
    try:
        tolerance = Decimal(tolerance_raw)
    except (InvalidOperation, ValueError) as exc:
        raise ValueError("قيمة سماحية الفروقات غير صالحة.") from exc
    if not tolerance.is_finite() or tolerance < 0 or tolerance > Decimal("1000000000000"):
        raise ValueError("قيمة السماحية يجب أن تكون رقماً غير سالب ومعقولاً.")
    config["TOLERANCE"] = tolerance

    config["RULES_FILE"] = str(p1_folder.parent / "saved_mapping_rules.json")
    logs: list[dict[str, str]] = []
    custom_currencies = set(engine.build_approved_custom_currencies(config, audit_logs=logs).keys())
    rules = engine.SavedRulesRegistry([], audit_logs=logs, approved_custom_currencies=custom_currencies)

    ingest_started = time.perf_counter()
    p1_valid, p1_exceptions, p1_sheets = engine.load_party_folder(
        str(p1_folder), "P1", config, logs
    )
    p2_valid, p2_exceptions, p2_sheets = engine.load_party_folder(
        str(p2_folder), "P2", config, logs
    )
    ingest_seconds = time.perf_counter() - ingest_started

    run_out = engine.run_reconciliation_pipeline(
        p1_valid,
        p1_exceptions,
        p2_valid,
        p2_exceptions,
        config=config,
        rules_registry=rules,
        audit_logs=logs,
        sheet_import_results=p1_sheets + p2_sheets,
        ingest_seconds=ingest_seconds,
    )

    export_summary = engine.export_formatted_excel(run_out, config, report_path)
    workbook = openpyxl.load_workbook(report_path, read_only=True, data_only=True)
    try:
        sheet_names = list(workbook.sheetnames)
    finally:
        workbook.close()
    if tuple(sheet_names) != engine.REPORT_SHEET_NAMES:
        raise RuntimeError("تقرير Excel الناتج لا يطابق الأوراق الخمس المعتمدة.")

    status_counts: dict[str, int] = {}
    for row in run_out.results:
        status_counts[row.status] = status_counts.get(row.status, 0) + 1

    sheet_rows = [
        {
            "side": item.side,
            "file": item.source_file,
            "sheet": item.source_sheet,
            "status": item.status,
            "rows": item.total_non_empty_rows,
            "valid": item.ingested_valid_rows,
            "exceptions": item.exception_rows,
            "blocking": item.blocking,
            "reason": item.reason,
        }
        for item in run_out.sheet_import_results
    ]

    result = {
        "engine_version": engine.ENGINE_VERSION,
        "summary": {
            "p1_records": len(run_out.p1_raw_records),
            "p2_records": len(run_out.p2_raw_records),
            "p1_valid": len(p1_valid),
            "p2_valid": len(p2_valid),
            "p1_exceptions": len(p1_exceptions),
            "p2_exceptions": len(p2_exceptions),
            "result_rows": len(run_out.results),
            "matched": sum(1 for row in run_out.results if "مطابق" in row.status and "مراجعة" not in row.status),
            "differences": sum(1 for row in run_out.results if row.status in {"فرق رصيد", "تساوي الصافي مع اختلاف المدين/الدائن"}),
            "one_sided": sum(1 for row in run_out.results if row.status == "موجود في طرف واحد"),
            "pending_reviews": len(run_out.review_groups),
            "rejected_candidates": len(run_out.rejected_candidates),
            "incomplete_search": len(run_out.incomplete_search_records),
            "unknown_currency": run_out.has_unknown_currency_records,
            "coverage_verified": run_out.coverage_verified,
            "source_ingestion_verified": run_out.source_ingestion_verified,
            "fuzzy_full_coverage_verified": run_out.fuzzy_full_coverage_verified,
            "report_certified": run_out.report_certified,
            "fully_reconciled_zero_diff": run_out.fully_reconciled_zero_diff,
            "certification_badge": run_out.certification_badge,
            "certification_blockers": run_out.certification_blockers,
            "status_counts": status_counts,
            "performance": run_out.performance,
            "fuzzy_backend": "RapidFuzz" if getattr(engine, "fuzz", None) is not None else "SequenceMatcher (browser fallback)",
            "export": export_summary,
        },
        "sheets": sheet_rows,
        "rows": [_row_preview(row) for row in run_out.results[:150]],
        "rows_total": len(run_out.results),
        "rows_limited": len(run_out.results) > 150,
        "currencies": _json_value(run_out.currency_totals),
        "audit_log_count": len(run_out.audit_logs),
        "report_sheets": sheet_names,
    }
    return json.dumps(result, ensure_ascii=False, separators=(",", ":"))

