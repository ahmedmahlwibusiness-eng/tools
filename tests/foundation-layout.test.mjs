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
  assert.match(mainWorker, /isAdmin\(auth\.email, env\)/);
  assert.match(pythonClient, /CAPABILITIES_PATH = "\/v1\/capabilities"/);
});

test("Python client never takes its destination from request parameters", () => {
  assert.match(pythonClient, /env\.PYTHON_SERVICE_URL/);
  assert.doesNotMatch(pythonClient, /request\.url|url\.searchParams/);
});

test("the foundation contains no file-processing endpoint or active operation", () => {
  assert.doesNotMatch(pythonService, /reconcile|UploadFile|multipart|openpyxl/i);
  assert.match(pythonService, /"operations": \[\]/);
});
