import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('the smart whiteboard is registered and has local editing features', async () => {
  const [html, js, core, worker, admin] = await Promise.all([
    read('whiteboard.html'), read('assets/whiteboard.js'), read('assets/core.js'),
    read('worker/index.js'), read('assets/admin.js')
  ]);
  assert.match(html, /lang="ar" dir="rtl"/);
  assert.match(html, /assets\/brand-kit\.js/);
  assert.match(html, /assets\/whiteboard\.js/);
  for (const feature of ['mindmap', 'org', 'flow', 'swot']) assert.ok(js.includes('"' + feature + '"'), 'missing whiteboard template: ' + feature);
  for (const feature of ['wb-export-svg', 'wb-export-png', 'wb-import-json', 'wb-connect', 'wb-zoom-in', 'wb-zoom-out', 'wb-zoom-reset']) assert.ok(html.includes('id="' + feature + '"'));
  assert.ok(core.includes("id:'whiteboard',t:'استوديو الإبداع والتخطيط الذكي',u:'whiteboard.html'"));
  assert.ok(worker.includes('"whiteboard"'));
  assert.ok(admin.includes("whiteboard:'استوديو الإبداع والتخطيط الذكي'"));
});

test('certificate designer supports a brand-based A4 design and CSV batches', async () => {
  const [html, js, css, core, worker, admin] = await Promise.all([
    read('certificate-designer.html'), read('assets/certificate.js'), read('assets/certificate.css'),
    read('assets/core.js'), read('worker/index.js'), read('assets/admin.js')
  ]);
  assert.match(html, /assets\/brand-kit\.js/);
  assert.match(html, /assets\/certificate\.js/);
  assert.match(js, /function parseCsv/);
  assert.match(js, /cert-batch-print/);
  assert.match(js, /cert-export-svg/);
  assert.match(js, /cert-export-png/);
  assert.match(css, /@page cert-landscape/);
  assert.match(css, /@page cert-portrait/);
  assert.ok(core.includes("id:'certificates',t:'مصمم الشهادات',u:'certificate-designer.html'"));
  assert.ok(worker.includes('"certificates"'));
  assert.ok(admin.includes("certificates:'مصمم الشهادات'"));
});

test('brand kit analyzes logos in the browser and persists brands/projects locally', async () => {
  const js = await read('assets/brand-kit.js');
  assert.match(js, /indexedDB\.open/);
  assert.match(js, /getImageData/);
  assert.match(js, /image\/svg\+xml/);
  assert.match(js, /function saveBrand/);
  assert.match(js, /function saveProject/);
  assert.match(js, /function ownerKey/);
  assert.match(js, /ownerKey: scope/);
  assert.match(js, /item.ownerKey === ownerKey\(\)/);
  assert.match(js, /تُحلّل الصورة داخل المتصفح فقط/);
  assert.equal(js.includes('fetch('), false, 'logo processing must not upload the image');
});

test('brand kit validates stored logo data before CSS background and image preview use', async () => {
  const js = await read('assets/brand-kit.js');
  assert.match(js, /function safeLogoData\(value\)/);
  assert.match(js, /root\.style\.setProperty\("--brand-logo", logoData \?/);
  assert.match(js, /var logoData = safeLogoData\(state\.logoData\)/);
});

test('new design tools are disabled by default until an administrator grants access', async () => {
  const [worker, admin] = await Promise.all([read('worker/index.js'), read('assets/admin.js')]);
  assert.match(worker, /whiteboard: false, certificates: false/);
  assert.match(worker, /\["account_tree", "budget", "whiteboard", "certificates", "overtime", "team_tasks", "team_tasks_manage"\]\.includes\(id\) \? false : true/);
  assert.match(admin, /whiteboard:false,certificates:false/);
});