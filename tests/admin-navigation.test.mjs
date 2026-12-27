import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
const adminJs = readFileSync(new URL('../assets/admin.js', import.meta.url), 'utf8');
const modernCss = readFileSync(new URL('../assets/admin-modern.css', import.meta.url), 'utf8');

function matches(source, pattern) {
  return [...source.matchAll(pattern)];
}

test('admin sidebar includes a dedicated manager account-request page and omits the unused organization directory', () => {
  const keys = matches(html, /data-admin-nav-target="([^"]+)"/g).map((match) => match[1]);
  assert.deepEqual(keys, ['home', 'requests', 'accounts', 'access', 'general', 'reminders']);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(html.includes('data-admin-tab'), false);
  assert.equal(html.includes('admin-summary-card'), false);
  assert.equal(html.includes('data-admin-nav-target="system"'), false);
  assert.equal(html.includes('organization-directory-panel'), false);
});

test('every navigation key has exactly one content panel', () => {
  const keys = matches(html, /data-admin-panel="([^"]+)"/g).map((match) => match[1]);
  assert.deepEqual(keys, ['home', 'requests', 'accounts', 'access', 'reminders', 'general']);
  assert.equal(new Set(keys).size, keys.length);
});

test('account requests have their own manager page; approved members remain under Accounts', () => {
  const requestsStart = html.indexOf('data-admin-panel="requests"');
  const accountsStart = html.indexOf('data-admin-panel="accounts"');
  const accessStart = html.indexOf('data-admin-panel="access"');
  const emailRequests = html.indexOf('id="member-requests-panel"');
  const localRequests = html.indexOf('id="internal-user-requests-panel"');
  const memberPanel = html.indexOf('id="member-permissions-panel"');
  const managementPermissions = html.indexOf('id="management-permissions-panel"');
  const memberDefaults = html.indexOf('id="member-defaults-panel"');
  assert.ok(requestsStart >= 0 && accountsStart > requestsStart && accessStart > accountsStart);
  assert.ok(emailRequests > requestsStart && emailRequests < accountsStart);
  assert.ok(localRequests > requestsStart && localRequests < accountsStart);
  assert.ok(memberPanel > accountsStart && memberPanel < accessStart);
  assert.ok(managementPermissions > accessStart);
  assert.ok(memberDefaults > accessStart);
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
  assert.match(inline, /context\.canManageMemberPermissions===true\)allowed\.add\("requests"\)/);
  assert.doesNotMatch(inline, /allowed\.add\("system"\)/);
  assert.match(inline, /admin-menu-toggle/);
  assert.doesNotThrow(() => new vm.Script(inline));
  assert.doesNotThrow(() => new vm.Script(adminJs));
});

test('dashboard summary remains responsive on narrow screens', () => {
  assert.match(modernCss, /member-summary-grid/);
  assert.match(modernCss, /@media\(max-width:980px\)/);
  assert.match(modernCss, /@media\(max-width:480px\)/);
});

test('admin sidebar internal links resolve to existing pages', () => {
  const sidebarStart = html.indexOf('<aside class="admin-sidebar"');
  const sidebarEnd = html.indexOf('</aside>', sidebarStart);
  assert.ok(sidebarStart >= 0 && sidebarEnd > sidebarStart, 'admin sidebar markup must exist');
  const sidebar = html.slice(sidebarStart, sidebarEnd);
  const hrefs = matches(sidebar, /href="([^"]+)"/g).map((match) => match[1]);
  const localPaths = hrefs
    .filter((href) => !/^(?:https?:|mailto:|tel:|#)/i.test(href))
    .map((href) => {
      const path = href.split(/[?#]/, 1)[0];
      return !path || path === '.' || path === './' ? 'index.html' : path.replace(/^\//, '');
    });
  assert.ok(localPaths.length > 0, 'expected at least one local sidebar link');
  for (const path of localPaths) {
    assert.ok(existsSync(new URL('../' + path, import.meta.url)), 'missing admin sidebar target: ' + path);
  }
});
