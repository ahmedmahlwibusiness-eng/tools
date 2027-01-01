import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("admin.js fixes exportInternalAudit CSV BOM and CRLF escapes", async () => {
  const js = await read("../assets/admin.js");
  assert.equal(js.includes("'\\\\ufeff'"), false, "double-escaped \\\\ufeff must not remain");
  assert.equal(js.includes("join('\\\\r\\\\n')"), false, "double-escaped \\\\r\\\\n must not remain");
  assert.ok(js.includes("var csv='\\uFEFF'+"), "real UTF-8 BOM escape expected");
  assert.ok(js.includes("join('\\r\\n')"), "real CRLF join expected");
});

test("admin.js has zero innerHTML, alert, confirm, and prompt calls", async () => {
  const js = await read("../assets/admin.js");
  assert.equal(js.includes(".innerHTML"), false, "innerHTML must not be used");
  assert.equal(/\balert\s*\(/.test(js), false, "alert() must not be used");
  assert.equal(/\bconfirm\s*\(/.test(js), false, "confirm() must not be used");
  assert.equal(/\bprompt\s*\(/.test(js), false, "prompt() must not be used");
  assert.ok(js.includes("function openConfirmDialog("));
  assert.ok(js.includes("function openPromptDialog("));
});

test("admin.html bumps cache versions and admin-modern.css styles dialog modals", async () => {
  const html = await read("../admin.html");
  const css = await read("../assets/admin-modern.css");
  assert.ok(html.includes("assets/admin-modern.css?v=5"));
  assert.ok(html.includes("assets/admin.js?v=81"));
  assert.ok(css.includes(".admin-dialog"));
  assert.ok(css.includes(".admin-dialog.is-danger"));
  assert.ok(css.includes(".admin-btn-danger"));
});
