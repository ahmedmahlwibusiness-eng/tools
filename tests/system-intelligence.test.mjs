import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const page = await readFile(new URL('../system-intelligence.html', import.meta.url), 'utf8');
const script = await readFile(new URL('../assets/system-intelligence.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../assets/system-intelligence.css', import.meta.url), 'utf8');
const worker = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const admin = await readFile(new URL('../assets/admin.js', import.meta.url), 'utf8');
const adminHtml = await readFile(new URL('../admin.html', import.meta.url), 'utf8');

test('system intelligence dashboard JavaScript parses successfully', () => {
  const file = new URL('../assets/system-intelligence.js', import.meta.url);
  const result = spawnSync(process.execPath, ['--check', file.pathname], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('system intelligence page loads the shared Arabic center shell and diagnostics app', () => {
  assert.match(page, /lang="ar" dir="rtl"/);
  assert.match(page, /id="si-app"/);
  assert.match(page, /مركز ذكاء النظام/);
  assert.match(page, /system-intelligence\.css/);
  assert.match(page, /system-intelligence\.js/);
  assert.match(page, /TG\.init\(\)/);
  assert.match(script, /system-intelligence\.html/);
});

test('diagnostics dashboard is linked from admin only when the system intelligence scope is granted', () => {
  assert.match(adminHtml, /id="system-intelligence-link"[^>]*hidden/);
  assert.match(adminHtml, /id="system-intelligence-shortcut"[^>]*hidden/);
  assert.match(admin, /canManageSystemIntelligence===true/);
  assert.match(admin, /manage_system_intelligence/);
  assert.match(admin, /فحص النظام وإعداد تقارير التشخيص/);
});

test('diagnostics page verifies the authenticated admin context before showing results', () => {
  assert.match(script, /api\('\s*\/api\/admin\/context'\s*,\s*'GET'\)/);
  assert.match(script, /context\.canManageSystemIntelligence/);
  assert.match(script, /TG\.loggedIn/);
  assert.match(script, /TG\.getIdToken/);
});

test('delegated system intelligence is read-only and cannot mutate settings or work records', () => {
  assert.match(script, /\/api\/admin\/system-health/);
  assert.match(script, /\/api\/admin\/system-settings/);
  assert.match(script, /api\('\/api\/admin\/system-settings','GET'\)/);
  assert.doesNotMatch(script, /method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/i);
  assert.doesNotMatch(script, /localStorage|indexedDB\.open/);
  assert.match(worker, /"manage_system_intelligence"/);
  assert.match(worker, /canManageSystemIntelligence\(auth, env\)/);
  assert.match(worker, /hasAssistantScope\(identity, "manage_system_intelligence"\)/);
  assert.ok(worker.includes('if (url.pathname === "/api/admin/system-health" && request.method === "GET")'));
});

test('dashboard runs safe page and asset checks plus current-page layout diagnostics', () => {
  assert.match(script, /function scanPage/);
  assert.match(script, /function checkAsset/);
  assert.match(script, /function visualAudit/);
  assert.match(script, /scrollWidth/);
  assert.match(script, /meta\[name="viewport"\]/);
  assert.match(script, /querySelectorAll\('script\[src\],link\[rel~="stylesheet"\]\[href\]'\)/);
  assert.match(script, /method:'HEAD'/);
  assert.match(script, /function runFullAudit/);
});

test('dashboard produces downloadable JSON and CSV reports and a printable report', () => {
  assert.match(script, /function finalizeReport/);
  assert.match(script, /function exportJson/);
  assert.match(script, /function exportCsv/);
  assert.match(script, /window\.print\(\)/);
  assert.match(page, /si-export-json/);
  assert.match(page, /si-export-csv/);
  assert.match(page, /si-print-report/);
});

test('dashboard UI styles are responsive and include report print layout', () => {
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /@media\(max-width:520px\)/);
  assert.match(css, /@media print/);
  assert.match(css, /\.si-kpi-grid/);
  assert.match(css, /\.si-findings-list/);
});
