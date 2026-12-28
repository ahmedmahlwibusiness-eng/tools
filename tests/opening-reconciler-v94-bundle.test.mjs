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
  if (index !== 4 && index !== 5) {
    return fs.readFileSync(path.join(assetDir, `opening-reconciler-v94.py.gz.part${suffix}`));
  }
  const encoded = [0, 1, 2].map((slice) => fs.readFileSync(
    path.join(assetDir, `opening-reconciler-v94.py.gz.part${suffix}.${slice}.txt`), 'ascii'
  )).join('');
  return Buffer.from(encoded, 'base64');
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
});

test('worker loader fetches all binary and base64-sliced assets without truncating names', () => {
  const worker = fs.readFileSync(path.join(here, '..', 'assets', 'opening-reconciler-v94-worker.js'), 'utf8');
  assert.match(worker, /rawPart\(0\), rawPart\(1\), rawPart\(2\), rawPart\(3\)/);
  assert.match(worker, /encodedPart\(4\), encodedPart\(5\), rawPart\(6\), rawPart\(7\), rawPart\(8\)/);
  assert.match(worker, /part' \+ suffix \+ '\.' \+ slice \+ '\.txt/);
  const registerModule = worker.indexOf('sys.modules[tg_opening_v94.__name__] = tg_opening_v94');
  const executeModule = worker.indexOf("exec(compile(_tg_v94_source, tg_opening_v94.__file__, 'exec')");
  assert.ok(registerModule >= 0 && registerModule < executeModule, 'Python module must be registered before execution for dataclasses');
  assert.match(worker, /\?v=2/);
});

test('v9.4 UI override loads after legacy opening UI and before tool initialization', () => {
  const html = fs.readFileSync(path.join(here, '..', 'reconcile.html'), 'utf8');
  const legacy = html.indexOf('assets/tools-opening.js');
  const bridge = html.indexOf('assets/opening-reconciler-v94-bridge.js');
  const ui = html.indexOf('assets/tools-opening-v94.js');
  const initializer = html.indexOf('assets/tools.js');
  assert.ok(legacy >= 0 && legacy < bridge && bridge < ui && ui < initializer);
  assert.ok(html.indexOf('assets/engine-recon.js') < bridge, 'daily transaction matcher loads before opening tool override');
  const source = fs.readFileSync(path.join(here, '..', 'assets', 'tools-opening-v94.js'), 'utf8');
  assert.match(source, /\.multiple\s*=\s*'multiple'/);
  assert.match(source, /g\.TG_RECON\s*=\s*function/);
  assert.match(source, /status\.setAttribute\('role', 'status'\)/);
  assert.match(source, /status\.setAttribute\('data-opening-v94-status', 'true'\)/);
  assert.ok(html.includes('opening-reconciler-v94-bridge.js?v=2') && html.includes('tools-opening-v94.js?v=2'), 'download fix must use cache-busted assets');
});
