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


test("owner system settings are persisted centrally and applied to public appearance and access policy", async () => {
  const adminHtml = await readFile(new URL("../admin.html", import.meta.url), "utf8");
  const adminScript = await readFile(new URL("../assets/admin.js", import.meta.url), "utf8");
  const coreScript = await readFile(new URL("../assets/core.js", import.meta.url), "utf8");
  const worker = await readFile(new URL("../worker/index.js", import.meta.url), "utf8");
  assert.match(adminHtml, /data-admin-nav-target="general"/);
  assert.match(adminHtml, /data-admin-panel="general"/);
  assert.match(adminHtml, /id="sys-modules"/);
  assert.match(adminHtml, /id="sys-session-minutes"/);
  assert.match(adminHtml, /id="sys-default-font"/);
  assert.match(adminHtml, /id="sys-default-heading-font"/);
  assert.match(adminScript, /request\('\/api\/admin\/system-settings','PUT'/);
  assert.match(adminScript, /request\('\/api\/admin\/system-health','GET'/);
  assert.match(adminScript, /backup-completed/);
  assert.match(coreScript, /\/api\/system\/public-settings/);
  assert.match(coreScript, /site-name-logo/);
  assert.match(coreScript, /appearance\.defaultHeadingFont/);
  assert.match(worker, /SYSTEM_SETTINGS_KEY/);
  assert.match(worker, /defaultHeadingFont/);
  assert.match(worker, /if \(settings\.modules\[id\] === false/);
  assert.match(worker, /settings\.security\.sessionMinutes \* 60/);
  assert.match(worker, /settings\.security\.auditRetentionDays \* 86400/);
});
