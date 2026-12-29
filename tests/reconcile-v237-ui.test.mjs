import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');

test('reconcile page loads the Python general matcher after the opening-balance adapter', () => {
  const html = read('reconcile.html');
  const order = [
    'assets/opening-reconciler-v94-bridge.js',
    'assets/tools-opening-v94.js',
    'assets/tools-recon-python.js',
    'assets/tools-reconcile-hub.js',
    'assets/tools.js'
  ].map(file => html.indexOf(file));
  assert.ok(order.every(index => index >= 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(html.includes('assets/reconcile-python.css?v=2'));
  assert.ok(!html.includes('assets/reconcile-v237-bridge.js'));
  assert.ok(!html.includes('assets/tools-recon-v237.js'));
  assert.ok(!html.includes('assets/tools-recon.js'));
  assert.ok(!html.includes('assets/tools-opening.js'));
});

test('the hub keeps opening balances separate and replaces the old general matcher with Python', () => {
  const hub = read('assets/tools-reconcile-hub.js');
  assert.ok(hub.includes('var openingRenderer = g.TG_RECON'));
  assert.ok(hub.includes('var pythonRenderer = g.TG_RECON_PYTHON'));
  assert.ok(hub.includes('openingRenderer(panel)'));
  assert.ok(hub.includes('pythonRenderer.mount(panel'));
  assert.ok(hub.includes("activate('general', false)"));
  assert.ok(hub.includes('مطابقة الأرصدة الافتتاحية'));
  assert.ok(hub.includes('المطابقة العامة للحسابات'));
  assert.ok(!hub.includes('TG_RECON_V237'));
  assert.ok(!hub.includes('v2.3.7'));
  assert.ok(!hub.includes('Beta'));
  assert.ok(hub.includes('aria-controls'));
  assert.ok(hub.includes('aria-labelledby'));
});

test('Python general matcher supports multiple uploads, column mapping, review and Excel export', () => {
  const ui = read('assets/tools-recon-python.js');
  assert.ok(ui.includes('inputA.multiple = true'));
  assert.ok(ui.includes('inputB.multiple = true'));
  assert.ok(ui.includes('XLSX أو XLS أو CSV'));
  assert.ok(ui.includes('معاينة الملفات وتعيين الأعمدة'));
  assert.ok(ui.includes('function scopeKey(file, sheetName)'));
  assert.ok(ui.includes('var key = scopeKey(file, sheet.sheet)'));
  assert.ok(ui.includes('إعادة المطابقة بعد تصنيف الصفوف'));
  assert.ok(ui.includes('تنزيل تقرير Excel'));
  assert.ok(ui.includes('/api/python/matching/preview'));
  assert.ok(ui.includes('/api/python/matching/jobs'));
  assert.ok(!ui.includes('BETA'));
});

test('Worker proxies matching requests through the authenticated Python service', () => {
  const worker = read('worker/index.js');
  const client = read('worker/services/python-client.js');
  assert.ok(worker.includes('proxyPythonMatching'));
  assert.ok(worker.includes('/api/python/matching/preview'));
  assert.ok(worker.includes('isToolAllowed(auth.email, "rec"'));
  assert.ok(client.includes('X-Tools-Principal'));
  assert.ok(client.includes('Authorization: "Bearer " + token'));
});

test('new browser and Worker scripts pass syntax checks', () => {
  for (const file of [
    'assets/tools-recon-python.js',
    'assets/tools-reconcile-hub.js'
  ]) {
    execFileSync(process.execPath, ['--check', path.join(repo, file)], { stdio: 'pipe' });
  }
  execFileSync(process.execPath, ['--input-type=module', '--check'], {
    input: read('worker/index.js'),
    stdio: ['pipe', 'pipe', 'pipe']
  });
  execFileSync(process.execPath, ['--input-type=module', '--check'], {
    input: read('worker/services/python-client.js'),
    stdio: ['pipe', 'pipe', 'pipe']
  });
});
