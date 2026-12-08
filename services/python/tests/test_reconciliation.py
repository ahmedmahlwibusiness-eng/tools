from __future__ import annotations

from decimal import Decimal
from io import BytesIO

import openpyxl
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.reconciliation import (
    Statement,
    build_report,
    check_totals,
    name_similarity,
    normalise_currency,
    parse_amount,
    parse_statement,
    reconcile_records,
)

client = TestClient(app)


def make_xlsx(rows_by_sheet: dict[str, list[list[object]]]) -> bytes:
    workbook = openpyxl.Workbook()
    first = True
    for title, rows in rows_by_sheet.items():
        worksheet = workbook.active if first else workbook.create_sheet()
        worksheet.title = title
        first = False
        for row in rows:
            worksheet.append(row)
    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


def record(name: str, currency: str = "SAR", debit: str = "0", credit: str = "0",
           account: str = "", region: str | None = None) -> dict:
    item = {
        "name": name,
        "normalised_name": _norm_name(name),
        "account": account,
        "currency": currency,
        "debit": Decimal(debit),
        "credit": Decimal(credit),
        "sheet": "Sheet1",
        "row": 2,
        "label": "fixture.xlsx",
    }
    if region:
        item["region"] = region
    return item


def _norm_name(name: str) -> str:
    from app.reconciliation import normalise_name

    return normalise_name(name)


def test_currency_aliases_and_numeric_formats_are_normalised():
    assert normalise_currency("ر.س") == "SAR"
    assert normalise_currency("ريال يمني") == "YER"
    assert normalise_currency("USD") == "USD"
    assert normalise_currency("$") == "USD"
    assert parse_amount("١٬٢٣٤٫٥٠") == Decimal("1234.50")
    assert parse_amount("1.234,50") == Decimal("1234.50")
    assert parse_amount("1,234.50") == Decimal("1234.50")
    assert parse_amount("(250.75)") == Decimal("-250.75")
    assert parse_amount("125-") == Decimal("-125.00")
    assert parse_amount("-") is None
    assert parse_amount("not-a-number") is None


def test_currency_in_preamble_is_used_when_currency_column_is_absent():
    payload = make_xlsx({"كشف": [
        ["كشف أرصدة العملاء - العملة: ريال سعودي"],
        [None],
        ["رقم الحساب", "اسم الحساب", "دائن", "مدين"],
        ["1001", "عميل ألف", 0, 120],
        ["1002", "عميل باء", 25, 0],
    ]})
    statement = parse_statement(payload, label="old.xlsx")
    assert len(statement.records) == 2
    assert {r["currency"] for r in statement.records} == {"SAR"}
    assert not [w for w in statement.warnings if w["code"] == "missing_currency"]


def test_multi_currency_column_and_repeated_reordered_headers_are_supported():
    payload = make_xlsx({"كشف": [
        ["العملة", "اسم الحساب", "رقم الحساب", "دائن", "مدين"],
        ["SAR", "عميل ألف", "1", 0, 100],
        [None],
        ["اسم الحساب", "مدين", "رقم الحساب", "العملة", "دائن"],
        ["عميل باء", 50, "2", "USD", 0],
    ]})
    statement = parse_statement(payload, label="mixed.xlsx")
    assert len(statement.records) == 2
    assert statement.records[0]["debit"] == Decimal("100.00")
    assert statement.records[1]["debit"] == Decimal("50.00")
    assert statement.records[1]["currency"] == "USD"


def test_unknown_currency_in_row_is_not_misclassified_using_file_currency():
    payload = make_xlsx({"كشف": [
        ["العملة: SAR"],
        ["اسم الحساب", "العملة", "مدين", "دائن"],
        ["عميل ألف", "XYZ", 10, 0],
    ]})
    statement = parse_statement(payload, label="unknown.xlsx")
    assert statement.records == []
    assert any(w["code"] == "unsupported_currency" for w in statement.warnings)


def test_conflicting_header_currencies_fail_closed():
    payload = make_xlsx({"كشف": [
        ["كشف بالريال السعودي والدولار الأمريكي"],
        ["اسم الحساب", "مدين", "دائن"],
        ["عميل ألف", 100, 0],
    ]})
    statement = parse_statement(payload, label="ambiguous.xlsx")
    assert statement.records == []
    assert any(w["code"] == "ambiguous_currency" for w in statement.warnings)


def test_repeated_totals_are_not_overwritten_or_silently_double_counted():
    payload = make_xlsx({"كشف": [
        ["العملة: SAR"],
        ["اسم الحساب", "مدين", "دائن"],
        ["عميل ألف", 100, 0],
        ["إجمالي حسب العملة SAR", 100, 0],
        ["عميل باء", 100, 0],
        ["إجمالي حسب العملة SAR", 100, 0],
    ]})
    statement = parse_statement(payload, label="totals.xlsx")
    check = check_totals(statement)
    assert len(statement.printed_totals["SAR"]) == 2
    assert check[0]["status"] == "duplicate_or_repeated_totals"


def test_distinct_section_totals_are_summed_and_checked():
    payload = make_xlsx({"كشف": [
        ["العملة: SAR"],
        ["اسم الحساب", "مدين", "دائن"],
        ["عميل ألف", 100, 0],
        ["إجمالي حسب العملة SAR", 100, 0],
        ["عميل باء", 200, 0],
        ["إجمالي حسب العملة SAR", 200, 0],
    ]})
    statement = parse_statement(payload, label="section-totals.xlsx")
    assert check_totals(statement)[0]["status"] == "ok"


def test_missing_and_formula_only_amounts_are_warned_not_counted_as_zero():
    workbook = openpyxl.Workbook()
    ws = workbook.active
    ws.append(["العملة: SAR"])
    ws.append(["اسم الحساب", "مدين", "دائن"])
    ws.append(["فارغ", None, None])
    ws.append(["معادلة", "=10+5", None])
    output = BytesIO()
    workbook.save(output)
    statement = parse_statement(output.getvalue(), label="formula.xlsx")
    assert statement.records == []
    codes = {warning["code"] for warning in statement.warnings}
    assert "unread_amount" in codes


def test_same_net_but_different_debit_credit_is_a_difference():
    old = [record("عميل ألف", debit="100", credit="0")]
    new = {"عدن": [record("عميل ألف", debit="150", credit="50")]}
    result = reconcile_records(old, new)[0]
    assert result["status"] == "balance_difference"
    assert result["debit_difference"] == Decimal("-50.00")
    assert result["credit_difference"] == Decimal("-50.00")
    assert not result["balanced"]


def test_fuzzy_name_is_only_a_review_suggestion_even_when_amount_matches():
    old = [record("شركة النور للتجارة", debit="500")]
    new = {"عدن": [record("شركة النور للتجار", debit="500")]}
    result = reconcile_records(old, new, similarity_threshold=0.75)[0]
    assert result["status"] == "fuzzy_review"
    assert result["new"] == []
    assert len(result["candidates"]) == 1
    assert result["new_debit"] is None
    assert not result["balanced"]


def test_multiple_close_fuzzy_candidates_are_ambiguous():
    old = [record("مؤسسة النور للمقاولات", debit="50")]
    new = {"عدن": [record("مؤسسة النور للمقاولات العامة", debit="50")],
           "صنعاء": [record("مؤسسة النور للمقاولات الحديثة", debit="50")]}
    result = reconcile_records(old, new, similarity_threshold=0.70)[0]
    assert result["status"] == "ambiguous"
    assert len(result["candidates"]) == 2


def test_exact_account_distributed_across_distinct_regions_is_combined():
    old = [record("عميل ألف", debit="300", credit="25")]
    new = {
        "عدن": [record("عميل ألف", debit="100", credit="5")],
        "حضرموت": [record("عميل ألف", debit="200", credit="20")],
    }
    result = reconcile_records(old, new)[0]
    assert result["status"] == "matched_multi_region"
    assert result["new_debit"] == Decimal("300.00")
    assert result["new_credit"] == Decimal("25.00")


def test_distributed_account_with_different_credit_is_not_marked_matched():
    old = [record("عميل ألف", debit="300", credit="25")]
    new = {
        "عدن": [record("عميل ألف", debit="100", credit="5")],
        "حضرموت": [record("عميل ألف", debit="200", credit="10")],
    }
    assert reconcile_records(old, new)[0]["status"] == "multi_region_difference"


def test_duplicate_names_inside_same_region_are_ambiguous_not_added_automatically():
    old = [record("عميل ألف", debit="300")]
    new = {"عدن": [record("عميل ألف", debit="100"), record("عميل ألف", debit="200")]}
    result = reconcile_records(old, new)[0]
    assert result["status"] == "ambiguous"


def test_duplicate_names_on_both_sides_are_ambiguous():
    old = [record("عميل ألف", debit="100"), record("عميل ألف", debit="200")]
    new = {"عدن": [record("عميل ألف", debit="100"), record("عميل ألف", debit="200")]}
    assert reconcile_records(old, new)[0]["status"] == "ambiguous"


def test_currency_mismatch_does_not_match_even_if_name_and_amount_are_equal():
    old = [record("عميل ألف", currency="SAR", debit="100")]
    new = {"عدن": [record("عميل ألف", currency="USD", debit="100")]}
    statuses = {item["status"] for item in reconcile_records(old, new)}
    assert statuses == {"old_unmigrated", "new_only"}


def test_zero_and_negative_balances_are_compared_without_netting_the_columns():
    zero_old = [record("عميل صفر", debit="0", credit="0")]
    zero_new = {"عدن": [record("عميل صفر", debit="0", credit="0")]}
    assert reconcile_records(zero_old, zero_new)[0]["status"] == "matched"

    negative_old = [record("عميل سالب", debit="-10", credit="0")]
    negative_new = {"عدن": [record("عميل سالب", debit="-10", credit="0")]}
    assert reconcile_records(negative_old, negative_new)[0]["status"] == "matched"


def test_balance_tolerance_is_applied_to_each_side_independently():
    old = [record("عميل", debit="100.00", credit="25.00")]
    new = {"عدن": [record("عميل", debit="100.01", credit="25.00")]}
    assert reconcile_records(old, new)[0]["status"] == "matched"
    new = {"عدن": [record("عميل", debit="100.02", credit="25.00")]}
    assert reconcile_records(old, new)[0]["status"] == "balance_difference"


def test_report_contains_review_and_totals_sheets_and_is_readable():
    statement = Statement(label="fixture.xlsx")
    statement.records = [record("عميل ألف", debit="10")]
    statement.warnings.append({"file": "fixture.xlsx", "sheet": "Sheet1", "row": 3,
                               "code": "missing_currency", "message": "عملة غير محددة"})
    result = reconcile_records(statement.records, {"عدن": [record("عميل ألف", debit="10")]})
    report = build_report([statement], result)
    workbook = openpyxl.load_workbook(BytesIO(report), data_only=True)
    assert workbook.sheetnames == ["ملخص", "الخلاصة", "مراجعة القراءة", "فحص الإجماليات"]
    assert workbook["مراجعة القراءة"].max_row == 2
    assert workbook["الخلاصة"].sheet_view.rightToLeft


def test_api_capabilities_require_authentication_and_advertise_operation(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", "unit-test-token")
    unauthorized = client.get("/v1/capabilities")
    accepted = client.get("/v1/capabilities", headers={"Authorization": "Bearer unit-test-token"})
    assert unauthorized.status_code == 401
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "ready"
    assert accepted.json()["operations"][0]["id"] == "reconcile-opening-balances"


def test_api_uploads_two_xlsx_files_and_returns_report(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", "unit-test-token")
    old = make_xlsx({"Old": [["العملة: SAR"], ["اسم الحساب", "مدين", "دائن"], ["عميل ألف", 100, 0]]})
    new = make_xlsx({"New": [["العملة: SAR"], ["اسم الحساب", "مدين", "دائن"], ["عميل ألف", 100, 0]]})
    response = client.post(
        "/v1/reconcile/balances",
        headers={"Authorization": "Bearer unit-test-token"},
        files=[
            ("old_file", ("old.xlsx", old, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
            ("new_files", ("aden.xlsx", new, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
        ],
        data={"regions": '["عدن"]'},
    )
    assert response.status_code == 200, response.text
    workbook = openpyxl.load_workbook(BytesIO(response.content), data_only=True)
    assert "الخلاصة" in workbook.sheetnames
    assert workbook["الخلاصة"].cell(2, 1).value == "مطابق"


def test_api_rejects_non_xlsx_and_unauthorised_uploads(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", "unit-test-token")
    denied = client.post("/v1/reconcile/balances", files={"old_file": ("old.xlsx", b"bad")})
    assert denied.status_code == 401

    workbook_data = make_xlsx({"Old": [["اسم الحساب", "مدين", "دائن"], ["عميل", 1, 0]]})
    bad_type = client.post(
        "/v1/reconcile/balances",
        headers={"Authorization": "Bearer unit-test-token"},
        files=[
            ("old_file", ("old.xls", workbook_data, "application/octet-stream")),
            ("new_files", ("new.xlsx", workbook_data, "application/octet-stream")),
        ],
    )
    assert bad_type.status_code == 400


def test_currency_is_inferred_independently_for_each_worksheet():
    payload = make_xlsx({
        "SAR": [["اسم الحساب", "مدين", "دائن"], ["عميل سعودي", 10, 0]],
        "USD": [["العملة: USD"], ["اسم الحساب", "مدين", "دائن"], ["عميل دولاري", 20, 0]],
    })
    statement = parse_statement(payload, label="multi-sheet.xlsx")
    assert {(r["name"], r["currency"]) for r in statement.records} == {
        ("عميل سعودي", "SAR"), ("عميل دولاري", "USD")
    }


def test_formula_without_cached_value_is_detected_even_when_other_side_is_zero():
    workbook = openpyxl.Workbook()
    ws = workbook.active
    ws.append(["العملة: SAR"])
    ws.append(["اسم الحساب", "مدين", "دائن"])
    ws.append(["معادلة", "=10+5", 0])
    output = BytesIO()
    workbook.save(output)
    statement = parse_statement(output.getvalue(), label="one-formula.xlsx")
    assert statement.records == []
    assert any(w["code"] == "formula_without_cached_value" for w in statement.warnings)


def test_invalid_xlsx_bytes_are_rejected_cleanly():
    with pytest.raises(ValueError, match="XLSX"):
        parse_statement(b"not-an-excel-file", label="fake.xlsx")


def test_currency_column_with_unknown_code_does_not_use_explicit_fallback():
    payload = make_xlsx({"كشف": [
        ["اسم الحساب", "العملة", "مدين", "دائن"],
        ["عميل", "XYZ", 10, 0],
    ]})
    statement = parse_statement(payload, label="unknown-row.xlsx", default_currency="SAR")
    assert statement.records == []
    assert any(w["code"] == "unsupported_currency" for w in statement.warnings)


def test_currency_metadata_override_applies_only_when_currency_is_absent():
    payload = make_xlsx({"كشف": [
        ["اسم الحساب", "مدين", "دائن"],
        ["عميل", 10, 0],
    ]})
    statement = parse_statement(payload, label="override.xlsx", default_currency="YER")
    assert statement.records[0]["currency"] == "YER"
    with pytest.raises(ValueError, match="غير معروفة"):
        parse_statement(payload, label="bad-override.xlsx", default_currency="XYZ")


def test_fuzzy_candidate_conflicts_across_old_accounts_are_marked_as_one_ambiguous_cluster():
    old = [
        record("مؤسسة النور للمقاولات", debit="10"),
        record("مؤسسة النور للمقاولات العامة", debit="20"),
    ]
    new = {"عدن": [record("مؤسسة النور للمقاولات العامة الحديثة", debit="30")]}
    result = reconcile_records(old, new, similarity_threshold=0.65)
    fuzzy = [item for item in result if item["status"] == "ambiguous"]
    assert len(fuzzy) == 1
    assert len(fuzzy[0]["old"]) == 2
    assert len(fuzzy[0]["candidates"]) == 1


def test_blank_names_and_missing_currency_never_match():
    old = [record("", currency="SAR", debit="10")]
    new = {"عدن": [record("", currency="SAR", debit="10")]}
    results = reconcile_records(old, new)
    assert {item["status"] for item in results} == {"old_unmigrated", "new_only"}


def test_excel_report_escapes_formula_like_untrusted_account_names():
    statement = Statement(label="fixture.xlsx")
    statement.records = [record("=HYPERLINK(\"https://evil.example\")", debit="10")]
    result = reconcile_records(statement.records, {"عدن": [record("=HYPERLINK(\"https://evil.example\")", debit="10")]})
    workbook = openpyxl.load_workbook(BytesIO(build_report([statement], result)), data_only=False)
    cell = workbook["الخلاصة"]["D2"]
    assert cell.data_type == "s"
    assert cell.value.startswith("'=")


def test_malformed_printed_total_is_reported_not_treated_as_zero():
    payload = make_xlsx({"كشف": [
        ["العملة: SAR"],
        ["اسم الحساب", "مدين", "دائن"],
        ["عميل", 10, 0],
        ["إجمالي حسب العملة SAR", "غير مقروء", 0],
    ]})
    statement = parse_statement(payload, label="bad-total.xlsx")
    assert not statement.printed_totals["SAR"]
    assert any(w["code"] == "unread_total_amount" for w in statement.warnings)


def test_hidden_worksheets_are_skipped_with_a_warning():
    workbook = openpyxl.Workbook()
    visible = workbook.active
    visible.title = "Visible"
    visible.append(["العملة: SAR"])
    visible.append(["اسم الحساب", "مدين", "دائن"])
    visible.append(["عميل ظاهر", 10, 0])
    hidden = workbook.create_sheet("Hidden")
    hidden.sheet_state = "hidden"
    hidden.append(["العملة: SAR"])
    hidden.append(["اسم الحساب", "مدين", "دائن"])
    hidden.append(["عميل مخفي", 999, 0])
    output = BytesIO()
    workbook.save(output)
    statement = parse_statement(output.getvalue(), label="hidden.xlsx")
    assert [r["name"] for r in statement.records] == ["عميل ظاهر"]
    assert any(w["code"] == "hidden_sheet_skipped" for w in statement.warnings)


def test_duplicate_debit_credit_columns_stop_ambiguous_header():
    payload = make_xlsx({"كشف": [
        ["اسم الحساب", "مدين SAR", "دائن SAR", "مدين USD", "دائن USD"],
        ["عميل", 10, 0, 20, 0],
    ]})
    statement = parse_statement(payload, label="two-currency-columns.xlsx")
    assert statement.records == []
    assert any(w["code"] == "ambiguous_header" for w in statement.warnings)


def test_account_numbers_are_stored_as_integer_strings_without_decimal_suffix():
    payload = make_xlsx({"كشف": [
        ["العملة: SAR"],
        ["رقم الحساب", "اسم الحساب", "مدين", "دائن"],
        [1001.0, "عميل", 5, 0],
    ]})
    statement = parse_statement(payload, label="account-number.xlsx")
    assert statement.records[0]["account"] == "1001"


def test_account_name_containing_total_is_not_mistaken_for_a_printed_total():
    payload = make_xlsx({"كشف": [
        ["اسم الحساب", "العملة", "مدين", "دائن"],
        ["Total Construction", "SAR", 75, 0],
    ]})
    statement = parse_statement(payload, label="total-company.xlsx")
    assert len(statement.records) == 1
    assert statement.records[0]["name"] == "Total Construction"
    assert not statement.printed_totals


def test_numeric_formats_with_multiple_grouping_separators_are_supported():
    assert parse_amount("1.234.567,89") == Decimal("1234567.89")
    assert parse_amount("1.234.567") == Decimal("1234567.00")
    assert parse_amount("1'234.50") == Decimal("1234.50")
    assert parse_amount("100 ر.س.") == Decimal("100.00")


def test_identical_money_totals_remain_ambiguous_even_if_count_metadata_differs():
    statement = Statement(label="totals.xlsx")
    statement.records = [record("عميل", debit="200")]
    statement.printed_totals["SAR"] = [
        {"debit": Decimal("100"), "credit": Decimal("0.00"), "count": None, "sheet": "A", "row": 3},
        {"debit": Decimal("100"), "credit": Decimal("0.00"), "count": 1, "sheet": "B", "row": 3},
    ]
    assert check_totals(statement)[0]["status"] == "duplicate_or_repeated_totals"


def test_api_rejects_upload_over_per_file_limit(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", "unit-test-token")
    too_large = b"0" * (10 * 1024 * 1024 + 1)
    response = client.post(
        "/v1/reconcile/balances",
        headers={"Authorization": "Bearer unit-test-token"},
        files=[
            ("old_file", ("old.xlsx", too_large, "application/octet-stream")),
            ("new_files", ("new.xlsx", b"placeholder", "application/octet-stream")),
        ],
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


def test_api_rejects_mismatched_region_metadata(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", "unit-test-token")
    old = make_xlsx({"Old": [["العملة: SAR"], ["اسم الحساب", "مدين", "دائن"], ["عميل", 1, 0]]})
    new = make_xlsx({"New": [["العملة: SAR"], ["اسم الحساب", "مدين", "دائن"], ["عميل", 1, 0]]})
    response = client.post(
        "/v1/reconcile/balances",
        headers={"Authorization": "Bearer unit-test-token"},
        files=[
            ("old_file", ("old.xlsx", old, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
            ("new_files", ("new.xlsx", new, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
        ],
        data={"regions": "not-json"},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_metadata"


def test_common_name_candidate_explosion_is_capped_and_sent_to_manual_review(monkeypatch):
    import app.reconciliation as reconciliation

    monkeypatch.setattr(reconciliation, "MAX_FUZZY_CANDIDATES_PER_OLD", 2)
    old = [record("عميل النور التجاري", debit="50")]
    new = {"عدن": [
        record("عميل النور للتجارة", debit="50"),
        record("عميل النور للمقاولات", debit="50"),
        record("عميل النور للخدمات", debit="50"),
    ]}
    results = reconcile_records(old, new, similarity_threshold=0.5)
    review = next(item for item in results if item["status"] == "ambiguous")
    assert "أوقف النظام المطابقة التقريبية" in review["note"]
    assert len(review["candidates"]) == 3
    assert sum(item["status"] == "new_only" for item in results) == 3


def test_report_displays_fuzzy_candidates_separately_without_adding_their_amounts():
    old = [record("شركة النور للتجارة", debit="500")]
    new = {"عدن": [record("شركة النور للتجار", debit="500")]}
    result = reconcile_records(old, new, similarity_threshold=0.75)
    report = openpyxl.load_workbook(BytesIO(build_report([], result)), data_only=True)
    row = list(report["الخلاصة"].iter_rows(min_row=2, values_only=True))[0]
    assert row[0] == "تشابه اسم - مراجعة يدوية"
    assert "مرشح:" in row[8]
    assert row[9] is None
    assert row[10] is None


def test_arabic_name_similarity_normalizes_common_spelling_variants():
    assert name_similarity("شركة النور للتجارة", "شركه النور للتجاره") == 1.0
    assert name_similarity("شركة النور للتجارة", "شركة أخرى للسيارات") < 0.75


def test_repeated_headers_can_change_currency_within_one_worksheet():
    payload = make_xlsx({"كشف": [
        ["العملة: ريال سعودي"],
        ["اسم الحساب", "مدين", "دائن"],
        ["عميل سعودي", 100, 0],
        ["العملة: دولار أمريكي"],
        ["اسم الحساب", "مدين", "دائن"],
        ["عميل دولاري", 200, 0],
    ]})
    statement = parse_statement(payload, label="sections.xlsx")
    assert {(item["name"], item["currency"]) for item in statement.records} == {
        ("عميل سعودي", "SAR"), ("عميل دولاري", "USD")
    }


def test_unsupported_currency_in_later_section_does_not_inherit_previous_currency():
    payload = make_xlsx({"كشف": [
        ["العملة: ريال سعودي"],
        ["اسم الحساب", "مدين", "دائن"],
        ["عميل سعودي", 100, 0],
        ["العملة: JPY"],
        ["اسم الحساب", "مدين", "دائن"],
        ["عميل ياباني", 200, 0],
    ]})
    statement = parse_statement(payload, label="unsupported-section.xlsx")
    assert [item["name"] for item in statement.records] == ["عميل سعودي"]
    assert any(item["code"] == "unsupported_currency" for item in statement.warnings)


def test_report_preserves_amounts_above_excel_precision_as_exact_text():
    large_amount = Decimal("1234567890123456.78")
    old = [record("حساب كبير", debit=str(large_amount))]
    new = {"عدن": [record("حساب كبير", debit=str(large_amount))]}
    result = reconcile_records(old, new)
    report = openpyxl.load_workbook(BytesIO(build_report([], result)), data_only=False)
    cell = report["الخلاصة"]["E2"]
    assert cell.data_type == "s"
    assert cell.value == "1234567890123456.78"
