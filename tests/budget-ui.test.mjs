import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../budget.html', import.meta.url), 'utf8');
const js = await readFile(new URL('../assets/budget.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../assets/budget.css', import.meta.url), 'utf8');
const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');

test('budget workspace is linked from the signed-in tools catalog', () => {
  assert.match(core, /api\/budgets\/access/);
  assert.match(core, /budget\.html/);
  assert.match(html, /assets\/budget\.js/);
  assert.match(html, /assets\/budget\.css/);
});

test('budget supports all five fiscal periods and a configurable fiscal year start', () => {
  for (const period of ['weekly', 'monthly', 'quarterly', 'semiannual', 'annual']) {
    assert.match(js, new RegExp("['\"]" + period + "['\"]"));
    assert.match(html, new RegExp('value="' + period + '"'));
  }
  assert.match(html, /budget-start-month/);
  assert.match(js, /periodList\(type,year,startMonth\)/);
});

test('Excel import supports accounts-only and accounts-with-amounts workflows', () => {
  for (const id of ['map-code', 'map-name', 'map-parent', 'map-total', 'import-amounts']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(js, /sheet_to_json/);
  assert.match(js, /renderPeriodColumnMapping/);
  assert.match(js, /downloadTemplate/);
  assert.match(js, /applyImport/);
});

test('company image produces dashboard brand colors and remains part of the budget record', () => {
  assert.match(html, /budget-logo-file/);
  assert.match(js, /createPalette/);
  assert.match(js, /canvas\.toDataURL/);
  assert.match(js, /logoData/);
  assert.match(js, /setTheme/);
  assert.match(css, /--budget-primary/);
  assert.match(css, /budget-brand-banner/);
});

test('sharing distinguishes read-only and edit permissions without duplicating the creator', () => {
  assert.match(js, /مشاهدة فقط/);
  assert.match(js, /مشاهدة وتعديل/);
  assert.match(js, /viewers/);
  assert.match(js, /editors/);
  assert.match(js, /createdBy\.key===userKey/);
  assert.match(js, /تظهر له تلقائياً/);
  assert.match(js, /\/sharing/);
});

test('dashboard and Excel export are present', () => {
  assert.match(html, /budget-dashboard/);
  assert.match(html, /budget-period-chart/);
  assert.match(html, /budget-export/);
  assert.match(js, /XLSX\.writeFile/);
  assert.match(js, /budget-kpis/);
});


test('budget approval is limited to an owner-designated internal administrator', () => {
  assert.match(html, /budget-approval-settings/);
  assert.match(html, /budget-approver-select/);
  assert.match(html, /save-budget-approver/);
  assert.match(js, /canApprove/);
  assert.match(js, /\/approval/);
  assert.match(js, /approveBudget/);
  assert.match(js, /loadApprovalSettings/);
  assert.match(js, /user\.role==='owner'\?'مالك النظام':'مدير'/);
  assert.match(js, /canDelete/);
  assert.match(js, /isOwner/);
});

test('budget audit identifies preparer, approver, and product source in dashboard and export', () => {
  assert.match(html, /budget-audit-strip/);
  assert.match(js, /أُعدّت بواسطة/);
  assert.match(js, /اعتمدها/);
  assert.match(js, /مركز أدوات - تطوير الذات/);
  assert.match(js, /approvedBy/);
  assert.match(js, /createdBy/);
  assert.match(js, /sourceName/);
});
