from __future__ import annotations
import importlib
import sys
import tarfile
from decimal import Decimal
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
ARCHIVE = PROJECT_ROOT / "assets" / "python" / "pdf_smart_engine_v23.tar.gz"

def _load_bundled_engine(tmp_path: Path):
    with tarfile.open(ARCHIVE, "r:gz") as archive:
        members = archive.getmembers()
        for member in members:
            if member.name.startswith("/") or ".." in Path(member.name).parts or not (member.isfile() or member.isdir()):
                raise AssertionError(f"Unsafe engine archive entry: {member.name}")
        archive.extractall(tmp_path, members=members)
    sys.path.insert(0, str(tmp_path))
    importlib.invalidate_caches()
    for name in list(sys.modules):
        if name == "pdf_to_excel_engine" or name.startswith("pdf_to_excel_engine."):
            del sys.modules[name]
    return importlib.import_module("pdf_to_excel_engine")

def test_bundled_smart_engine_imports_and_advertises_v23(tmp_path):
    package = _load_bundled_engine(tmp_path)
    initialized = package.WorkerBridge().dispatch("init")
    assert initialized["ok"] is True
    assert initialized["version"] == "2.3.0"

def test_dispatch_returns_full_rows_only_when_requested(tmp_path):
    package = _load_bundled_engine(tmp_path)
    models = importlib.import_module("pdf_to_excel_engine.models")
    bridge = package.WorkerBridge()
    section = models.CurrencySection(
        section_id="SAR:test", currency_code="SAR", currency_name_ar="ريال سعودي",
        document_type="onyx_ledger", adapter="onyx", start_page=1, end_page=1,
        headers=["التاريخ", "البيان", "مدين", "دائن", "الرصيد"],
        rows=[models.CanonicalRow(page_number=1, source_row_index=1, date_raw="05/01/2026",
                                  description="حركة اختبار", debit=Decimal("1.50"), balance=Decimal("1.50"))],
    )
    validation = models.ValidationReport(status="valid", total_pages=1, total_rows=1, valid_pages=1,
                                          blank_pages=0, fallback_pages=0, review_pages=0)
    result = models.PipelineResult(document_type="onyx_ledger", adapter="onyx", metadata={},
                                   sections=[section], validation=validation,
                                   page_logs=[{"page_number": 1, "currency": "SAR", "status": "valid", "warnings": []}])
    bridge.pipeline.process = lambda *args, **kwargs: result
    with_rows = bridge.dispatch("extract-pdf", {"pdf_bytes": b"%PDF-test", "include_rows": True})
    without_rows = bridge.dispatch("extract-pdf", {"pdf_bytes": b"%PDF-test", "include_rows": False})
    assert with_rows["ok"] is True
    assert with_rows["sections"][0]["headers"] == section.headers
    assert len(with_rows["sections"][0]["rows"]) == 1
    assert with_rows["sections"][0]["rows"][0]["debit"] == "1.50"
    assert "rows" not in without_rows["sections"][0]
