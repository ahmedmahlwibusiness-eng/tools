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

test('company context checks system-admin authority in Preview and keeps scoped member visibility', () => {
  assert.match(js,/api\('\/api\/enterprise\/v1\/lab-access'\)/);
  assert.match(js,/scopes\.systemAdmin===true/);
  assert.match(js,/api\('\/api\/enterprise\/v1\/my-scopes'\)/);
  assert.match(js,/company\.orgUnits/);
  assert.match(js,/api\/enterprise\/v1\/employments\?companyId=/);
  assert.match(js,/branch_org_unit_id|parent_org_unit_id/);
  assert.doesNotMatch(js,/api\/admin\/context/);
  assert.doesNotMatch(js,/localStorage|sessionStorage/);
});

test('system setup advisor guides administrators through live company readiness checks', () => {
  assert.match(page, /id="setup-guide-panel" class="company-panel setup-guide" hidden/);
  assert.match(page, /id="setup-guide-progress-count">0 من 6/);
  assert.match(page, /id="setup-guide-steps"/);
  assert.match(page, /هذه اللوحة تفحص بيانات بيئة المعاينة فقط/);
  assert.match(js, /function renderSetupGuide\(\)/);
  assert.match(js, /function setupGrantHasAction\(grant, action\)/);
  assert.match(js, /function setupGrantScopeKey\(grant\)/);
  assert.match(js, /function setupManagerPermissionReady\(\)/);
  assert.match(js, /setupGrantScopeKey/);
  assert.match(js, /setupManagerPermissionReady/);
  assert.match(js, /managerPermissionReady/);
  assert.match(js, /setupGrantHasAction\(item,'view'\)/);
  assert.match(js, /setupGrantHasAction\(item,'edit'\)/);
  assert.match(js, /accountLinkRequests\.filter\(function\(item\)\{return item\.status==='approved';\}\)/);
  assert.match(js, /job-titles\?companyId=/);
  assert.match(js, /cost-centers\?companyId=/);
  assert.match(js, /grants\?companyId=/);
  assert.match(js, /\['active','on_leave'\]\.includes\(item\.employment_status\)/);
  assert.match(js, /grant\.valid_to&&grant\.valid_to<today/);
  assert.match(js, /secondaryAction:'إنشاء علاقة العمل'/);
  assert.match(js, /function renderSetupWizardStep\(\)/);
  assert.match(js, /function advanceSetupWizard\(\)/);
  assert.match(js, /account-link-requests\?companyId=/);
  assert.match(js, /setup-wizard-skip/);
  assert.match(js, /setup-wizard-next/);
  assert.match(js, /setupWizardSkipped\[step.id\]=true/);
  assert.match(js, /setup-guide-refresh/);
  assert.match(css, /setup-guide-steps/);
  assert.match(css, /setup-step-actions/);
  assert.match(page, /دليل الحسابات والفترات المالية/);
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