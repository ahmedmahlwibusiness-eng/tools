import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const [page,app,css]=await Promise.all([
  readFile(new URL("../overtime.html",import.meta.url),"utf8"),
  readFile(new URL("../assets/overtime.js",import.meta.url),"utf8"),
  readFile(new URL("../assets/overtime.css",import.meta.url),"utf8")
]);

test("new overtime page is RTL and still requires the Tools Center overtime permission",()=>{
  assert.match(page,/<html lang="ar" dir="rtl">/);
  assert.match(page,/TG\.gate/);
  assert.match(page,/ids\.indexOf\('overtime'\)/);
  assert.match(page,/window\.OvertimeApp/);
});

test("overtime data is sent to the centralized API instead of local browser workbooks",()=>{
  assert.match(app,/\/api\/overtime/);
  assert.match(app,/X-Overtime-Session/);
  assert.match(app,/TG\.getIdToken/);
  assert.doesNotMatch(app,/localStorage|indexedDB|OTModel|workbookSheets|parseBackupWorkbook/);
  assert.doesNotMatch(page,/ot-import|ot-export|استعادة من Excel|تصفير بيانات العمل/);
});

test("interface includes login, daily shift entry, workflow, and report exports",()=>{
  for(const token of ["ot-login-form","ot-shift-form","ot-batch-form","ot-policy-form","ot-holiday-form","ot-request-form"])assert.ok(app.includes(token));
  assert.match(app,/approve-batch/);
  assert.match(app,/return-batch/);
  assert.match(app,/override-shift/);
  assert.match(app,/exportReport/);
  assert.match(app,/report\.xlsx/);
  assert.match(app,/window\.print/);
});

test("print CSS includes A4 landscape layout and signature footer",()=>{
  assert.match(css,/@page\{size:A4 landscape/);
  assert.match(css,/@media print/);
  assert.match(app,/ot-signatures/);
});