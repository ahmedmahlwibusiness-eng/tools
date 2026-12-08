import test from "node:test";
import assert from "node:assert/strict";
import { getPythonCapabilities, proxyPythonPdf } from "../worker/services/python-client.js";

const capabilities = {
  service: "document-processing",
  api_version: "v1",
  status: "ready",
  operations: [
    { id: "pdf-to-excel.preview", version: "1" },
    { id: "pdf-to-excel.export", version: "1" },
  ],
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


test("PDF proxy sends only the fixed preview path and internal authorization", async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("multipart-body"));
      controller.close();
    },
  });
  let captured;
  const response = await proxyPythonPdf(
    {
      PYTHON_SERVICE_URL: "https://python.example.com/",
      PYTHON_SERVICE_TOKEN: "internal-token",
    },
    new Request("https://worker.example/api/python/pdf/preview", {
      method: "POST",
      headers: { "Content-Type": "multipart/form-data; boundary=sample" },
      body,
      duplex: "half",
    }),
    "preview",
    async (url, options) => {
      captured = { url, options };
      return new Response('{"ok":true}', {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  );

  assert.equal(response.status, 200);
  assert.equal(captured.url, "https://python.example.com/v1/pdf-to-excel/preview");
  assert.equal(captured.options.headers.Authorization, "Bearer internal-token");
  assert.equal(captured.options.headers["Content-Type"], "multipart/form-data; boundary=sample");
  assert.equal(captured.options.redirect, "error");
});

test("PDF proxy does not accept arbitrary service destinations or operation paths", async () => {
  await assert.rejects(
    proxyPythonPdf(
      {
        PYTHON_SERVICE_URL: "https://python.example.com/internal",
        PYTHON_SERVICE_TOKEN: "internal-token",
      },
      new Request("https://worker.example/api/python/pdf/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
      "preview",
      async () => { throw new Error("fetch must not run"); },
    ),
    /HTTPS/,
  );
});
