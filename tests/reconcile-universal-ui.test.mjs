import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');

test('reconciliation page remains behind the existing rec tool gate and loads the hub', () => {
  const page = read('reconcile.html');
  assert.match(page, /data-tool="rec"/);
  assert.match(page, /assets\/tools-reconcile-hub\.js\?v=\d+/);
  assert.match(page, /assets\/core\.js\?v=\d+/);
  assert.match(page, /محرك المطابقة الشامل/);
  assert.ok(!page.includes('data-tool="universal-reconciler"'), 'do not create an unregistered permission id');
  assert.doesNotMatch(page, /rc-page-intro/);
  assert.match(page, /reconcile-page/);
});

test('reconciliation hub embeds the reconciler without ResizeObserver feedback loops', () => {
  const hub = read('assets/tools-reconcile-hub.js');
  assert.match(hub, /محرك المطابقة الشامل/);
  assert.match(hub, /universal-reconciler-v15\.3\.html\?v=\d+/);
  assert.match(hub, /tg-universal-reconciler-height/);
  assert.match(hub, /routeName === 'reconcile'/);
  assert.match(hub, /canonicalPath \+ g\.location\.search \+ g\.location\.hash/);
  assert.match(hub, /event\.source !== universalFrame\.contentWindow/);
  assert.match(hub, /applyFrameHeight/);
  assert.doesNotMatch(hub, /new ResizeObserver/, 'hub must not attach a second ResizeObserver to iframe documentElement/body');
  assert.doesNotMatch(hub, /rc-mode-switch|rc-mode-tab|Universal Reconciler v15\.3/);
});

test('embedded reconciler measures main safely, avoids vh feedback, and has valid JS', () => {
  const source = read('assets/reconcile-v15.3/universal-reconciler-v15.3.html');
  assert.match(source, /<h1>محرك المطابقة الشامل<\/h1>/);
  assert.doesNotMatch(source, /Universal Reconciler v15\.3/);
  assert.match(source, /enforceCenterEmbed/);
  assert.match(source, /syncCenterAppearance/);
  assert.match(source, /measureContentHeight/);
  assert.match(source, /scheduleEmbeddedHeight/);
  assert.match(source, /tg-universal-reconciler-height/);
  assert.match(source, /protectWorkbookFormulas/);
  assert.match(source, /rowSourceDisplay/);
  assert.match(source, /SEMANTIC_COLUMN_DEFS/);
  assert.match(source, /SOURCE_SEMANTIC_FIELDS/);
  assert.match(source, /sourceSemanticProfiles/);
  assert.match(source, /data-source-semantic/);
  assert.match(source, /buildUnifiedSemanticPreview/);
  assert.match(source, /renderUnifiedSemanticPreview/);
  assert.match(source, /معاينة الكشف الدلالي الموحد للطرف/);
  assert.match(source, /renderSourceSemanticEditor\\(\\)/);
  assert.match(source, /data-source-semantic-sheet/);
  assert.match(source, /filter\(x=>!x\.part\.off\)/);
  assert.match(source, /const semanticEditors = side===0 \\? renderSourceSemanticEditor\\(\\) : ''/);
  assert.doesNotMatch(source, /تعريف أنواع الأعمدة بعد رفع الملفات/);
  assert.doesNotMatch(source, /\$\('btnApplySemantic'\)/);
  assert.match(source, /تعريف أعمدة هذه الورقة يدوياً/);
  assert.ok(source.includes('الملف:</b>'));
  assert.ok(source.includes('الورقة:</b>'));
  assert.match(source, /أسماء الأعمدة المكتشفة/);
  assert.match(source, /الربط النهائي للكشف الموحد مع محرك المطابقة/);
  assert.match(source, /هذا ليس تعريفاً جديداً لكل ملف/);
  assert.match(source, /sourceKey: JSON\.stringify/);
  assert.match(source, /Per-source manual semantic profiles/);

  assert.match(source, /data-semantic-side/);
  assert.match(source, /applySemanticColumnMapping/);
  assert.match(source, /semanticNetIndex/);
  assert.match(source, /رقم الحساب التحليلي/);
  assert.match(source, /semantic-preview-wrap/);
  assert.match(source, /معاينة المصدر كما هو/);
  assert.match(source, /syncSemanticPreview/);
  assert.match(source, /autoLinkSemanticCounterpart/);
  assert.match(source, /getSemanticDisplayColumns/);
  assert.match(source, /semantic-derived-head/);
  assert.match(source, /معرّف: /);
  assert.match(source, /semanticExtras\.map/);
  assert.match(source, /data-preview-col/);
  assert.match(source, /appendFormalFooter/);
  assert.doesNotMatch(source, /max-height:\s*66vh/, 'avoid vh height feedback inside auto-sized iframe');
  assert.doesNotMatch(source, /heightObserver\.observe\(document\.body\)/, 'observe main instead of body/documentElement');
  for (let i = 1; i <= 5; i++) {
    const oldChunk = path.join(repo, 'assets/reconcile-v15.3/universal-reconciler-v15.3.part0' + i);
    assert.ok(!fs.existsSync(oldChunk), 'legacy gzip chunk should be removed: ' + oldChunk);
  }
  for (const script of [...source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]) {
    execFileSync(process.execPath, ['--check'], { input: script[1], stdio: ['pipe', 'pipe', 'pipe'] });
  }
});

test('catalog card uses the existing reconciliation permission and route', () => {
  const core = read('assets/core.js');
  assert.match(core, /\{id:'rec',t:'مطابقة الحسابات',u:'reconcile\.html'/);
  assert.match(core, /id:'core_accounting'[\s\S]*?'rec'[\s\S]*?'pdf'[\s\S]*?'ocr'/);
  const index = read('index.html');
  assert.match(index, /assets\/core\.js\?v=\d+/);
});
