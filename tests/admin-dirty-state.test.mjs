import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin warns before leaving with unsaved access changes", async () => {
  const source = await readFile(new URL("../assets/admin.js", import.meta.url), "utf8");
  assert.match(source, /var registeredUsers=.*accessDirty=false/);
  assert.match(source, /function markAccessDirty\(\)/);
  assert.match(source, /window\.addEventListener\('beforeunload'/);
  assert.match(source, /توجد تغييرات غير محفوظة/);
  assert.match(source, /accessDirty=false;\$\('save-msg'\)\.textContent='تم حفظ صلاحيات الأعضاء والأسماء بنجاح/);
});

test("admin marks default and member permission edits as dirty and saves member profile fields directly", async () => {
  const source = await readFile(new URL("../assets/admin.js", import.meta.url), "utf8");
  assert.match(source, /access\.defaults\[id\]=value;markAccessDirty\(\)/);
  assert.match(source, /markAccessDirty\(\);\s*\}/);
  assert.match(source, /request\('\/api\/admin\/users\/profile','POST'/);
  assert.match(source, /jobTitle:jobTitleInput\.value\.trim\(\)/);
});

test("admin blocks recurring public reminders that expire before the first notification", async () => {
  const source = await readFile(new URL("../assets/admin.js", import.meta.url), "utf8");
  assert.match(source, /selectedRepeat&&expiresAt&&Date\.parse\(expiresAt\)<=Date\.now\(\)\+selectedRepeat\*60000/);
  assert.match(source, /تاريخ الانتهاء يسبق موعد أول إشعار متكرر/);
});
