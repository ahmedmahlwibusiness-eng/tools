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
  for (const id of ['employee_academy', 'transfer_memos', 'account_tree', 'overtime', 'forms_center']) {
    assert.ok(admin.includes(id + ':'), 'missing admin label for ' + id);
  }
});

test('legacy organization directory API remains protected while its unused admin editor is removed', () => {
  assert.ok(workerSource.includes('url.pathname === "/api/organization/directory"'));
  assert.ok(workerSource.includes('!canManageMemberPermissions(identity, env) && !hasAssistantScope(identity, "manage_organization_directory")'));
  assert.ok(!adminPage.includes('id="organization-directory-panel"'));
  assert.ok(!adminScript.includes("request('/api/organization/directory','PUT'"));
  assert.ok(!adminPage.includes('data-admin-nav-target="system"'));
});

test('legacy organization reconciliation remains read-only and permission-protected without a visible admin editor', async () => {
  const { normalizeOrganizationValue, suggestOrganizationMatch } = await import('../worker/index.js');
  const directory = [{ id: 'finance', name: 'الإدارة المالية', active: true }];
  assert.equal(normalizeOrganizationValue('  الإدارةُ المالية  '), normalizeOrganizationValue('الإدارة المالية'));
  assert.equal(suggestOrganizationMatch('الإدارة المالية', directory).id, 'finance');
  assert.equal(suggestOrganizationMatch('الشؤون المالية', directory), null);
  assert.ok(workerSource.includes('url.pathname === "/api/organization/reconciliation" && request.method === "GET"'));
  assert.ok(workerSource.includes('readOnly: true'));
  assert.ok(workerSource.includes('!canManageMemberPermissions(identity, env) && !hasAssistantScope(identity, "manage_organization_directory")'));
  assert.ok(!adminPage.includes('id="organization-reconciliation-panel"'));
  assert.ok(!adminScript.includes("request('/api/organization/reconciliation','GET'"));
});

test('assistant delegation is limited to the supported scopes and never implies an owner role', async () => {
  const { cleanAssistantScopes, hasAssistantScope } = await import('../worker/index.js');
  assert.deepEqual(cleanAssistantScopes(['manage_tool_permissions','manage_tool_permissions','unknown']),
    ['manage_tool_permissions']);
  assert.deepEqual(cleanAssistantScopes(['manage_organization_directory','manage_academy_managers']),
    ['manage_organization_directory','manage_academy_managers']);
  assert.deepEqual(cleanAssistantScopes([]), []);
  assert.equal(hasAssistantScope({internal:true,role:'assistant',assistantScopes:['manage_tool_permissions']},'manage_tool_permissions'), true);
  assert.equal(hasAssistantScope({internal:true,role:'admin',assistantScopes:['manage_tool_permissions']},'manage_tool_permissions'), false);
  assert.equal(hasAssistantScope({internal:false,role:'assistant',assistantScopes:['manage_tool_permissions']},'manage_tool_permissions'), false);
});

test('new internal accounts cannot be created with the legacy admin role', () => {
  assert.ok(adminPage.includes('<option value="user">مستخدم عادي</option>'));
  assert.ok(adminPage.includes('<option value="assistant" id="internal-assistant-role-option">'));
  assert.ok(!adminPage.includes('<option value="admin">مدير الإدارة (صلاحيات واسعة)</option>'));
  assert.ok(workerSource.includes('if (requestedRole === "admin") {'));
  assert.ok(workerSource.includes('const role = requestedRole === "assistant" ? "assistant" : "user";'));
  assert.ok(workerSource.includes('role: user.role || "user"'));
  assert.ok(workerSource.includes('user.role === "owner" || user.role === "admin"'));
});

test('employee profile fields are stored and editable for both internal and email accounts', () => {
  for (const field of ['employeeNumber', 'department', 'specialization']) {
    assert.ok(workerSource.includes(field + ': String(user.' + field), 'missing internal user field ' + field);
    assert.ok(workerSource.includes('member.' + field + ' = String(data.' + field), 'missing email member update for ' + field);
  }
  assert.ok(adminPage.includes('id="internal-employee-number"'));
  assert.ok(adminPage.includes('id="internal-department"'));
  assert.ok(adminPage.includes('id="internal-specialization"'));
  assert.ok(adminScript.includes('profileEmployeeNumber'));
  assert.ok(adminScript.includes('profileSpecialization'));
});

test('assistant account creation and scope changes are owner-controlled', () => {
  assert.ok(workerSource.includes('requestedRole === "assistant"'));
  assert.ok(workerSource.includes('auth.role === "owner"'));
  assert.ok(workerSource.includes('/api/admin/internal-users/assistant-scopes'));
  assert.ok(workerSource.includes('if (!canManageMemberPermissions(auth, env))'));
  assert.ok(adminPage.includes('value="assistant"'));
  assert.ok(adminScript.includes('data-assistant-scope'));
});

test('owner security centre exposes guarded backup, restore, session revocation and account deletion flows', () => {
  for (const route of [
    '/api/admin/security/overview',
    '/api/admin/security/backup',
    '/api/admin/security/restore',
    '/api/admin/security/sessions/revoke',
    '/api/admin/internal-users/delete',
    '/api/admin/users/delete'
  ]) assert.ok(workerSource.includes(route), 'missing security route ' + route);
  assert.ok(workerSource.includes('isSecurityBackupExcludedKey'));
  assert.ok(workerSource.includes('deleteFirebaseAuthIdentity'));
  assert.ok(workerSource.includes('accountStatus === "deleted"'));
  assert.ok(adminPage.includes('id="security-backup-panel"'));
  for (const id of [
    'security-overview-status','security-backup-passphrase','create-security-backup',
    'security-restore-file','inspect-security-backup','execute-security-restore',
    'revoke-all-employee-sessions'
  ]) assert.ok(adminPage.includes('id="' + id + '"'), 'missing security UI control ' + id);
  assert.ok(adminScript.includes('AES-GCM'));
  assert.ok(adminScript.includes('PBKDF2'));
  assert.ok(adminScript.includes("request('/api/admin/users/delete','POST'"));
  assert.ok(adminScript.includes("request('/api/admin/internal-users/delete','POST'"));
  assert.ok(adminScript.includes("user.role==='assistant'?'حذف مساعد المدير'"));
  assert.ok(adminScript.includes("user.role==='admin'?'حذف مدير الإدارة'"));
  assert.ok(workerSource.includes('auth.internal !== true || auth.role !== "owner"'));
  assert.ok(workerSource.includes('user.role !== "user" && user.role !== "assistant"'));
  assert.ok(workerSource.includes('user.role !== "user" && user.role !== "assistant" && user.role !== "admin"'));
  assert.ok(workerSource.includes('internal_assistant_deleted'));
  assert.ok(workerSource.includes('internal_manager_deleted'));
  assert.ok(adminScript.includes("internal_manager_deleted:'حذف مدير الإدارة'"));
  assert.ok(workerSource.includes('ACADEMY_MANAGERS_KEY'));
  assert.ok(adminScript.includes("internal_assistant_deleted:'حذف مساعد مدير النظام'"));
  assert.ok(adminScript.includes("request('/api/admin/security/restore','POST'"));
  assert.ok(adminScript.includes("request('/api/admin/security/sessions/revoke','POST'"));
  assert.ok(workerSource.includes('INTERNAL_AUDIT_V2_PREFIX'));
  assert.ok(workerSource.includes('ownerRecovery:'));
  assert.ok(workerSource.includes('nextPageToken'));
  assert.ok(workerSource.includes('actionFilter') && workerSource.includes('actorFilter'));
  for (const id of [
    'internal-audit-actor-filter','internal-audit-action-filter','internal-audit-from',
    'internal-audit-to','filter-internal-audit','export-internal-audit','internal-audit-load-more',
    'security-owner-recovery-status'
  ]) assert.ok(adminPage.includes('id="' + id + '"'), 'missing audit/recovery UI control ' + id);
  assert.ok(adminScript.includes('function exportInternalAudit()'));
  assert.ok(adminScript.includes('function internalAuditCsvCell(value)'));
  assert.ok(adminScript.includes('result.ownerRecovery||{}'));
});

test('academy page participates in the shared tools navigation', () => {
  assert.ok(core.includes("'academy.html'"));
  assert.ok(adminPage.includes('assets/core.js'));
  assert.ok(academyPage.includes('assets/core.js'));
});
