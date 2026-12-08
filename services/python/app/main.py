"""Minimal, authenticated foundation for the Python processing service."""

from __future__ import annotations

import hmac
import os
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse

SERVICE_NAME = "document-processing"
API_VERSION = "v1"

app = FastAPI(
    title="Tools Document Processing Service",
    version="0.1.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


@app.exception_handler(HTTPException)
async def http_exception_handler(
    _request: Request, exc: HTTPException
) -> JSONResponse:
    """Return a stable, non-leaking error envelope for all HTTP errors."""
    detail: Any = exc.detail
    if not isinstance(detail, dict):
        detail = {"code": "request_error", "message": str(detail)}
    return JSONResponse(status_code=exc.status_code, content={"error": detail})


def require_service_token(
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    """Fail closed when the internal token is missing or does not match."""
    expected = os.environ.get("PYTHON_SERVICE_TOKEN", "").strip()
    if not expected:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "service_not_configured",
                "message": "The internal service credential is not configured.",
            },
        )

    scheme, separator, supplied = (authorization or "").partition(" ")
    if (
        not separator
        or scheme.lower() != "bearer"
        or not supplied
        or not hmac.compare_digest(supplied, expected)
    ):
        raise HTTPException(
            status_code=401,
            detail={"code": "unauthorized", "message": "A valid service credential is required."},
            headers={"WWW-Authenticate": "Bearer"},
        )


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    """Liveness check; intentionally returns no configuration or secret state."""
    return {"status": "ok", "service": SERVICE_NAME, "api_version": API_VERSION}


@app.get("/v1/capabilities", dependencies=[Depends(require_service_token)])
async def capabilities() -> dict[str, Any]:
    """Versioned feature discovery endpoint used by the authenticated Worker adapter."""
    return {
        "service": SERVICE_NAME,
        "api_version": API_VERSION,
        "status": "scaffold",
        "operations": [],
    }
