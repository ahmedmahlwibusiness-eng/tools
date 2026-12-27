from __future__ import annotations

import base64
import hashlib
import importlib
import sys
import tarfile
from decimal import Decimal
from io import BytesIO
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
PARTS_DIR = PROJECT_ROOT / "assets" / "python" / "pdf_smart_engine_v23_parts"
PARTS = ["part-00.b64", "part-01a.b64", "part-01b.b64"] + [
    f"part-{index:02d}.b64" for index in range(2, 17)
]
ARCHIVE_SHA256 = "cf91da381f7696570ce53e55b2131ce9e429f73f5047d16b463e6db0d27dba29"


def _archive_stream() -> BytesIO:
    encoded = "".join((PARTS_DIR / name).read_text(encoding="ascii").strip() for name in PARTS)
    assert len(encoded) == 54480
    raw = base64.b64decode(encoded, validate=True)
    assert len(raw) == 40859
    assert hashlib.sha256(raw).hexdigest() == ARCHIVE_SHA256
    return BytesIO(raw)


def _load_bundled_engine(tmp_path: Path):
    with tarfile.open(fileobj=_archive_stream(), mode="r:gz") as archive:
        members = archive.getmembers()
        for member in members:
            path_parts = Path(member.name).parts
            if (
                member.name.startswith("/")
                or ".." in path_parts
                or not path_parts
                or path_parts[0] != "pdf_to_excel_engine"
                or not (member.isfile() or member.isdir())
            ):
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


def test_worker_dispatch_returns_full_rows_only_when_requested(tmp_path):
    package = _load_bundled_engine(tmp_path)
    models = importlib.import_module("pdf_to_excel_engine.models")
    bridge = package.WorkerBridge()
    section = models.CurrencySection(
        section_id="SAR:test",
        currency_code="SAR",
        currency_name_ar="ريال سعودي",
        document_type="onyx_ledger",
        adapter="onyx",
        start_page=1,
        end_page=1,
        headers=["التاريخ", "البيان", "مدين", "دائن", "الرصيد"],
        rows=[models.CanonicalRow(
            page_number=1,
            source_row_index=1,
            date_raw="05/01/2026",
            description="حركة اختبار",
            debit=Decimal("1.50"),
            balance=Decimal("1.50"),
        )],
    )
    validation = models.ValidationReport(
        status="valid", total_pages=1, total_rows=1, valid_pages=1,
        blank_pages=0, fallback_pages=0, review_pages=0,
    )
    result = models.PipelineResult(
        document_type="onyx_ledger", adapter="onyx", metadata={},
        sections=[section], validation=validation,
        page_logs=[{"page_number": 1, "currency": "SAR", "status": "valid", "warnings": []}],
    )
    bridge.pipeline.process = lambda *args, **kwargs: result

    with_rows = bridge.dispatch("extract-pdf", {"pdf_bytes": b"%PDF-test", "include_rows": True})
    without_rows = bridge.dispatch("extract-pdf", {"pdf_bytes": b"%PDF-test", "include_rows": False})

    assert with_rows["ok"] is True
    assert with_rows["sections"][0]["headers"] == section.headers
    assert len(with_rows["sections"][0]["rows"]) == 1
    assert with_rows["sections"][0]["rows"][0]["debit"] == "1.50"
    assert "rows" not in without_rows["sections"][0]
