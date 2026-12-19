import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [page,app,model,style] = await Promise.all([
  readFile(new URL('../overtime.html', import.meta.url), 'utf8'),
  readFile(new URL('../assets/overtime.js', import.meta.url), 'utf8'),
  readFile(new URL('../assets/overtime-model.js', import.meta.url), 'utf8'),
  readFile(new URL('../assets/overtime.css', import.meta.url), 'utf8')
]);

test('overtime page keeps access gating and loads the local calculation model', () => {
  assert.match(page,/TG\.gate/);
  assert.match(page,/ids\.indexOf\('overtime'\)/);
  assert.match(page,/assets\/overtime-model\.js/);
  assert.match(page,/assets\/overtime\.js\?v=2/);
});

test('overtime page provides full Excel backup and restore controls plus local reset', () => {
  assert.match(page,/id="ot-export"/);
  assert.match(page,/id="ot-import"/);
  assert.match(page,/id="ot-import-file"/);
  assert.match(page,/id="ot-clear"/);
  assert.match(app,/function workbookSheets/);
  assert.match(app,/function parseBackupWorkbook/);
  assert.match(app,/function applyImported/);
  assert.match(app,/function clearWorkData/);
  assert.match(app,/function exportWorkbook/);
});

test('overtime state is held in memory and is not sent to external storage', () => {
  assert.doesNotMatch(app,/localStorage|sessionStorage|indexedDB|fetch\s*\(/);
  assert.match(page,/لا تُحفظ بيانات التكليفات أو الموظفين أو الساعات في قاعدة بيانات أو على الخادم/);
  assert.match(app,/beforeunload/);
});

test('overtime workflow includes daily wage workers, department tabs and two approval stages', () => {
  assert.match(app,/عامل بدون رقم وظيفي/);
  assert.match(app,/data-dept/);
  assert.match(app,/approve-hours:/);
  assert.match(app,/approve-pay:/);
  assert.match(app,/سبب إعادة السجل للتعديل \(إلزامي\)/);
  assert.match(app,/id="p-holidays"/);
});

test('overtime export includes company/employee payroll fields and full recovery payload', () => {
  assert.match(app,/نسخة احتياطية/);
  assert.match(app,/بدل المواصلات/);
  assert.match(app,/مركز التكلفة/);
  assert.match(app,/الإجمالي النهائي/);
  assert.match(app,/logoDataUrl/);
});

test('overtime print and responsive styles are available', () => {
  assert.match(style,/@media print/);
  assert.match(style,/@media\(max-width:650px\)/);
  assert.match(style,/ot-dept-tabs/);
});