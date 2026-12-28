import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const bridgeSource = fs.readFileSync(new URL('../assets/opening-reconciler-v94-bridge.js', import.meta.url), 'utf8');
function makeHarness() {
  const nodes = [];
  const status = { children: [], textContent: '', attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, appendChild(item) { this.children.push(item); } };
  const links = [];
  class FakeWorker {
    constructor(url, options) { this.url = url; this.options = options; this.sent = []; nodes.push(this); }
    postMessage(message, transfer) { this.sent.push({ message, transfer }); }
    terminate() { this.terminated = true; }
  }
  const document = {
    currentScript: { src: 'https://example.test/tools/assets/opening-reconciler-v94-bridge.js?v=1' },
    baseURI: 'https://example.test/tools/',
    querySelector(selector) { return selector === '.rc-v94 [data-opening-v94-status]' ? status : null; },
    createElement() { const item = { style: {}, setAttribute() {}, appendChild() {}, textContent: '', href: '', download: '', className: '', click() { this.clicked = true; } }; links.push(item); return item; },
    createTextNode(text) { return { textContent: text }; }
  };
  const window = { Worker: FakeWorker };
  const context = { window, document, Worker: FakeWorker, URL, Blob, ArrayBuffer, Uint8Array, Promise, Error, console, setTimeout, clearTimeout };
  vm.runInNewContext(bridgeSource, context, { filename: 'opening-reconciler-v94-bridge.js' });
  return { api: window.TG_OPENING_V94, worker: () => nodes[0], status, links };
}
function validWorkbookBuffer() {
  const bytes = new Uint8Array(40);
  bytes.set([0x50, 0x4b, 0x03, 0x04], 0); bytes.set([0x50, 0x4b, 0x05, 0x06], 18);
  return bytes.buffer;
}
function complete(worker, id, result = {}) {
  worker.onmessage({ data: { type: 'pipeline_done', id, result: { ok: true, matches: [], coverage: { ok: true }, ...result },
    summary: { bytes: 40, sheets: 5, charts: 3, validations: 4, sha256: null }, buffer: validWorkbookBuffer() } });
}
test('run transfers local file buffers and resolves a verified result', async () => {
  const h = makeHarness(), leftBytes = new Uint8Array([1,2,3]).buffer, rightBytes = new Uint8Array([4,5,6]).buffer;
  const promise = h.api.run([{ name: 'old.xlsx', bytes: leftBytes }], [{ name: 'new.xlsx', bytes: rightBytes }]);
  const w = h.worker(), sent = w.sent[0];
  assert.equal(w.url, 'https://example.test/tools/assets/opening-reconciler-v94-worker.js?v=2');
  assert.equal(sent.message.type, 'run_pipeline');
  assert.equal(sent.message.payload.left[0].name, 'old.xlsx');
  assert.equal(sent.message.payload.right[0].name, 'new.xlsx');
  assert.equal(sent.message.files.length, 2); assert.equal(sent.transfer.length, 2);
  complete(w, sent.message.id, { version: '9.4' });
  assert.equal((await promise).version, '9.4');
});
test('manual approval is sent to the persistent Python worker', async () => {
  const h = makeHarness(), promise = h.api.approve(12, 'RIGHT-17'), w = h.worker(), message = w.sent[0].message;
  assert.equal(message.type, 'approve_review'); assert.equal(message.payload.matchId, 12); assert.equal(message.payload.candidateUid, 'RIGHT-17');
  complete(w, message.id, { version: '9.4', reviewed: true });
  assert.equal((await promise).reviewed, true);
});
test('download link is available only after a verified workbook has been received', async () => {
  const h = makeHarness(), promise = h.api.run([{ name: 'a.xlsx', bytes: new Uint8Array([1]).buffer }], [{ name: 'b.xlsx', bytes: new Uint8Array([2]).buffer }]);
  const w = h.worker(), message = w.sent[0].message; complete(w, message.id); await promise;
  assert.equal(await h.api.downloadReport(), true);
  const anchor = h.links[0];
  assert.ok(anchor, 'download anchor should be created');
  assert.equal(anchor.download, 'تقرير_مطابقة_الأرصدة_الافتتاحية_v9.4.xlsx');
  assert.equal(anchor.clicked, true, 'clicking the download button should start the file download');
  assert.equal(h.status.children.includes(anchor), true, 'a visible retry link should remain available');
});
