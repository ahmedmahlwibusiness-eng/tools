import {
  PLATFORM_CONTRACT_VERSION,
  createEmptyPlatformState,
  registerPerson,
  registerAccount,
  linkAccountToPerson,
  createPersonAccountLinkChallenge,
  consumePersonAccountLinkChallenge,
  createRegistrationInvitation,
  submitRegistrationApplication,
  decideRegistrationApplication,
  canManageGroupRegistration,
  assignPlatformRole,
  createGroup,
  addGroupMember,
  createWorkspace,
  addWorkspaceMember,
  setToolAvailability,
  grantPermission,
  PERMISSION_ACTIONS,
  revokePermissionGrant
} from '../platform/core.mjs';
import { D1PlatformCorePreviewStore } from './platform-core-preview-store.mjs';

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const MAX_BODY_BYTES = 16 * 1024;
const PLATFORM_TOOL_IDS = Object.freeze([
  'ai_workspace', 'ai_assistant', 'ai_writer', 'ai_report', 'ai_translate',
  'ai_summarize', 'ai_self', 'ai_ideas', 'ai_proofread', 'pdf', 'ocr', 'rec',
  'account_tree', 'budget', 'whiteboard', 'certificates', 'transfer_memos',
  'overtime', 'employee_academy', 'forms_center', 'team_tasks', 'employee_custody'
]);
const PLATFORM_TOOL_ID_SET = new Set(PLATFORM_TOOL_IDS);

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

function createSecureLinkToken() {
  // Two independent cryptographic UUIDs provide a 244-bit bearer token.
  return crypto.randomUUID().split('-').join('') + crypto.randomUUID().split('-').join('');
}

async function sha256Token(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function resolvePendingLinkChallenge(state, tokenHash, now) {
  const challenge = state.personAccountLinkChallenges.find((item) => item.tokenHash === tokenHash);
  if (!challenge) fail('account_link_challenge_not_found', 'رابط ربط الحساب غير صالح أو لم يعد متاحاً.');
  if (challenge.status !== 'pending') fail('account_link_challenge_used', 'تم استخدام رابط ربط الحساب أو إلغاؤه.');
  if (Date.parse(challenge.expiresAt) <= Date.parse(now)) {
    fail('account_link_challenge_expired', 'انتهت صلاحية رابط ربط الحساب. اطلب رابطاً جديداً من مالك المنصة.');
  }
  const person = state.persons.find((item) => item.personId === challenge.personId && item.status === 'active');
  if (!person) fail('person_not_active', 'الشخص المستهدف غير متاح حالياً.');
  if (state.personAccountLinks.some((item) => item.personId === person.personId && item.status === 'active')) {
    fail('person_already_linked', 'هذا الشخص مرتبط بحساب دخول بالفعل.');
  }
  return { challenge, person };
}

async function stableAccountId(provider, subject) {
  const bytes = new TextEncoder().encode(provider + ':' + subject);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return 'acc_' + hex.slice(0, 40);
}

function resolvePlatformPerson(state, subject) {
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
  return person;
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
  if (/platform_owner_link_required|owner_required|attestation_not_authorized|bootstrap_not_authorized|group_registration_manager_permission_required/.test(code)) return 403;
  if (/not_found/.test(code)) return 404;
  if (/platform_bootstrap_required|duplicate|already_|conflict|person_already_linked|account_link_challenge_used|account_link_challenge_expired|registration_invitation_used|registration_invitation_expired|registration_application_not_pending/.test(code)) return 409;
  if (/actor_identity_missing/.test(code)) return 401;
  if (/database_|preview_database|preview_marker/.test(code)) return 503;
  if (/invalid_|unknown_|unsupported_|mismatch|orphan_|scope_|membership_|permission_subject_not_member|person_not_active|group_not_active|workspace_not_active|account_not_active|owner_transfer_required|registration_email_not_verified|registration_invitation_invalid/.test(code)) return 400;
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

function validatedUniqueArray(value, label, validator, maxItems) {
  if (!Array.isArray(value) || value.length > maxItems) {
    fail('invalid_' + label, label + ' must be an array within the allowed size');
  }
  const result = [];
  const seen = new Set();
  for (const item of value) {
    const clean = validator(item);
    if (seen.has(clean)) fail('duplicate_' + label, label + ' contains duplicate entries');
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

function validateBulkScope(state, groupId, scopeType, scopeId) {
  if (!['group', 'workspace'].includes(scopeType)) fail('invalid_scope_type', 'Scope type must be group or workspace');
  const group = state.groups.find((item) => item.groupId === groupId && item.status === 'active');
  if (!group) fail('group_not_found', 'Group does not exist or is inactive');
  if (scopeType === 'group') {
    if (scopeId !== groupId) fail('scope_mismatch', 'Group scope id must equal group id');
    return;
  }
  const workspace = state.workspaces.find((item) =>
    item.workspaceId === scopeId && item.groupId === groupId && item.status === 'active'
  );
  if (!workspace) fail('workspace_not_found', 'Workspace does not belong to the selected group or is inactive');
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
    if (path === '/api/platform-core/preview/registration-invitations/inspect' && method === 'POST') {
      const input = await readJson(request);
      const token = requiredText(input.token, 'registration_invitation_token', 128);
      const tokenHash = await sha256Token(token);
      const current = await store.load();
      if (!current.state) fail('platform_bootstrap_required', 'Platform is not initialized');
      const invitation = current.state.registrationInvitations.find((item) => item.tokenHash === tokenHash);
      if (!invitation || invitation.status !== 'pending' || Date.parse(invitation.expiresAt) <= Date.now()) {
        fail('registration_invitation_invalid', 'رابط التسجيل غير صالح أو منتهي الصلاحية.');
      }
      const group = current.state.groups.find((item) => item.groupId === invitation.groupId && item.status === 'active');
      if (!group) fail('registration_group_unavailable', 'المجموعة لم تعد متاحة للتسجيل.');
      return response(200, {
        valid: true,
        group: { groupId: group.groupId, name: group.name },
        expiresAt: invitation.expiresAt
      });
    }

    const isFirebaseRegistration = path === '/api/platform-core/preview/registration-applications';
    const isLocalRegistration = path === '/api/platform-core/preview/registration-applications/local';
    if ((isFirebaseRegistration || isLocalRegistration) && method === 'POST') {
      const input = await readJson(request);
      const subject = identitySubject(actor);
      let email = '';
      let emailVerified = false;
      let applicationId = newId('registration-application');
      if (isFirebaseRegistration && subject.provider === 'firebase') {
        email = String(actor && actor.email || actor && actor.claims && actor.claims.email || '').trim().toLowerCase();
        if (!email || !actor.claims || actor.claims.email_verified !== true) {
          fail('registration_email_not_verified', 'أكد بريدك الإلكتروني قبل إرسال طلب التسجيل.');
        }
        emailVerified = true;
      } else if (isLocalRegistration && subject.provider === 'internal' && actor.registrationApplicant === true) {
        const submittedUsername = requiredText(input.username, 'local_username', 32).toLowerCase();
        if (submittedUsername !== subject.subject) fail('registration_local_identity_mismatch', 'اسم المستخدم غير مطابق لهوية التسجيل.');
        applicationId = requiredText(input.applicationId, 'application_id', 128);
      } else {
        fail('registration_provider_mismatch', 'طريقة تسجيل الدخول لا تطابق طريقة التسجيل المختارة.');
      }
      const now = new Date().toISOString();
      const current = await store.load();
      if (!current.state) fail('platform_bootstrap_required', 'Platform is not initialized');
      const token = requiredText(input.token, 'registration_invitation_token', 128);
      const next = submitRegistrationApplication(current.state, {
        applicationId,
        tokenHash: await sha256Token(token),
        provider: subject.provider,
        providerSubject: subject.subject,
        email,
        displayName: requiredText(input.displayName, 'display_name', 120),
        jobTitle: requiredText(input.jobTitle, 'job_title', 120),
        department: String(input.department || '').trim().slice(0, 120),
        employeeNumber: String(input.employeeNumber || '').trim().slice(0, 40),
        emailVerified,
        createdAt: now
      });
      const saved = await store.save(current.revision, next, now);
      if (!saved.saved) {
        return response(409, {
          error: { code: 'preview_revision_conflict', message: 'تغيرت البيانات أثناء إرسال الطلب. حدّث الصفحة وحاول مرة أخرى.', currentRevision: saved.revision }
        });
      }
      const application = next.registrationApplications[next.registrationApplications.length - 1];
      const group = next.groups.find((item) => item.groupId === application.groupId);
      return response(201, {
        ok: true,
        applicationId: application.applicationId,
        status: application.status,
        groupName: group && group.name || '',
        submittedAt: application.createdAt,
        revision: saved.revision
      });
    }

    const subject = identitySubject(actor);

    if (path === '/api/platform-core/preview/account-link-claims/inspect' && method === 'POST') {
      const input = await readJson(request);
      const token = requiredText(input.token, 'account_link_token', 128);
      const now = new Date().toISOString();
      const tokenHash = await sha256Token(token);
      const { challenge, person } = resolvePendingLinkChallenge(current.state, tokenHash, now);
      const accountId = await stableAccountId(subject.provider, subject.subject);
      const existingIdentity = current.state.providerIdentities.find((item) =>
        item.provider === subject.provider && item.providerSubject === subject.subject
      );
      const existingAccount = existingIdentity && current.state.accounts.find((item) =>
        item.accountId === existingIdentity.accountId
      );
      if (existingAccount && existingAccount.status !== 'active') {
        fail('account_not_active', 'حساب الدخول الحالي غير نشط.');
      }
      const linked = current.state.personAccountLinks.find((item) =>
        item.accountId === (existingIdentity ? existingIdentity.accountId : accountId) && item.status === 'active'
      );
      if (linked) fail('account_already_linked', 'حساب الدخول الحالي مرتبط بشخص آخر بالفعل.');
      return response(200, {
        valid: true,
        person: { displayName: person.displayName },
        expiresAt: challenge.expiresAt,
        accountProvider: subject.provider
      });
    }

    if (path === '/api/platform-core/preview/account-link-claims/complete' && method === 'POST') {
      const input = await readJson(request);
      const token = requiredText(input.token, 'account_link_token', 128);
      const now = new Date().toISOString();
      const tokenHash = await sha256Token(token);
      const { challenge, person } = resolvePendingLinkChallenge(current.state, tokenHash, now);
      const accountId = await stableAccountId(subject.provider, subject.subject);
      const existingIdentity = current.state.providerIdentities.find((item) =>
        item.provider === subject.provider && item.providerSubject === subject.subject
      );
      let next = current.state;
      let account;
      if (existingIdentity) {
        account = next.accounts.find((item) => item.accountId === existingIdentity.accountId);
        if (!account || account.status !== 'active') fail('account_not_active', 'حساب الدخول الحالي غير نشط.');
      } else {
        if (next.accounts.some((item) => item.accountId === accountId)) {
          fail('duplicate_account', 'يوجد تعارض في هوية حساب الدخول. تواصل مع مالك المنصة.');
        }
        account = {
          accountId,
          accountType: subject.accountType,
          provider: subject.provider,
          providerSubject: subject.subject,
          providerIdentityId: newId('provider'),
          status: 'active',
          createdAt: now
        };
        next = registerAccount(next, account);
      }
      if (next.personAccountLinks.some((item) => item.accountId === account.accountId && item.status === 'active')) {
        fail('account_already_linked', 'حساب الدخول الحالي مرتبط بشخص آخر بالفعل.');
      }
      next = linkAccountToPerson(next, {
        linkId: newId('person_account_link'),
        personId: person.personId,
        accountId: account.accountId,
        verification: {
          method: 'dual_account_proof',
          verifiedBy: challenge.createdBy,
          verifiedAt: now
        }
      });
      next = consumePersonAccountLinkChallenge(next, challenge.challengeId, account.accountId, now);
      const saved = await store.save(current.revision, next, now);
      if (!saved.saved) {
        return response(409, {
          error: {
            code: 'preview_revision_conflict',
            message: 'تغيّرت بيانات المنصة أثناء عملية الربط. اطلب تحديث الصفحة ورابط ربط جديداً.',
            currentRevision: saved.revision
          }
        });
      }
      return response(200, {
        ok: true,
        linked: true,
        revision: saved.revision,
        person: { personId: person.personId, displayName: person.displayName }
      });
    }

    const caller = resolvePlatformPerson(current.state, subject);

    if (path === '/api/platform-core/preview/registration-manager/snapshot' && method === 'GET') {
      const managedGroups = current.state.groups.filter((group) =>
        group.status === 'active' && canManageGroupRegistration(current.state, group.groupId, caller.personId)
      );
      if (!managedGroups.length) fail('group_registration_manager_permission_required', 'لم يمنحك مدير النظام صلاحية إدارة التسجيل لأي مجموعة.');
      const groupIds = new Set(managedGroups.map((group) => group.groupId));
      const applications = current.state.registrationApplications
        .filter((item) => groupIds.has(item.groupId))
        .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
      return response(200, {
        revision: current.revision,
        manager: { personId: caller.personId, displayName: caller.displayName },
        groups: managedGroups.map((group) => ({ groupId: group.groupId, name: group.name })),
        applications
      });
    }

    if (path.startsWith('/api/platform-core/preview/groups/') && path.endsWith('/registration-manager-access') && method === 'PUT') {
      const owner = resolvePlatformOwnerPerson(current.state, actor, subject);
      const parts = path.split('/');
      const groupId = requiredText(parts[5], 'group_id', 128);
      const input = await readJson(request);
      const personId = requiredText(input.personId, 'person_id', 128);
      const enabled = input.enabled === true;
      const membership = current.state.groupMemberships.find((item) =>
        item.groupId === groupId && item.personId === personId && item.status === 'active'
      );
      if (!membership || !['group_manager', 'group_admin'].includes(membership.role)) {
        fail('registration_manager_role_required', 'اختر عضواً نشطاً يحمل دور مدير مجموعة أو مدير إداري.');
      }
      const existing = current.state.permissionGrants.filter((grant) =>
        grant.groupId === groupId && grant.scopeType === 'group' && grant.scopeId === groupId &&
        grant.toolId === 'platform_registration' && grant.action === 'members.manage' &&
        grant.subjectType === 'person' && grant.subjectId === personId &&
        grant.resourceId == null && grant.status === 'active'
      );
      if (enabled && existing.length) return response(200, { ok: true, enabled: true, unchanged: true, personId, revision: current.revision });
      const now = new Date().toISOString();
      let next = current.state;
      if (enabled) {
        next = grantPermission(next, {
          grantId: newId('permission_grant'), groupId, scopeType: 'group', scopeId: groupId,
          toolId: 'platform_registration', action: 'members.manage',
          subjectType: 'person', subjectId: personId, effect: 'allow',
          createdBy: owner.personId, createdAt: now
        });
      } else {
        for (const grant of existing) next = revokePermissionGrant(next, grant.grantId, now, owner.personId);
      }
      const saved = await store.save(current.revision, next, now);
      if (!saved.saved) fail('preview_revision_conflict', 'تغيّرت صلاحيات المجموعة. حدّث البيانات ثم أعد المحاولة.');
      return response(200, { ok: true, enabled, personId, revision: saved.revision, grantedBy: owner.personId, revokedCount: enabled ? 0 : existing.length });
    }

    if (path === '/api/platform-core/preview/registration-invitations' && method === 'POST') {
      const input = await readJson(request);
      const groupId = requiredText(input.groupId, 'group_id', 128);
      const token = createSecureLinkToken();
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const invitation = createRegistrationInvitation(current.state, {
        invitationId: newId('registration-invitation'),
        groupId,
        createdBy: caller.personId,
        tokenHash: await sha256Token(token),
        createdAt: now,
        expiresAt
      });
      const saved = await store.save(current.revision, invitation, now);
      if (!saved.saved) return response(409, {
        error: { code: 'preview_revision_conflict', message: 'تغيرت البيانات أثناء إنشاء رابط التسجيل. حدّث الصفحة وحاول مجدداً.' }
      });
      const claimUrl = new URL('/tools/platform-register.html', new URL(request.url).origin);
      claimUrl.hash = 'invite=' + encodeURIComponent(token);
      const group = current.state.groups.find((item) => item.groupId === groupId);
      return response(201, {
        ok: true,
        invitationId: invitation.registrationInvitations[invitation.registrationInvitations.length - 1].invitationId,
        groupName: group && group.name || '',
        claimUrl: claimUrl.toString(),
        expiresAt,
        revision: saved.revision
      });
    }

    const registrationDecisionRoute = /^\/api\/platform-core\/preview\/registration-applications\/([A-Za-z0-9._:-]+)\/decision$/.exec(path);
    if (registrationDecisionRoute && method === 'POST') {
      const input = await readJson(request);
      const applicationId = registrationDecisionRoute[1];
      const decision = input.decision === 'approve' ? 'approved' : input.decision;
      if (!['approved', 'rejected'].includes(decision)) fail('invalid_registration_decision', 'قرار الطلب غير صالح.');
      const rejectionReason = String(input.rejectionReason || '').trim().slice(0, 500);
      if (decision === 'rejected' && rejectionReason.length < 3) {
        fail('registration_rejection_reason_required', 'اكتب سبباً واضحاً لرفض الطلب.');
      }
      const applicant = current.state.registrationApplications.find((item) => item.applicationId === applicationId);
      if (!applicant || !['pending', 'pending_verification'].includes(applicant.status)) {
        fail('registration_application_not_pending', 'طلب التسجيل غير موجود أو سبق البت فيه.');
      }
      if (!canManageGroupRegistration(current.state, applicant.groupId, caller.personId)) {
        fail('group_registration_manager_permission_required', 'لم يمنحك مدير النظام صلاحية مراجعة طلبات هذه المجموعة.');
      }
      if (decision === 'approved' && applicant.provider === 'firebase' && applicant.emailVerified !== true) {
        fail('registration_email_not_verified', 'لا يمكن اعتماد الطلب قبل تأكيد البريد الإلكتروني.');
      }

      const now = new Date().toISOString();
      let next = current.state;
      let personId = '';
      let accountId = '';
      let kvKey = '';
      let previousKvRecord = null;
      let memberRecord = null;
      let localRequestKey = '';
      let previousLocalRequest = null;
      let localUserKey = '';
      let previousLocalUser = null;
      if (decision === 'approved') {
        if (!env.ACCESS_KV) fail('member_directory_unavailable', 'مخزن اعتماد العضويات غير متاح حالياً.');
        const identity = next.providerIdentities.find((item) =>
          item.provider === applicant.provider && item.providerSubject === applicant.providerSubject
        );
        if (identity) {
          accountId = identity.accountId;
          if (next.personAccountLinks.some((item) => item.accountId === accountId && item.status === 'active')) {
            fail('registration_account_already_linked', 'حساب المتقدم مرتبط بشخص آخر بالفعل.');
          }
          const existingAccount = next.accounts.find((item) => item.accountId === accountId);
          if (!existingAccount || existingAccount.status !== 'active') fail('registration_account_inactive', 'حساب المتقدم غير نشط.');
        } else {
          accountId = await stableAccountId(applicant.provider, applicant.providerSubject);
          if (next.accounts.some((item) => item.accountId === accountId)) {
            fail('registration_account_conflict', 'يوجد تعارض في معرّف حساب المتقدم.');
          }
        }
        personId = newId('person');
        next = registerPerson(next, {
          personId,
          displayName: applicant.displayName,
          status: 'active',
          createdAt: now,
          updatedAt: now
        });
        if (!identity) {
          next = registerAccount(next, {
            accountId,
            accountType: applicant.provider === 'internal' ? 'internal' : 'firebase',
            provider: applicant.provider,
            providerSubject: applicant.providerSubject,
            providerIdentityId: newId('provider-identity'),
            status: 'active',
            createdAt: now
          });
        }
        next = addGroupMember(next, {
          membershipId: newId('group-membership'),
          groupId: applicant.groupId,
          personId,
          role: 'group_member',
          status: 'active',
          joinedAt: now
        });
      }
      if (decision === 'approved') {
        next = linkAccountToPerson(next, {
          linkId: newId('person-account-link'),
          personId,
          accountId,
          verification: {
            method: 'registration_approval',
            verifiedBy: caller.personId,
            verifiedAt: now,
            applicationId,
            groupId: applicant.groupId
          }
        });
      }
      next = decideRegistrationApplication(next, {
        applicationId,
        decision,
        reviewedBy: caller.personId,
        reviewedAt: now,
        personId: decision === 'approved' ? personId : undefined,
        rejectionReason
      });

      if (decision === 'approved' && applicant.provider === 'firebase') {
        kvKey = 'member-directory:' + applicant.providerSubject;
        previousKvRecord = await env.ACCESS_KV.get(kvKey, 'json');
        memberRecord = {
          uid: applicant.providerSubject,
          email: applicant.email,
          displayName: applicant.displayName,
          jobTitle: applicant.jobTitle,
          department: applicant.department || '',
          employeeNumber: applicant.employeeNumber || '',
          emailVerified: true,
          signInProvider: 'firebase',
          linkedProviders: [],
          approvalStatus: 'approved',
          accountStatus: 'active',
          approvedAt: now,
          approvedBy: caller.personId,
          createdAt: applicant.createdAt,
          updatedAt: now
        };
        await env.ACCESS_KV.put(kvKey, JSON.stringify(memberRecord));
      } else if (decision === 'approved' && applicant.provider === 'internal') {
        const username = applicant.providerSubject;
        localRequestKey = 'internal-user-request:' + username;
        localUserKey = 'internal-user:' + username;
        previousLocalRequest = await env.ACCESS_KV.get(localRequestKey, 'json');
        previousLocalUser = await env.ACCESS_KV.get(localUserKey, 'json');
        if (!previousLocalRequest ||
            previousLocalRequest.requestType !== 'platform_group_registration' ||
            previousLocalRequest.status !== 'pending_group_registration' ||
            previousLocalRequest.applicationId !== applicationId) {
          fail('local_registration_credentials_missing', 'بيانات حساب المستخدم المحلي غير موجودة أو لا تطابق طلب المجموعة.');
        }
        if (previousLocalUser) fail('registration_local_username_taken', 'اسم المستخدم أصبح مستخدماً بالفعل.');
        const passwordRecord = previousLocalRequest.passwordRecord;
        if (!passwordRecord || passwordRecord.algorithm !== 'PBKDF2-SHA256' || !passwordRecord.salt || !passwordRecord.hash) {
          fail('registration_local_password_invalid', 'بيانات كلمة المرور المحلية غير صالحة. اطلب من المتقدم إعادة التسجيل.');
        }
        const localUser = {
          username,
          displayName: applicant.displayName,
          jobTitle: applicant.jobTitle,
          employeeNumber: applicant.employeeNumber || '',
          department: applicant.department || '',
          specialization: '',
          role: 'user',
          assistantScopes: [],
          enabled: true,
          mustChangePassword: false,
          password: passwordRecord,
          createdAt: previousLocalRequest.createdAt || applicant.createdAt,
          updatedAt: now,
          lastLoginAt: '',
          registrationSource: 'group_invitation',
          groupId: applicant.groupId,
          personId,
          approvedAt: now,
          approvedBy: caller.personId
        };
        const completedRequest = {
          ...previousLocalRequest,
          status: 'approved',
          passwordRecord: null,
          decidedAt: now,
          decidedBy: caller.personId,
          personId
        };
        try {
          await env.ACCESS_KV.put(localUserKey, JSON.stringify(localUser));
          await env.ACCESS_KV.put(localRequestKey, JSON.stringify(completedRequest));
        } catch (error) {
          if (previousLocalUser) await env.ACCESS_KV.put(localUserKey, JSON.stringify(previousLocalUser));
          else await env.ACCESS_KV.delete(localUserKey);
          if (previousLocalRequest) await env.ACCESS_KV.put(localRequestKey, JSON.stringify(previousLocalRequest));
          else await env.ACCESS_KV.delete(localRequestKey);
          throw error;
        }
      } else if (decision === 'rejected' && applicant.provider === 'internal') {
        localRequestKey = 'internal-user-request:' + applicant.providerSubject;
        previousLocalRequest = await env.ACCESS_KV.get(localRequestKey, 'json');
        if (previousLocalRequest &&
            previousLocalRequest.requestType === 'platform_group_registration' &&
            previousLocalRequest.applicationId === applicationId &&
            previousLocalRequest.status === 'pending_group_registration') {
          await env.ACCESS_KV.put(localRequestKey, JSON.stringify({
            ...previousLocalRequest,
            status: 'rejected',
            passwordRecord: null,
            rejectionReason,
            decidedAt: now,
            decidedBy: caller.personId
          }));
        } else {
          localRequestKey = '';
        }
      }

      let saved;
      try {
        saved = await store.save(current.revision, next, now);
      } catch (error) {
        if (decision === 'approved' && kvKey) {
          if (previousKvRecord) await env.ACCESS_KV.put(kvKey, JSON.stringify(previousKvRecord));
          else await env.ACCESS_KV.delete(kvKey);
        }
        if (localRequestKey) {
          if (previousLocalRequest) await env.ACCESS_KV.put(localRequestKey, JSON.stringify(previousLocalRequest));
          else await env.ACCESS_KV.delete(localRequestKey);
        }
        if (localUserKey) {
          if (previousLocalUser) await env.ACCESS_KV.put(localUserKey, JSON.stringify(previousLocalUser));
          else await env.ACCESS_KV.delete(localUserKey);
        }
        throw error;
      }
      if (!saved.saved) {
        if (decision === 'approved' && kvKey) {
          if (previousKvRecord) await env.ACCESS_KV.put(kvKey, JSON.stringify(previousKvRecord));
          else await env.ACCESS_KV.delete(kvKey);
        }
        if (localRequestKey) {
          if (previousLocalRequest) await env.ACCESS_KV.put(localRequestKey, JSON.stringify(previousLocalRequest));
          else await env.ACCESS_KV.delete(localRequestKey);
        }
        if (localUserKey) {
          if (previousLocalUser) await env.ACCESS_KV.put(localUserKey, JSON.stringify(previousLocalUser));
          else await env.ACCESS_KV.delete(localUserKey);
        }
        return response(409, { error: { code: 'preview_revision_conflict', message: 'تغيرت بيانات المنصة أثناء الاعتماد. حدّث البيانات ثم أعد المحاولة.' } });
      }
      if (decision === 'rejected' && env.ACCESS_KV) {
        const legacyKey = 'member-request:' + applicant.providerSubject;
        const legacyRequest = await env.ACCESS_KV.get(legacyKey, 'json');
        if (legacyRequest) {
          legacyRequest.status = 'rejected';
          legacyRequest.rejectionReason = rejectionReason;
          legacyRequest.updatedAt = now;
          await env.ACCESS_KV.put(legacyKey, JSON.stringify(legacyRequest));
        }
      }
      return response(200, {
        ok: true,
        decision,
        applicationId,
        personId,
        personName: applicant.displayName,
        accountProvider: applicant.provider,
        accountSubject: applicant.providerSubject,
        revision: saved.revision,
        accountActivated: decision === 'approved'
      });
    }

    if (path === '/api/platform-core/preview/account-link-challenges' && method === 'POST') {
      const input = await readJson(request);
      const personId = requiredText(input.personId, 'person_id', 128);
      const token = createSecureLinkToken();
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const challengeId = newId('person_account_link_challenge');
      const next = createPersonAccountLinkChallenge(current.state, {
        challengeId,
        personId,
        tokenHash: await sha256Token(token),
        createdBy: resolvePlatformOwnerPerson(current.state, actor, subject).personId,
        createdAt: now,
        expiresAt
      });
      const saved = await store.save(current.revision, next, now);
      if (!saved.saved) {
        return response(409, {
          error: {
            code: 'preview_revision_conflict',
            message: 'تغيّرت بيانات المنصة أثناء إنشاء الرابط. حدّث البيانات ثم أعد المحاولة.',
            currentRevision: saved.revision
          }
        });
      }
      const claimUrl = new URL('/tools/platform-account-link.html', new URL(request.url).origin);
      // Keep the bearer token in the URL fragment so it is not sent in HTTP requests or referrer headers.
      claimUrl.hash = 'token=' + encodeURIComponent(token);
      return response(201, {
        ok: true,
        challengeId,
        personName: next.persons.find((item) => item.personId === personId).displayName,
        expiresAt,
        claimUrl: claimUrl.toString(),
        revision: saved.revision
      });
    }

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
        actorPersonId: resolvePlatformOwnerPerson(current.state, actor, subject).personId,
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

    if (path === '/api/platform-core/preview/tool-availability/bulk' && method === 'PUT') {
      const input = await readJson(request);
      const groupId = requiredText(input.groupId, 'group_id', 128);
      const scopeType = input.scopeType || 'group';
      const scopeId = requiredText(input.scopeId, 'scope_id', 128);
      const enabledToolIds = validatedUniqueArray(input.enabledToolIds, 'enabled_tool_ids', (value) => {
        const id = requiredText(value, 'tool_id', 120);
        if (!PLATFORM_TOOL_ID_SET.has(id)) fail('unknown_tool_id', 'Tool id is not registered in the Preview platform catalog');
        return id;
      }, PLATFORM_TOOL_IDS.length);
      const enabledSet = new Set(enabledToolIds);
      const updatedAt = new Date().toISOString();
      return await mutate(store, (state) => {
        validateBulkScope(state, groupId, scopeType, scopeId);
        let next = state;
        for (const toolId of PLATFORM_TOOL_IDS) {
          next = setToolAvailability(next, {
            availabilityId: newId('tool_availability'),
            groupId, scopeType, scopeId, toolId,
            enabled: enabledSet.has(toolId),
            updatedAt
          });
        }
        return next;
      });
    }

    if (path === '/api/platform-core/preview/permission-grants/bulk' && method === 'PUT') {
      const input = await readJson(request);
      const groupId = requiredText(input.groupId, 'group_id', 128);
      const scopeType = input.scopeType || 'group';
      const scopeId = requiredText(input.scopeId, 'scope_id', 128);
      const subjectType = input.subjectType || 'person';
      if (subjectType !== 'person') fail('invalid_permission_subject', 'Bulk permission matrix currently requires a person subject');
      const subjectId = requiredText(input.subjectId, 'subject_id', 128);
      const effect = input.effect || 'allow';
      if (!['allow', 'deny'].includes(effect)) fail('invalid_permission_effect', 'Effect must be allow or deny');
      const permissions = Array.isArray(input.permissions) ? input.permissions : null;
      if (!permissions || permissions.length > PLATFORM_TOOL_IDS.length * PERMISSION_ACTIONS.length) {
        fail('invalid_permissions', 'Permissions must be an array within the allowed matrix size');
      }
      const desired = new Set();
      for (const item of permissions) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) fail('invalid_permission_item', 'Each permission must be an object');
        const toolId = requiredText(item.toolId, 'tool_id', 120);
        const action = requiredText(item.action, 'action', 80);
        if (!PLATFORM_TOOL_ID_SET.has(toolId)) fail('unknown_tool_id', 'Tool id is not registered in the Preview platform catalog');
        if (!PERMISSION_ACTIONS.includes(action)) fail('unknown_permission_action', 'Permission action is not supported by the platform contract');
        const key = toolId + ':' + action;
        if (desired.has(key)) fail('duplicate_permission', 'Permissions contain duplicate tool/action entries');
        desired.add(key);
      }
      const createdAt = new Date().toISOString();
      return await mutate(store, (state) => {
        validateBulkScope(state, groupId, scopeType, scopeId);
        const person = state.persons.find((item) => item.personId === subjectId && item.status === 'active');
        if (!person) fail('permission_subject_not_found', 'Permission subject person does not exist or is inactive');
        const membershipExists = scopeType === 'group'
          ? state.groupMemberships.some((item) => item.groupId === groupId && item.personId === subjectId && item.status === 'active')
          : state.workspaceMemberships.some((item) => item.groupId === groupId && item.workspaceId === scopeId && item.personId === subjectId && item.status === 'active');
        if (!membershipExists) fail('permission_subject_not_member', 'Permission subject must be an active member of the selected scope');

        let next = state;
        const existing = state.permissionGrants.filter((item) =>
          item.groupId === groupId && item.scopeType === scopeType && item.scopeId === scopeId &&
          item.subjectType === 'person' && item.subjectId === subjectId &&
          item.effect === effect && item.resourceId == null && item.status === 'active'
        );
        const retained = new Set();
        for (const grant of existing) {
          const key = grant.toolId + ':' + grant.action;
          if (desired.has(key) && !retained.has(key)) retained.add(key);
          else next = revokePermissionGrant(next, grant.grantId, createdAt);
        }
        for (const key of desired) {
          if (retained.has(key)) continue;
          const separator = key.indexOf(':');
          next = grantPermission(next, {
            grantId: newId('permission_grant'),
            groupId, scopeType, scopeId,
            toolId: key.slice(0, separator),
            action: key.slice(separator + 1),
            subjectType: 'person', subjectId, effect,
            createdAt
          });
        }
        return next;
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
