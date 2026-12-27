from __future__ import annotations

import sys
from pathlib import Path

from reportlab.pdfgen import canvas

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "assets" / "python"))
from camelot_engine import extract_camelot


def make_borderless_financial_pdf(path: Path) -> None:
    pdf = canvas.Canvas(str(path), pagesize=(595, 842))
    pdf.drawString(35, 800, "Account Activity - Currency: USD")
    for label, x in [
        ("Account", 35),
        ("Description", 150),
        ("Debit", 345),
        ("Credit", 455),
    ]:
        pdf.drawString(x, 760, label)
    for index in range(1, 10):
        y = 730 - (index - 1) * 28
        pdf.drawString(35, y, f"ACCT{index:03d}")
        pdf.drawString(150, y, f"Operating expense {index}")
        pdf.drawRightString(395, y, f"{index * 125:,}.00")
        pdf.drawRightString(525, y, f"{index * 75:,}.00")
    pdf.save()


def test_camelot_extracts_borderless_financial_rows(tmp_path: Path) -> None:
    path = tmp_path / "camelot-borderless.pdf"
    make_borderless_financial_pdf(path)

    result = extract_camelot(
        {"path": str(path), "pages": [1], "direction": "ltr"}
    )

    assert result["engine"] == "camelot"
    assert result["pages"]
    page = result["pages"][0]
    assert page["page"] == 1
    assert page["source"] == "camelot"
    assert page["strategy"] in {"network", "stream"}
    assert page["tables"] >= 1
    assert any("ACCT001" in cell for row in page["rows"] for cell in row)
    assert page["quality"] >= 0.20


def test_camelot_skips_when_no_pages_are_requested(tmp_path: Path) -> None:
    path = tmp_path / "empty-pages.pdf"
    make_borderless_financial_pdf(path)

    result = extract_camelot(
        {"path": str(path), "pages": [], "direction": "auto"}
    )

    assert result["pages"] == []
