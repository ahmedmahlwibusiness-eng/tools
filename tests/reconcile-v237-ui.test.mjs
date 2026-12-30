import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');

test('reconcile page loads only the Universal v15.3 workspace under the existing permission', () => {
  const html = read('reconcile.html');
  assert.ok(html.includes('data-tool="rec"'));
  assert.ok(html.includes('assets/tools-reconcile-hub.js?v=6'));
  assert.ok(html.includes('assets/core.js?v=92'));
  assert.ok(html.includes('assets/tools.js?v=18'));
  assert.ok(!html.includes('rc-page-intro'));
  assert.ok(!html.includes('assets/tools-recon-python.js'));
  assert.ok(!html.includes('assets/tools-opening-v94.js'));
  assert.ok(!html.includes('assets/reconcile-modern.css'));
  assert.ok(!html.includes('assets/reconcile-python.css'));
});

test('the hub exposes only Universal Reconciler v15.3 and retains legacy engine files', () => {
  const hub = read('assets/tools-reconcile-hub.js');
  assert.ok(hub.includes('Universal Reconciler v15.3'));
  assert.ok(hub.includes('universal-reconciler-v15.3.html?v=4'));
  assert.ok(hub.includes('fitNativeFrame'));
  assert.ok(hub.includes("routeName === 'reconcile'"));
  assert.ok(!hub.includes('rc-mode-switch'));
  assert.ok(fs.existsSync(path.join(repo, 'assets/tools-recon-python.js')));
  assert.ok(fs.existsSync(path.join(repo, 'assets/opening-reconciler-v94-bridge.js')));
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
