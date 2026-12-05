import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');

test('only Google OAuth is exposed by the tools login UI', () => {
  assert.match(core, /new firebase\.auth\.GoogleAuthProvider\(\)/);
  assert.match(core, /function linkGoogleButton\(/);
  assert.match(core, /المتابعة باستخدام Google/);
  assert.doesNotMatch(core, /OAuthProvider\s*\(/);
  assert.doesNotMatch(core, /microsoft\.com/i);
  assert.doesNotMatch(core, /المتابعة باستخدام Microsoft|ربط حساب Microsoft/i);
});

test('email/password sign-up sends the Firebase ID token to member tracking', () => {
  assert.match(core, /saveSdkSession\(user\)\.then\(function\(token\)\{return recordMember\(token\)\}\)/);
  assert.doesNotMatch(core, /recordMember\(session\.id\)/);
});
