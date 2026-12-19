import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [managerHtml,managerJs,linkHtml,linkJs,homeHtml,adminHtml,adminJs,labHtml,labJs] = await Promise.all([
  readFile(new URL('../enterprise-manager.html', import.meta.url), 'utf8'),
  readFile(new URL('../assets/enterprise-manager.js', import.meta.url), 'utf8'),
  readFile(new URL('../enterprise-link.html', import.meta.url), 'utf8'),
  readFile(new URL('../assets/enterprise-link.js', import.meta.url), 'utf8'),
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../enterprise-admin.html', import.meta.url), 'utf8'),
  readFile(new URL('../assets/enterprise-admin.js', import.meta.url), 'utf8'),
  readFile(new URL('../enterprise-lab.html', import.meta.url), 'utf8'),
  readFile(new URL('../assets/enterprise-lab.js', import.meta.url), 'utf8')
]);

test('manager portal uses permission-derived scopes and does not expose admin grant controls', () => {
  assert.match(managerHtml, /مساحة مدير القسم/);
  assert.match(managerHtml, /id="em-company"/);
  assert.match(managerHtml, /id="em-employees"/);
  assert.match(managerHtml, /assets\/enterprise-manager\.js\?v=1/);
  assert.match(managerJs, /\/api\/enterprise\/v1\/my-scopes/);
  assert.match(managerJs, /\/api\/enterprise\/v1\/employments\?companyId=/);
  assert.match(managerJs, /editableOrgUnits/);
  assert.match(managerJs, /\/api\/enterprise\/v1\/employment-history/);
  assert.match(managerJs, /employment_number_changed|employee_number_changed/);
  assert.doesNotMatch(managerJs, /\/api\/enterprise\/v1\/grants/);
  assert.doesNotMatch(managerJs, /innerHTML\s*=/);
});

test('employee link portal asks for company code and employee number and requires manager approval', () => {
  assert.match(linkHtml, /id="el-company-code"/);
  assert.match(linkHtml, /id="el-employee-number"/);
  assert.match(linkHtml, /لا يفعّل الربط تلقائياً/);
  assert.match(linkHtml, /assets\/enterprise-link\.js\?v=1/);
  assert.match(linkJs, /companyCode:\s*companyCode/);
  assert.match(linkJs, /employeeNumber:\s*employeeNumber/);
  assert.match(linkJs, /\/api\/enterprise\/v1\/account-link-status/);
  assert.match(linkJs, /\/api\/enterprise\/v1\/account-link-requests/);
});

test('homepage exposes the two new enterprise self-service entry points', () => {
  assert.match(homeHtml, /<nav class="workspace-enterprise-shortcuts"[^>]*hidden/);
  assert.match(homeHtml, /fetch\(base\+'\/api\/enterprise\/v1\/status'/);
  assert.match(homeHtml, /href="enterprise-link\.html"/);
  assert.match(homeHtml, /href="enterprise-manager\.html"/);
  assert.match(homeHtml, /id="enterprise-lab-shortcut"[^>]*hidden/);
  assert.match(homeHtml, /api\/enterprise\/v1\/lab-access/);
  assert.match(homeHtml, /TG\.getIdToken\(\)/);
  assert.match(homeHtml, /enterprise-lab\.html/);
});

test('system admin console reviews incoming account-link requests without requesting links for its own session', () => {
  assert.match(adminHtml, /طلبات ربط الحسابات الواردة/);
  assert.doesNotMatch(adminHtml, /id="ec-link-person"/);
  assert.doesNotMatch(adminHtml, /id="ec-link-request"/);
  assert.match(adminJs, /account-link-requests/);
  assert.doesNotMatch(adminJs, /ec-link-person/);
  assert.doesNotMatch(adminJs, /ec-link-request/);
});

test('Preview lab landing page reveals test links only after a server-side system-admin check', () => {
  assert.match(labHtml, /مختبر النظام/);
  assert.match(labHtml, /id="lab-app" hidden/);
  assert.match(labHtml, /enterprise-admin\.html/);
  assert.match(labHtml, /enterprise-manager\.html/);
  assert.match(labHtml, /enterprise-link\.html/);
  assert.match(labHtml, /بيانات تجريبية فقط/);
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
