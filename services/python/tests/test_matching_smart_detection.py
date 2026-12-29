from __future__ import annotations

import io
from datetime import date
from decimal import Decimal

import openpyxl
from openpyxl import Workbook, load_workbook

from app.matching.engine import Config, run, reconcile
from app.matching.readers import NeedsMapping, preview, read
from app.matching.report import export


def csv_bytes(header: str, *rows: str) -> bytes:
    return "\n".join([header, *rows]).encode("utf-8")


def read_csv(side: str, filename: str, data: bytes, mapping=None):
    return read(side, filename, data, mapping)


def test_recognizes_main_analytic_and_cost_center_fields_in_arabic_and_english():
    arabic = read_csv(
        "A",
        "arabic.csv",
        csv_bytes(
            "رقم الحساب,اسم الحساب,الرمز التحليلي,اسم التحليل,تاريخ الحركة,رقم المستند,العملة,مدين,دائن,البيان,مركز التكلفة",
            "0011,الصندوق,A7,فرع,2026-01-01,D5,SAR,100,0,دفعة,CC1",
        ),
    )[0][0]
    english = read_csv(
        "B",
        "english.csv",
        csv_bytes(
            "Account,Account Name,Analytic Code,Analytic Name,Date,Reference,Currency,Debit,Credit,Description,Cost Center",
            "0011,Cash,A7,Branch,2026-01-01,D5,SAR,100,0,Payment,CC1",
        ),
    )[0][0]
    assert (arabic.account, arabic.account_name, arabic.analytic, arabic.name, arabic.ref,
            arabic.currency, arabic.amount, arabic.description, arabic.cost_center) == (
        "0011", "الصندوق", "A7", "فرع", "D5", "SAR", Decimal("100"), "دفعة", "CC1"
    )
    assert (english.account, english.account_name, english.analytic, english.name, english.ref) == (
        "0011", "Cash", "A7", "Branch", "D5"
    )


def test_account_and_analytic_codes_are_not_mixed():
    header = "رقم الحساب,الرمز التحليلي,المبلغ,العملة"
    first = read_csv("A", "a.csv", csv_bytes(header, "1100,01,5,SAR"))[0]
    same = read_csv("B", "b.csv", csv_bytes(header, "1100,01,5,SAR"))[0]
    other = read_csv("B", "b.csv", csv_bytes(header, "1100,02,5,SAR"))[0]
    result_same = run(first + same, Config("same"))
    result_other = run(first + other, Config("same"))
    assert result_same[0]["status"] == "MATCHED"
    assert all(item["status"] != "MATCHED" for item in result_other)

    main_only = read_csv("B", "main.csv", csv_bytes("رقم الحساب,المبلغ,العملة", "1100,5,SAR"))[0]
    result_main = run(first + main_only, Config("same"))
    assert result_main[0]["status"] == "REVIEW_REQUIRED"


def test_multiple_reference_candidates_require_mapping():
    data = csv_bytes("رقم الفاتورة,رقم السند,المبلغ", "F1,S1,5")
    try:
        read_csv("A", "refs.csv", data)
    except NeedsMapping as error:
        assert "ref" in {item["field"] for item in error.issues}
    else:
        raise AssertionError("multiple reference columns must require an explicit choice")

    records, _ = read_csv("A", "refs.csv", data, {"refs.csv": {"ref": {"column": 2, "row": 1, "header": "رقم السند"}}})
    assert records[0].ref == "S1"


def test_content_detection_reports_confidence_and_guesses_currency():
    data = csv_bytes(
        "المرجع,متى,المبلغ,النوع النقدي",
        "R1,2026-01-01,5,SAR",
        "R2,2026-01-02,6,YER",
    )
    sheet = preview("confidence.csv", data)[0]
    assert sheet["fields"]["amount"]["confidence"] == "high"
    assert sheet["fields"]["date"]["confidence"] == "medium"
    assert sheet["fields"]["currency"]["confidence"] == "high"
    assert any(item["field"] == "date" for item in sheet["issues"])

    records, _ = read_csv("A", "currency.csv", data)
    assert [(record.ref, record.currency, record.amount) for record in records] == [
        ("R1", "SAR", Decimal("5")), ("R2", "YER", Decimal("6"))
    ]


def test_no_header_mode_keeps_first_row_as_data_and_uses_virtual_header():
    data = b"2026-01-01,R1,5,SAR\n2026-01-02,R2,6,SAR\n"
    mapping = {
        "data.csv": {
            "date": {"column": 1, "row": 0, "header": ""},
            "ref": {"column": 2, "row": 0, "header": ""},
            "amount": {"column": 3, "row": 0, "header": ""},
            "currency": {"column": 4, "row": 0, "header": ""},
            "has_header": False,
        }
    }
    records, excluded = read_csv("A", "data.csv", data, mapping)
    assert [(record.row, record.ref, record.amount) for record in records] == [
        (1, "R1", Decimal("5")), (2, "R2", Decimal("6"))
    ]
    assert [(item[2], item[6]) for item in excluded] == [(0, "info")]
    sheet = preview("data.csv", data, {"data.csv": {"has_header": False}})[0]
    assert sheet["header_row"] == 0
    assert sheet["columns"][1]["sample"] == ["R1", "R2"]


def test_ambiguous_textual_first_row_requires_user_header_decision():
    data = csv_bytes(
        "R-A,فاتورة,مبلغ مقطوع,خمسة,محلي",
        "R2,سداد,بيان,سبعة,محلي",
    )
    manual = {
        "ref": {"column": 1, "row": 1, "header": "R-A"},
        "description": {"column": 2, "row": 1, "header": "فاتورة"},
        "amount": {"column": 4, "row": 1, "header": "خمسة"},
        "currency": {"column": 5, "row": 1, "header": "محلي"},
    }
    try:
        read_csv("A", "ambiguous.csv", data, {"ambiguous.csv": manual})
    except NeedsMapping as error:
        assert "header" in {item["field"] for item in error.issues}
    else:
        raise AssertionError("ambiguous first row must not be silently discarded")

    manual["has_header"] = False
    for spec in manual.values():
        if isinstance(spec, dict):
            spec["row"] = 0
            spec["header"] = ""
    records, _ = read_csv("A", "ambiguous.csv", data, {"ambiguous.csv": manual})
    assert [record.row for record in records] == [1, 2]
    assert records[0].errors


def test_xlsx_numeric_identifiers_keep_leading_zero_number_format():
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(["رقم الحساب", "المبلغ", "العملة"])
    sheet.append([125, 5, "SAR"])
    sheet["A2"].number_format = "000000"
    output = io.BytesIO()
    workbook.save(output)
    records, _ = read("A", "accounts.xlsx", output.getvalue())
    assert records[0].account == "000125"


def test_source_report_contains_analytic_columns_and_header_restore_guidance():
    data = csv_bytes("المرجع,المبلغ,العملة", "R1,5,SAR")
    records_a, excluded_a = read("A", "a.csv", data)
    records_b, excluded_b = read("B", "b.csv", data)
    records = records_a + records_b
    excluded = excluded_a + excluded_b
    config = Config("same")
    results = run(records, config)
    report = export(records, excluded, results, reconcile(records, results, config, excluded))
    workbook = load_workbook(io.BytesIO(report))
    assert workbook.sheetnames == ["Dashboard", "Summary", "Source Data", "Differences", "Conclusion"]
    source = workbook["Source Data"]
    headers = [cell.value for cell in source[1]]
    assert headers[-4:] == ["اسم الحساب", "الرمز التحليلي", "الوصف", "مركز التكلفة"]
    notes = [row[10].value for row in source.iter_rows(min_row=2) if row[10].value]
    assert any("دون عناوين" in str(note) for note in notes)
    workbook.close()
