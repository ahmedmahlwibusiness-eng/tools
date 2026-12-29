"""Authenticated internal API for document-processing tools."""
from __future__ import annotations

import hmac
import json
import os
import re
from typing import Annotated, Any
from urllib.parse import quote

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool

from app.pdf_to_excel import MAX_PDF_BYTES, create_workbook, extract_pdf

SERVICE_NAME = "document-processing"
API_VERSION = "v1"
MAX_EXPORT_BYTES = 12 * 1024 * 1024
MAX_MATCHING_REQUEST_BYTES = 52 * 1024 * 1024

app = FastAPI(
    title="Tools Python Processing Service",
    version="0.3.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


@app.exception_handler(HTTPException)
async def http_exception_handler(
    _request: Request, exc: HTTPException
) -> JSONResponse:
    """Return a stable, non-leaking error envelope for HTTP errors."""
    detail: Any = exc.detail
    if not isinstance(detail, dict):
        detail = {"code": "request_error", "message": str(detail)}
    return JSONResponse(status_code=exc.status_code, content={"error": detail})


class RequestBodyLimitMiddleware:
    """Count actual ASGI request bytes, including chunked bodies without Content-Length."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope.get("method") != "POST":
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        if path == "/v1/pdf-to-excel/preview":
            limit = MAX_PDF_BYTES + 1024 * 1024
        elif path == "/v1/pdf-to-excel/export":
            limit = MAX_EXPORT_BYTES
        elif path in {"/v1/matching/preview", "/v1/matching/jobs"}:
            limit = MAX_MATCHING_REQUEST_BYTES
        elif path.startswith("/v1/matching/jobs/"):
            limit = 1024 * 1024
        else:
            await self.app(scope, receive, send)
            return

        content_length = ""
        for key, value in scope.get("headers", []):
            if key.lower() == b"content-length":
                content_length = value.decode("ascii", errors="ignore")
                break
        if content_length and not content_length.isdigit():
            await send({
                "type": "http.response.start",
                "status": 400,
                "headers": [
                    (b"content-type", b"application/json; charset=utf-8"),
                    (b"cache-control", b"no-store"),
                ],
            })
            await send({
                "type": "http.response.body",
                "body": '{"error":{"code":"invalid_content_length","message":"حجم الطلب غير صالح."}}'.encode(),
            })
            return
        if content_length and int(content_length) > limit:
            await send({
                "type": "http.response.start",
                "status": 413,
                "headers": [
                    (b"content-type", b"application/json; charset=utf-8"),
                    (b"cache-control", b"no-store"),
                ],
            })
            await send({
                "type": "http.response.body",
                "body": '{"error":{"code":"request_too_large","message":"حجم الطلب يتجاوز الحد المسموح."}}'.encode(),
            })
            return

        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            if message["type"] != "http.request":
                continue
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > limit:
                await send({
                    "type": "http.response.start",
                    "status": 413,
                    "headers": [
                        (b"content-type", b"application/json; charset=utf-8"),
                        (b"cache-control", b"no-store"),
                    ],
                })
                await send({
                    "type": "http.response.body",
                    "body": '{"error":{"code":"request_too_large","message":"حجم الطلب يتجاوز الحد المسموح."}}'.encode(),
                })
                return
            body.extend(chunk)
            if not message.get("more_body", False):
                break

        request_body = bytes(body)
        del body
        replayed = False

        async def replay_receive():
            nonlocal replayed
            if replayed:
                return {"type": "http.disconnect"}
            replayed = True
            return {"type": "http.request", "body": request_body, "more_body": False}

        await self.app(scope, replay_receive, send)

app.add_middleware(RequestBodyLimitMiddleware)


@app.middleware("http")
async def authenticate_before_body_parse(request: Request, call_next):
    """Reject unauthenticated /v1 requests before FastAPI parses multipart uploads."""
    if request.url.path.startswith("/v1/"):
        expected = os.environ.get("PYTHON_SERVICE_TOKEN", "").strip()
        if not expected:
            return JSONResponse(
                status_code=503,
                content={"error": {
                    "code": "service_not_configured",
                    "message": "The internal service credential is not configured.",
                }},
                headers={"Cache-Control": "no-store"},
            )
        scheme, separator, supplied = (
            request.headers.get("Authorization", "") or ""
        ).partition(" ")
        if (
            not separator
            or scheme.lower() != "bearer"
            or not supplied
            or not hmac.compare_digest(supplied, expected)
        ):
            return JSONResponse(
                status_code=401,
                content={"error": {
                    "code": "unauthorized",
                    "message": "A valid service credential is required.",
                }},
                headers={
                    "WWW-Authenticate": "Bearer",
                    "Cache-Control": "no-store",
                },
            )
    return await call_next(request)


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
    """Public liveness check; intentionally reveals no configuration."""
    return {"status": "ok", "service": SERVICE_NAME, "api_version": API_VERSION}


@app.get("/v1/capabilities", dependencies=[Depends(require_service_token)])
async def capabilities() -> dict[str, Any]:
    """Describe the available internal operations."""
    return {
        "service": SERVICE_NAME,
        "api_version": API_VERSION,
        "status": "ready",
        "operations": [
            {
                "id": "pdf-to-excel.preview",
                "version": "1",
                "description": "Extract PDF tables and OCR scanned pages.",
            },
            {
                "id": "pdf-to-excel.export",
                "version": "1",
                "description": "Create a reviewed XLSX workbook.",
            },
            {
                "id": "matching.preview",
                "version": "1",
                "description": "Preview source spreadsheets and resolve column mappings.",
            },
            {
                "id": "matching.jobs",
                "version": "1",
                "description": "Run user-scoped accounting reconciliation jobs and export reports.",
            },
        ],
    }


@app.post("/v1/pdf-to-excel/preview", dependencies=[Depends(require_service_token)])
async def pdf_to_excel_preview(
    file: UploadFile = File(...),  # noqa: B008
    mode: str = Form("one"),  # noqa: B008
    clean: bool = Form(True),  # noqa: B008
    mark: str = Form("none"),  # noqa: B008
    ocr_enabled: bool = Form(True),  # noqa: B008
    ocr_all: bool = Form(False),  # noqa: B008
    ocr_language: str = Form("ara+eng"),  # noqa: B008
    direction: str = Form("auto"),  # noqa: B008
    header_mode: str = Form("once"),  # noqa: B008
    number_format: str = Form("auto"),  # noqa: B008
    date_order: str = Form("auto"),  # noqa: B008
    extraction_engine: str = Form("camelot"),  # noqa: B008
    camelot_flavor: str = Form("auto"),  # noqa: B008
    include_currency: bool = Form(True),  # noqa: B008
) -> dict[str, Any]:
    """Read a PDF and return editable raw cells for the browser."""
    if file.content_type not in {"application/pdf", "application/octet-stream"}:
        await file.close()
        raise HTTPException(
            status_code=415,
            detail={"code": "unsupported_media_type", "message": "يجب اختيار ملف PDF."},
        )
    try:
        content = await file.read(MAX_PDF_BYTES + 1)
    finally:
        await file.close()
    if len(content) > MAX_PDF_BYTES:
        raise HTTPException(
            status_code=413,
            detail={"code": "file_too_large", "message": "حجم ملف PDF يتجاوز 30 ميغابايت."},
        )
    try:
        return await run_in_threadpool(
            extract_pdf,
            content,
            file.filename or "PDF",
            mode=mode,
            clean=clean,
            mark=mark,
            ocr_enabled=ocr_enabled,
            ocr_all=ocr_all,
            ocr_language=ocr_language,
            direction=direction,
            header_mode=header_mode,
            number_format=number_format,
            date_order=date_order,
            extraction_engine=extraction_engine,
            camelot_flavor=camelot_flavor,
            include_currency=include_currency,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=400, detail={"code": "invalid_pdf", "message": str(exc)}
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "pdf_processing_failed",
                "message": "تعذّرت معالجة ملف PDF. راجع الملف وحاول مجدداً.",
            },
        ) from exc


@app.post("/v1/pdf-to-excel/export", dependencies=[Depends(require_service_token)])
async def pdf_to_excel_export(request: Request) -> Response:
    """Create XLSX from edited preview rows, with a conversion-review sheet."""
    content_length = request.headers.get("content-length", "0") or "0"
    if not content_length.isdigit():
        raise HTTPException(
            status_code=400, detail={"code": "invalid_content_length", "message": "حجم الطلب غير صالح."}
        )
    if int(content_length) > MAX_EXPORT_BYTES:
        raise HTTPException(
            status_code=413,
            detail={"code": "export_too_large", "message": "حجم بيانات التصدير كبير جداً."},
        )
    raw_body = await request.body()
    if len(raw_body) > MAX_EXPORT_BYTES:
        raise HTTPException(
            status_code=413,
            detail={"code": "export_too_large", "message": "حجم بيانات التصدير كبير جداً."},
        )
    try:
        payload = json.loads(raw_body)
    except (ValueError, UnicodeDecodeError) as exc:
        raise HTTPException(
            status_code=400, detail={"code": "invalid_json", "message": "بيانات التصدير غير صالحة."}
        ) from exc
    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=400, detail={"code": "invalid_payload", "message": "صيغة التصدير غير صالحة."}
        )
    try:
        binary = await run_in_threadpool(create_workbook, payload)
    except ValueError as exc:
        raise HTTPException(
            status_code=400, detail={"code": "invalid_workbook", "message": str(exc)}
        ) from exc

    base_name = re.sub(r'[\\/:*?"<>|]+', " ", str(payload.get("file_name") or "export"))
    base_name = base_name.strip().strip(".")[:100] or "export"
    filename = f"{base_name}.xlsx"
    disposition = f"attachment; filename=\"export.xlsx\"; filename*=UTF-8''{quote(filename)}"
    return Response(
        content=binary,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": disposition,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )

from app.matching_api import router as matching_router

app.include_router(matching_router, dependencies=[Depends(require_service_token)])
