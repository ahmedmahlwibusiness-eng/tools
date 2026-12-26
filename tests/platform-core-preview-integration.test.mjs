import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [worker, api, store, wrangler, adminPage, adminScript, adminStyles] = await Promise.all([
  read('../worker/index.js'),
  read('../worker/platform-core-preview-api.mjs'),
  read('../worker/platform-core-preview-store.mjs'),
  read('../worker/wrangler.toml'),
  read('../platform-admin.html'),
  read('../assets/platform-admin.js'),
  read('../assets/platform-admin.css')
]);

test('Preview platform routes authenticate first and require the current system owner', () => {
  const route = worker.indexOf('if (url.pathname.startsWith("/api/platform-core/preview/"))');
  assert.ok(route >= 0);
  const routeBlock = worker.slice(route, route + 1100);
  assert.ok(routeBlock.includes('await authenticated(request, env)'));
  assert.ok(routeBlock.includes('const isMemberAccountClaim = request.method === "POST"'));
  assert.ok(routeBlock.includes('"/api/platform-core/preview/account-link-claims/inspect"'));
  assert.ok(routeBlock.includes('"/api/platform-core/preview/account-link-claims/complete"'));
  assert.ok(routeBlock.includes('? await authenticatedForAccountLinkClaim(request, env)'));
  assert.ok(routeBlock.includes(': await authenticated(request, env)'));
  assert.ok(routeBlock.includes('!isMemberAccountClaim && !canManageMemberPermissions(platformActor, env)'));
  assert.ok(routeBlock.includes('handlePlatformCorePreviewRequest(request, env, platformActor)'));
});

test('one-time owner invitation can verify an authenticated account without enrolling it in legacy member access', () => {
  const auth = worker.slice(
    worker.indexOf('async function authenticatedForAccountLinkClaim(request, env)'),
    worker.indexOf('async function authenticated(request, env)')
  );
  assert.ok(auth.includes('await verifyFirebaseToken(token'));
  assert.ok(auth.includes('claims.email_verified !== true'));
  assert.ok(auth.includes('accountStatus !== "active"'));
  assert.ok(auth.includes('approvalStatus === "rejected"'));
  assert.ok(auth.includes('MEMBER_REQUEST_PREFIX + uid'));
  assert.ok(auth.includes('application.status === "rejected"'));
  assert.ok(auth.includes('possession of the invitation plus a verified login authorizes this link only'));
  assert.ok(!auth.includes('throw new Error("طلب عضويتك قيد مراجعة الإدارة.'));
  assert.ok(!auth.includes('if (approvalStatus !== "approved")'));
  const ordinaryAuth = worker.slice(
    worker.indexOf('async function authenticated(request, env)'),
    worker.indexOf('async function academyLearnerProfile')
  );
  assert.ok(ordinaryAuth.includes('if (approvalStatus !== "approved")'));
  assert.ok(ordinaryAuth.includes('if (!member)'));
});

test('Preview platform API has an explicit mode gate and never falls back to legacy stores', () => {
  assert.ok(api.includes("env.PLATFORM_CORE_PREVIEW_MODE || '') !== '1'"));
  assert.ok(api.includes('env.PLATFORM_CORE_PREVIEW_DB'));
  assert.ok(api.includes('new D1PlatformCorePreviewStore(env.PLATFORM_CORE_PREVIEW_DB)'));
  assert.ok(!api.includes('ACCESS_KV'));
  assert.ok(!api.includes('CUSTODY_STORE'));
  assert.ok(!api.includes('TEAM_TASK_STORE'));
  assert.ok(!api.includes('TRANSFER_MEMO_STORE'));
});

test('D1 adapter requires a dedicated marker and optimistic revision check', () => {
  assert.ok(store.includes('tools-center-platform-core-preview-v1'));
  assert.ok(store.includes('platform_core_preview_meta'));
  assert.ok(store.includes('platform_core_preview_state'));
  assert.ok(store.includes('WHERE state_id = ? AND revision = ?'));
  assert.ok(store.includes('preview_database_marker_mismatch'));
  assert.ok(store.includes('preview_revision_conflict') || store.includes('conflict: true'));
});

test('Preview mode stays out of production and D1 is bound only to the dedicated Preview section', () => {
  const productionConfig = wrangler.split('[previews.vars]')[0];
  const previewConfig = wrangler.split('[previews.vars]')[1] || '';
  const previewD1Sections = previewConfig.split('[[previews.d1_databases]]').length - 1;
  const previewD1Config = (previewConfig.split('[[previews.d1_databases]]')[1] || '')
    .split(String.fromCharCode(10) + '[')[0];

  assert.ok(!productionConfig.includes('PLATFORM_CORE_PREVIEW_MODE'));
  assert.ok(!productionConfig.includes('PLATFORM_CORE_PREVIEW_DB'));
  assert.ok(previewConfig.includes('PLATFORM_CORE_PREVIEW_MODE = "1"'));
  assert.equal(previewD1Sections, 1);
  assert.match(previewD1Config, /^binding = "PLATFORM_CORE_PREVIEW_DB"$/m);
  assert.match(previewD1Config, /^database_name = "preview-test"$/m);
  assert.match(previewD1Config, /^database_id = "[0-9a-f-]{36}"$/im);
  assert.match(previewD1Config, /^migrations_dir = "migrations-platform-core-preview"$/m);
  assert.ok(!wrangler.split(String.fromCharCode(10)).some(line => line.trim() === '[[d1_databases]]'));
});
test('the platform administration screen uses the shared theme and owner navigation only', () => {
  assert.ok(adminPage.includes('assets/platform-admin.css'));
  assert.ok(adminPage.includes('assets/platform-admin.js'));
  assert.ok(adminPage.includes('dir="rtl"'));
  assert.ok(adminPage.includes('noindex'));
  assert.ok(adminScript.includes("TG.loggedIn()"));
  assert.ok(adminScript.includes("TG.getIdToken()"));
  assert.ok(adminScript.includes("else if (key === 'selected') node.selected = value === true"));
  assert.ok(adminScript.includes('/groups'));
  assert.ok(adminScript.includes('/workspaces/'));
  assert.ok(adminScript.includes('/permission-grants'));
  assert.ok(adminStyles.includes('var(--c1)'));
  assert.ok(adminStyles.includes('var(--c2)'));
  assert.ok(adminStyles.includes('var(--card)'));
  assert.ok(adminPage.includes('PLATFORM_CORE_PREVIEW_DB'));
});

test('admin navigation link is visible only after the system owner context is confirmed', async () => {
  const page = await read('../admin.html');
  const js = await read('../assets/admin.js');
  assert.ok(page.includes('id="platform-core-admin-link"'));
  assert.ok(js.includes("var platformCoreLink=$('platform-core-admin-link')"));
  assert.ok(js.includes("platformCoreLink.hidden=!(adminContext.canManageMemberPermissions===true)"));
});
