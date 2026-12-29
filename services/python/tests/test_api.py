from __future__ import annotations

import io

from fastapi.testclient import TestClient
from openpyxl import load_workbook
from reportlab.pdfgen import canvas

from app.main import RequestBodyLimitMiddleware, app
from app.pdf_to_excel import _merge_page_rows, create_workbook, parse_cell

client = TestClient(app)
TOKEN = "expected-secret-value"


def auth_headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {TOKEN}"}


def simple_pdf() -> bytes:
    stream = io.BytesIO()
    pdf = canvas.Canvas(stream)
    pdf.drawString(50, 750, "Invoice Number       Date       Amount")
    pdf.drawString(50, 720, "10025       2024-04-03       1250.50")
    pdf.save()
    return stream.getvalue()


def test_healthz_is_public_and_does_not_expose_configuration(monkeypatch):
    monkeypatch.delenv("PYTHON_SERVICE_TOKEN", raising=False)
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "document-processing",
        "api_version": "v1",
    }
    assert "token" not in response.text.lower()


def test_capabilities_fails_closed_without_internal_token(monkeypatch):
    monkeypatch.delenv("PYTHON_SERVICE_TOKEN", raising=False)
    response = client.get("/v1/capabilities")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "service_not_configured"


def test_capabilities_reports_pdf_operations_after_authentication(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    response = client.get("/v1/capabilities", headers=auth_headers())
    assert response.status_code == 200
    assert response.json()["status"] == "ready"
    assert {item["id"] for item in response.json()["operations"]} >= {
        "pdf-to-excel.preview",
        "pdf-to-excel.export",
        "matching.preview",
        "matching.jobs",
    }


def test_preview_rejects_missing_or_wrong_service_token(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    files = {"file": ("sample.pdf", simple_pdf(), "application/pdf")}
    missing = client.post("/v1/pdf-to-excel/preview", files=files)
    wrong = client.post(
        "/v1/pdf-to-excel/preview",
        files={"file": ("sample.pdf", simple_pdf(), "application/pdf")},
        headers={"Authorization": "Bearer incorrect"},
    )
    assert missing.status_code == 401
    assert wrong.status_code == 401


def test_preview_rejects_non_pdf_content(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    response = client.post(
        "/v1/pdf-to-excel/preview",
        headers=auth_headers(),
        files={"file": ("not.pdf", b"not a pdf", "application/pdf")},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_pdf"


def test_preview_extracts_text_pdf_in_memory(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    response = client.post(
        "/v1/pdf-to-excel/preview",
        headers=auth_headers(),
        files={"file": ("sample.pdf", simple_pdf(), "application/pdf")},
        data={"ocr_enabled": "false", "mode": "one"},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["page_count"] == 1
    assert payload["sheets"]
    assert any("10025" in cell for row in payload["sheets"][0]["rows"] for cell in row)


def test_preview_can_return_one_sheet_per_page(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    response = client.post(
        "/v1/pdf-to-excel/preview",
        headers=auth_headers(),
        files={"file": ("sample.pdf", simple_pdf(), "application/pdf")},
        data={"ocr_enabled": "false", "mode": "page"},
    )
    assert response.status_code == 200
    assert response.json()["sheets"][0]["name"] == "صفحة 1"


def test_number_parser_handles_arabic_and_persian_digits():
    assert parse_cell("١٬٢٣٤٫٥٠ ريال سعودي")["value"] == 1234.5
    assert parse_cell("۱۲۳۴٫۵۶")["value"] == 1234.56


def test_number_parser_preserves_ambiguous_separators_and_identifiers():
    for value in ("1,234", "1.234", "001234", "123456789012", "1234567890123456"):
        parsed = parse_cell(value)
        assert parsed["kind"] == "text"
        assert parsed["review"]


def test_explicit_number_conventions_are_respected():
    assert parse_cell("1,234.56", "dot")["value"] == 1234.56
    assert parse_cell("1.234,56", "comma")["value"] == 1234.56
    assert parse_cell("1,234", "dot")["value"] == 1234
    assert parse_cell("1,25", "comma")["value"] == 1.25
    assert parse_cell("1.234,56", "dot")["kind"] == "text"


def test_accounting_negatives_and_percentages():
    assert parse_cell("(1,234.50 SAR)", "dot")["value"] == -1234.5
    assert parse_cell("-SAR 1,250.00", "dot")["value"] == -1250
    assert parse_cell("12.5%", "dot")["value"] == 0.125
    assert parse_cell("١٢٫٥٪")["value"] == 0.125


def test_ambiguous_dates_remain_text_and_explicit_order_resolves_them():
    assert parse_cell("03/04/2024")["kind"] == "text"
    assert parse_cell("03/04/2024")["review"]
    assert parse_cell("03/04/2024", date_order="dmy")["value"].isoformat() == "2024-04-03"
    assert parse_cell("03/04/2024", date_order="mdy")["value"].isoformat() == "2024-03-04"
    assert parse_cell("13/04/2024")["value"].isoformat() == "2024-04-13"
    assert parse_cell("03/04/24")["kind"] == "text"


def test_invalid_dates_remain_text():
    assert parse_cell("31/04/2024", date_order="dmy")["kind"] == "text"
    assert parse_cell("2024-02-29")["kind"] == "date"
    assert parse_cell("2023-02-29")["kind"] == "text"


def test_arabic_month_names_are_supported():
    assert parse_cell("1 يناير 2024")["value"].isoformat() == "2024-01-01"


def test_workbook_keeps_ambiguous_values_and_formula_strings_as_text():
    binary = create_workbook(
        {
            "file_name": "sample",
            "sheets": [
                {
                    "name": "كشف",
                    "header": 0,
                    "rows": [
                        ["المبلغ", "رقم الحساب", "الوصف"],
                        ["1,234", "001234", '=HYPERLINK("https://example.invalid","Open")'],
                    ],
                    "flags": {"1": "راجع الرصيد"},
                }
            ],
            "number_format": "auto",
            "date_order": "auto",
            "convert_numbers": True,
        }
    )
    workbook = load_workbook(io.BytesIO(binary), data_only=False)
    sheet = workbook["كشف"]
    assert sheet["A2"].value == "1,234"
    assert sheet["A2"].data_type == "s"
    assert sheet["B2"].value == "001234"
    assert sheet["B2"].data_type == "s"
    assert sheet["C2"].value.startswith("=HYPERLINK")
    assert sheet["C2"].data_type == "s"
    assert "مراجعة التحويل" in workbook.sheetnames
    review = workbook["مراجعة التحويل"]
    assert any("فاصل" in str(review.cell(row, 5).value) for row in range(2, review.max_row + 1))
    workbook.close()


def test_workbook_writes_unambiguous_numbers_and_dates_as_values():
    binary = create_workbook(
        {
            "sheets": [
                {
                    "name": "Data",
                    "header": 0,
                    "rows": [
                        ["Description", "Amount", "Date"],
                        ["Paid", "1,234.56", "2024-04-03"],
                    ],
                }
            ],
            "number_format": "dot",
            "date_order": "auto",
        }
    )
    workbook = load_workbook(io.BytesIO(binary), data_only=False)
    sheet = workbook["Data"]
    assert sheet["B2"].value == 1234.56
    assert sheet["C2"].value.year == 2024
    workbook.close()


def test_no_legacy_reconcile_route_or_open_documentation(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    assert client.post("/v1/reconcile/balances", headers=auth_headers()).status_code == 404
    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404


def test_rtl_merge_reverses_visual_columns_and_keeps_page_number_first():
    result = _merge_page_rows(
        [{"page": 2, "rows": [["الحساب", "البيان", "المبلغ"]]}],
        clean=True,
        mark="first",
        header_mode="keep",
        rtl=True,
    )
    assert result == [["2", "المبلغ", "البيان", "الحساب"]]


def test_v1_middleware_rejects_upload_before_route_body_parsing(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    response = client.post(
        "/v1/pdf-to-excel/preview",
        files={"file": ("sample.pdf", simple_pdf(), "application/pdf")},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


def test_export_api_returns_an_xlsx_download(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    response = client.post(
        "/v1/pdf-to-excel/export",
        headers=auth_headers(),
        json={
            "file_name": "كشف تجريبي",
            "sheets": [
                {
                    "name": "بيانات",
                    "header": 0,
                    "rows": [["الوصف", "المبلغ"], ["دفعة", "1250.50"]],
                }
            ],
            "number_format": "dot",
            "date_order": "auto",
        },
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    workbook = load_workbook(io.BytesIO(response.content), data_only=False)
    assert workbook["بيانات"]["B2"].value == 1250.5
    workbook.close()


def test_preview_runs_english_ocr_when_all_pages_option_is_enabled(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    response = client.post(
        "/v1/pdf-to-excel/preview",
        headers=auth_headers(),
        files={"file": ("sample.pdf", simple_pdf(), "application/pdf")},
        data={
            "ocr_enabled": "true",
            "ocr_all": "true",
            "ocr_language": "eng",
            "mode": "one",
        },
    )
    assert response.status_code == 200
    assert response.json()["scanned_pages"] == 0
    assert response.json()["ocr_attempted_pages"] == 1


def test_request_body_limit_rejects_oversized_content_length(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    response = client.post(
        "/v1/pdf-to-excel/export",
        headers={**auth_headers(), "Content-Length": str(13 * 1024 * 1024)},
        content=b"{}",
    )
    assert response.status_code == 413


def test_body_limit_rejects_chunked_request_without_content_length():
    body = b"x" * (12 * 1024 * 1024 + 1)
    messages = [
        {"type": "http.request", "body": body[:6 * 1024 * 1024], "more_body": True},
        {"type": "http.request", "body": body[6 * 1024 * 1024:], "more_body": False},
    ]
    sent = []
    called = False

    async def receive():
        return messages.pop(0)

    async def send(message):
        sent.append(message)

    async def downstream(scope, receive, send):
        nonlocal called
        called = True

    middleware = RequestBodyLimitMiddleware(downstream)
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/v1/pdf-to-excel/export",
        "headers": [],
    }

    import asyncio
    asyncio.run(middleware(scope, receive, send))

    assert not called
    assert sent[0]["status"] == 413
    assert b"request_too_large" in sent[1]["body"]


def tabular_pdf(ruled: bool) -> bytes:
    stream = io.BytesIO()
    pdf = canvas.Canvas(stream, pagesize=(595, 842))
    rows = [
        ["Account", "Description", "Currency", "Debit", "Credit"],
        ["100100", "Raw materials", "USD", "1,250.00", ""],
        ["100200", "Local transport", "YER", "", "175,000.00"],
        ["100300", "Supplier payment", "USD", "", "875.50"],
        ["100400", "Consulting", "YER", "25,000.00", ""],
    ]
    xs = [35, 145, 300, 390, 475, 560]
    top = 760
    height = 28
    for row_index, row in enumerate(rows):
        y = top - row_index * height
        for column_index, value in enumerate(row):
            pdf.drawString(xs[column_index] + 4, y, value)
    if ruled:
        pdf.setLineWidth(1.0)
        grid_top = top + 15
        grid_bottom = grid_top - len(rows) * height
        for row_index in range(len(rows) + 1):
            y_line = grid_top - row_index * height
            pdf.line(xs[0], y_line, xs[-1], y_line)
        for x in xs:
            pdf.line(x, grid_bottom, x, grid_top)
    pdf.save()
    return stream.getvalue()


def currency_heading_pdf() -> bytes:
    stream = io.BytesIO()
    pdf = canvas.Canvas(stream, pagesize=(595, 842))
    pages = [
        ("Currency: SR", ["100100", "Saudi purchase", "1,250.00", ""]),
        (None, ["100200", "Saudi transfer", "", "875.50"]),
        ("Currency: USD", ["200100", "Dollar purchase", "250.00", ""]),
    ]
    xs = [35, 115, 285, 430, 560]
    headings = ["Account", "Description", "Debit", "Credit"]
    for heading, row in pages:
        if heading:
            pdf.drawString(35, 805, heading)
        table_rows = [headings, row]
        top = 755
        row_height = 30
        for row_index, values in enumerate(table_rows):
            y = top - row_index * row_height
            for col_index, value in enumerate(values):
                pdf.drawString(xs[col_index] + 4, y, value)
        grid_top = top + 15
        grid_bottom = grid_top - len(table_rows) * row_height
        pdf.setLineWidth(0.8)
        for row_index in range(len(table_rows) + 1):
            y_line = grid_top - row_index * row_height
            pdf.line(xs[0], y_line, xs[-1], y_line)
        for x in xs:
            pdf.line(x, grid_bottom, x, grid_top)
        pdf.showPage()
    pdf.save()
    return stream.getvalue()


def test_currency_above_table_is_added_to_each_row_and_inherited_across_pages():
    from app.pdf_to_excel import extract_pdf

    result = extract_pdf(
        currency_heading_pdf(),
        "currencies.pdf",
        mode="one",
        clean=False,
        header_mode="once",
        extraction_engine="camelot",
        camelot_flavor="lattice",
        ocr_enabled=False,
        direction="ltr",
        include_currency=True,
    )

    assert [page["currency"] for page in result["pages"]] == ["SR", "SR", "USD"]
    assert [page["currency_status"] for page in result["pages"]] == [
        "detected", "inherited", "detected"
    ]
    rows = result["sheets"][0]["rows"]
    assert rows[0][-1] == "العملة"
    row_100100 = next(row for row in rows if "100100" in row)
    row_100200 = next(row for row in rows if "100200" in row)
    row_200100 = next(row for row in rows if "200100" in row)
    assert row_100100[-1] == "SR"
    assert row_100200[-1] == "SR"
    assert row_200100[-1] == "USD"


def test_currency_detection_does_not_guess_when_page_heading_has_two_currencies():
    from app.pdf_to_excel import _currency_codes_in_text

    assert _currency_codes_in_text("Currency SR and USD") == ["SR", "USD"]
    assert _currency_codes_in_text("الريال اليمني YER") == ["YER"]
    assert _currency_codes_in_text("ريال سعودي") == ["SR"]


def test_camelot_lattice_extracts_ruled_accounting_table():
    from app.pdf_to_excel import extract_pdf

    result = extract_pdf(
        tabular_pdf(ruled=True),
        "ruled.pdf",
        extraction_engine="camelot",
        camelot_flavor="lattice",
        ocr_enabled=False,
        direction="ltr",
    )
    rows = result["sheets"][0]["rows"]
    assert result["engine"] == "camelot"
    assert "camelot" in result["extraction_engines"], (
        f"notes={result['notes']}; pages={result['pages']}"
    )
    assert any("100100" in cell for row in rows for cell in row)
    assert any("1,250.00" in cell for row in rows for cell in row)


def test_camelot_network_extracts_borderless_accounting_table():
    from app.pdf_to_excel import extract_pdf

    result = extract_pdf(
        tabular_pdf(ruled=False),
        "borderless.pdf",
        extraction_engine="camelot",
        camelot_flavor="network",
        ocr_enabled=False,
        direction="ltr",
    )
    rows = result["sheets"][0]["rows"]
    assert result["engine"] == "camelot"
    assert any("100200" in cell for row in rows for cell in row)
    assert any("175,000.00" in cell for row in rows for cell in row)


def test_camelot_stream_extracts_borderless_accounting_table():
    from app.pdf_to_excel import extract_pdf

    result = extract_pdf(
        tabular_pdf(ruled=False),
        "stream.pdf",
        extraction_engine="camelot",
        camelot_flavor="stream",
        ocr_enabled=False,
        direction="ltr",
    )
    rows = result["sheets"][0]["rows"]
    assert "camelot" in result["extraction_engines"]
    assert any("100100" in cell for row in rows for cell in row)
    assert any("1,250.00" in cell for row in rows for cell in row)


def test_camelot_hybrid_extracts_ruled_accounting_table():
    from app.pdf_to_excel import extract_pdf

    result = extract_pdf(
        tabular_pdf(ruled=True),
        "hybrid.pdf",
        extraction_engine="camelot",
        camelot_flavor="hybrid",
        ocr_enabled=False,
        direction="ltr",
    )
    rows = result["sheets"][0]["rows"]
    assert "camelot" in result["extraction_engines"]
    assert any("100200" in cell for row in rows for cell in row)
    assert any("175,000.00" in cell for row in rows for cell in row)


def test_camelot_auto_flavor_is_accepted_for_mixed_documents():
    from app.pdf_to_excel import extract_pdf

    result = extract_pdf(
        tabular_pdf(ruled=True),
        "auto.pdf",
        extraction_engine="camelot",
        camelot_flavor="auto",
        ocr_enabled=False,
        direction="ltr",
    )
    assert result["page_count"] == 1
    assert result["tables"] >= 1
    assert result["pages"][0]["extractor"] in {"camelot", "pdfplumber"}


def test_camelot_flavor_validation_rejects_unknown_values():
    from app.pdf_to_excel import extract_pdf

    try:
        extract_pdf(
            tabular_pdf(ruled=True),
            "bad.pdf",
            extraction_engine="camelot",
            camelot_flavor="imaginary",
            ocr_enabled=False,
        )
    except ValueError as error:
        assert "Camelot" in str(error)
    else:
        raise AssertionError("Unknown Camelot flavor should be rejected")


def test_page_markers_and_header_options_are_independent():
    from app.pdf_to_excel import _merge_page_rows

    pages = [
        {"page": 1, "rows": [["Date", "Description", "Amount"], ["", "Opening", "10"]]},
        {"page": 2, "rows": [["Page 2", ""], ["Date", "Description", "Amount"], ["", "Payment", "5"]]},
    ]
    keep_headers = _merge_page_rows(pages, clean=True, mark="first", header_mode="keep", rtl=False)
    assert keep_headers[0][0] == "1"
    assert any(row == ["Date", "Description", "Amount"] for row in keep_headers)
    once_headers = _merge_page_rows(pages, clean=False, mark="none", header_mode="once", rtl=False)
    assert sum(row == ["Date", "Description", "Amount"] for row in once_headers) == 1
