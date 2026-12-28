import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';

const root = new URL('../', import.meta.url);
test('browser bundle parts reassemble into a valid gzip stream', () => {
  const paths = [
    'assets/python/opening-reconciler-v94.py.gz.part00','assets/python/opening-reconciler-v94.py.gz.part01',
    'assets/python/opening-reconciler-v94.py.gz.part02','assets/python/opening-reconciler-v94.py.gz.part03',
    'assets/python/opening-reconciler-v94.py.gz.part04.0.txt','assets/python/opening-reconciler-v94.py.gz.part04.1.txt','assets/python/opening-reconciler-v94.py.gz.part04.2.txt',
    'assets/python/opening-reconciler-v94.py.gz.part05.0.txt','assets/python/opening-reconciler-v94.py.gz.part05.1.txt','assets/python/opening-reconciler-v94.py.gz.part05.2.txt',
    'assets/python/opening-reconciler-v94.py.gz.part06','assets/python/opening-reconciler-v94.py.gz.part07','assets/python/opening-reconciler-v94.py.gz.part08'
  ];
  const chunks = paths.map((path, index) => {
    const value = fs.readFileSync(new URL(path, root));
    return index === 4 || index === 5 ? Buffer.from(value.toString('ascii'), 'base64') : value;
  });
  const source = gunzipSync(Buffer.concat(chunks)).toString('utf8');
  assert.match(source, /ENGINE_VERSION\s*=\s*["']9\.4["']/);
  assert.match(source, /tg_opening_run_files/);
  assert.match(source, /tg_opening_apply_review/);
});
test('worker fetches all bundle parts and the UI overrides legacy opening UI before tools init', () => {
  const worker = fs.readFileSync(new URL('assets/opening-reconciler-v94-worker.js', root), 'utf8');
  const ui = fs.readFileSync(new URL('assets/tools-opening-v94.js', root), 'utf8');
  const page = fs.readFileSync(new URL('reconcile.html', root), 'utf8');
  assert.match(worker, /part00/); assert.match(worker, /part08/);
  assert.match(ui, /\.multiple\s*=\s*'multiple'/);
  const bridgeAt = page.indexOf('opening-reconciler-v94-bridge.js');
  const uiAt = page.indexOf('tools-opening-v94.js');
  const initAt = page.indexOf('assets/tools.js');
  assert.ok(bridgeAt >= 0 && uiAt > bridgeAt && initAt > uiAt, 'v9.4 bridge/UI must load before tool initialization');
});
