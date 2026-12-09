from __future__ import annotations

import sys
from pathlib import Path

from reportlab.pdfgen import canvas

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "assets" / "python"))
from pdfplumber_engine import extract_pdfplumber
from pdf_to_excel import assign_page_currencies


def make_pdf(path: Path, ruled: bool) -> None:
    pdf = canvas.Canvas(str(path), pagesize=(595, 842))
    rows = [
        ["Account", "Description", "Currency", "Debit", "Credit"],
        ["100100", "Raw materials", "USD", "1,250.00", ""],
        ["100200", "Local transport", "YER", "", "175,000.00"],
        ["100300", "Supplier payment", "USD", "", "875.50"],
    ]
    xs = [35, 115, 290, 390, 475, 560]
    top = 760
    height = 28
    for row_index, row in enumerate(rows):
        y = top - row_index * height
        for col_index, value in enumerate(row):
            pdf.drawString(xs[col_index] + 4, y, value)
        if ruled:
            pdf.setLineWidth(0.5)
            pdf.line(xs[0], y - 5, xs[-1], y - 5)
            for x in xs:
                pdf.line(x, y - 5, x, y + 17)
    pdf.save()


def test_pdfplumber_extracts_ruled_pdf_tables(tmp_path: Path) -> None:
    pdf_path = tmp_path / "ruled.pdf"
    make_pdf(pdf_path, ruled=True)

    result = extract_pdfplumber({"path": str(pdf_path), "direction": "ltr"})

    assert result["engine"] == "pdfplumber"
    assert result["page_count"] == 1
    assert result["tables"] >= 1
    rows = result["pages"][0]["rows"]
    assert any("100100" in row for row in rows)
    assert any("1,250.00" in row for row in rows)


def test_pdfplumber_extracts_borderless_pdf_tables(tmp_path: Path) -> None:
    pdf_path = tmp_path / "borderless.pdf"
    make_pdf(pdf_path, ruled=False)

    result = extract_pdfplumber({"path": str(pdf_path), "direction": "ltr"})

    assert result["page_count"] == 1
    assert result["tables"] >= 1
    rows = result["pages"][0]["rows"]
    assert any("100200" in row for row in rows)
    assert any("175,000.00" in row for row in rows)


def test_explicit_rtl_reverses_visual_column_order(tmp_path: Path) -> None:
    pdf_path = tmp_path / "rtl.pdf"
    make_pdf(pdf_path, ruled=True)

    result = extract_pdfplumber({"path": str(pdf_path), "direction": "rtl"})

    assert result["rtl"] is True
    first_data_row = next(row for row in result["pages"][0]["rows"] if "100100" in row)
    assert first_data_row[0] == ""
    assert "100100" in first_data_row[-1]


def make_currency_pdf(path: Path, ambiguous: bool = False) -> None:
    pdf = canvas.Canvas(str(path), pagesize=(595, 842))
    rows = [
        ["Account", "Description", "Debit", "Credit"],
        ["100100", "Raw materials", "1,250.00", ""],
        ["100200", "Local transport", "", "175,000.00"],
    ]
    xs = [35, 145, 350, 455, 560]
    for page_index, title in enumerate(["Currency: SR", "", "Currency: USD"]):
        if ambiguous:
            title = "Currency: SR / USD"
        if title:
            pdf.drawString(35, 810, title)
        top = 760
        for row_index, row in enumerate(rows):
            y = top - row_index * 28
            for col_index, value in enumerate(row):
                pdf.drawString(xs[col_index] + 4, y, value)
            pdf.setLineWidth(0.5)
            pdf.line(xs[0], y - 5, xs[-1], y - 5)
            for x in xs:
                pdf.line(x, y - 5, x, y + 17)
        pdf.showPage()
    pdf.save()


def test_currency_heading_is_assigned_to_each_row_and_carried_between_pages(tmp_path: Path) -> None:
    pdf_path = tmp_path / "currency-context.pdf"
    make_currency_pdf(pdf_path)

    extracted = extract_pdfplumber({"path": str(pdf_path), "direction": "ltr"})
    assert extracted["page_count"] == 3
    assert all(page["tables"] >= 1 for page in extracted["pages"])

    mapped = assign_page_currencies({
        "pages": extracted["pages"],
        "include_currency": True,
    })

    assert [page["currency"] for page in mapped["pages"]] == ["SAR", "SAR", "USD"]
    assert [page["currency_status"] for page in mapped["pages"]] == ["explicit", "inherited", "explicit"]
    for page, expected in zip(mapped["pages"], ["SAR", "SAR", "USD"]):
        assert page["rows"][0][-1] == "العملة"
        assert all(row[-1] == expected for row in page["rows"][1:] if any(row))


def test_conflicting_currency_heading_is_not_guessed(tmp_path: Path) -> None:
    pdf_path = tmp_path / "ambiguous-currency.pdf"
    make_currency_pdf(pdf_path, ambiguous=True)

    extracted = extract_pdfplumber({"path": str(pdf_path), "direction": "ltr"})
    mapped = assign_page_currencies({
        "pages": extracted["pages"][:1],
        "include_currency": True,
    })

    page = mapped["pages"][0]
    assert page["currency"] == "غير محددة"
    assert page["currency_status"] == "ambiguous"
    assert page["rows"][1][-1] == "غير محددة"
    assert any("أكثر من رمز عملة" in note for note in mapped["notes"])
