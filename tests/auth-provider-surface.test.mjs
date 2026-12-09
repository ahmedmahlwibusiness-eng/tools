import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');

test('internal username/password authentication is the default tools login', () => {
  assert.match(core, /api\\/auth\\/internal\\/login/);
  assert.match(core, /api\\/auth\\/internal\\/reset/);
  assert.match(core, /api\\/auth\\/internal\\/change-password/);
  assert.match(core, /اسم المستخدم وكلمة المرور اللذين أنشأهما مدير النظام/);
  assert.match(core, /نسيت كلمة المرور/);
  assert.doesNotMatch(core, /حساب جديد|إنشاء حساب مجاني/);
});

test('internal sessions use server-issued tokens and bypass Firebase member tracking', () => {
  assert.match(core, /session\\.internal===true&&session\\.token/);
  assert.match(core, /if\\(session&&session\\.internal===true\\)return Promise\\.resolve\\(\\)/);
  assert.match(core, /api\\/auth\\/internal\\/logout/);
  assert.doesNotMatch(core, /recordMember\\(session\\.id\\)/);
});
