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

test("Python source and contracts are excluded from the static Worker asset bundle", () => {
  assert.match(assetsIgnore, /^services\/$/m);
  assert.match(assetsIgnore, /^contracts\/$/m);
});

test("Python capability endpoint is admin-only and routes through the internal adapter", () => {
  assert.match(mainWorker, /getPythonCapabilities/);
  assert.match(mainWorker, /\/api\/admin\/python\/capabilities/);
  assert.match(mainWorker, /isAdmin\(auth\.email, env(?:, auth)?\)/);
  assert.match(pythonClient, /CAPABILITIES_PATH = "\/v1\/capabilities"/);
});

test("Python client never takes its destination from request parameters", () => {
  assert.match(pythonClient, /env\.PYTHON_SERVICE_URL/);
  assert.doesNotMatch(pythonClient, /request\.url|url\.searchParams/);
});

test("PDF processing endpoints require the internal service credential", () => {
  assert.match(pythonService, /@app\.post\("\/v1\/pdf-to-excel\/preview", dependencies=\[Depends\(require_service_token\)\]\)/);
  assert.match(pythonService, /@app\.post\("\/v1\/pdf-to-excel\/export", dependencies=\[Depends\(require_service_token\)\]\)/);
  assert.match(pythonService, /"pdf-to-excel\.preview"/);
  assert.match(pythonService, /"pdf-to-excel\.export"/);
  assert.doesNotMatch(pythonService, /\/v1\/reconcile\/balances/);
});

test("Worker PDF proxy checks tool access, rate limits, and uses a fixed Python destination", () => {
  assert.match(mainWorker, /\/api\/python\/pdf\/preview/);
  assert.match(mainWorker, /\/api\/python\/pdf\/export/);
  assert.match(mainWorker, /isToolAllowed\(auth\.email, "pdf", access, env, auth, internalAccess\)/);
  assert.match(mainWorker, /PDF_RATE_LIMIT/);
  assert.match(mainWorker, /proxyPythonPdf\(env, request, pdfOperation\)/);
  assert.match(pythonClient, /PDF_PREVIEW_PATH = "\/v1\/pdf-to-excel\/preview"/);
  assert.match(pythonClient, /PDF_EXPORT_PATH = "\/v1\/pdf-to-excel\/export"/);
});
