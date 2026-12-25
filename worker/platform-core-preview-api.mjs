import {
  PLATFORM_CONTRACT_VERSION,
  createEmptyPlatformState,
  registerPerson,
  registerAccount,
  linkAccountToPerson,
  assignPlatformRole,
  createGroup,
  addGroupMember,
  createWorkspace,
  addWorkspaceMember,
  setToolAvailability,
  grantPermission,
  revokePermissionGrant
} from '../platform/core.mjs';
import { D1PlatformCorePreviewStore } from './platform-core-preview-store.mjs';

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const MAX_BODY_BYTES = 16 * 1024;

function response(status, body) {
  return { status, body, headers: JSON_HEADERS };
}

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function newId(prefix) {
  return prefix + '_' + crypto.randomUUID();
}

function requiredText(value, label, max = 120) {
  if (typeof value !== 'string') fail('invalid_' + label, label + ' must be text');
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > max) fail('invalid_' + label, label + ' is empty or too long');
  return cleaned;
}

function identitySubject(actor) {
  if (actor && actor.internal === true) {
    const subject = String(actor.username || '').trim().toLowerCase();
    if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]{2,31}$/u.test(subject)) {
      fail('actor_identity_missing', 'The authenticated internal account identifier is unavailable');
    }
    return { provider: 'internal', subject, accountType: 'internal' };
  }
  const subject = String(actor && actor.claims && actor.claims.sub || '').trim();
  if (!subject || subject.length > 128) {
    fail('actor_identity_missing', 'The authenticated Firebase account identifier is unavailable');
  }
  return { provider: 'firebase', subject, accountType: 'firebase' };
}

async function stableAccountId(provider, subject) {
  const bytes = new TextEncoder().encode(provider + ':' + subject);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return 'acc_' + hex.slice(0, 40);
}

function resolvePlatformOwnerPerson(state, actor, subject) {
  const identity = state.providerIdentities.find((item) =>
    item.provider === subject.provider && item.providerSubject === subject.subject
  );
  if (!identity) fail('platform_owner_link_required', 'This authenticated account has not been explicitly linked to a platform person');
  const link = state.personAccountLinks.find((item) =>
    item.accountId === identity.accountId && item.status === 'active'
  );
  if (!link) fail('platform_owner_link_required', 'The authenticated account has no active person link');
  const person = state.persons.find((item) => item.personId === link.personId && item.status === 'active');
  if (!person) fail('platform_owner_link_required', 'The platform person for this account is not active');
  const role = state.platformRoleAssignments.find((item) =>
    item.personId === person.personId && item.role === 'platform_owner' && item.status === 'active'
  );
  if (!role) fail('platform_owner_required', 'Only the active platform owner may manage Preview groups and workspaces');
  return person;
}

async function readJson(request) {
  const type = String(request.headers.get('Content-Type') || '').toLowerCase();
  if (!type.includes('application/json')) fail('json_required', 'The request must use application/json');
  let raw;
  try { raw = await request.text(); }
  catch { fail('invalid_json', 'The request body could not be read'); }
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    fail('request_too_large', 'The request body exceeds the allowed size');
  }
  let body;
  try { body = JSON.parse(raw); }
  catch { fail('invalid_json', 'The request JSON is invalid'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('invalid_request_body', 'The request body must be an object');
  return body;
}

function errorStatus(error) {
  const code = String(error && error.code || '');
  if (/platform_owner_link_required|owner_required|attestation_not_authorized|bootstrap_not_authorized/.test(code)) return 403;
  if (/not_found/.test(code)) return 404;
  if (/platform_bootstrap_required|duplicate|already_|conflict/.test(code)) return 409;
  if (/actor_identity_missing/.test(code)) return 401;
  if (/database_|preview_database|preview_marker/.test(code)) return 503;
  if (/invalid_|unsupported_|mismatch|orphan_|scope_|membership_|person_not_active|group_not_active|workspace_not_active|account_not_active|owner_transfer_required/.test(code)) return 400;
  return 500;
}

function publicError(error) {
  const code = String(error && error.code || '');
  if (errorStatus(error) === 500) {
    return { error: { code: 'preview_internal_error', message: 'تعذّر إكمال طلب إدارة المنصة التجريبية.' } };
  }
  return {
    error: {
      code: code || 'preview_request_failed',
      message: String(error && error.message || 'تعذّر إكمال الطلب.')
    }
  };
}

async function mutate(store, mutateState) {
  const current = await store.load();
  if (!current.state) fail('platform_bootstrap_required', 'Initialize the Preview platform owner before managing groups');
  const nextState = await mutateState(current.state);
  const saved = await store.save(current.revision, nextState, new Date().toISOString());
  if (!saved.saved) {
    return response(409, {
      error: {
        code: 'preview_revision_conflict',
        message: 'تغيّرت البيانات في طلب آخر. حدّث الشاشة ثم أعد المحاولة.',
        currentRevision: saved.revision
      }
    });
  }
  return response(200, { ok: true, revision: saved.revision, state: saved.state });
}

export async function handlePlatformCorePreviewRequest(request, env, actor) {
  if (String(env.PLATFORM_CORE_PREVIEW_MODE || '') !== '1') {
    return response(404, { error: { code: 'preview_core_disabled', message: 'هذه الواجهة متاحة في بيئة Preview فقط.' } });
  }
  if (!env.PLATFORM_CORE_PREVIEW_DB) {
    return response(503, { error: { code: 'preview_database_unconfigured', message: 'لم يتم ربط قاعدة D1 المخصصة لبيئة Preview بعد. لم يتم استخدام أي مخزن آخر.' } });
  }

  const store = new D1PlatformCorePreviewStore(env.PLATFORM_CORE_PREVIEW_DB);
  const path = new URL(request.url).pathname;
  const method = request.method.toUpperCase();

  try {
    if (path === '/api/platform-core/preview/status' && method === 'GET') {
      const current = await store.load();
      return response(200, {
        enabled: true,
        storage: 'dedicated-preview-d1',
        contractVersion: PLATFORM_CONTRACT_VERSION,
        initialized: !!current.state,
        revision: current.revision,
        updatedAt: current.updatedAt
      });
    }

    if (path === '/api/platform-core/preview/bootstrap' && method === 'POST') {
      const current = await store.load();
      if (current.state) {
        return response(409, { error: { code: 'platform_already_bootstrapped', message: 'تمت تهيئة مالك المنصة مسبقاً.' } });
      }
      const input = await readJson(request);
      const subject = identitySubject(actor);
      const now = new Date().toISOString();
      const personId = newId('person');
      const accountId = await stableAccountId(subject.provider, subject.subject);
      const providerIdentityId = newId('provider');
      const displayName = requiredText(
        input.displayName || actor.displayName || actor.email || actor.username || 'مالك المنصة',
        'display_name',
        120
      );
      let state = createEmptyPlatformState({ platformId: 'tools-center-web-preview', createdAt: now });
      state = registerPerson(state, {
        personId,
        displayName,
        status: 'active',
        createdAt: now,
        updatedAt: now
      });
      state = registerAccount(state, {
        accountId,
        accountType: subject.accountType,
        provider: subject.provider,
        providerSubject: subject.subject,
        providerIdentityId,
        status: 'active',
        createdAt: now
      });
      state = assignPlatformRole(state, {
        assignmentId: newId('platform_role'),
        personId,
        role: 'platform_owner',
        createdAt: now
      });
      state = linkAccountToPerson(state, {
        linkId: newId('person_account_link'),
        personId,
        accountId,
        verification: {
          method: 'platform_bootstrap',
          verifiedBy: personId,
          verifiedAt: now
        }
      });
      const saved = await store.save(0, state, now);
      if (!saved.saved) {
        return response(409, { error: { code: 'platform_bootstrap_race', message: 'تمت تهيئة المنصة في طلب آخر. حدّث الصفحة.' } });
      }
      return response(201, {
        ok: true,
        initialized: true,
        revision: saved.revision,
        owner: { personId, displayName }
      });
    }

    const current = await store.load();
    if (!current.state) {
      return response(409, { error: { code: 'platform_bootstrap_required', message: 'ابدأ بتهيئة مالك المنصة.' } });
    }
    const subject = identitySubject(actor);
    const owner = resolvePlatformOwnerPerson(current.state, actor, subject);

    if (path === '/api/platform-core/preview/snapshot' && method === 'GET') {
      return response(200, { revision: current.revision, state: current.state });
    }

    if (path === '/api/platform-core/preview/people' && method === 'POST') {
      const input = await readJson(request);
      return await mutate(store, (state) => registerPerson(state, {
        personId: newId('person'),
        displayName: requiredText(input.displayName, 'display_name', 120),
        status: input.status === 'pending' ? 'pending' : 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }));
    }

    if (path === '/api/platform-core/preview/groups' && method === 'POST') {
      const input = await readJson(request);
      const ownerPersonId = requiredText(input.ownerPersonId, 'owner_person_id', 128);
      return await mutate(store, (state) => createGroup(state, {
        groupId: newId('group'),
        actorPersonId: owner.personId,
        name: requiredText(input.name, 'group_name', 120),
        ownerPersonId,
        defaultWorkspaceId: newId('workspace'),
        ownerMembershipId: newId('group_membership'),
        ownerWorkspaceMembershipId: newId('workspace_membership'),
        defaultWorkspaceName: 'المساحة العامة',
        createdAt: new Date().toISOString()
      }));
    }

    const groupMemberRoute = /^\/api\/platform-core\/preview\/groups\/([A-Za-z0-9._:-]+)\/members$/.exec(path);
    if (groupMemberRoute && method === 'POST') {
      const input = await readJson(request);
      return await mutate(store, (state) => addGroupMember(state, {
        membershipId: newId('group_membership'),
        groupId: groupMemberRoute[1],
        personId: requiredText(input.personId, 'person_id', 128),
        role: input.role || 'group_member',
        status: input.status === 'pending' ? 'pending' : 'active',
        joinedAt: new Date().toISOString()
      }));
    }

    const groupWorkspaceRoute = /^\/api\/platform-core\/preview\/groups\/([A-Za-z0-9._:-]+)\/workspaces$/.exec(path);
    if (groupWorkspaceRoute && method === 'POST') {
      const input = await readJson(request);
      return await mutate(store, (state) => createWorkspace(state, {
        workspaceId: newId('workspace'),
        groupId: groupWorkspaceRoute[1],
        name: requiredText(input.name, 'workspace_name', 120),
        type: input.type || 'team',
        visibility: input.visibility || 'members_only',
        ownerPersonId: requiredText(input.ownerPersonId, 'owner_person_id', 128),
        ownerMembershipId: newId('workspace_membership'),
        createdAt: new Date().toISOString()
      }));
    }

    const workspaceMemberRoute = /^\/api\/platform-core\/preview\/workspaces\/([A-Za-z0-9._:-]+)\/members$/.exec(path);
    if (workspaceMemberRoute && method === 'POST') {
      const input = await readJson(request);
      return await mutate(store, (state) => {
        const workspace = state.workspaces.find((item) => item.workspaceId === workspaceMemberRoute[1]);
        if (!workspace) fail('workspace_not_found', 'Workspace does not exist');
        return addWorkspaceMember(state, {
          membershipId: newId('workspace_membership'),
          groupId: workspace.groupId,
          workspaceId: workspace.workspaceId,
          personId: requiredText(input.personId, 'person_id', 128),
          role: input.role || 'workspace_member',
          status: input.status === 'pending' ? 'pending' : 'active',
          joinedAt: new Date().toISOString()
        });
      });
    }

    if (path === '/api/platform-core/preview/tool-availability' && method === 'PUT') {
      const input = await readJson(request);
      return await mutate(store, (state) => setToolAvailability(state, {
        availabilityId: newId('tool_availability'),
        groupId: requiredText(input.groupId, 'group_id', 128),
        scopeType: input.scopeType || 'group',
        scopeId: requiredText(input.scopeId, 'scope_id', 128),
        toolId: requiredText(input.toolId, 'tool_id', 120),
        enabled: input.enabled === true,
        updatedAt: new Date().toISOString()
      }));
    }

    if (path === '/api/platform-core/preview/permission-grants' && method === 'POST') {
      const input = await readJson(request);
      return await mutate(store, (state) => grantPermission(state, {
        grantId: newId('permission_grant'),
        groupId: requiredText(input.groupId, 'group_id', 128),
        scopeType: input.scopeType || 'group',
        scopeId: requiredText(input.scopeId, 'scope_id', 128),
        toolId: requiredText(input.toolId, 'tool_id', 120),
        action: requiredText(input.action, 'action', 80),
        subjectType: input.subjectType || 'person',
        subjectId: requiredText(input.subjectId, 'subject_id', 128),
        effect: input.effect || 'allow',
        resourceId: input.resourceId == null ? null : requiredText(input.resourceId, 'resource_id', 128),
        createdAt: new Date().toISOString()
      }));
    }

    const revokeGrantRoute = /^\/api\/platform-core\/preview\/permission-grants\/([A-Za-z0-9._:-]+)\/revoke$/.exec(path);
    if (revokeGrantRoute && method === 'POST') {
      return await mutate(store, (state) => revokePermissionGrant(
        state,
        revokeGrantRoute[1],
        new Date().toISOString()
      ));
    }

    return response(404, { error: { code: 'preview_route_not_found', message: 'مسار إدارة المنصة غير موجود.' } });
  } catch (error) {
    return response(errorStatus(error), publicError(error));
  }
}
