import sys
import tempfile
from decimal import Decimal
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "assets" / "python"))
from pdf_to_excel import assign_page_currencies, parse_date_or_number, prepare_sheets, process_pages, write_xlsx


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
    assert parse_date_or_number("25.50%")[0] == "number"
    assert parse_date_or_number("25.50%")[1] == Decimal("0.255")


def test_numeric_parser_keeps_decimal_precision_without_float_conversion():
    from decimal import Decimal

    kind, value, number_format, note = parse_date_or_number(
        "1,234,567,890.12", number_format="dot", allow_dates=False
    )
    assert kind == "number"
    assert isinstance(value, Decimal)
    assert value == Decimal("1234567890.12")
    assert number_format == "#,##0.00"
    assert note is None


def test_write_xlsx_preserves_onyx_account_document_and_reference_numbers_as_text():
    from openpyxl import load_workbook

    with tempfile.TemporaryDirectory() as directory:
        output = Path(directory) / "onyx-identifiers.xlsx"
        write_xlsx({
            "sheets": [{
                "name": "كشف أونكس",
                "rows": [
                    ["التاريخ", "نوع المستند", "رقم المستند", "البيان", "رقم المرجع", "مدين", "دائن", "الرصيد", "رقم الحساب"],
                    ["2026-12-01", "فاتورة", "202612001", "حركة", "50001234", "1,234.50", "", "1,234.50", "123456789"],
                ],
                "header": 0,
                "date_columns": [0],
            }],
            "rtl": True,
        }, str(output))
        workbook = load_workbook(output, data_only=True)
        ws = workbook["كشف أونكس"]
        assert ws["C2"].value == "202612001" and ws["C2"].data_type == "s"
        assert ws["E2"].value == "50001234" and ws["E2"].data_type == "s"
        assert ws["I2"].value == "123456789" and ws["I2"].data_type == "s"
        assert ws["F2"].value == 1234.5
        assert ws["A2"].value.year == 2026
        assert ws["A1"].fill.fgColor.rgb == "FF1E3A5F"
        assert ws.freeze_panes == "A2"
        assert ws.auto_filter.ref == "A1:I2"


def test_table_currency_banner_is_detected_inside_rows_without_duplicate_currency():
    result = assign_page_currencies({
        "pages": [{
            "page": 1,
            "heading_text": "كشف حساب",
            "table_data": [{
                "table_index": 1,
                "heading_text": "جدول الحركات",
                "rows": [
                    ["العملة", "USD"],
                    ["التاريخ", "البيان", "مدين", "دائن", "الرصيد"],
                    ["05/01/2026", "حركة", "10.00", "", "10.00"],
                ],
                "row_sources": [[], [], []],
            }],
        }],
        "include_currency": True,
    })
    page = result["pages"][0]
    table = page["table_data"][0]
    assert table["currency"] == "USD"
    assert table["currency_status"] == "explicit"
    assert table["currency_evidence"] == "العملة USD"
    assert table["rows"][0][-1] == ""
    assert table["rows"][1][-1] == "العملة"
    assert table["rows"][2][-1] == "USD"


def test_reversed_arabic_currency_banner_is_detected_inside_table():
    result = assign_page_currencies({
        "pages": [{
            "page": 1,
            "heading_text": "كشف حساب",
            "table_data": [{
                "table_index": 1,
                "heading_text": "جدول الحركات",
                "rows": [
                    ["ةلمعلا", "يدوعس لاير"],
                    ["التاريخ", "البيان", "مدين", "دائن", "الرصيد"],
                    ["05/01/2026", "حركة", "10.00", "", "10.00"],
                ],
                "row_sources": [[], [], []],
            }],
        }],
        "include_currency": True,
    })
    table = result["pages"][0]["table_data"][0]
    assert table["currency"] == "SAR"
    assert table["currency_status"] == "explicit"


def test_date_parser_keeps_ambiguous_dates_as_text():
    assert parse_date_or_number("2026-12-08")[0] == "date"
    assert parse_date_or_number("03/04/2026")[0] == "text"
    assert parse_date_or_number("03/04/2026", date_order="dmy")[0] == "date"
    assert parse_date_or_number("03/04/26")[0] == "text"
    assert parse_date_or_number("13/01/2026", allow_dates=False)[0:2] == ("text", "13/01/2026")
    assert parse_date_or_number("1,234.50", number_format="dot", allow_dates=False)[0:2] == ("number", 1234.5)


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



def test_prepare_sheets_preserves_ambiguous_values_and_reports_them():
    result = prepare_sheets({
        "sheets": [{
            "name": "كشف الحساب",
            "rows": [
                ["التاريخ", "البيان", "المبلغ"],
                ["2026-12-08", "رصيد", "100.00"],
                ["03/04/2026", "تحويل", "1,234"],
                ["2026-12-09", "مرجع", "000123"],
            ],
        }],
        "options": {"num": True, "number_format": "auto", "date_order": "auto"},
        "notes": ["ملاحظة القراءة المحلية"],
        "rtl": True,
    })
    rows = result["sheets"][0]["rows"]
    assert rows[2][0] == "03/04/2026"
    assert rows[2][2] == "1,234"
    assert rows[3][2] == "000123"
    assert result["review_count"] == 3
    assert result["rtl"] is True
    assert "ملاحظة القراءة المحلية" in result["notes"]


def test_prepare_sheets_respects_user_selected_number_and_date_formats():
    result = prepare_sheets({
        "sheets": [{
            "name": "بيانات",
            "rows": [["التاريخ", "المبلغ"], ["03/04/2026", "1,234.50"]],
            "header": 0,
        }],
        "options": {"num": True, "number_format": "dot", "date_order": "dmy"},
    })
    assert result["review_count"] == 0
    assert result["sheets"][0]["rows"][1] == ["03/04/2026", "1,234.50"]


def test_prepare_sheets_enforces_safe_preview_limits():
    try:
        prepare_sheets({"sheets": [{"name": "بيانات", "rows": [["x" * 8001]]}]})
    except ValueError as error:
        assert "أطول" in str(error)
    else:
        raise AssertionError("Oversized cell text should be rejected")


def test_gemini_heading_currency_is_added_when_local_heading_has_no_currency():
    result = assign_page_currencies({
        "pages": [{
            "page": 1,
            "rows": [["التاريخ", "البيان", "المبلغ"], ["2026-12-09", "إيراد", "700"]],
            "heading_text": "كشف حساب",
            "ai_currency": "YER",
        }],
        "include_currency": True,
    })
    page = result["pages"][0]
    assert page["currency"] == "YER"
    assert page["currency_status"] == "ai_visual_review"
    assert page["rows"][0][-1] == "العملة"
    assert page["rows"][1][-1] == "YER"
    assert any("Gemini" in note for note in result["notes"])


def test_gemini_and_local_currency_conflict_is_not_automatically_accepted():
    result = assign_page_currencies({
        "pages": [{
            "page": 1,
            "rows": [["التاريخ", "البيان", "المبلغ"], ["2026-12-09", "إيراد", "700"]],
            "heading_text": "Currency: USD",
            "ai_currency": "SAR",
        }],
        "include_currency": True,
    })
    page = result["pages"][0]
    assert page["currency"] == "غير محددة"
    assert page["currency_status"] == "conflict"
    assert page["rows"][1][-1] == "غير محددة"
    assert any("تعارضت" in note for note in result["notes"])


def test_table_level_currency_wins_over_multiple_page_heading_codes():
    result = assign_page_currencies({
        "pages": [{
            "page": 1,
            "heading_text": "Report cover SAR YER USD",
            "table_data": [{
                "table_index": 1,
                "heading_text": "يدوعس ﷼ SAR : ةلمعلا",
                "rows": [
                    ["التاريخ", "البيان", "مدين", "دائن", "الرصيد"],
                    ["05/01/2026", "حركة", "10.00", "", "-10.00"],
                ],
                "row_sources": [[{"page": 1, "table": 1, "row": 4}], [{"page": 1, "table": 1, "row": 5}]],
                "excluded_rows": [{"row": ["إجمالي العمليات", "10.00"], "reason": "total", "source": {"page": 1, "table": 1, "row": 6}}],
            }],
        }],
        "include_currency": True,
    })
    page = result["pages"][0]
    table = page["table_data"][0]
    assert table["currency"] == "SAR"
    assert table["currency_status"] == "explicit"
    assert table["rows"][0][-1] == "العملة"
    assert table["rows"][1][-1] == "SAR"
    assert table["row_sources"][1][0]["row"] == 5
    assert page["row_sources"][1][0]["row"] == 5
    assert page["excluded_rows"][0]["currency"] == "SAR"
    assert page["excluded_rows"][0]["reason"] == "total"


def test_page_with_different_currency_tables_keeps_each_table_currency():
    result = assign_page_currencies({
        "pages": [{
            "page": 1,
            "heading_text": "Report",
            "table_data": [
                {
                    "table_index": 1,
                    "heading_text": "العملة: SAR",
                    "rows": [["التاريخ", "البيان", "مدين"], ["05/01/2026", "A", "10.00"]],
                    "row_sources": [[], []],
                },
                {
                    "table_index": 2,
                    "heading_text": "العملة: USD",
                    "rows": [["التاريخ", "البيان", "مدين"], ["06/01/2026", "B", "20.00"]],
                    "row_sources": [[], []],
                },
            ],
        }],
        "include_currency": True,
    })
    page = result["pages"][0]
    assert [table["currency"] for table in page["table_data"]] == ["SAR", "USD"]
    assert page["currency"] == "متعددة"
    assert page["rows"][1][-1] == "SAR"
    assert page["rows"][4][-1] == "USD"


def test_prepare_sheets_infers_day_month_order_from_date_column_only():
    result = prepare_sheets({
        "sheets": [{
            "name": "البيانات",
            "rows": [
                ["التاريخ", "البيان", "رقم المرجع"],
                ["01/01/2026", "A", "13/01/2026"],
                ["13/01/2026", "B", "13/01/2026"],
                ["28/02/2026", "C", "6402"],
            ],
        }],
        "options": {"num": True, "number_format": "auto", "date_order": "auto"},
    })
    sheet = result["sheets"][0]
    assert sheet["date_columns"] == [0]
    assert sheet["date_order"] == "dmy"
    assert sheet["rows"][1][0] == "01/01/2026"
    assert sheet["rows"][1][2] == "13/01/2026"
    assert result["review_count"] == 0


def test_write_xlsx_uses_inferred_date_order_only_in_date_columns():
    from datetime import date
    from openpyxl import load_workbook

    with tempfile.TemporaryDirectory() as directory:
        output = Path(directory) / "dates.xlsx"
        write_xlsx({
            "sheets": [{
                "name": "البيانات",
                "rows": [
                    ["التاريخ", "البيان", "المرجع"],
                    ["05/01/2026", "حركة", "13/01/2026"],
                ],
                "header": 0,
                "date_columns": [0],
                "date_order": "dmy",
            }],
        }, str(output))
        workbook = load_workbook(output, data_only=True)
        sheet = workbook["البيانات"]
        assert sheet["A2"].value.year == 2026
        assert sheet["A2"].value.month == 1
        assert sheet["A2"].value.day == 5
        assert sheet["C2"].value == "13/01/2026"


def test_pyodide_shared_namespace_keeps_sheet_date_helpers_after_pdfplumber_loads():
    project_root = Path(__file__).resolve().parents[2]
    sheet_engine_path = project_root / "assets" / "python" / "pdf_to_excel.py"
    table_engine_path = project_root / "assets" / "python" / "pdfplumber_engine.py"
    namespace = {
        "__name__": "__main__",
        "__file__": str(sheet_engine_path),
    }

    # The browser Worker executes both source files in Pyodide's shared
    # __main__ namespace. Reproduce that exact load order rather than importing
    # them as isolated CPython modules.
    exec(compile(sheet_engine_path.read_text(encoding="utf-8"), str(sheet_engine_path), "exec"), namespace, namespace)
    sheet_date_pattern = namespace["_SHEET_DATE_VALUE_RE"]
    sheet_header_forms = namespace["_sheet_header_text_forms"]

    exec(compile(table_engine_path.read_text(encoding="utf-8"), str(table_engine_path), "exec"), namespace, namespace)

    # pdfplumber_engine has its own zero-capture _DATE_VALUE_RE. It must not
    # replace the sheet engine's three-part date pattern or header helper.
    assert namespace["_DATE_VALUE_RE"].groups == 0
    assert namespace["_SHEET_DATE_VALUE_RE"] is sheet_date_pattern
    assert namespace["_SHEET_DATE_VALUE_RE"].groups == 3
    assert namespace["_sheet_header_text_forms"] is sheet_header_forms

    result = namespace["_infer_date_order"](["13/01/2026", "28/02/2026"])
    assert result == "dmy"

    prepared = namespace["prepare_sheets"]({
        "sheets": [{
            "name": "البيانات",
            "rows": [
                ["التاريخ", "البيان", "رقم المرجع"],
                ["13/01/2026", "حركة", "05/01/2026"],
                ["28/02/2026", "حركة أخرى", "6402"],
            ],
        }],
        "options": {"num": True, "number_format": "auto", "date_order": "auto"},
    })
    assert prepared["sheets"][0]["date_order"] == "dmy"
    assert prepared["sheets"][0]["date_columns"] == [0]
    assert prepared["review_count"] == 0



def test_currency_column_is_kept_per_row_and_not_inferred_from_first_value():
    result = assign_page_currencies({
        "pages": [{
            "page": 1,
            "heading_text": "Currency: USD",
            "table_data": [{
                "table_index": 1,
                "heading_text": "جدول الحركات",
                "rows": [
                    ["التاريخ", "البيان", "العملة", "مدين"],
                    ["05/01/2026", "حركة بالدولار", "USD", "10.00"],
                    ["06/01/2026", "حركة بالريال", "YER", "20.00"],
                ],
                "row_sources": [[], [], []],
            }],
        }],
        "include_currency": True,
    })
    table = result["pages"][0]["table_data"][0]
    assert table["currency"] == "متعددة"
    assert table["currency_status"] == "row_scoped"
    assert table["currency_candidates"] == ["USD", "YER"]
    assert table["rows"][1][2] == "USD"
    assert table["rows"][2][2] == "YER"
    assert result["currencies"] == ["USD", "YER"]
