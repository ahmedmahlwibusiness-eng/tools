import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("reconciliation Excel export is a single side-by-side worksheet", async () => {
  const ui = await readFile(new URL("../assets/tools-recon.js", import.meta.url), "utf8");
  const start = ui.indexOf("function exportAIReport(){");
  const end = ui.indexOf("\n  function showRes(){", start);
  assert.ok(start >= 0 && end > start, "export function should exist");
  const body = ui.slice(start, end);

  assert.equal((body.match(/XL\.save\(/g) || []).length, 1);
  assert.match(body, /XL\.save\(\[\{\s*name:'المطابقة الموحدة'/);
  assert.match(body, /تاريخ الكشف الأول/);
  assert.match(body, /تاريخ الكشف الثاني/);
  assert.match(body, /مدين الأول/);
  assert.match(body, /دائن الأول/);
  assert.match(body, /مدين الثاني/);
  assert.match(body, /دائن الثاني/);
  assert.match(body, /الفارق/);
  assert.match(body, /الملاحظة \/ سبب المطابقة/);
  assert.match(body, /غير مقابل/);
  assert.match(body, /ملاحظات القراءة والتحليل/);
  assert.doesNotMatch(body, /name:'ملخص المطابقة'|name:'المطابقات المعتمدة'|name:'حركات الطرف الأول'/);
});
