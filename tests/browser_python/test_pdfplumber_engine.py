from __future__ import annotations

import sys
from pathlib import Path

from reportlab.pdfgen import canvas

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "assets" / "python"))
from pdfplumber_engine import _header_role_columns, _merge_page_boundary_continuations, extract_pdfplumber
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


def test_boundary_merge_maps_shifted_columns_and_accepts_terminal_summary():
    previous_header = [
        "التاريخ", "نوع المستند", "رقم المستند", "البيان",
        "رقم المرجع", "مدين", "دائن", "الرصيد",
    ]
    current_header = [
        "التاريخ", "", "نوع المستند", "رقم المستند", "البيان",
        "رقم المرجع", "مدين", "دائن", "الرصيد",
    ]
    previous_rows = [
        previous_header,
        ["05/12/2026", "فاتورة مشتريات آجل", "32135", "لكم قيمة ارجل عربية حراشة من محلات الحمادي بفاتورة رقم", "6669", "167500.00", "", "-459258.33"],
    ]
    current_rows = [
        current_header,
        ["", "", "", "", "٤٠٦٨١ توريد رقم ٦٦٦٩", "", "", "", ""],
    ]
    previous_sources = [
        [{"page": 108, "table": 1, "row": 3, "bbox": [10, 100, 600, 130]}],
        [{"page": 108, "table": 1, "row": 29, "bbox": [10, 900, 600, 985]}],
    ]
    current_sources = [
        [{"page": 109, "table": 1, "row": 3, "bbox": [10, 100, 600, 130]}],
        [{"page": 109, "table": 1, "row": 4, "bbox": [10, 110, 600, 130]}],
    ]
    previous_table = {
        "table_index": 1,
        "bbox": [10, 0, 600, 1000],
        "rows": previous_rows,
        "row_sources": previous_sources,
        "row_warnings": [None, None],
    }
    current_table = {
        "table_index": 1,
        "bbox": [10, 0, 600, 1000],
        "rows": current_rows,
        "row_sources": current_sources,
        "row_warnings": [None, None],
        "excluded_rows": [{"reason": "total", "row": ["إجمالي العمليات"]}],
    }
    pages = [
        {
            "page": 108,
            "_page_height": 1000,
            "table_data": [previous_table],
            "notes": [],
        },
        {
            "page": 109,
            "_page_height": 1000,
            "table_data": [current_table],
            "notes": [],
        },
    ]

    notes, suppressed = _merge_page_boundary_continuations(pages)

    assert len(notes) == 1
    assert "٤٠٦٨١ توريد رقم ٦٦٦٩" in previous_table["rows"][1][3]
    assert [source["page"] for source in previous_table["row_sources"][1]] == [108, 109]
    assert len(current_table["rows"]) == 1
    assert len(current_table["row_sources"]) == 1
    assert "109/1/4" in notes[0]


def test_boundary_merge_does_not_consume_financial_data_as_a_text_fragment():
    header = [
        "التاريخ", "نوع المستند", "رقم المستند", "البيان",
        "رقم المرجع", "مدين", "دائن", "الرصيد",
    ]
    previous_table = {
        "table_index": 1,
        "bbox": [10, 0, 600, 1000],
        "rows": [header, ["05/12/2026", "فاتورة", "32135", "بيان سابق", "6669", "100.00", "", "100.00"]],
        "row_sources": [
            [{"page": 1, "table": 1, "row": 3, "bbox": [10, 100, 600, 130]}],
            [{"page": 1, "table": 1, "row": 29, "bbox": [10, 900, 600, 985]}],
        ],
        "row_warnings": [None, None],
    }
    current_table = {
        "table_index": 1,
        "bbox": [10, 0, 600, 1000],
        "rows": [header, ["", "", "", "نص", "", "", "50.00", ""]],
        "row_sources": [
            [{"page": 2, "table": 1, "row": 3, "bbox": [10, 100, 600, 130]}],
            [{"page": 2, "table": 1, "row": 4, "bbox": [10, 110, 600, 130]}],
        ],
        "row_warnings": [None, None],
    }
    pages = [
        {"page": 1, "_page_height": 1000, "table_data": [previous_table], "notes": []},
        {"page": 2, "_page_height": 1000, "table_data": [current_table], "notes": []},
    ]

    notes, _ = _merge_page_boundary_continuations(pages)

    assert notes == []
    assert previous_table["rows"][1][3] == "بيان سابق"
    assert len(current_table["rows"]) == 2



def test_onyx_ledger_semantic_headers_include_account_analytic_and_cost_center_roles():
    rows = [
        [
            "التاريخ", "نوع المستند", "رقم المستند", "البيان", "رقم المرجع",
            "مدين", "دائن", "الرصيد", "رقم الحساب", "الرمز التحليلي",
            "اسم التحليلي", "مركز التكلفة", "رقم المورد",
        ],
        ["05/12/2026", "فاتورة", "32135", "حركة", "6669", "100.00", "", "100.00",
         "001002003", "A-01", "مصروفات", "CC-01", "00045"],
    ]
    roles = _header_role_columns(rows)
    assert roles["date"] == {0}
    assert roles["document_type"] == {1}
    assert roles["document_number"] == {2}
    assert roles["description"] == {3}
    assert roles["reference"] == {4}
    assert roles["debit"] == {5}
    assert roles["credit"] == {6}
    assert roles["balance"] == {7}
    assert roles["account_number"] == {8}
    assert roles["analytic_code"] == {9}
    assert roles["analytic_name"] == {10}
    assert roles["cost_center"] == {11}
    assert roles["supplier_number"] == {12}
