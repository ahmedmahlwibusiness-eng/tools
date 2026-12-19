import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const widget = await readFile(new URL('../assets/assistant-widget.js', import.meta.url), 'utf8');
const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../assets/assistant-widget.css', import.meta.url), 'utf8');

test('assistant widget JavaScript parses successfully', () => {
  const file = new URL('../assets/assistant-widget.js', import.meta.url);
  const result = spawnSync(process.execPath, ['--check', file.pathname], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('global assistant is mounted through the shared core on authenticated pages', () => {
  assert.match(core, /function loadAssistantWidget\(\)/);
  assert.match(core, /loadAssistantWidget\(\)/);
  assert.match(widget, /tg-global-assistant/);
  assert.match(widget, /G\.loggedIn\(\)/);
});

test('assistant sends through existing ai_assistant permission and Gemini engine', () => {
  assert.match(widget, /toolId:\s*'ai_assistant'/);
  assert.match(widget, /AI\.ask\(prompt/);
  assert.match(widget, /G\.allowedIds\(\)/);
  assert.match(widget, /ai_assistant/);
});

test('contextual guides exist for the main tools', () => {
  for (const route of ['account-tree.html', 'pdf-to-excel.html', 'image-to-text.html', 'reconcile.html', 'budget.html', 'overtime.html', 'admin.html', 'academy.html', 'org-chart.html', 'member-status.html']) {
    assert.ok(widget.includes("'" + route + "'"), 'missing route guide: ' + route);
  }
  assert.match(widget, /pageContext\(\)/);
});

test('assistant context does not read form inputs or user-entered work data', () => {
  assert.doesNotMatch(widget, /querySelectorAll\(['"](?:input|textarea|select)/);
  assert.doesNotMatch(widget, /localStorage|sessionStorage/);
});

test('assistant output is inserted as plain text and widget is responsive', () => {
  assert.match(widget, /body\.textContent\s*=/);
  assert.match(widget, /answerBody\.textContent\s*=/);
  assert.match(css, /@media\(max-width:540px\)/);
  assert.match(css, /prefers-reduced-motion/);
});


test('outside pointer click closes the assistant without hijacking focus', () => {
  assert.match(widget, /addEventListener\\('pointerdown'/);
  assert.match(widget, /!root\\.contains\\(event\\.target\\)/);
  assert.match(widget, /closePanel\\(false\\)/);
});

test('assistant responses are typed by grapheme and step lists use a separate message', () => {
  assert.match(widget, /function typeText\\(target, text\\)/);
  assert.match(widget, /Intl\\.Segmenter/);
  assert.match(widget, /window\\.setTimeout\\(tick, 11\\)/);
  assert.match(widget, /renderAssistantAnswer\\(answer, !!result\\.truncated\\)/);
  assert.match(widget, /className = 'tg-assistant-message is-assistant' \\+ \\(section\\.type === 'steps'/);
  assert.ok(widget.includes("className = 'tg-assistant-step-list'"));
  assert.match(css, /\\.tg-assistant-message\\.is-steps/);
  assert.match(css, /\\.tg-assistant-step-number/);
});

test('assistant prompt requests a separate numbered execution section only when useful', () => {
  assert.match(widget, /قسم مستقل بعنوان «خطوات التنفيذ»/);
  assert.match(widget, /لا تنشئ قائمة خطوات شكلية/);
});
