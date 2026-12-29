import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getPythonCapabilities } from "../worker/services/python-client.js";

const capabilities = {
  service: "document-processing",
  api_version: "v1",
  status: "scaffold",
  operations: [],
};

test("Python client fails closed until URL and token are configured", async () => {
  await assert.rejects(
    getPythonCapabilities({}, async () => {
      throw new Error("fetch must not be called");
    }),
    /غير مهيأة/,
  );
});

test("Python client rejects non-HTTPS or path-bearing service URLs", async () => {
  for (const PYTHON_SERVICE_URL of [
    "http://python.example.com",
    "https://user:pass@python.example.com",
    "https://python.example.com/internal/path",
    "https://python.example.com/?override=1",
  ]) {
    await assert.rejects(
      getPythonCapabilities(
        { PYTHON_SERVICE_URL, PYTHON_SERVICE_TOKEN: "token" },
        async () => new Response(JSON.stringify(capabilities)),
      ),
      /HTTPS/,
    );
  }
});

test("Python client uses only its fixed endpoint and sends its internal token", async () => {
  let captured;
  const result = await getPythonCapabilities(
    {
      PYTHON_SERVICE_URL: "https://python.example.com/",
      PYTHON_SERVICE_TOKEN: "internal-token",
    },
    async (url, options) => {
      captured = { url, options };
      return new Response(JSON.stringify(capabilities), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  );

  assert.deepEqual(result, capabilities);
  assert.equal(captured.url, "https://python.example.com/v1/capabilities");
  assert.equal(captured.options.method, "GET");
  assert.equal(captured.options.headers.Authorization, "Bearer internal-token");
  assert.equal(captured.options.redirect, "error");
});

test("Python client rejects incompatible capability documents", async () => {
  await assert.rejects(
    getPythonCapabilities(
      {
        PYTHON_SERVICE_URL: "https://python.example.com",
        PYTHON_SERVICE_TOKEN: "internal-token",
      },
      async () => new Response(JSON.stringify({ service: "other", operations: [] })),
    ),
    /لا تطابق العقد/,
  );
});

test("Python client does not forward upstream response details", async () => {
  await assert.rejects(
    getPythonCapabilities(
      {
        PYTHON_SERVICE_URL: "https://python.example.com",
        PYTHON_SERVICE_TOKEN: "internal-token",
      },
      async () => new Response(JSON.stringify({ detail: "private upstream information" }), { status: 500 }),
    ),
    (error) => {
      assert.equal(error.status, 502);
      assert.doesNotMatch(error.message, /private upstream information/);
      return true;
    },
  );
});

test("Worker enables fetch_redirect_error for its pre-2026-12-22 compatibility date", () => {
  const config = readFileSync(new URL("../worker/wrangler.toml", import.meta.url), "utf8");
  assert.match(config, /^compatibility_date = "2026-12-04"$/m);
  assert.match(config, /^compatibility_flags = \["fetch_redirect_error"\]$/m);
});
