import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../assets/tools-recon-python.js', import.meta.url), 'utf8');

class FakeElement {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.listeners = Object.create(null);
    this.attributes = Object.create(null);
    this.dataset = Object.create(null);
    this.style = {};
    this.disabled = false;
    this.files = [];
    this.value = '';
    this.classList = {
      toggle: (name, enabled) => {
        this.attributes['class:' + name] = !!enabled;
      }
    };
    this._textContent = '';
  }
  set textContent(value) {
    this._textContent = value == null ? '' : String(value);
    this.children = [];
  }
  get textContent() {
    return this._textContent + this.children.map(child => child.textContent || '').join('');
  }
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  addEventListener(type, callback) {
    (this.listeners[type] ||= []).push(callback);
  }
  dispatch(type, event = {}) {
    for (const callback of this.listeners[type] || []) callback({ target: this, ...event });
  }
  click() {
    this.dispatch('click');
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  remove() {}
}

function find(root, predicate) {
  if (predicate(root)) return root;
  for (const child of root.children) {
    const result = find(child, predicate);
    if (result) return result;
  }
  return null;
}

test('preview renders without an out-of-scope render reference and enables matching', async () => {
  const requests = [];
  const document = {
    createElement: tag => new FakeElement(tag),
    body: new FakeElement('body')
  };
  const previewPayload = {
    files: [
      {
        side: 'A',
        file: 'first.xlsx',
        sheets: [{
          sheet: 'Sheet1',
          header_row: 1,
          issues: [],
          detected: { account: 1, amount: 2 },
          columns: [
            { column_index: 1, column_key: 'A', header: 'رقم الحساب', sample: ['1001'] },
            { column_index: 2, column_key: 'B', header: 'المبلغ', sample: ['250'] }
          ]
        }]
      },
      {
        side: 'B',
        file: 'second.xlsx',
        sheets: [{
          sheet: 'Sheet1',
          header_row: 1,
          issues: [],
          detected: { account: 1, amount: 2 },
          columns: [
            { column_index: 1, column_key: 'A', header: 'رقم الحساب', sample: ['1001'] },
            { column_index: 2, column_key: 'B', header: 'المبلغ', sample: ['250'] }
          ]
        }]
      }
    ]
  };
  const context = {
    window: {
      TG: {
        C: { 'رابط خادم الذكاء الاصطناعي': 'https://tools.example.test' },
        getIdToken: async () => 'test-id-token'
      }
    },
    document,
    Headers,
    FormData,
    Blob,
    URL,
    Promise,
    setTimeout,
    fetch: async (url, options) => {
      requests.push({ url, options });
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => previewPayload
      };
    }
  };
  vm.runInNewContext(source, context, { filename: 'tools-recon-python.js' });

  const root = new FakeElement('div');
  context.window.TG_RECON_PYTHON.mount(root);

  const inputs = [];
  const collectInputs = node => {
    if (node.tagName === 'INPUT') inputs.push(node);
    node.children.forEach(collectInputs);
  };
  collectInputs(root);
  const [inputA, inputB] = inputs.filter(input => input.type === 'file');
  assert.ok(inputA && inputB, 'both file inputs should be mounted');

  const left = new Blob(['left workbook']);
  Object.defineProperty(left, 'name', { value: 'first.xlsx' });
  const right = new Blob(['right workbook']);
  Object.defineProperty(right, 'name', { value: 'second.xlsx' });
  inputA.files = [left];
  inputB.files = [right];
  inputA.dispatch('change');
  inputB.dispatch('change');

  const previewButton = find(root, node => node.dataset.action === 'preview');
  const runButton = find(root, node => node.dataset.action === 'run');
  assert.ok(previewButton && runButton, 'preview and matching buttons should be mounted');

  assert.doesNotThrow(() => previewButton.click());
  await new Promise(resolve => setTimeout(resolve, 0));
  await new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://tools.example.test/api/python/matching/preview');
  assert.equal(previewButton.disabled, false);
  assert.equal(runButton.disabled, false, 'matching should be enabled after a successful preview');
  assert.ok(root.textContent.includes('معاينة الملفات وتعيين الأعمدة'));
});

test('reconciliation page loads the cache-busted Python matcher', () => {
  const html = fs.readFileSync(new URL('../reconcile.html', import.meta.url), 'utf8');
  assert.ok(html.includes('assets/tools-recon-python.js?v=4'));
});

test('async handlers call the render function through the mounted state', () => {
  assert.equal(source.includes('render(state);'), false);
  assert.ok(source.includes('state.render = render;'));
  assert.ok(source.includes('state.render();'));
});
