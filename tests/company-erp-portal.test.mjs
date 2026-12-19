import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [home,page,js,css,blueprint,schema,core] = await Promise.all([
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../company/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../company/company.js', import.meta.url), 'utf8'),
  readFile(new URL('../company/company.css', import.meta.url), 'utf8'),
  readFile(new URL('../docs/COMPANY_ERP_BLUEPRINT_AR.md', import.meta.url), 'utf8'),
  readFile(new URL('../docs/company-erp-schema-preview-draft.sql', import.meta.url), 'utf8'),
  readFile(new URL('../assets/core.js', import.meta.url), 'utf8')
]);

test('company application is a standalone path and is not surfaced inside the tools center', () => {
  assert.doesNotMatch(home, /workspace-enterprise-shortcuts|enterprise-lab-shortcut|enterprise-manager\.html|enterprise-link\.html/);
  assert.doesNotMatch(core, /id:'account_tree',t:'صانع شجرة دليل الحسابات'/);
  assert.doesNotMatch(core, /ids:\['account_tree'\]/);
  assert.match(page, /<base href="\.\.\/">/);
  assert.match(page, /<title>نظام الشركة<\/title>/);
  assert.match(page, /company\/company\.js/);
  assert.match(page, /company\/company\.css/);
  assert.doesNotMatch(page, /مركز الأدوات/);
  assert.doesNotMatch(page, /href="\.\/"/);
});

test('company portal covers accounting, HR, inventory, assets and company reporting', () => {
  ['الحسابات والمالية','الموارد البشرية','المخازن والمخزون','الأصول الثابتة','التقارير'].forEach(label => assert.ok(page.includes(label)));
  assert.match(page,/id="company-select"/);
  assert.match(page,/id="branch-select"/);
  assert.match(page,/company-admin-setup-top/);
});

test('company context respects system-admin authority and scoped member visibility', () => {
  assert.match(js,/api\/admin\/context/);
  assert.match(js,/canManageMemberPermissions/);
  assert.match(js,/api\/enterprise\/v1\/my-scopes/);
  assert.match(js,/company\.orgUnits/);
  assert.match(js,/api\/enterprise\/v1\/employments\?companyId=/);
  assert.match(js,/branch_org_unit_id|parent_org_unit_id/);
  assert.doesNotMatch(js,/localStorage|sessionStorage/);
});

test('company portal has a distinct layout with no tools-center chrome', () => {
  assert.match(css,/#chrome\{display:none!important\}/);
  assert.match(css,/company-sidebar/);
  assert.match(css,/company-topbar/);
});

test('company ERP blueprint defines integrated modules and phased implementation', () => {
  ['الحسابات والمالية','الموارد البشرية','المخازن والمخزون','الأصول الثابتة','التقارير والتحليل','عزل كل قراءة وكتابة'].forEach(label => assert.ok(blueprint.includes(label)));
  assert.match(blueprint,/لا تُطبق ترحيلات إنتاج/);
});

test('ERP SQL file is explicitly a non-applied draft with core accounting and operational domains', () => {
  assert.match(schema,/NOT A CLOUDFLARE D1 MIGRATION/);
  assert.match(schema,/chart_of_accounts_draft/);
  assert.match(schema,/journal_entries_draft/);
  assert.match(schema,/warehouses_draft/);
  assert.match(schema,/stock_ledger_draft/);
  assert.match(schema,/fixed_assets_draft/);
  assert.match(schema,/payroll_runs_draft/);
  assert.match(schema,/erp_audit_draft/);
});