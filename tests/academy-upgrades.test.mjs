import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const academyJs = await readFile(new URL('../assets/academy.js', import.meta.url), 'utf8');
const academyCss = await readFile(new URL('../assets/academy.css', import.meta.url), 'utf8');
const academyHtml = await readFile(new URL('../academy.html', import.meta.url), 'utf8');

test('academy.js has zero browser alert(), confirm(), prompt(), or inline reload onclick', () => {
  assert.doesNotMatch(academyJs, /\balert\s*\(/, 'Found alert() call');
  assert.doesNotMatch(academyJs, /\bconfirm\s*\(/, 'Found confirm() call');
  assert.doesNotMatch(academyJs, /\bwindow\.prompt\s*\(/, 'Found window.prompt() call');
  assert.doesNotMatch(academyJs, /\bprompt\s*\(/, 'Found prompt() call');
  assert.doesNotMatch(academyJs, /onclick="location\.reload\(\)"/, 'Found inline onclick reload');
  assert.ok(academyJs.includes('id="academy-reload-btn"'));
});

test('academy.js provides native <dialog> modals and accessible status banner helpers', () => {
  assert.ok(academyJs.includes('function openConfirmDialog(opts)'));
  assert.ok(academyJs.includes('function openPromptDialog(opts)'));
  assert.ok(academyJs.includes('function showAcademyNotice(message,type,durationMs)'));
  assert.ok(academyJs.includes("document.createElement('dialog')"));
  assert.ok(academyJs.includes("setAttribute('role','status')"));
  assert.ok(academyJs.includes("setAttribute('aria-live','polite')"));
  assert.ok(academyJs.includes('minLength:5'));
});

test('academy.js escapes dynamic values in lesson, quiz, diagnostic, and history views', () => {
  assert.ok(academyJs.includes('<span class="academy-tag">\'+esc(t.icon)+\' \'+esc(t.title)+\'</span>'));
  assert.ok(academyJs.includes('المدة: \'+Number(t.minutes||0)+\' دقيقة تقريباً'));
  assert.ok(academyJs.includes('data-action="quiz" data-id="\'+esc(t.id)+\'"'));
  assert.ok(academyJs.includes('data-action="lesson" data-id="\'+esc(t.id)+\'"'));
  assert.ok(academyJs.includes("<legend>'+(i+1)+'. '+esc(q[0])+'</legend>"));
  assert.ok(academyJs.includes('<span>\'+esc(o)+\'</span>'));
  assert.ok(academyJs.includes("<td>'+Number(a.score||0)+'%</td>"));
});

test('academy.js includes Arabic-normalized search and quick filters for key lists', () => {
  assert.ok(academyJs.includes('function normalizeAcademySearch(value)'));
  assert.ok(academyJs.includes('function wireAcademyCardFilter(opts)'));
  for (const id of [
    'academy-library-search',
    'academy-library-status-filter',
    'academy-studio-search',
    'academy-studio-status-filter',
    'academy-comp-search',
    'academy-comp-status-filter',
    'academy-review-search',
  ]) {
    assert.ok(academyJs.includes(id), `Missing filter element ${id}`);
  }
});

test('academy.html bumps cache versions to v9/v18 and academy.css includes v9 polish styles', () => {
  assert.ok(academyHtml.includes('assets/academy.css?v=9'));
  assert.ok(academyHtml.includes('assets/academy.js?v=18'));
  assert.ok(academyCss.includes('.academy-filter-bar'));
  assert.ok(academyCss.includes('.academy-toast-banner'));
  assert.ok(academyCss.includes('.academy-dialog'));
  assert.ok(academyCss.includes('.academy-btn-danger'));
});
