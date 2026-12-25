import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handlePlatformCorePreviewRequest
} from '../worker/platform-core-preview-api.mjs';
import {
  PLATFORM_CORE_PREVIEW_MARKER,
  PLATFORM_CORE_PREVIEW_CONTRACT
} from '../worker/platform-core-preview-store.mjs';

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

test('Preview API rejects unknown accounts that are not linked to the stored platform owner', async () => {
  const database = new FakeD1();
  await call(database, '/bootstrap', 'POST', { displayName: 'مالك Preview' });
  const outsider = { internal: true, username: 'unrelated-user', displayName: 'مستخدم آخر', role: 'owner' };
  const result = await call(database, '/snapshot', 'GET', null, outsider);
  assert.equal(result.status, 403);
  assert.equal(result.body.error.code, 'platform_owner_link_required');
});
