from __future__ import annotations

import io
import time
from hashlib import sha256

from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook

from app.main import app

TOKEN = "matching-integration-test-token"
client = TestClient(app)
OWNER = sha256(b"matching-test-user").hexdigest()
OTHER_OWNER = sha256(b"another-user").hexdigest()


def workbook_bytes(rows: list[list[object]]) -> bytes:
    output = io.BytesIO()
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "كشف"
    for row in rows:
        sheet.append(row)
    workbook.save(output)
    return output.getvalue()


def two_sides():
    headers = ["رقم الحساب", "اسم الحساب", "المرجع", "التاريخ", "العملة", "المبلغ"]
    first = workbook_bytes([headers, ["1001", "مورد أ", "R-1", "2026-01-01", "ريال سعودي", 100]])
    second = workbook_bytes([headers, ["1001", "مورد أ", "R-1", "2026-01-01", "ريال سعودي", 100]])
    return [
        ("files_a", ("first.xlsx", first, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
        ("files_b", ("second.xlsx", second, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
    ]


def headers():
    return {"Authorization": f"Bearer {TOKEN}", "X-Tools-Principal": OWNER}


def test_matching_preview_requires_service_auth_and_principal(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    files = two_sides()
    response = client.post("/v1/matching/preview", files=files)
    assert response.status_code == 401

    response = client.post("/v1/matching/preview", headers={"Authorization": f"Bearer {TOKEN}"}, files=two_sides())
    assert response.status_code == 401


def test_matching_preview_returns_per_file_sheets_and_column_samples(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    response = client.post(
        "/v1/matching/preview",
        headers=headers(),
        files=two_sides(),
        data={"mapping": "{}"},
    )
    assert response.status_code == 200
    payload = response.json()
    assert len(payload["files"]) == 2
    assert payload["files"][0]["sheets"][0]["file"] == "first.xlsx"
    assert "amount" in payload["files"][0]["sheets"][0]["detected"]
    assert payload["files"][0]["sheets"][0]["columns"][0]["column_key"] == "A"


def test_matching_job_is_user_scoped_and_exports_workbook(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    response = client.post(
        "/v1/matching/jobs",
        headers=headers(),
        files=two_sides(),
        data={
            "direction": "same",
            "tolerance": "0",
            "days": "3",
            "max_group": "4",
            "aliases": "{}",
            "mapping": "{}",
            "confirmed": "[]",
            "transactions": "[]",
        },
    )
    assert response.status_code == 200, response.text
    job_id = response.json()["job_id"]

    denied = client.get(
        f"/v1/matching/jobs/{job_id}/status",
        headers={"Authorization": f"Bearer {TOKEN}", "X-Tools-Principal": OTHER_OWNER},
    )
    assert denied.status_code == 404

    status = None
    for _ in range(100):
        status = client.get(f"/v1/matching/jobs/{job_id}/status", headers=headers())
        assert status.status_code == 200
        if status.json()["status"] != "running":
            break
        time.sleep(0.02)
    assert status is not None
    assert status.json()["status"] == "done", status.text

    result = client.get(f"/v1/matching/jobs/{job_id}/result", headers=headers())
    assert result.status_code == 200
    assert result.json()["record_count"] == 2
    assert result.json()["results"][0]["status"] == "MATCHED"
    assert result.json()["reconciliation"]["SAR"]["approvable"] is True

    report = client.get(f"/v1/matching/jobs/{job_id}/report", headers=headers())
    assert report.status_code == 200
    workbook = load_workbook(io.BytesIO(report.content), data_only=False)
    assert workbook.sheetnames == ["Dashboard", "Summary", "Source Data", "Differences", "Conclusion"]
    source_rows = list(workbook["Source Data"].iter_rows(values_only=True))
    header_rows = [row for row in source_rows if row[10] and "صف العناوين" in str(row[10])]
    assert len(header_rows) >= 2
    assert all("الملف دون عناوين" in str(row[10]) for row in header_rows)
    workbook.close()


def test_matching_upload_rejects_missing_side_and_bad_settings(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", TOKEN)
    files = [two_sides()[0]]
    missing = client.post(
        "/v1/matching/jobs",
        headers=headers(),
        files=files,
        data={"direction": "same"},
    )
    assert missing.status_code == 422

    invalid = client.post(
        "/v1/matching/jobs",
        headers=headers(),
        files=two_sides(),
        data={"direction": "sideways"},
    )
    assert invalid.status_code == 422
    assert invalid.json()["error"]["code"] == "invalid_matching_request"


def test_matching_request_body_limit_includes_multipart_uploads():
    from app.main import RequestBodyLimitMiddleware

    body = b"x" * (52 * 1024 * 1024 + 1)
    messages = [
        {"type": "http.request", "body": body[:30 * 1024 * 1024], "more_body": True},
        {"type": "http.request", "body": body[30 * 1024 * 1024:], "more_body": False},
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

    import asyncio
    middleware = RequestBodyLimitMiddleware(downstream)
    scope = {"type": "http", "method": "POST", "path": "/v1/matching/jobs", "headers": []}
    asyncio.run(middleware(scope, receive, send))
    assert not called
    assert sent[0]["status"] == 413
