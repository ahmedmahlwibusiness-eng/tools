import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handlePlatformCorePreviewRequest
} from '../worker/platform-core-preview-api.mjs';
import {
  PLATFORM_CORE_PREVIEW_MARKER,
  PLATFORM_CORE_PREVIEW_CONTRACT
} from '../worker/platform-core-preview-store.mjs';
import { registerAccount, linkAccountToPerson } from '../platform/core.mjs';

const NOW = '2026-12-25T21:00:00.000Z';
const actor = {
  internal: true,
  username: 'preview-owner',
  displayName: 'مالك المنصة التجريبي',
  role: 'owner',
  email: 'preview-owner@example.invalid'
};

class FakeD1 {
  constructor() {
    this.marker = {
      meta_id: 'primary',
      environment_marker: PLATFORM_CORE_PREVIEW_MARKER,
      contract_version: PLATFORM_CORE_PREVIEW_CONTRACT
    };
    this.row = null;
  }
  prepare(sql) {
    const db = this;
    return {
      bind(...args) {
        return {
          async first() {
            if (sql.includes('platform_core_preview_meta')) return db.marker;
            if (sql.includes('platform_core_preview_state')) return db.row ? { ...db.row } : null;
            throw new Error('Unexpected query');
          },
          async run() {
            if (sql.startsWith('INSERT OR IGNORE INTO platform_core_preview_state')) {
              const [stateId, snapshotJson, updatedAt] = args;
              if (db.row) return { meta: { changes: 0 } };
              db.row = { state_id: stateId, revision: 1, snapshot_json: snapshotJson, updated_at: updatedAt };
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith('UPDATE platform_core_preview_state')) {
              const [snapshotJson, updatedAt, stateId, revision] = args;
              if (!db.row || db.row.state_id !== stateId || db.row.revision !== revision) {
                return { meta: { changes: 0 } };
              }
              db.row = {
                ...db.row,
                revision: db.row.revision + 1,
                snapshot_json: snapshotJson,
                updated_at: updatedAt
              };
              return { meta: { changes: 1 } };
            }
            throw new Error('Unexpected write');
          }
        };
      }
    };
  }
}

function env(database, mode = '1') {
  return { PLATFORM_CORE_PREVIEW_MODE: mode, PLATFORM_CORE_PREVIEW_DB: database };
}

function request(path, method = 'GET', body) {
  return new Request('https://preview-worker.test/api/platform-core/preview' + path, {
    method,
    headers: body == null ? {} : { 'Content-Type': 'application/json' },
    body: body == null ? undefined : JSON.stringify(body)
  });
}

async function call(database, path, method, body, identity = actor) {
  return handlePlatformCorePreviewRequest(
    request(path, method, body),
    env(database),
    identity
  );
}

test('Preview API stays disabled unless the explicit Preview mode flag is enabled', async () => {
  const result = await handlePlatformCorePreviewRequest(
    request('/status'),
    env(new FakeD1(), '0'),
    actor
  );
  assert.equal(result.status, 404);
  assert.equal(result.body.error.code, 'preview_core_disabled');
});

test('Preview API fails closed when the dedicated D1 binding is absent', async () => {
  const result = await handlePlatformCorePreviewRequest(
    request('/status'),
    { PLATFORM_CORE_PREVIEW_MODE: '1' },
    actor
  );
  assert.equal(result.status, 503);
  assert.equal(result.body.error.code, 'preview_database_unconfigured');
});

test('Preview API refuses a database without the exact environment marker', async () => {
  const database = new FakeD1();
  database.marker.environment_marker = 'production';
  const result = await call(database, '/status', 'GET');
  assert.equal(result.status, 503);
  assert.equal(result.body.error.code, 'preview_database_marker_mismatch');
});

test('Preview API exposes status and requires a one-time owner bootstrap', async () => {
  const database = new FakeD1();
  const status = await call(database, '/status', 'GET');
  assert.equal(status.status, 200);
  assert.equal(status.body.initialized, false);
  assert.equal(status.body.storage, 'dedicated-preview-d1');

  const bootstrap = await call(database, '/bootstrap', 'POST', {
    displayName: 'مالك Preview'
  });
  assert.equal(bootstrap.status, 201);
  assert.equal(bootstrap.body.initialized, true);
  assert.ok(bootstrap.body.owner.personId);

  const repeated = await call(database, '/bootstrap', 'POST', {
    displayName: 'محاولة ثانية'
  });
  assert.equal(repeated.status, 409);
  assert.equal(repeated.body.error.code, 'platform_already_bootstrapped');
});

test('bootstrapped identity can create people, groups, workspaces and scope-specific permissions', async () => {
  const database = new FakeD1();
  const bootstrap = await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  const ownerId = bootstrap.body.owner.personId;

  const addedPerson = await call(database, '/people', 'POST', { displayName: 'عضو ثانٍ' });
  assert.equal(addedPerson.status, 200);
  const secondPerson = addedPerson.body.state.persons.find((item) => item.personId !== ownerId);
  assert.ok(secondPerson);

  const createdGroup = await call(database, '/groups', 'POST', {
    name: 'المجموعة التجريبية',
    ownerPersonId: ownerId
  });
  assert.equal(createdGroup.status, 200);
  const group = createdGroup.body.state.groups[0];
  assert.equal(group.sharingBetweenGroupsEnabled, false);
  const defaultWorkspace = createdGroup.body.state.workspaces.find((item) =>
    item.workspaceId === group.defaultWorkspaceId
  );
  assert.equal(defaultWorkspace.visibility, 'group_members');

  const member = await call(database, '/groups/' + group.groupId + '/members', 'POST', {
    personId: secondPerson.personId,
    role: 'group_manager'
  });
  assert.equal(member.status, 200);

  const workspace = await call(database, '/groups/' + group.groupId + '/workspaces', 'POST', {
    name: 'المشروع التجريبي',
    type: 'project',
    visibility: 'private',
    ownerPersonId: ownerId
  });
  assert.equal(workspace.status, 200);
  const privateWorkspace = workspace.body.state.workspaces.find((item) => !item.isDefault);

  const workspaceMember = await call(database,
    '/workspaces/' + privateWorkspace.workspaceId + '/members',
    'POST',
    { personId: secondPerson.personId, role: 'workspace_member' }
  );
  assert.equal(workspaceMember.status, 200);

  const groupAvailability = await call(database, '/tool-availability', 'PUT', {
    groupId: group.groupId,
    scopeType: 'group',
    scopeId: group.groupId,
    toolId: 'whiteboard',
    enabled: true
  });
  assert.equal(groupAvailability.status, 200);

  const workspaceAvailability = await call(database, '/tool-availability', 'PUT', {
    groupId: group.groupId,
    scopeType: 'workspace',
    scopeId: privateWorkspace.workspaceId,
    toolId: 'whiteboard',
    enabled: true
  });
  assert.equal(workspaceAvailability.status, 200);

  const grant = await call(database, '/permission-grants', 'POST', {
    groupId: group.groupId,
    scopeType: 'workspace',
    scopeId: privateWorkspace.workspaceId,
    toolId: 'whiteboard',
    action: 'tool.open',
    subjectType: 'person',
    subjectId: secondPerson.personId,
    effect: 'allow'
  });
  assert.equal(grant.status, 200);
  assert.equal(grant.body.state.permissionGrants.length, 1);
  const grantId = grant.body.state.permissionGrants[0].grantId;

  const revoked = await call(database, '/permission-grants/' + grantId + '/revoke', 'POST');
  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.state.permissionGrants[0].status, 'revoked');
});


test('system owner grants and revokes scoped registration management for a group manager', async () => {
  const database = new FakeD1();
  const bootstrap = await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  const ownerId = bootstrap.body.owner.personId;
  const createdGroup = await call(database, '/groups', 'POST', {
    name: 'مجموعة المدير المفوض',
    ownerPersonId: ownerId
  });
  const group = createdGroup.body.state.groups[0];
  const createdManager = await call(database, '/people', 'POST', { displayName: 'مدير المجموعة' });
  const manager = createdManager.body.state.persons.find((item) => item.personId !== ownerId);
  await call(database, '/groups/' + group.groupId + '/members', 'POST', {
    personId: manager.personId,
    role: 'group_manager'
  });

  let state = JSON.parse(database.row.snapshot_json);
  state = registerAccount(state, {
    accountId: 'account-manager-preview',
    accountType: 'internal',
    provider: 'internal',
    providerSubject: 'preview-manager',
    providerIdentityId: 'provider-manager-preview',
    status: 'active',
    createdAt: NOW
  });
  state = linkAccountToPerson(state, {
    linkId: 'link-manager-preview',
    personId: manager.personId,
    accountId: 'account-manager-preview',
    verification: {
      method: 'dual_account_proof',
      verifiedBy: manager.personId,
      verifiedAt: NOW
    }
  });
  database.row.snapshot_json = JSON.stringify(state);

  const managerActor = {
    internal: true,
    username: 'preview-manager',
    displayName: 'مدير المجموعة',
    role: 'user',
    email: 'manager@example.invalid'
  };
  const deniedBeforeGrant = await call(database, '/registration-manager/snapshot', 'GET', undefined, managerActor);
  assert.equal(deniedBeforeGrant.status, 403);
  assert.equal(deniedBeforeGrant.body.error.code, 'group_registration_manager_permission_required');

  const granted = await call(database, '/groups/' + group.groupId + '/registration-manager-access', 'PUT', {
    personId: manager.personId,
    enabled: true
  });
  assert.equal(granted.status, 200);
  assert.equal(granted.body.enabled, true);
  const managerSnapshot = await call(database, '/registration-manager/snapshot', 'GET', undefined, managerActor);
  assert.equal(managerSnapshot.status, 200);
  assert.deepEqual(managerSnapshot.body.groups.map((item) => item.groupId), [group.groupId]);

  const invitation = await call(database, '/registration-invitations', 'POST', { groupId: group.groupId }, managerActor);
  assert.equal(invitation.status, 201);
  assert.equal(invitation.body.groupName, 'مجموعة المدير المفوض');
  const token = new URLSearchParams(new URL(invitation.body.claimUrl).hash.slice(1)).get('invite');
  assert.ok(token);

  const applicantActor = {
    internal: false,
    claims: { sub: 'firebase-delegated-applicant', email: 'new-member@example.invalid', email_verified: true },
    email: 'new-member@example.invalid'
  };
  const submitted = await call(database, '/registration-applications', 'POST', {
    token,
    displayName: 'متقدم جديد',
    jobTitle: 'محاسب',
    department: 'الشؤون المالية',
    employeeNumber: '2044'
  }, applicantActor);
  assert.equal(submitted.status, 201);

  const kv = new Map();
  const ACCESS_KV = {
    async get(key, type) {
      const value = kv.get(key);
      if (value == null) return null;
      return type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) { kv.set(key, String(value)); },
    async delete(key) { kv.delete(key); }
  };
  const approved = await handlePlatformCorePreviewRequest(
    request('/registration-applications/' + submitted.body.applicationId + '/decision', 'POST', { decision: 'approved' }),
    { ...env(database), ACCESS_KV },
    managerActor
  );
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.decision, 'approved');
  const approvedState = JSON.parse(database.row.snapshot_json);
  const createdPerson = approvedState.persons.find((item) => item.displayName === 'متقدم جديد');
  assert.ok(createdPerson);
  assert.ok(approvedState.groupMemberships.some((item) => item.groupId === group.groupId && item.personId === createdPerson.personId && item.status === 'active'));
  const accountLink = approvedState.personAccountLinks.find((item) => item.personId === createdPerson.personId && item.status === 'active');
  assert.equal(accountLink.verification.method, 'registration_approval');
  assert.equal(accountLink.verification.verifiedBy, manager.personId);
  assert.equal(approvedState.registrationApplications.find((item) => item.applicationId === submitted.body.applicationId).reviewedBy, manager.personId);

  const localInvitation = await call(database, '/registration-invitations', 'POST', { groupId: group.groupId }, managerActor);
  assert.equal(localInvitation.status, 201);
  const localToken = new URLSearchParams(new URL(localInvitation.body.claimUrl).hash.slice(1)).get('invite');
  assert.ok(localToken);
  const localApplicationId = 'registration-application-local-member';
  await ACCESS_KV.put('internal-user-request:localmember', JSON.stringify({
    requestType: 'platform_group_registration',
    applicationId: localApplicationId,
    username: 'localmember',
    displayName: 'عضو محلي',
    jobTitle: 'محاسب',
    department: 'الشؤون المالية',
    employeeNumber: '2048',
    passwordRecord: {
      algorithm: 'PBKDF2-SHA256',
      iterations: 310000,
      salt: 'test-salt',
      hash: 'test-password-hash'
    },
    status: 'pending_group_registration',
    createdAt: NOW,
    updatedAt: NOW
  }));
  const localApplicantActor = {
    internal: true,
    username: 'localmember',
    displayName: 'عضو محلي',
    jobTitle: 'محاسب',
    registrationApplicant: true
  };
  const localSubmitted = await handlePlatformCorePreviewRequest(
    request('/registration-applications/local', 'POST', {
      token: localToken,
      applicationId: localApplicationId,
      username: 'localmember',
      displayName: 'عضو محلي',
      jobTitle: 'محاسب',
      department: 'الشؤون المالية',
      employeeNumber: '2048'
    }),
    { ...env(database), ACCESS_KV },
    localApplicantActor
  );
  assert.equal(localSubmitted.status, 201, JSON.stringify(localSubmitted.body));
  assert.equal(localSubmitted.body.status, 'pending');
  const localPendingState = JSON.parse(database.row.snapshot_json);
  const localApplication = localPendingState.registrationApplications.find((item) => item.applicationId === localApplicationId);
  assert.equal(localApplication.provider, 'internal');
  assert.equal(localApplication.providerSubject, 'localmember');
  assert.equal(localApplication.email, '');
  assert.equal(localApplication.emailVerified, false);
  assert.equal(localPendingState.persons.some((item) => item.displayName === 'عضو محلي'), false);
  assert.equal(await ACCESS_KV.get('internal-user:localmember', 'json'), null);

  const localApproved = await handlePlatformCorePreviewRequest(
    request('/registration-applications/' + localApplicationId + '/decision', 'POST', { decision: 'approved' }),
    { ...env(database), ACCESS_KV },
    managerActor
  );
  assert.equal(localApproved.status, 200, JSON.stringify(localApproved.body));
  assert.equal(localApproved.body.accountProvider, 'internal');
  const activeLocalUser = await ACCESS_KV.get('internal-user:localmember', 'json');
  assert.equal(activeLocalUser.enabled, true);
  assert.equal(activeLocalUser.username, 'localmember');
  assert.equal(activeLocalUser.role, 'user');
  assert.deepEqual(activeLocalUser.password, {
    algorithm: 'PBKDF2-SHA256',
    iterations: 310000,
    salt: 'test-salt',
    hash: 'test-password-hash'
  });
  const completedLocalRequest = await ACCESS_KV.get('internal-user-request:localmember', 'json');
  assert.equal(completedLocalRequest.status, 'approved');
  assert.equal(completedLocalRequest.passwordRecord, null);
  const approvedLocalState = JSON.parse(database.row.snapshot_json);
  const localPerson = approvedLocalState.persons.find((item) => item.displayName === 'عضو محلي');
  assert.ok(localPerson);
  assert.ok(approvedLocalState.groupMemberships.some((item) =>
    item.groupId === group.groupId && item.personId === localPerson.personId && item.status === 'active'
  ));
  assert.ok(approvedLocalState.personAccountLinks.some((item) =>
    item.personId === localPerson.personId && item.status === 'active' &&
    item.verification.method === 'registration_approval'
  ));

  const revoked = await call(database, '/groups/' + group.groupId + '/registration-manager-access', 'PUT', {
    personId: manager.personId,
    enabled: false
  });
  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.enabled, false);
  const deniedAfterRevoke = await call(database, '/registration-invitations', 'POST', { groupId: group.groupId }, managerActor);
  assert.equal(deniedAfterRevoke.status, 403);
  assert.equal(deniedAfterRevoke.body.error.code, 'group_registration_manager_permission_required');
  const savedGrant = JSON.parse(database.row.snapshot_json).permissionGrants.find((item) =>
    item.toolId === 'platform_registration' && item.subjectId === manager.personId
  );
  assert.equal(savedGrant.status, 'revoked');
  assert.equal(savedGrant.revokedBy, ownerId);
});

test('bulk availability updates the complete registered tool catalog in one revision and rejects unknown tools', async () => {
  const database = new FakeD1();
  const bootstrap = await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  const ownerId = bootstrap.body.owner.personId;
  const createdGroup = await call(database, '/groups', 'POST', {
    name: 'مجموعة الإتاحة',
    ownerPersonId: ownerId
  });
  const group = createdGroup.body.state.groups[0];

  const saved = await call(database, '/tool-availability/bulk', 'PUT', {
    groupId: group.groupId,
    scopeType: 'group',
    scopeId: group.groupId,
    enabledToolIds: ['pdf', 'whiteboard', 'budget']
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.state.toolAvailability.length, 22);
  assert.equal(saved.body.state.toolAvailability.filter((item) => item.enabled).length, 3);
  assert.equal(saved.body.state.toolAvailability.find((item) => item.toolId === 'pdf').enabled, true);
  assert.equal(saved.body.state.toolAvailability.find((item) => item.toolId === 'overtime').enabled, false);

  const revisionBeforeInvalid = saved.body.revision;
  const invalid = await call(database, '/tool-availability/bulk', 'PUT', {
    groupId: group.groupId,
    scopeType: 'group',
    scopeId: group.groupId,
    enabledToolIds: ['pdf', 'not-a-real-tool']
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'unknown_tool_id');
  const afterInvalid = await call(database, '/snapshot', 'GET');
  assert.equal(afterInvalid.body.revision, revisionBeforeInvalid);
  assert.equal(afterInvalid.body.state.toolAvailability.filter((item) => item.enabled).length, 3);
});

test('bulk permission matrix reconciles one subject and effect while preserving explicit opposite decisions', async () => {
  const database = new FakeD1();
  const bootstrap = await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  const ownerId = bootstrap.body.owner.personId;
  const addedPerson = await call(database, '/people', 'POST', { displayName: 'عضو الصلاحيات' });
  const memberPerson = addedPerson.body.state.persons.find((item) => item.personId !== ownerId);
  const createdGroup = await call(database, '/groups', 'POST', {
    name: 'مجموعة الصلاحيات',
    ownerPersonId: ownerId
  });
  const group = createdGroup.body.state.groups[0];
  await call(database, '/groups/' + group.groupId + '/members', 'POST', {
    personId: memberPerson.personId,
    role: 'group_member'
  });
  const createdWorkspace = await call(database, '/groups/' + group.groupId + '/workspaces', 'POST', {
    name: 'مساحة خاصة',
    type: 'team',
    visibility: 'private',
    ownerPersonId: ownerId
  });
  const workspace = createdWorkspace.body.state.workspaces.find((item) => !item.isDefault);

  const blocked = await call(database, '/permission-grants/bulk', 'PUT', {
    groupId: group.groupId,
    scopeType: 'workspace',
    scopeId: workspace.workspaceId,
    subjectType: 'person',
    subjectId: memberPerson.personId,
    effect: 'allow',
    permissions: [{ toolId: 'whiteboard', action: 'tool.open' }]
  });
  assert.equal(blocked.status, 400);
  assert.equal(blocked.body.error.code, 'permission_subject_not_member');

  const workspaceMember = await call(database, '/workspaces/' + workspace.workspaceId + '/members', 'POST', {
    personId: memberPerson.personId,
    role: 'workspace_member'
  });
  assert.equal(workspaceMember.status, 200);

  const firstSave = await call(database, '/permission-grants/bulk', 'PUT', {
    groupId: group.groupId,
    scopeType: 'workspace',
    scopeId: workspace.workspaceId,
    subjectType: 'person',
    subjectId: memberPerson.personId,
    effect: 'allow',
    permissions: [
      { toolId: 'whiteboard', action: 'tool.open' },
      { toolId: 'whiteboard', action: 'records.view' }
    ]
  });
  assert.equal(firstSave.status, 200);
  assert.equal(firstSave.body.state.permissionGrants.filter((item) => item.status === 'active' && item.effect === 'allow').length, 2);

  const secondSave = await call(database, '/permission-grants/bulk', 'PUT', {
    groupId: group.groupId,
    scopeType: 'workspace',
    scopeId: workspace.workspaceId,
    subjectType: 'person',
    subjectId: memberPerson.personId,
    effect: 'allow',
    permissions: [{ toolId: 'whiteboard', action: 'records.view' }]
  });
  assert.equal(secondSave.status, 200);
  assert.equal(secondSave.body.state.permissionGrants.filter((item) => item.status === 'active' && item.effect === 'allow').length, 1);
  assert.equal(secondSave.body.state.permissionGrants.find((item) => item.action === 'tool.open').status, 'revoked');

  const denySave = await call(database, '/permission-grants/bulk', 'PUT', {
    groupId: group.groupId,
    scopeType: 'workspace',
    scopeId: workspace.workspaceId,
    subjectType: 'person',
    subjectId: memberPerson.personId,
    effect: 'deny',
    permissions: [{ toolId: 'whiteboard', action: 'tool.open' }]
  });
  assert.equal(denySave.status, 200);
  assert.equal(denySave.body.state.permissionGrants.filter((item) => item.status === 'active').length, 2);

  const updateAllowOnly = await call(database, '/permission-grants/bulk', 'PUT', {
    groupId: group.groupId,
    scopeType: 'workspace',
    scopeId: workspace.workspaceId,
    subjectType: 'person',
    subjectId: memberPerson.personId,
    effect: 'allow',
    permissions: [{ toolId: 'whiteboard', action: 'records.edit' }]
  });
  assert.equal(updateAllowOnly.status, 200);
  const active = updateAllowOnly.body.state.permissionGrants.filter((item) => item.status === 'active');
  assert.equal(active.length, 2);
  assert.ok(active.some((item) => item.effect === 'deny' && item.action === 'tool.open'));
  assert.ok(active.some((item) => item.effect === 'allow' && item.action === 'records.edit'));

  const clearDeny = await call(database, '/permission-grants/bulk', 'PUT', {
    groupId: group.groupId,
    scopeType: 'workspace',
    scopeId: workspace.workspaceId,
    subjectType: 'person',
    subjectId: memberPerson.personId,
    effect: 'deny',
    permissions: []
  });
  assert.equal(clearDeny.status, 200);
  assert.equal(clearDeny.body.state.permissionGrants.filter((item) => item.status === 'active').length, 1);
  assert.ok(clearDeny.body.state.permissionGrants.some((item) => item.effect === 'allow' && item.status === 'active'));
});

test('manager issues a group registration link and the applicant is created only after verified approval', async () => {
  const database = new FakeD1();
  const bootstrap = await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  const ownerId = bootstrap.body.owner.personId;
  const createdGroup = await call(database, '/groups', 'POST', {
    name: 'مجموعة التسجيل',
    ownerPersonId: ownerId
  });
  const group = createdGroup.body.state.groups[0];

  const invitation = await call(database, '/registration-invitations', 'POST', { groupId: group.groupId });
  assert.equal(invitation.status, 201);
  assert.equal(invitation.body.groupName, 'مجموعة التسجيل');
  assert.match(invitation.body.claimUrl, /platform-register\.html#invite=/);
  const token = new URLSearchParams(new URL(invitation.body.claimUrl).hash.slice(1)).get('invite');
  assert.ok(token);
  assert.ok(!database.row.snapshot_json.includes(token));

  const inspected = await call(database, '/registration-invitations/inspect', 'POST', { token }, null);
  assert.equal(inspected.status, 200);
  assert.equal(inspected.body.group.name, 'مجموعة التسجيل');

  const applicantActor = {
    internal: false,
    claims: { sub: 'firebase-applicant-001', email: 'employee@example.invalid', email_verified: true },
    email: 'employee@example.invalid'
  };
  const submission = await call(database, '/registration-applications', 'POST', {
    token,
    displayName: 'موظف جديد',
    jobTitle: 'محاسب',
    department: 'الشؤون المالية',
    employeeNumber: '1042'
  }, applicantActor);
  assert.equal(submission.status, 201);
  assert.equal(submission.body.status, 'pending');
  let savedState = JSON.parse(database.row.snapshot_json);
  assert.equal(savedState.persons.length, 1);
  assert.equal(savedState.registrationApplications[0].displayName, 'موظف جديد');
  assert.equal(savedState.registrationApplications[0].emailVerified, true);

  const rejectedUnverified = await call(database, '/registration-applications', 'POST', {
    token,
    displayName: 'محاولة ثانية',
    jobTitle: 'محاسب'
  }, {
    internal: false,
    claims: { sub: 'firebase-applicant-replay', email: 'replay@example.invalid', email_verified: true },
    email: 'replay@example.invalid'
  });
  assert.equal(rejectedUnverified.status, 409);
  assert.equal(rejectedUnverified.body.error.code, 'registration_invitation_used');

  const kv = new Map();
  const ACCESS_KV = {
    async get(key, type) {
      const value = kv.get(key);
      if (value == null) return null;
      return type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) { kv.set(key, String(value)); },
    async delete(key) { kv.delete(key); }
  };
  const approvalResult = await handlePlatformCorePreviewRequest(
    request('/registration-applications/' + submission.body.applicationId + '/decision', 'POST', { decision: 'approved' }),
    { ...env(database), ACCESS_KV },
    actor
  );
  assert.equal(approvalResult.status, 200, JSON.stringify(approvalResult.body));
  assert.equal(approvalResult.body.decision, 'approved');
  assert.ok(approvalResult.body.personId);
  savedState = JSON.parse(database.row.snapshot_json);
  assert.equal(savedState.persons.length, 2);
  assert.equal(savedState.registrationApplications[0].status, 'approved');
  assert.equal(savedState.groupMemberships.filter((item) => item.groupId === group.groupId && item.status === 'active').length, 2);
  assert.equal(savedState.personAccountLinks.length, 2);
  const member = await ACCESS_KV.get('member-directory:firebase-applicant-001', 'json');
  assert.equal(member.approvalStatus, 'approved');
  assert.equal(member.displayName, 'موظف جديد');
});

test('registration invite is not consumed until the applicant verifies the email address', async () => {
  const database = new FakeD1();
  const bootstrap = await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  const ownerId = bootstrap.body.owner.personId;
  const createdGroup = await call(database, '/groups', 'POST', {
    name: 'مجموعة تأكيد البريد',
    ownerPersonId: ownerId
  });
  const group = createdGroup.body.state.groups[0];
  const invitation = await call(database, '/registration-invitations', 'POST', { groupId: group.groupId });
  const token = new URLSearchParams(new URL(invitation.body.claimUrl).hash.slice(1)).get('invite');

  const unverifiedActor = {
    internal: false,
    claims: { sub: 'firebase-applicant-unverified', email: 'wait@example.invalid', email_verified: false },
    email: 'wait@example.invalid'
  };
  const rejected = await call(database, '/registration-applications', 'POST', {
    token, displayName: 'متقدم', jobTitle: 'موظف'
  }, unverifiedActor);
  assert.equal(rejected.status, 400);
  assert.equal(rejected.body.error.code, 'registration_email_not_verified');

  const unchanged = await call(database, '/snapshot', 'GET');
  assert.equal(unchanged.body.state.registrationInvitations[0].status, 'pending');
  assert.equal(unchanged.body.state.registrationApplications.length, 0);

  const verifiedActor = {
    internal: false,
    claims: { sub: 'firebase-applicant-unverified', email: 'wait@example.invalid', email_verified: true },
    email: 'wait@example.invalid'
  };
  const accepted = await call(database, '/registration-applications', 'POST', {
    token, displayName: 'متقدم', jobTitle: 'موظف'
  }, verifiedActor);
  assert.equal(accepted.status, 201);
  assert.equal(accepted.body.status, 'pending');
  const submitted = await call(database, '/snapshot', 'GET');
  assert.equal(submitted.body.state.registrationApplications.length, 1);
  assert.equal(submitted.body.state.persons.length, 1);
  assert.equal(submitted.body.state.registrationInvitations[0].status, 'used');
});

test('owner-issued account link invitation can be claimed once by a separately authenticated member account', async () => {
  const database = new FakeD1();
  const bootstrap = await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  const ownerId = bootstrap.body.owner.personId;
  const personResult = await call(database, '/people', 'POST', { displayName: 'عضو يريد ربط حسابه' });
  const target = personResult.body.state.persons.find((item) => item.personId !== ownerId);
  const invitation = await call(database, '/account-link-challenges', 'POST', { personId: target.personId });
  assert.equal(invitation.status, 201);
  assert.equal(invitation.body.personName, 'عضو يريد ربط حسابه');
  assert.match(invitation.body.claimUrl, /#token=/);
  assert.equal(new URL(invitation.body.claimUrl).search, '');

  const token = new URLSearchParams(new URL(invitation.body.claimUrl).hash.slice(1)).get('token');
  assert.ok(token);
  assert.ok(!database.row.snapshot_json.includes(token));
  assert.ok(database.row.snapshot_json.includes('tokenHash'));

  const memberActor = {
    internal: false,
    claims: { sub: 'firebase-member-uid-123' },
    email: 'member@example.invalid'
  };
  const inspected = await call(database, '/account-link-claims/inspect', 'POST', { token }, memberActor);
  assert.equal(inspected.status, 200);
  assert.equal(inspected.body.person.displayName, 'عضو يريد ربط حسابه');

  const completed = await call(database, '/account-link-claims/complete', 'POST', { token }, memberActor);
  assert.equal(completed.status, 200);
  assert.equal(completed.body.linked, true);
  assert.equal(completed.body.person.personId, target.personId);

  const state = JSON.parse(database.row.snapshot_json);
  const link = state.personAccountLinks.find((item) => item.personId === target.personId && item.status === 'active');
  assert.ok(link);
  assert.equal(link.verification.method, 'dual_account_proof');
  assert.equal(link.verification.verifiedBy, ownerId);
  const identity = state.providerIdentities.find((item) => item.provider === 'firebase' && item.providerSubject === memberActor.claims.sub);
  assert.ok(identity);
  assert.equal(identity.accountId, link.accountId);
  assert.equal(state.personAccountLinkChallenges.find((item) => item.challengeId === invitation.body.challengeId).status, 'claimed');

  const replay = await call(database, '/account-link-claims/complete', 'POST', { token }, memberActor);
  assert.equal(replay.status, 409);
  assert.equal(replay.body.error.code, 'account_link_challenge_used');
});

test('account link claim rejects a login identity already linked to another person', async () => {
  const database = new FakeD1();
  const bootstrap = await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  const ownerId = bootstrap.body.owner.personId;
  const firstPersonResult = await call(database, '/people', 'POST', { displayName: 'الشخص الأول' });
  const firstPerson = firstPersonResult.body.state.persons.find((item) => item.personId !== ownerId);
  const memberActor = {
    internal: false,
    claims: { sub: 'firebase-member-already-linked' },
    email: 'linked@example.invalid'
  };
  const firstInvite = await call(database, '/account-link-challenges', 'POST', { personId: firstPerson.personId });
  const firstToken = new URLSearchParams(new URL(firstInvite.body.claimUrl).hash.slice(1)).get('token');
  const firstComplete = await call(database, '/account-link-claims/complete', 'POST', { token: firstToken }, memberActor);
  assert.equal(firstComplete.status, 200);

  const secondPersonResult = await call(database, '/people', 'POST', { displayName: 'الشخص الثاني' });
  const secondPerson = secondPersonResult.body.state.persons.find((item) =>
    item.personId !== ownerId && item.personId !== firstPerson.personId
  );
  const secondInvite = await call(database, '/account-link-challenges', 'POST', { personId: secondPerson.personId });
  const secondToken = new URLSearchParams(new URL(secondInvite.body.claimUrl).hash.slice(1)).get('token');
  const inspected = await call(database, '/account-link-claims/inspect', 'POST', { token: secondToken }, memberActor);
  assert.equal(inspected.status, 409);
  assert.equal(inspected.body.error.code, 'account_already_linked');
});

test('legacy Preview snapshots load with the new challenge collection without resetting data', async () => {
  const database = new FakeD1();
  const bootstrap = await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  assert.equal(bootstrap.status, 201);
  const state = JSON.parse(database.row.snapshot_json);
  delete state.personAccountLinkChallenges;
  database.row.snapshot_json = JSON.stringify(state);
  const snapshot = await call(database, '/snapshot', 'GET');
  assert.equal(snapshot.status, 200);
  assert.deepEqual(snapshot.body.state.personAccountLinkChallenges, []);
  assert.equal(snapshot.body.state.persons.length, 1);
});
test('Preview API rejects unknown accounts that are not linked to the stored platform owner', async () => {
  const database = new FakeD1();
  await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  const outsider = { internal: true, username: 'unrelated-user', displayName: 'مستخدم آخر', role: 'owner' };
  const result = await call(database, '/snapshot', 'GET', null, outsider);
  assert.equal(result.status, 403);
  assert.equal(result.body.error.code, 'platform_owner_link_required');
});
