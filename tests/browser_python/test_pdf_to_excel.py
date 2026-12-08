import sys
import tempfile
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "assets" / "python"))
from pdf_to_excel import parse_date_or_number, process_pages, write_xlsx


def make_page(rows, scanned=False):
    items = []
    for row_index, row in enumerate(rows):
        for column_index, text in enumerate(row):
            items.append({
                "s": text,
                "x": 20 + column_index * 110,
                "y": 20 + row_index * 18,
                "w": max(8, len(text) * 6),
                "h": 10,
            })
    return {"items": items, "h": 800, "scanned": scanned}


def test_process_pages_builds_rows_from_pdf_text_items():
    payload = {
        "pages": [make_page([
            ["Date", "Description", "Amount"],
            ["2026-01-02", "Opening", "100.00"],
            ["2026-01-03", "Payment", "25.00"],
        ])],
        "options": {"mode": "one", "dir": "ltr", "gap": 0.9, "fix": "none"},
    }
    result = process_pages(payload)
    assert result["page_count"] == 1
    assert result["tables"] == 1
    assert result["sheets"][0]["rows"][0] == ["Date", "Description", "Amount"]
    assert result["sheets"][0]["rows"][2][1] == "Payment"


def test_process_pages_keeps_pages_separate_when_requested():
    payload = {
        "pages": [
            make_page([["A", "B"], ["1", "2"]]),
            make_page([["A", "B"], ["3", "4"]]),
        ],
        "options": {"mode": "page", "dir": "ltr", "fix": "none"},
    }
    result = process_pages(payload)
    assert [sheet["name"] for sheet in result["sheets"]] == ["صفحة 1", "صفحة 2"]
    assert result["sheets"][1]["rows"][-1] == ["3", "4"]


def test_process_pages_removes_repeated_headers_from_later_pages():
    payload = {
        "pages": [
            make_page([["Date", "Description", "Amount"], ["2026-01-01", "A", "10"]]),
            make_page([["Date", "Description", "Amount"], ["2026-01-02", "B", "20"]]),
        ],
        "options": {"mode": "one", "dir": "ltr", "clean": True, "hdr": "once", "fix": "none"},
    }
    result = process_pages(payload)
    rows = result["sheets"][0]["rows"]
    assert sum(1 for row in rows if row == ["Date", "Description", "Amount"]) == 1
    assert any(len(row) > 1 and row[1] == "B" for row in rows)


def test_numeric_parser_is_conservative():
    assert parse_date_or_number("١٬٢٣٤٫٥٠")[0:2] == ("number", 1234.5)
    assert parse_date_or_number("1,234", "auto")[0] == "text"
    assert parse_date_or_number("000123")[0] == "text"
    assert parse_date_or_number("123456789012")[0] == "text"
    assert parse_date_or_number("25.50%")[0:2] == ("number", 0.255)


def test_date_parser_keeps_ambiguous_dates_as_text():
    assert parse_date_or_number("2026-12-08")[0] == "date"
    assert parse_date_or_number("03/04/2026")[0] == "text"
    assert parse_date_or_number("03/04/2026", date_order="dmy")[0] == "date"
    assert parse_date_or_number("03/04/26")[0] == "text"


def test_workbook_is_created_and_text_cells_are_not_formulas():
    with tempfile.TemporaryDirectory() as directory:
        output = Path(directory) / "result.xlsx"
        result = write_xlsx({
            "sheets": [{
                "name": "البيانات",
                "rows": [["Description", "Amount"], ["=1+1", "1,234.56"], ["Opening", "000123"]],
                "header": 0,
                "flags": {"1": "راجع الرقم"},
            }],
            "notes": ["ملاحظة اختبار"],
            "rtl": True,
            "creator": "مركز الأدوات الذكية",
        }, str(output))
        assert result["sheets"] == 2
        assert zipfile.is_zipfile(output)
        from openpyxl import load_workbook
        workbook = load_workbook(output, data_only=False)
        sheet = workbook["البيانات"]
        assert sheet["A2"].data_type == "s"
        assert sheet["A2"].value == "=1+1"
        assert sheet.sheet_view.rightToLeft is True
        assert workbook["ملاحظات التحقق"]["A2"].value == "ملاحظة اختبار"
