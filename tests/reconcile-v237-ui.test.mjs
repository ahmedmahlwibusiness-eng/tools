import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');

test('reconcile page loads the new general matcher after the existing v9.4 adapter', () => {
  const html = read('reconcile.html');
  const order = [
    'assets/opening-reconciler-v94-bridge.js',
    'assets/tools-opening-v94.js',
    'assets/reconcile-v237-bridge.js',
    'assets/tools-recon-v237.js',
    'assets/tools-reconcile-hub.js',
    'assets/tools.js'
  ].map(path => html.indexOf(path));
  assert.ok(order.every(index => index >= 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.match(html, /assets\/reconcile-modern\.css\?v=1/);
});

test('the mode hub preserves the original opening-balance renderer and adds the isolated v2.3.7 mode', () => {
  const hub = read('assets/tools-reconcile-hub.js');
  assert.match(hub, /var openingRenderer = g\.TG_RECON/);
  assert.match(hub, /openingRenderer\(panel\)/);
  assert.match(hub, /g\.TG_RECON_V237\.mount\(panel/);
  assert.match(hub, /مطابقة الأرصدة الافتتاحية/);
  assert.match(hub, /المطابقة العامة للحسابات/);
  assert.match(hub, /aria-controls/);
  assert.match(hub, /aria-labelledby/);
});

test('general matcher runs in a local worker and loads the isolated Python engine, not the opening v9.4 bundle', () => {
  const worker = read('assets/reconcile-v237-worker.js');
  assert.match(worker, /new URL\(path \+ '\?v=1', self\.location\.href\)/);
  assert.match(worker, /\.\.\/experiments\/reconcile-engine-v2\.3\.7\/reconcile_engine_v2_3_7\.py/);
  assert.match(worker, /\.\.\/experiments\/reconcile-engine-v2\.3\.7\/browser_runner\.py/);
  assert.match(worker, /py\.loadPackage\('pandas'\)/);
  assert.match(worker, /py\.loadPackage\('xlrd'\)/);
  assert.match(worker, /send\('done'.*buffer/s);
  assert.doesNotMatch(worker, /fetch\(['"].*api\//);
});

test('UI exposes both upload sides, local processing, result review and XLSX download', () => {
  const ui = read('assets/tools-recon-v237.js');
  assert.match(ui, /P1/);
  assert.match(ui, /P2/);
  assert.match(ui, /\.xlsx/);
  assert.match(ui, /المعالجة تتم محلياً داخل المتصفح/);
  assert.match(ui, /معاينة نتيجة المطابقة/);
  assert.match(ui, /تنزيل تقرير Excel/);
  assert.match(ui, /p1_sources/);
  assert.match(ui, /p2_sources/);
  assert.match(ui, /fuzzy_backend/);
  assert.match(ui, /SequenceMatcher/);
});

test('all new browser scripts pass Node syntax checks', () => {
  for (const file of [
    'assets/reconcile-v237-worker.js',
    'assets/reconcile-v237-bridge.js',
    'assets/tools-recon-v237.js',
    'assets/tools-reconcile-hub.js'
  ]) {
    execFileSync(process.execPath, ['--check', path.join(repo, file)], { stdio: 'pipe' });
  }
});



test('worker imports the registered browser runner in a separate call before invoking it', () => {
  const worker = read('assets/reconcile-v237-worker.js');
  const register = worker.indexOf("await registerPythonModule(py, 'tg_reconcile_v237_runner'");
  const importRunner = worker.indexOf("py.runPython('import tg_reconcile_v237_runner')");
  const invokeRunner = worker.indexOf("py.runPython('tg_reconcile_v237_runner.run_reconciliation(tg_v237_request_json, tg_v237_report_path)')");
  assert.ok(register >= 0, 'browser runner module must be registered');
  assert.ok(importRunner > register, 'registered browser runner must be imported after registration');
  assert.ok(invokeRunner > importRunner, 'runner must be invoked after the import call');
  assert.doesNotMatch(worker.slice(importRunner, invokeRunner), /\\\\n/);
});;
