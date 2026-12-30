import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');

test('reconciliation page remains behind the existing rec tool gate and loads the new hub', () => {
  const page = read('reconcile.html');
  assert.match(page, /data-tool="rec"/);
  assert.match(page, /assets\/tools-reconcile-hub\.js\?v=5/);
  assert.match(page, /assets\/core\.js\?v=92/);
  assert.match(page, /مطابقة الحسابات/);
  assert.ok(!page.includes('data-tool="universal-reconciler"'), 'do not create an unregistered permission id');
  assert.doesNotMatch(page, /rc-page-intro|مطابقة الحسابات<\\/h1>/);
  assert.match(page, /reconcile-page/);\n  const worker = read('worker/index.js');\n  assert.match(worker, /upstreamPath === \"reconcile\" \? \"reconcile.html\"/);

});

test('reconciliation hub exposes only Universal v15.3 and preserves the canonical iframe route', () => {
  const hub = read('assets/tools-reconcile-hub.js');
  assert.match(hub, /Universal Reconciler v15\.3/);
  assert.match(hub, /universal-reconciler-v15\.3\.html\?v=2/);
  assert.match(hub, /tg-universal-reconciler-height/);
  assert.match(hub, /routeName === 'reconcile'/);
  assert.match(hub, /canonicalPath \+ g\.location\.search \+ g\.location\.hash/);
  assert.match(hub, /event\.source !== universalFrame\.contentWindow/);
  assert.doesNotMatch(hub, /rc-mode-switch|rc-mode-tab|مطابقة الأرصدة الافتتاحية|Python · v0\.6\.7/);
  // The old engines remain in the repository; they are simply no longer offered in this UI.
  assert.ok(fs.existsSync(path.join(repo, 'assets/tools-recon-python.js')));
  assert.ok(fs.existsSync(path.join(repo, 'assets/opening-reconciler-v94-bridge.js')));
});
test('compressed app is the v15.3 source and inherits the center appearance', () => {
  const wrapper = read('assets/reconcile-v15.3/universal-reconciler-v15.3.html');
  const hub = read('assets/tools-reconcile-hub.js');
  assert.match(wrapper, /DecompressionStream\('gzip'\)/);
  assert.match(wrapper, /universal-reconciler-v15\.3\.part/);
  const chunks = [1, 2, 3, 4, 5].map(number => {
    const name = 'assets/reconcile-v15.3/universal-reconciler-v15.3.part' + String(number).padStart(2, '0');
    return fs.readFileSync(path.join(repo, name));
  });
  const source = gunzipSync(Buffer.concat(chunks)).toString('utf8');
  assert.match(source, /Universal Reconciler v15\.3/);
  assert.match(source, /الإصدار 15\.3/);
  assert.match(source, /window\.parent\.location\.pathname\.split\('\/'\)\.pop\(\) === 'reconcile\.html'/);
  assert.match(source, /syncCenterAppearance/);
  assert.match(source, /--primary':'--c1/);
  assert.match(source, /tg-universal-reconciler-height/);
  assert.doesNotMatch(source, /btnTheme/);
  // The wrapper applies a presentation-only export patch; the matching engine stays untouched.
  assert.match(wrapper, /sourceNamesForSide/);
  assert.match(wrapper, /partyTitle\('الطرف الأول'/);
  assert.match(wrapper, /partyTitle\('الطرف الثاني'/);
  assert.match(wrapper, /getColumn\(3\)\.hidden = true/);
  assert.match(wrapper, /getColumn\(8\)\.hidden = true/);
  assert.match(source, /'المصدر 1'.*'المرجع 1'/);
  assert.match(source, /'المصدر 2'.*'المرجع 2'/);
  assert.match(wrapper, /tg-reconcile-usability-fix/);
  assert.match(wrapper, /input\[type="file"\]/);
  assert.match(wrapper, /pointer-events:auto!important/);
  assert.match(hub, /fitNativeFrame/);
  assert.match(hub, /Math\.min\(1250/);
  for (const script of [...source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]) {
    execFileSync(process.execPath, ['--check'], { input: script[1], stdio: ['pipe', 'pipe', 'pipe'] });
  }
});

test('catalog card uses the existing reconciliation permission and new name', () => {
  const core = read('assets/core.js');
  assert.match(core, /\{id:'rec',t:'مطابقة الحسابات',u:'reconcile\.html'/);
  assert.match(core, /ids:\['pdf','ocr','rec'\]/);
  const index = read('index.html');
  assert.match(index, /assets\/core\.js\?v=92/);
});
