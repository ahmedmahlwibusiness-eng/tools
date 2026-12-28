import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const assetDir = path.join(here, '..', 'assets', 'python');

function part(index) {
  const suffix = String(index).padStart(2, '0');
  return fs.readFileSync(path.join(assetDir, `opening-reconciler-v94.py.gz.part${suffix}`));
}

test('v9.4 browser bundle parts reassemble into a valid gzip stream', () => {
  const bytes = Buffer.concat(Array.from({ length: 9 }, (_, index) => part(index)));
  assert.equal(bytes[0], 0x1f);
  assert.equal(bytes[1], 0x8b);
  const source = zlib.gunzipSync(bytes).toString('utf8');
  assert.match(source, /ENGINE_VERSION\s*=\s*["']9\.4["']/);
  assert.match(source, /def tg_opening_run_files\(/);
  assert.match(source, /def tg_opening_apply_review\(/);
  assert.match(source, /def tg_opening_report_metadata\(/);
  assert.ok(source.includes('"YER": [') && source.includes('"ري"'), 'YER legacy alias is bundled');
  assert.ok(source.includes('"SAR": [') && source.includes('"رس"'), 'SAR legacy alias is bundled');
  assert.ok(source.includes('"OMR": [') && source.includes('"رع"'), 'OMR legacy alias is bundled');
  assert.ok(source.includes('"main_code": [') && source.includes('"الرقم"'), 'legacy flat account code header is bundled');
  assert.match(source, /cross_level_flat_detail/);
});

test('worker loader reads all nine raw bundle parts and registers the Python module', () => {
  const worker = fs.readFileSync(path.join(here, '..', 'assets', 'opening-reconciler-v94-worker.js'), 'utf8');
  assert.match(worker, /rawPart\(0\), rawPart\(1\), rawPart\(2\), rawPart\(3\), rawPart\(4\)/);
  assert.match(worker, /rawPart\(5\), rawPart\(6\), rawPart\(7\), rawPart\(8\)/);
  assert.doesNotMatch(worker, /encodedPart/);
  assert.match(worker, /\?v=3/);
  const registerModule = worker.indexOf('sys.modules[tg_opening_v94.__name__] = tg_opening_v94');
  const executeModule = worker.indexOf("exec(compile(_tg_v94_source, tg_opening_v94.__file__, 'exec')");
  assert.ok(registerModule >= 0 && registerModule < executeModule, 'Python module must be registered before execution for dataclasses');
});

test('v9.4 UI override loads after legacy opening UI and before tool initialization', () => {
  const html = fs.readFileSync(path.join(here, '..', 'reconcile.html'), 'utf8');
  const legacy = html.indexOf('assets/tools-opening.js');
  const bridge = html.indexOf('assets/opening-reconciler-v94-bridge.js');
  const ui = html.indexOf('assets/tools-opening-v94.js');
  const initializer = html.indexOf('assets/tools.js');
  assert.ok(legacy >= 0 && legacy < bridge && bridge < ui && ui < initializer);
  assert.ok(html.indexOf('assets/engine-recon.js') < bridge, 'daily transaction matcher loads before opening tool override');
  assert.ok(html.includes('opening-reconciler-v94-bridge.js?v=3'), 'refreshed binary bundle must bypass the old worker cache');
  const source = fs.readFileSync(path.join(here, '..', 'assets', 'tools-opening-v94.js'), 'utf8');
  assert.match(source, /\.multiple\s*=\s*'multiple'/);
  assert.match(source, /g\.TG_RECON\s*=\s*function/);
  assert.match(source, /status\.setAttribute\('role', 'status'\)/);
  assert.match(source, /status\.setAttribute\('data-opening-v94-status', 'true'\)/);
  assert.ok(html.includes('opening-reconciler-v94-bridge.js?v=3') && html.includes('tools-opening-v94.js?v=2'), 'refreshed v9.4 assets must bypass stale browser cache');
});
