import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const modelSrc = await readFile(new URL('../assets/account-tree-model.js', import.meta.url), 'utf8');
const treeJs = await readFile(new URL('../assets/account-tree.js', import.meta.url), 'utf8');
const treeHtml = await readFile(new URL('../account-tree.html', import.meta.url), 'utf8');

const ctx = { globalThis: {} };
ctx.window = ctx;
vm.runInNewContext(modelSrc, ctx);
const Model = ctx.AccountTreeModel;

test('validate emits accounting hierarchy warnings without breaking fatal error status', () => {
  const accounts = [
    Model.normalizeAccount({ id: 'a1', code: '11', name: 'الأصول المتداولة', accountType: 'رئيسي', nature: 'debit', reportType: 'balance_sheet' }),
    Model.normalizeAccount({ id: 'a2', code: '2201', name: 'حساب مخالف للبادئة', parentId: 'a1', accountType: 'فرعي', nature: 'credit', reportType: 'income_statement' }),
    Model.normalizeAccount({ id: 'a3', code: '3', name: 'رئيسي فارغ', accountType: 'رئيسي' })
  ];
  const res = Model.validate(accounts, { mode: 'accounts' });
  assert.equal(res.valid, true, 'warnings must remain non-fatal');
  assert.equal(res.errors.length, 0);
  assert.ok(res.warnings.length >= 4, 'expected prefix, nature, reportType, and empty header warnings');
});

test('suggestNextCode computes sequential child and sibling codes cleanly', () => {
  const accounts = [
    Model.normalizeAccount({ id: '1', code: '11', name: 'أصول', accountType: 'رئيسي' }),
    Model.normalizeAccount({ id: '2', code: '1101', name: 'صندوق', parentId: '1', accountType: 'فرعي' }),
    Model.normalizeAccount({ id: '3', code: '1102', name: 'بنك', parentId: '1', accountType: 'فرعي' })
  ];
  assert.equal(Model.suggestNextCode(accounts, '1'), '1103');
  assert.equal(Model.suggestNextCode(accounts, '2'), '110101');
  assert.equal(Model.suggestNextCode([], ''), '1');
});

test('starter templates (commercial, industrial, service) are all valid with zero errors', () => {
  for (const key of ['commercial', 'industrial', 'service']) {
    const tpl = Model.starterTemplates[key];
    assert.ok(tpl && tpl.accounts.length >= 10, `template ${key} missing or too small`);
    const v = Model.validate(tpl.accounts, { mode: 'accounts' });
    assert.equal(v.valid, true, `template ${key} invalid: ${JSON.stringify(v.errors)}`);
    assert.equal(v.errors.length, 0);
  }
});

test('preExportAudit and onyxProExport return expected accounting metrics and layout', () => {
  const tpl = Model.starterTemplates.commercial.accounts;
  const audit = Model.preExportAudit(tpl, 'accounts');
  assert.equal(audit.total, tpl.length);
  assert.equal(audit.errors, 0);
  assert.ok(audit.mainCount > 0 && audit.subCount > 0);
  const onyx = Model.onyxProExport(tpl);
  assert.equal(onyx.headers.length, 8);
  assert.equal(onyx.rows.length, tpl.length);
  assert.equal(onyx.rows[0][3], '0');
  assert.equal(onyx.rows[0][5], 1);
});

test('account-tree.html and account-tree.js expose bumped versions, undo/redo, templates, audit bar, and ERP profile', () => {
  assert.ok(treeHtml.includes('assets/account-tree.css?v=10'));
  assert.ok(treeHtml.includes('assets/account-tree-model.js?v=5'));
  assert.ok(treeHtml.includes('assets/account-tree.js?v=12'));
  for (const id of ['at-export-profile', 'at-template-select', 'at-load-template', 'at-undo', 'at-redo', 'at-audit-summary']) {
    assert.ok(treeHtml.includes(`id="${id}"`), `missing #${id} in account-tree.html`);
  }
  assert.ok(treeJs.includes('Model.onyxProExport'));
  assert.ok(treeJs.includes('Model.suggestNextCode'));
  assert.ok(treeJs.includes('undoHistory'));
  assert.ok(treeJs.includes('redoHistory'));
});
