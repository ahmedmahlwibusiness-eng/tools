import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const assetsIgnore = await readFile(new URL("../.assetsignore", import.meta.url), "utf8");
const mainWorker = await readFile(new URL("../worker/index.js", import.meta.url), "utf8");
const pythonClient = await readFile(
  new URL("../worker/services/python-client.js", import.meta.url),
  "utf8",
);
const pythonService = await readFile(
  new URL("../services/python/app/main.py", import.meta.url),
  "utf8",
);
const pdfProcessor = await readFile(
  new URL("../services/python/app/pdf_to_excel.py", import.meta.url),
  "utf8",
);

test("Python source and contracts are excluded from the static Worker asset bundle", () => {
  assert.match(assetsIgnore, /^services\/$/m);
  assert.match(assetsIgnore, /^contracts\/$/m);
});

test("PDF routes authenticate users and enforce the existing PDF permission", () => {
  assert.match(mainWorker, /\/api\/python\/pdf\/preview/);
  assert.match(mainWorker, /\/api\/python\/pdf\/export/);
  assert.match(mainWorker, /authenticated\(request, env\)/);
  assert.match(mainWorker, /isToolAllowed\(auth\.email, "pdf", access, env\)/);
  assert.match(mainWorker, /PDF_RATE_LIMIT/);
  assert.match(pythonClient, /env\.PYTHON_SERVICE_URL/);
  assert.match(pythonClient, /env\.PYTHON_SERVICE_TOKEN/);
});

test("Python service exposes protected preview and XLSX export operations", () => {
  assert.match(pythonService, /\/v1\/pdf-to-excel\/preview/);
  assert.match(pythonService, /\/v1\/pdf-to-excel\/export/);
  assert.match(pythonService, /require_service_token/);
  assert.match(pdfProcessor, /pytesseract/);
  assert.match(pdfProcessor, /openpyxl/);
});

test("Python client does not accept request-controlled destinations", () => {
  assert.match(pythonClient, /env\.PYTHON_SERVICE_URL/);
  assert.doesNotMatch(pythonClient, /request\.url|url\.searchParams/);
});

test("Python source is not published as Worker assets and API docs remain disabled", () => {
  assert.match(assetsIgnore, /^services\/$/m);
  assert.match(pythonService, /docs_url=None/);
  assert.match(pythonService, /openapi_url=None/);
});
