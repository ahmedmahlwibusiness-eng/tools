import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const helpersSrc = await readFile(new URL('../assets/budget-helpers.js', import.meta.url), 'utf8');
const budgetHtml = await readFile(new URL('../budget.html', import.meta.url), 'utf8');
const budgetJs = await readFile(new URL('../assets/budget.js', import.meta.url), 'utf8');

const ctx = { globalThis: {} };
ctx.window = ctx;
vm.runInNewContext(helpersSrc, ctx);
const H = ctx.BudgetHelpers;

test('distributeEvenly splits totals accurately and preserves exact rounded sum', () => {
  const parts = H.distributeEvenly(100, 3);
  assert.equal(parts.length, 3);
  const sum = Math.round(parts.reduce((a, b) => a + b, 0) * 100) / 100;
  assert.equal(sum, 100);
  assert.deepEqual(Array.from(parts), [33.33, 33.33, 33.34]);
  assert.deepEqual(Array.from(H.distributeEvenly(1200, 12)), Array(12).fill(100));
  assert.deepEqual(Array.from(H.distributeEvenly(500, 0)), []);
});

test('applyPercentAdjustment calculates positive, negative, and zero adjustments accurately', () => {
  assert.equal(H.applyPercentAdjustment(1000, 10), 1100);
  assert.equal(H.applyPercentAdjustment(1000, -5), 950);
  assert.equal(H.applyPercentAdjustment(123.45, 0), 123.45);
});

test('extractPostingAccountsFromTree safely reads only sub/posting accounts', () => {
  const sample = JSON.stringify({
    schemaVersion: 2,
    accounts: [
      { code: '1', name: 'الأصول', accountType: 'رئيسي' },
      { code: '1101', name: 'الصندوق', accountType: 'فرعي' },
      { code: '5101', name: 'مصروف رواتب', accountType: 'فرعي' }
    ]
  });
  const out = H.extractPostingAccountsFromTree(sample);
  assert.equal(out.length, 2);
  assert.deepEqual(Array.from(out, a => a.code), ['1101', '5101']);
  assert.deepEqual(Array.from(H.extractPostingAccountsFromTree(null)), []);
  assert.deepEqual(Array.from(H.extractPostingAccountsFromTree('{invalid-json')), []);
});

test('budget removes hardcoded 10-departments wording, wraps approvals in details, and exposes new controls', () => {
  assert.ok(!budgetJs.includes('الإدارات العشر'));
  assert.ok(budgetHtml.includes('class="budget-approval-details"'));
  assert.ok(budgetHtml.includes('assets/budget-helpers.js?v=1'));
  assert.ok(budgetHtml.includes('assets/budget.js?v=14'));
  assert.ok(budgetHtml.includes('assets/budget.css?v=13'));
  for (const id of ['budget-spread-even', 'budget-fill-average', 'budget-bulk-percent', 'budget-apply-percent', 'budget-copy-previous', 'budget-import-tree-accounts', 'budget-download-template-quick']) {
    assert.ok(budgetHtml.includes(`id="${id}"`), `missing #${id} in budget.html`);
  }
});
