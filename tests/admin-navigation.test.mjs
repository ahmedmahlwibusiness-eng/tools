import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
const adminJs = readFileSync(new URL('../assets/admin.js', import.meta.url), 'utf8');
const modernCss = readFileSync(new URL('../assets/admin-modern.css', import.meta.url), 'utf8');

function matches(source, pattern) {
  return [...source.matchAll(pattern)];
}

test('admin sidebar is the single navigation source with six unique sections', () => {
  const keys = matches(html, /data-admin-nav-target="([^"]+)"/g).map((match) => match[1]);
  assert.deepEqual(keys, ['home', 'accounts', 'access', 'system', 'general', 'reminders']);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(html.includes('data-admin-tab'), false);
  assert.equal(html.includes('admin-summary-card'), false);
});

test('every navigation key has exactly one content panel', () => {
  const keys = matches(html, /data-admin-panel="([^"]+)"/g).map((match) => match[1]);
  assert.deepEqual(keys, ['home', 'accounts', 'system', 'access', 'reminders', 'general']);
  assert.equal(new Set(keys).size, keys.length);
});

test('member management is grouped under Accounts, not Permissions', () => {
  const accountsStart = html.indexOf('data-admin-panel="accounts"');
  const systemStart = html.indexOf('data-admin-panel="system"');
  const memberPanel = html.indexOf('id="member-permissions-panel"');
  const managementPermissions = html.indexOf('id="management-permissions-panel"');
  const memberDefaults = html.indexOf('id="member-defaults-panel"');

  assert.ok(accountsStart >= 0 && systemStart > accountsStart);
  assert.ok(memberPanel > accountsStart && memberPanel < systemStart);
  assert.ok(managementPermissions > html.indexOf('data-admin-panel="access"'));
  assert.ok(memberDefaults > html.indexOf('data-admin-panel="access"'));
});

test('budget approval and security backup live under System & Security', () => {
  const generalStart = html.indexOf('data-admin-panel="general"');
  const budgetPanel = html.indexOf('id="budget-approval-mode-panel"');
  const backupPanel = html.indexOf('id="security-backup-panel"');
  const settingsPanel = html.indexOf('id="system-settings-panel"');

  assert.ok(generalStart >= 0);
  assert.ok(budgetPanel > generalStart && backupPanel > generalStart);
  assert.ok(settingsPanel > budgetPanel && settingsPanel > backupPanel);
});

test('membership summary counters are unique and permission-gated', () => {
  for (const key of ['pending', 'active', 'suspended', 'rejected']) {
    assert.equal(matches(html, new RegExp(`id="member-summary-${key}"`, 'g')).length, 1);
  }
  assert.match(html, /id="admin-member-summary-grid" hidden/);
  const inline = matches(html, /<script>\s*([\s\S]*?)<\/script>/g).at(-1)?.[1] ?? '';
  assert.match(inline, /memberSummary\.hidden=context\.canManageMemberPermissions!==true/);
});

test('navigation applies server-provided role permissions and preserves mobile controls', () => {
  assert.match(adminJs, /window\.TGAdminNavigation\.apply\(adminContext\)/);
  assert.doesNotMatch(adminJs, /data-admin-tab/);
  const inline = matches(html, /<script>\s*([\s\S]*?)<\/script>/g).at(-1)?.[1] ?? '';
  assert.match(inline, /function applyPermissions\(context\)/);
  assert.match(inline, /context\.isOwner===true/);
  assert.match(inline, /context\.canManageOrganizationDirectory===true/);
  assert.match(inline, /admin-menu-toggle/);
  assert.doesNotThrow(() => new vm.Script(inline));
  assert.doesNotThrow(() => new vm.Script(adminJs));
});

test('dashboard summary remains responsive on narrow screens', () => {
  assert.match(modernCss, /member-summary-grid/);
  assert.match(modernCss, /@media\(max-width:980px\)/);
  assert.match(modernCss, /@media\(max-width:480px\)/);
});
