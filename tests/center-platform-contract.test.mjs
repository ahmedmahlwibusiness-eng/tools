import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [contractText, core, admin, adminPage, academyPage, workerSource, adminScript] = await Promise.all([
  read('../contracts/center-platform.v1.schema.json'),
  read('../assets/core.js'),
  read('../assets/admin.js'),
  read('../admin.html'),
  read('../academy.html'),
  read('../worker/index.js'),
  read('../assets/admin.js')
]);
const contract = JSON.parse(contractText);

test('center contract defines only owner, assistant and ordinary user as target roles', () => {
  assert.deepEqual(Object.keys(contract.properties.roles.properties).sort(),
    ['assistant', 'legacyHandling', 'legacyStoredRole', 'owner', 'user'].sort());
  assert.equal(contract.properties.roles.properties.owner.const, 'system_owner');
  assert.equal(contract.properties.roles.properties.assistant.const, 'system_assistant');
  assert.equal(contract.properties.roles.properties.user.const, 'user');
  assert.equal(contract.properties.roles.properties.legacyStoredRole.const, 'admin');
});

test('job title and department are profile attributes, not authorization roles', () => {
  const profile = contract.properties.userProfile.properties;
  assert.ok(profile.jobTitle && profile.department && profile.specialization);
  assert.equal(contract.properties.userProfile.required.includes('jobTitle'), true);
  assert.equal(contract.properties.roles.properties.assistant.const, 'system_assistant');
});

test('permission actions distinguish tool access from operations', () => {
  const actions = contract.properties.permissionActions.items.enum;
  for (const action of ['view', 'create', 'edit', 'delete', 'approve', 'manage']) {
    assert.ok(actions.includes(action), 'missing permission action: ' + action);
  }
});

test('ERP isolation and academy ownership are explicit invariants', () => {
  const boundaries = contract.properties.dataBoundaries.properties;
  assert.equal(boundaries.toolDataIsolated.const, true);
  assert.equal(boundaries.academyBelongsToCenter.const, true);
  assert.equal(boundaries.erpIsIndependent.const, true);
  assert.equal(boundaries.noImplicitCrossToolAccess.const, true);
});

test('every registered tool group includes the academy and memo tool in the shared catalog', () => {
  assert.ok(core.includes("{id:'employee_academy'"));
  assert.ok(core.includes("{id:'transfer_memos'"));
  assert.ok(core.includes("id:'learning'"));
  assert.ok(core.includes("ids:['employee_academy']"));
});

test('admin permission labels include every special tool surfaced by the catalog', () => {
  for (const id of ['employee_academy', 'transfer_memos', 'account_tree', 'overtime']) {
    assert.ok(admin.includes(id + ':'), 'missing admin label for ' + id);
  }
});

test('organization directory has a protected server API and a dedicated owner admin editor', () => {
  assert.ok(workerSource.includes('url.pathname === "/api/organization/directory"'));
  assert.ok(workerSource.includes('if (!canManageMemberPermissions(identity, env))'));
  assert.ok(adminPage.includes('id="organization-directory-panel"'));
  assert.ok(adminScript.includes("request('/api/organization/directory','PUT'"));
});

test('academy page participates in the shared tools navigation', () => {
  assert.ok(core.includes("'academy.html'"));
  assert.ok(adminPage.includes('assets/core.js'));
  assert.ok(academyPage.includes('assets/core.js'));
});
