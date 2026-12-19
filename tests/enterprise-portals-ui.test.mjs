import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [managerHtml,managerJs,linkHtml,linkJs,homeHtml,adminHtml,adminJs,labHtml,labJs,companyHtml,companyJs,companyCss] = await Promise.all([
  readFile(new URL('../enterprise-manager.html', import.meta.url), 'utf8'),
  readFile(new URL('../assets/enterprise-manager.js', import.meta.url), 'utf8'),
  readFile(new URL('../enterprise-link.html', import.meta.url), 'utf8'),
  readFile(new URL('../assets/enterprise-link.js', import.meta.url), 'utf8'),
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../enterprise-admin.html', import.meta.url), 'utf8'),
  readFile(new URL('../assets/enterprise-admin.js', import.meta.url), 'utf8'),
  readFile(new URL('../enterprise-lab.html', import.meta.url), 'utf8'),
  readFile(new URL('../assets/enterprise-lab.js', import.meta.url), 'utf8'),
  readFile(new URL('../company/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../company/company.js', import.meta.url), 'utf8'),
  readFile(new URL('../company/company.css', import.meta.url), 'utf8')
]);

test('manager employee edits remain linked to the selected company job-title catalog', () => {
  assert.match(managerJs, /currentCompany\.jobTitles/);
  assert.match(managerJs, /jobTitleId=selectedJobTitle\.job_title_id/);
  assert.match(managerJs, /jobTitle=selectedJobTitle\.name/);
  assert.match(managerJs, /__keep_current__/);
  assert.doesNotMatch(managerJs, /jobTitleId:null/);
});

test('manager portal uses permission-derived scopes and does not expose admin grant controls', () => {
  assert.match(managerHtml, /مساحة مدير القسم/);
  assert.match(managerHtml, /id="em-company"/);
  assert.match(managerHtml, /id="em-employees"/);
  assert.match(managerHtml, /assets\/enterprise-manager\.js\?v=2/);
  assert.match(managerJs, /\/api\/enterprise\/v1\/my-scopes/);
  assert.match(managerJs, /\/api\/enterprise\/v1\/employments\?companyId=/);
  assert.match(managerJs, /editableOrgUnits/);
  assert.match(managerJs, /\/api\/enterprise\/v1\/employment-history/);
  assert.match(managerJs, /employment_number_changed|employee_number_changed/);
  assert.doesNotMatch(managerJs, /\/api\/enterprise\/v1\/grants/);
  assert.doesNotMatch(managerJs, /innerHTML\s*=/);
  assert.match(managerHtml, /href="company\/">العودة إلى نظام الشركة/);
});

test('employee link portal asks for company code and employee number and requires manager approval', () => {
  assert.match(linkHtml, /id="el-company-code"/);
  assert.match(linkHtml, /id="el-employee-number"/);
  assert.match(linkHtml, /لا يفعّل الربط تلقائياً/);
  assert.match(linkHtml, /assets\/enterprise-link\.js\?v=2/);
  assert.match(linkJs, /companyCode:\s*companyCode/);
  assert.match(linkJs, /employeeNumber:\s*employeeNumber/);
  assert.match(linkJs, /\/api\/enterprise\/v1\/account-link-status/);
  assert.match(linkJs, /\/api\/enterprise\/v1\/account-link-requests/);
  assert.match(linkHtml, /href="company\/">العودة إلى نظام الشركة/);
});

test('company ERP is a separate portal and is not linked from the tools center', () => {
  assert.doesNotMatch(homeHtml, /workspace-enterprise-shortcuts/);
  assert.doesNotMatch(homeHtml, /enterprise-lab/);
  assert.doesNotMatch(homeHtml, /enterprise-manager/);
  assert.doesNotMatch(homeHtml, /enterprise-link/);
  assert.match(companyHtml, /<base href="\.\.\/">/);
  assert.match(companyHtml, /<title>نظام الشركة<\/title>/);
  assert.doesNotMatch(companyHtml, /مركز الأدوات/);
  assert.doesNotMatch(companyHtml, /href="\.\/"/);
  assert.match(companyHtml, /href="enterprise-admin\.html\?lab=1"/);
  assert.match(companyHtml, /id="company-select"/);
  assert.match(companyHtml, /الحسابات والمالية/);
  assert.match(companyHtml, /الموارد البشرية/);
  assert.match(companyHtml, /المخازن والمخزون/);
  assert.match(companyHtml, /الأصول الثابتة/);
  assert.match(companyHtml, /التقارير/);
  assert.match(companyJs, /api\('\/api\/enterprise\/v1\/lab-access'\)/);
  assert.match(companyJs, /scopes\.systemAdmin===true/);
  assert.match(companyJs, /api\('\/api\/enterprise\/v1\/my-scopes'\)/);
  assert.match(companyJs, /api\/enterprise\/v1\/companies/);
  assert.match(companyHtml, /company\/company\.js\?v=4/);
  assert.match(companyHtml, /company\/company\.css\?v=2/);
  assert.match(adminHtml, /id="ec-company-section"/);
  assert.match(adminHtml, /id="ec-unit-section"/);
  assert.match(adminHtml, /id="ec-person-section"/);
  assert.match(adminHtml, /id="ec-catalog-section"/);
  assert.match(adminHtml, /id="ec-employment-section"/);
  assert.match(adminHtml, /id="ec-grants-section"/);
  assert.match(adminHtml, /id="ec-links-section"/);
  assert.match(companyCss, /company-sidebar/);
});

test('system admin console renders the organizational hierarchy targets used by its controller', () => {
  assert.match(adminHtml, /id="ec-count"/);
  assert.match(adminHtml, /id="ec-tree"/);
  assert.match(adminJs, /\$\('ec-count'\)\.textContent/);
  assert.match(adminJs, /var box=\$\('ec-tree'\);box\.textContent/);
});

test('system admin console reviews incoming account-link requests without requesting links for its own session', () => {
  assert.match(adminHtml, /طلبات ربط الحسابات الواردة/);
  assert.doesNotMatch(adminHtml, /id="ec-link-person"/);
  assert.doesNotMatch(adminHtml, /id="ec-link-request"/);
  assert.match(adminJs, /account-link-requests/);
  assert.doesNotMatch(adminJs, /ec-link-person/);
  assert.doesNotMatch(adminJs, /ec-link-request/);
  assert.match(adminHtml, /href="company\/#setup-guide-panel">العودة إلى معالج التهيئة/);
});

test('Preview lab landing page reveals test links only after a server-side system-admin check', () => {
  assert.match(labHtml, /مختبر النظام/);
  assert.match(labHtml, /id="lab-app" hidden/);
  assert.match(labHtml, /enterprise-admin\.html/);
  assert.match(labHtml, /enterprise-manager\.html/);
  assert.match(labHtml, /enterprise-link\.html/);
  assert.match(labHtml, /بيانات تجريبية فقط/);
  assert.match(labHtml, /href="company\/">العودة إلى نظام الشركة/);
  assert.match(labJs, /\/api\/enterprise-lab\/access/);
  assert.match(adminJs, /labMode/);
  assert.match(managerJs, /labMode/);
  assert.match(linkJs, /labMode/);
  assert.match(adminJs, /enterprise-lab\/v1/);
  assert.match(managerJs, /enterprise-lab\/v1/);
  assert.match(linkJs, /enterprise-lab\/v1/);
  assert.match(labJs, /result\.role!=='system_admin'/);
  assert.match(labJs, /app\.hidden=false/);
});
