import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [page, script, styles, core, admin, worker] = await Promise.all([
  read('../forms-center.html'),
  read('../assets/forms-center.js'),
  read('../assets/forms-center.css'),
  read('../assets/core.js'),
  read('../assets/admin.js'),
  read('../worker/index.js')
]);

test('Forms Center is permission-gated and registered as a first-class tool', () => {
  assert.ok(core.includes("{id:'forms_center',t:'مركز النماذج والمستندات',u:'forms-center.html'"));
  assert.ok(core.includes("'forms-center.html'"), 'the common header must provide the return-to-tools action');
  assert.ok(worker.includes('"forms_center"'), 'the Worker must include Forms Center in its authoritative tool permissions');
  assert.ok(admin.includes("forms_center:'مركز النماذج والمستندات'"));
  assert.ok(admin.includes('forms_center:true'));
  assert.ok(script.includes('data.tools.forms_center !== true'));
  assert.ok(script.includes('TG.getIdToken'));
  assert.ok(page.includes('assets/core.js?v=81'));
  assert.ok(page.includes('assets/forms-center.js?v=1'));
});

test('the first release contains practical Arabic workplace templates', () => {
  for (const id of ['leave','memo','maintenance','purchase','handover','incident','expense']) {
    assert.ok(script.includes('id:"' + id + '"'), 'missing workplace form template: ' + id);
  }
  for (const label of ['طلب إجازة','مذكرة داخلية','طلب صيانة','طلب شراء','محضر استلام وتسليم','بلاغ واقعة أو ملاحظة','طلب صرف / تسوية عهدة']) {
    assert.ok(script.includes(label), 'missing visible form label: ' + label);
  }
});

test('drafts are stored locally per authenticated account and not sent to a Forms API', () => {
  assert.ok(script.includes('tg:forms-center:v1:'));
  assert.ok(script.includes('crypto.subtle.digest'));
  assert.ok(script.includes('localStorage.setItem(storageKey'));
  assert.ok(script.includes('localStorage.getItem(storageKey'));
  assert.ok(!script.includes('/api/forms'));
  assert.ok(!script.includes('method: "POST"'));
  assert.ok(!script.includes('method: "PUT"'));
  assert.ok(!script.includes('innerHTML'));
});

test('document preview uses safe text nodes and exposes print-to-A4 output', () => {
  assert.ok(script.includes('preview = $("forms-preview-panel")'));
  assert.ok(script.includes('$("forms-preview-panel").classList.remove("is-hidden")'));
  assert.ok(script.includes('$("forms-preview").addEventListener("click", showPreview)'));
  assert.ok(script.includes('preview.textContent = ""'));
  assert.ok(script.includes('node("span", "", value)'));
  assert.ok(script.includes('window.print()'));
  assert.ok(styles.includes('@page{size:A4'));
  assert.ok(styles.includes('@media print'));
  assert.ok(page.includes('id="forms-preview-panel"'));
  assert.ok(page.includes('id="forms-print"'));
});

test('the interface discloses local-only draft storage and non-official draft numbering', () => {
  assert.ok(page.includes('المسودات تُحفظ محلياً في هذا المتصفح وعلى هذا الجهاز فقط'));
  assert.ok(script.includes('DRAFT-'));
  assert.ok(script.includes('لا تعد اعتماداً رسمياً'));
  assert.ok(page.includes('لا يمثل رقماً رسمياً'));
});
