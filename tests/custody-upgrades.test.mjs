import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('custody.js has zero innerHTML, alert, confirm, and prompt calls', async () => {
  const js = await read('../assets/custody.js');
  assert.equal(js.includes('.innerHTML'), false, 'innerHTML must not be used');
  assert.equal(/\balert\s*\(/.test(js), false, 'alert() must not be used');
  assert.equal(/\bconfirm\s*\(/.test(js), false, 'confirm() must not be used');
  assert.equal(/\bprompt\s*\(/.test(js), false, 'prompt() must not be used');
  assert.ok(js.includes('function openConfirmDialog('));
  assert.ok(js.includes('function openPromptDialog('));
});

test('custody main tables include Arabic-normalized instant search and document filters', async () => {
  const js = await read('../assets/custody.js');
  assert.ok(js.includes('function normalizeCustodySearch('));
  assert.ok(js.includes("id:'custody-emp-search'"));
  assert.ok(js.includes("id:'custody-item-search'"));
  assert.ok(js.includes("id:'custody-doc-search'"));
  assert.ok(js.includes("id:'custody-doc-type-filter'"));
  assert.ok(js.includes("id:'custody-doc-from'"));
  assert.ok(js.includes("id:'custody-doc-to'"));
  assert.ok(js.includes('custody-filter-count'));
});

test('custody includes employee clearance certificate dialog and print signatures', async () => {
  const js = await read('../assets/custody.js');
  const css = await read('../assets/custody.css');
  assert.ok(js.includes('async function openEmployeeClearance('));
  assert.ok(js.includes('إخلاء طرف'));
  assert.ok(js.includes('خالي الطرف — لا توجد عهد قائمة'));
  assert.ok(js.includes('توجد عهد قائمة لم تُسلَّم بعد'));
  assert.ok(js.includes('الموظف المستلم / المسلّم'));
  assert.ok(js.includes('أمين العهدة'));
  assert.ok(js.includes('الشؤون الإدارية'));
  assert.ok(css.includes('.custody-clearance-sheet'));
  assert.ok(css.includes('.custody-clearance-verdict.is-cleared'));
  assert.ok(css.includes('.custody-clearance-verdict.has-balance'));
});

test('custody.html bumps cache versions for upgraded JS and CSS', async () => {
  const html = await read('../custody.html');
  assert.ok(html.includes('assets/custody.css?v=46'));
  assert.ok(html.includes('assets/custody.js?v=70'));
});
