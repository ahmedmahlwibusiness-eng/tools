from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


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


def test_capabilities_fails_closed_when_service_token_is_missing(monkeypatch):
    monkeypatch.delenv("PYTHON_SERVICE_TOKEN", raising=False)

    response = client.get("/v1/capabilities")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "service_not_configured"


def test_capabilities_rejects_missing_or_wrong_bearer_token(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", "expected-secret-value")

    missing = client.get("/v1/capabilities")
    wrong = client.get(
        "/v1/capabilities",
        headers={"Authorization": "Bearer incorrect-secret"},
    )

    assert missing.status_code == 401
    assert wrong.status_code == 401
    assert missing.json()["error"]["code"] == "unauthorized"


def test_capabilities_accepts_valid_bearer_token_and_reports_empty_scaffold(monkeypatch):
    monkeypatch.setenv("PYTHON_SERVICE_TOKEN", "expected-secret-value")

    response = client.get(
        "/v1/capabilities",
        headers={"Authorization": "Bearer expected-secret-value"},
    )

    assert response.status_code == 200
    assert response.json() == {
        "service": "document-processing",
        "api_version": "v1",
        "status": "scaffold",
        "operations": [],
    }


def test_no_file_processing_endpoint_is_enabled():
    response = client.post("/v1/reconcile/balances")

    assert response.status_code == 404


def test_documentation_routes_are_not_exposed():
    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404
