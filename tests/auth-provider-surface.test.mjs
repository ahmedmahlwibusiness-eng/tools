import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');

test('internal username/password authentication is the default tools login', () => {
  assert.ok(core.includes("/api/auth/internal/login"));
  assert.ok(core.includes("/api/auth/internal/reset"));
  assert.ok(core.includes("/api/auth/internal/change-password"));
  assert.match(core, /اسم المستخدم وكلمة المرور اللذين أنشأهما مدير النظام/);
  assert.match(core, /نسيت كلمة المرور/);
  assert.doesNotMatch(core, /حساب جديد|إنشاء حساب مجاني/);
});

test('hidden recovery fields do not block the active login form and connection errors are visible', () => {
  const start = core.indexOf("var mode='login',msg=");
  const end = core.indexOf("slot.appendChild(form);", start);
  assert.ok(start >= 0 && end > start, 'login form block is present');
  assert.match(core.slice(start, end), /'class':'auth-card',novalidate:true,onsubmit/);
  assert.ok(core.includes('تعذّر الاتصال بخادم تسجيل الدخول'));
});

test('internal sessions use server-issued tokens and bypass Firebase member tracking', () => {
  assert.ok(core.includes('session.internal===true&&session.token'));
  assert.ok(core.includes('if(session&&session.internal===true)return Promise.resolve();'));
  assert.ok(core.includes("/api/auth/internal/logout"));
  assert.ok(!core.includes('recordMember(session.id)'));
});
