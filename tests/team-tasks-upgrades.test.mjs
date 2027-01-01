import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('team-tasks.js has zero innerHTML and zero alert calls', async () => {
  const script = await read('../assets/team-tasks.js');
  assert.equal(script.includes('.innerHTML'), false, 'innerHTML must not be used in team-tasks.js');
  assert.equal(/\balert\s*\(/.test(script), false, 'alert() must not be used in team-tasks.js');
  assert.ok(script.includes('tt-detail-status'), 'inline detail status element expected');
});

test('team-tasks.js and team-tasks.css are cleanly formatted multi-line files', async () => {
  const script = await read('../assets/team-tasks.js');
  const css = await read('../assets/team-tasks.css');
  assert.ok(script.split('\n').length > 100, 'team-tasks.js should be multi-line formatted');
  assert.ok(css.split('\n').length > 40, 'team-tasks.css should be multi-line formatted');
});

test('team-tasks supports clickable KPI stat filters and overdue highlighting', async () => {
  const script = await read('../assets/team-tasks.js');
  const css = await read('../assets/team-tasks.css');
  assert.ok(script.includes('aria-pressed'));
  assert.ok(script.includes('data-stat-filter'));
  assert.ok(script.includes('is-active'));
  assert.ok(script.includes('is-overdue'));
  assert.ok(css.includes('.tt-stat.is-active'));
  assert.ok(css.includes('.tt-task.is-overdue'));
  assert.ok(css.includes('.tt-pill.overdue'));
});

test('team-tasks.html exposes extra filters and bumped cache versions', async () => {
  const html = await read('../team-tasks.html');
  assert.ok(html.includes('id="tt-priority-filter"'));
  assert.ok(html.includes('id="tt-dept-filter"'));
  assert.ok(html.includes('id="tt-assignee-filter"'));
  assert.ok(html.includes('id="tt-hide-approved"'));
  assert.ok(html.includes('assets/team-tasks.css?v=2'));
  assert.ok(html.includes('assets/team-tasks.js?v=2'));
});
