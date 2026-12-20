import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const worker = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const admin = await readFile(new URL('../assets/admin.js', import.meta.url), 'utf8');
const page = await readFile(new URL('../overtime.html', import.meta.url), 'utf8');

test('overtime is a registered tool and defaults to denied', () => {
  assert.match(worker, /"transfer_memos", "overtime"/);
  assert.match(worker, /"budget", "whiteboard", "certificates", "overtime", "team_tasks", "team_tasks_manage"\]\s*\.includes\(id\) \? false : true/);
  assert.match(worker, /INTERNAL_PERMISSION_IDS = \[\.\.\.TOOL_IDS/);
});

test('system admin can assign overtime to any listed member account', () => {
  assert.match(admin, /overtime:'نظام الأجر الإضافي'/);
  assert.match(admin, /overtime:false/);
  assert.match(admin, /\/api\/admin\/permissions/);
});

test('system admin can assign overtime to internal staff accounts', () => {
  assert.match(admin, /internalToolLabels=\{[^}]*overtime:'نظام الأجر الإضافي'/);
  assert.match(admin, /\/api\/admin\/management-permissions/);
});

test('overtime page requires an authenticated account and explicit permission', () => {
  assert.match(page, /TG\.gate/);
  assert.match(page, /ids\.indexOf\(["']overtime["']\)/);
});
