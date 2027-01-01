import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const toolsSource = await readFile(new URL("../assets/tools.js", import.meta.url), "utf8");
const workerSource = await readFile(new URL("../assets/pdf-python-worker.js", import.meta.url), "utf8");
const pythonSource = await readFile(new URL("../assets/python/pdf_to_excel.py", import.meta.url), "utf8");
const bridgeSource = await readFile(new URL("../assets/pdf-python.js", import.meta.url), "utf8");
const htmlSource = await readFile(new URL("../pdf-to-excel.html", import.meta.url), "utf8");
const start = toolsSource.indexOf("function pdfTool(node){");
const end = toolsSource.indexOf("\nfunction ocrTool(node)", start);
assert.ok(start >= 0 && end > start, "PDF tool code must exist");
const pdfTool = toolsSource.slice(start, end);

test("every displayed PDF option is connected to an active conversion path", () => {
  const actual = [...pdfTool.matchAll(/data-o="([^"]+)"/g)].map((match) => match[1]);
  const expected = [
    "mode", "dir", "mark", "clean", "hdr", "num",
    "currency", "ocr", "camelot", "ai", "aiReview", "smartEngine",
  ];
  assert.deepEqual([...new Set(actual)].sort(), [...expected].sort());

  const wiring = {
    mode: "mode:T.opt('mode')",
    dir: "dir:T.opt('dir')",
    mark: "mark:T.opt('mark')",
    clean: "clean:T.opt('clean')",
    hdr: "hdr:T.opt('hdr')",
    num: "num:T.opt('num')",
    currency: "assignPageCurrencies(\n        pageOnly.pages,T.opt('currency')",
    ocr: "ocr:T.opt('ocr')",
    camelot: "if(T.opt('camelot')&&failedPageNumbers.length",
    ai: "var aiEnabled=T.opt('ai')&&AI.ready()",
    aiReview: "var aiReviewMode=String(T.opt('aiReview')||'off')",
    smartEngine: "if(T.opt('smartEngine'))",
  };
  for (const [option, source] of Object.entries(wiring)) {
    assert.ok(pdfTool.includes(source), `Option "${option}" has no matching processing path`);
  }

  assert.ok(pdfTool.includes("{num:T.opt('num'),number_format:'auto',date_order:'auto'}"));
  assert.ok(toolsSource.includes("num:T.opt('num'),"));
  assert.ok(pdfTool.includes("date_columns:Array.isArray(sheet.date_columns)?sheet.date_columns.slice():[]"));
  assert.ok(pdfTool.includes("date_order:sheet.date_order||'auto'"));
  assert.ok(toolsSource.includes("var skipHeader=pageIndex>0&&options.clean&&options.hdr==='once'"));
  assert.ok(pdfTool.includes("function syncHeaderOption()"));
  assert.ok(pdfTool.includes("headerOption.disabled=!cleanOption.checked"));
});

test("the page-marker setting is explicitly an additional column", () => {
  assert.ok(pdfTool.includes("عمود ترقيم إضافي للصفحات"));
  assert.ok(pdfTool.includes("بدون عمود إضافي"));
  assert.ok(toolsSource.includes("sourceHeaderPage='رقم الصفحة'"));
  assert.ok(toolsSource.includes("sourceHeaderRef='المصدر الأصلي'"));
});

test("Camelot package, UI and progress messages report the same version", () => {
  assert.ok(workerSource.includes("camelot-py==1.0.9"));
  assert.ok(workerSource.includes("تجربة Camelot 1.0.9"));
  assert.ok(!workerSource.includes("Camelot 2.2.0"));
  assert.ok(pdfTool.includes("Camelot 1.0.9"));
});

test("the sheet date parser uses namespaced helpers rather than shared globals", () => {
  assert.ok(pythonSource.includes("_SHEET_DATE_VALUE_RE"));
  assert.ok(pythonSource.includes("_sheet_header_text_forms"));
  assert.ok(!/(^|[^A-Za-z0-9])_DATE_VALUE_RE(?![A-Za-z0-9])/.test(pythonSource));
  assert.ok(!/(^|[^A-Za-z0-9])_header_text_forms(?![A-Za-z0-9])/.test(pythonSource));
});


test("the published PDF page loads fresh converter, bridge and worker versions", () => {
  assert.ok(htmlSource.includes("assets/tools.js?v=32"));
  assert.ok(htmlSource.includes("assets/pdf-smart-adapter.js?v=2"));
  assert.ok(htmlSource.includes("assets/pdf-python.js?v=9"));
  assert.ok(bridgeSource.includes('assets/pdf-python-worker.js?v=9'));
  assert.ok(bridgeSource.includes("extractSmartPdf:"));
});
