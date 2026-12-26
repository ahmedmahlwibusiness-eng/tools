export const PLATFORM_CONTRACT_VERSION = '2.0.0';
export const AUTHORIZATION_POLICY_ID = 'center-authz-v2';

export const GROUP_ROLES = Object.freeze([
  'group_owner', 'group_admin', 'group_manager', 'group_member', 'group_guest'
]);
export const WORKSPACE_ROLES = Object.freeze([
  'workspace_manager', 'workspace_member', 'workspace_guest'
]);
export const PERMISSION_ACTIONS = Object.freeze([
  'tool.open',
  'records.view',
  'records.create',
  'records.edit',
  'records.delete',
  'workflow.submit',
  'workflow.approve',
  'sharing.manage',
  'members.manage',
  'workspace.settings.manage',
  'audit.view'
]);

const ACCOUNT_TYPES = Object.freeze(['firebase', 'internal']);
const PROVIDERS = Object.freeze(['firebase', 'internal']);
const PERSON_STATUSES = Object.freeze(['active', 'pending', 'suspended', 'deleted']);
const ACCOUNT_STATUSES = Object.freeze(['active', 'pending', 'suspended', 'deleted']);
const GROUP_STATUSES = Object.freeze(['active', 'suspended', 'archived']);
const MEMBERSHIP_STATUSES = Object.freeze(['active', 'pending', 'suspended', 'revoked']);
const WORKSPACE_TYPES = Object.freeze(['general', 'department', 'project', 'team', 'personal']);
const WORKSPACE_VISIBILITY = Object.freeze(['group_members', 'members_only', 'private']);
const LINK_METHODS = Object.freeze(['dual_account_proof', 'admin_attestation', 'platform_bootstrap', 'registration_approval']);
const PLATFORM_ROLES = Object.freeze(['platform_owner', 'platform_assistant']);
const EMPLOYMENT_STATUSES = Object.freeze(['active', 'ended', 'suspended']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

const COLLECTIONS = Object.freeze([
  'persons',
  'accounts',
  'providerIdentities',
  'personAccountLinks',
  'personAccountLinkChallenges',
  'registrationInvitations',
  'registrationApplications',
  'platformRoleAssignments',
  'employmentRecords',
  'groups',
  'groupMemberships',
  'workspaces',
  'workspaceMemberships',
  'toolAvailability',
  'permissionGrants'
]);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function requireObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail('invalid_' + label, label + ' must be an object');
  }
  return value;
}

function requireId(value, label) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    fail('invalid_' + label, label + ' must be a stable non-empty identifier');
  }
  return value;
}

function requireText(value, label, maxLength = 120) {
  if (typeof value !== 'string') fail('invalid_' + label, label + ' must be text');
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    fail('invalid_' + label, label + ' is empty or too long');
  }
  return normalized;
}

function requireTimestamp(value, label) {
  if (typeof value !== 'string') fail('invalid_' + label, label + ' must be an ISO timestamp');
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString() !== value) {
    fail('invalid_' + label, label + ' must be a normalized ISO timestamp');
  }
  return value;
}

function requireEnum(value, allowed, label) {
  if (!allowed.includes(value)) fail('invalid_' + label, label + ' is not supported');
  return value;
}

function findBy(collection, key, value) {
  return collection.find((entry) => entry[key] === value);
}

function assertUnique(collection, key, label) {
  const seen = new Set();
  for (const item of collection) {
    const value = item[key];
    if (seen.has(value)) fail('duplicate_' + label, label + ' must be unique');
    seen.add(value);
  }
}

function requireState(state) {
  requireObject(state, 'state');
  if (state.contractVersion !== PLATFORM_CONTRACT_VERSION) {
    fail('unsupported_contract_version', 'The platform snapshot version is not supported');
  }
  for (const collection of COLLECTIONS) {
    if (!Array.isArray(state[collection])) fail('invalid_state_collection', collection + ' must be an array');
  }
  requireObject(state.platform, 'platform');
  requireId(state.platform.platformId, 'platform_id');
  requireEnum(state.platform.status, ['active', 'suspended'], 'platform_status');
  requireTimestamp(state.platform.createdAt, 'platform_created_at');
  for (const person of state.persons) {
    requireId(person.personId, 'person_id');
    requireText(person.displayName, 'display_name', 120);
    requireEnum(person.status, PERSON_STATUSES, 'person_status');
    requireTimestamp(person.createdAt, 'person_created_at');
    requireTimestamp(person.updatedAt, 'person_updated_at');
  }
  for (const account of state.accounts) {
    requireId(account.accountId, 'account_id');
    requireEnum(account.accountType, ACCOUNT_TYPES, 'account_type');
    requireEnum(account.status, ACCOUNT_STATUSES, 'account_status');
    requireTimestamp(account.createdAt, 'account_created_at');
  }
  return state;
}

function replaceState(state, patches) {
  const next = { ...state, ...patches };
  assertPlatformState(next);
  return next;
}

function addToState(state, collection, entity) {
  return replaceState(state, { [collection]: [...state[collection], entity] });
}

function requirePerson(state, personId, active = true) {
  const person = findBy(state.persons, 'personId', personId);
  if (!person) fail('person_not_found', 'Person does not exist');
  if (active && person.status !== 'active') fail('person_not_active', 'Person is not active');
  return person;
}

function requireGroup(state, groupId, active = true) {
  const group = findBy(state.groups, 'groupId', groupId);
  if (!group) fail('group_not_found', 'Group does not exist');
  if (active && group.status !== 'active') fail('group_not_active', 'Group is not active');
  return group;
}

function requireGroupMembership(state, groupId, personId, active = true) {
  const membership = state.groupMemberships.find((item) =>
    item.groupId === groupId && item.personId === personId
  );
  if (!membership) fail('group_membership_not_found', 'Group membership does not exist');
  if (active && membership.status !== 'active') {
    fail('group_membership_not_active', 'Group membership is not active');
  }
  return membership;
}

function requireWorkspace(state, workspaceId, groupId, active = true) {
  const workspace = findBy(state.workspaces, 'workspaceId', workspaceId);
  if (!workspace || workspace.groupId !== groupId) {
    fail('workspace_not_in_group', 'Workspace does not belong to the selected group');
  }
  if (active && workspace.status !== 'active') fail('workspace_not_active', 'Workspace is not active');
  return workspace;
}

export function createEmptyPlatformState({ platformId, createdAt }) {
  const state = {
    contractVersion: PLATFORM_CONTRACT_VERSION,
    platform: {
      platformId: requireId(platformId, 'platform_id'),
      status: 'active',
      createdAt: requireTimestamp(createdAt, 'created_at')
    },
    persons: [],
    accounts: [],
    providerIdentities: [],
    personAccountLinks: [],
    personAccountLinkChallenges: [],
    registrationInvitations: [],
    registrationApplications: [],
    platformRoleAssignments: [],
    employmentRecords: [],
    groups: [],
    groupMemberships: [],
    workspaces: [],
    workspaceMemberships: [],
    toolAvailability: [],
    permissionGrants: []
  };
  assertPlatformState(state);
  return state;
}

export function assertPlatformState(state) {
  requireState(state);
  const idFields = {
    persons: 'personId',
    accounts: 'accountId',
    providerIdentities: 'providerIdentityId',
    personAccountLinks: 'linkId',
    personAccountLinkChallenges: 'challengeId',
    registrationInvitations: 'invitationId',
    registrationApplications: 'applicationId',
    platformRoleAssignments: 'assignmentId',
    employmentRecords: 'employmentId',
    groups: 'groupId',
    groupMemberships: 'membershipId',
    workspaces: 'workspaceId',
    workspaceMemberships: 'membershipId',
    toolAvailability: 'availabilityId',
    permissionGrants: 'grantId'
  };
  for (const [collection, key] of Object.entries(idFields)) {
    for (const item of state[collection]) requireObject(item, collection + '_item');
    assertUnique(state[collection], key, collection + '_' + key);
  }

  const personIds = new Set(state.persons.map((item) => item.personId));
  const accountIds = new Set(state.accounts.map((item) => item.accountId));
  const groupIds = new Set(state.groups.map((item) => item.groupId));
  const workspaceIds = new Set(state.workspaces.map((item) => item.workspaceId));
  const providerKeys = new Set();

  for (const identity of state.providerIdentities) {
    if (!accountIds.has(identity.accountId)) fail('orphan_provider_identity', 'Provider identity has no account');
    const key = identity.provider + ':' + identity.providerSubject;
    if (providerKeys.has(key)) fail('duplicate_provider_subject', 'Provider subject is already assigned');
    providerKeys.add(key);
  }

  const activeLinkedAccounts = new Set();
  for (const link of state.personAccountLinks) {
    if (!personIds.has(link.personId) || !accountIds.has(link.accountId)) {
      fail('orphan_person_account_link', 'Person-account link references a missing entity');
    }
    if (link.status === 'active') {
      const verification = requireObject(link.verification, 'identity_verification');
      requireEnum(verification.method, LINK_METHODS, 'verification_method');
      const verifiedBy = requireId(verification.verifiedBy, 'verified_by');
      if (!personIds.has(verifiedBy)) {
        fail('identity_verifier_not_found', 'Identity verifier does not exist');
      }
      requireTimestamp(verification.verifiedAt, 'identity_verified_at');
      if (verification.method === 'admin_attestation' && !state.platformRoleAssignments.some((item) =>
        item.personId === verifiedBy && item.role === 'platform_owner' && item.status === 'active'
      )) {
        fail('platform_attestation_not_authorized', 'Administrative identity attestation requires an active platform owner');
      }
      if (verification.method === 'platform_bootstrap' && (
        verifiedBy !== link.personId ||
        !state.platformRoleAssignments.some((item) =>
          item.personId === link.personId && item.role === 'platform_owner' && item.status === 'active'
        )
      )) {
        fail('platform_bootstrap_not_authorized', 'Platform bootstrap link is not backed by an active first owner');
      }
      if (verification.method === 'registration_approval') {
        const application = state.registrationApplications.find((item) =>
          item.applicationId === verification.applicationId
        );
        const pendingApproval = application &&
          application.status === 'pending' &&
          (application.provider === 'internal' || application.emailVerified === true) &&
          application.groupId === verification.groupId &&
          canManageGroupRegistration(state, verification.groupId, verifiedBy) &&
          state.groupMemberships.some((membership) =>
            membership.groupId === verification.groupId &&
            membership.personId === link.personId &&
            membership.status === 'active'
          );
        const completedApproval = application &&
          application.status === 'approved' &&
          application.personId === link.personId &&
          application.groupId === verification.groupId &&
          application.reviewedBy === verifiedBy;
        if (!pendingApproval && !completedApproval) {
          fail('registration_approval_link_mismatch', 'Registration account link must match a verified application and authorized reviewer');
        }
      }
      if (activeLinkedAccounts.has(link.accountId)) {
        fail('account_linked_to_multiple_people', 'An active account may belong to only one person');
      }
      activeLinkedAccounts.add(link.accountId);
    }
  }

  const challengeHashes = new Set();
  for (const challenge of state.personAccountLinkChallenges) {
    requireObject(challenge, 'person_account_link_challenge');
    if (!personIds.has(challenge.personId) || !personIds.has(challenge.createdBy)) {
      fail('orphan_person_account_link_challenge', 'Account link challenge references a missing person');
    }
    if (!/^[a-f0-9]{64}$/.test(String(challenge.tokenHash || ''))) {
      fail('invalid_person_account_link_challenge_hash', 'Challenge token hash must be a SHA-256 hex digest');
    }
    if (challengeHashes.has(challenge.tokenHash)) {
      fail('duplicate_person_account_link_challenge_hash', 'Challenge token hash must be unique');
    }
    challengeHashes.add(challenge.tokenHash);
    requireTimestamp(challenge.createdAt, 'person_account_link_challenge_created_at');
    requireTimestamp(challenge.expiresAt, 'person_account_link_challenge_expires_at');
    if (Date.parse(challenge.expiresAt) <= Date.parse(challenge.createdAt) ||
        Date.parse(challenge.expiresAt) - Date.parse(challenge.createdAt) > 30 * 60 * 1000) {
      fail('invalid_person_account_link_challenge_expiry', 'Account link challenge must expire within thirty minutes');
    }
    requireEnum(challenge.status, ['pending', 'claimed', 'revoked'], 'person_account_link_challenge_status');
    if (challenge.status === 'claimed') {
      if (!accountIds.has(challenge.claimedAccountId)) {
        fail('orphan_person_account_link_challenge_claim', 'Claimed account link challenge references a missing account');
      }
      requireTimestamp(challenge.claimedAt, 'person_account_link_challenge_claimed_at');
    }
  }

  const invitationHashes = new Set();
  for (const invitation of state.registrationInvitations) {
    requireObject(invitation, 'registration_invitation');
    if (!groupIds.has(invitation.groupId) || !personIds.has(invitation.createdBy)) {
      fail('orphan_registration_invitation', 'Registration invitation references a missing group or creator');
    }
    if (!/^[a-f0-9]{64}$/.test(String(invitation.tokenHash || ''))) {
      fail('invalid_registration_invitation_hash', 'Registration invitation token hash must be SHA-256');
    }
    if (invitationHashes.has(invitation.tokenHash)) fail('duplicate_registration_invitation_hash', 'Registration invitation token hash must be unique');
    invitationHashes.add(invitation.tokenHash);
    requireTimestamp(invitation.createdAt, 'registration_invitation_created_at');
    requireTimestamp(invitation.expiresAt, 'registration_invitation_expires_at');
    const lifetime = Date.parse(invitation.expiresAt) - Date.parse(invitation.createdAt);
    if (lifetime <= 0 || lifetime > 14 * 24 * 60 * 60 * 1000) {
      fail('invalid_registration_invitation_expiry', 'Registration invitation must expire within fourteen days');
    }
    requireEnum(invitation.status, ['pending', 'used', 'revoked'], 'registration_invitation_status');
    if (invitation.status === 'used' && !state.registrationApplications.some((item) => item.applicationId === invitation.applicationId)) {
      fail('orphan_registration_invitation_application', 'Used registration invitation must reference its application');
    }
  }

  const applicationSubjects = new Set();
  for (const application of state.registrationApplications) {
    requireObject(application, 'registration_application');
    const invitation = state.registrationInvitations.find((item) => item.invitationId === application.invitationId);
    if (!invitation || invitation.groupId !== application.groupId || !groupIds.has(application.groupId)) {
      fail('orphan_registration_application', 'Registration application references an invalid invitation or group');
    }
    if (!['firebase', 'internal'].includes(application.provider) || !String(application.providerSubject || '').trim()) {
      fail('invalid_registration_applicant_identity', 'Registration application must have a supported login identity');
    }
    if (application.provider === 'internal' &&
        !/^[\p{L}\p{N}][\p{L}\p{N}._-]{2,31}$/u.test(String(application.providerSubject || ''))) {
      fail('invalid_registration_local_username', 'Local registration username is invalid');
    }
    const subjectKey = application.provider + ':' + application.providerSubject;
    if (applicationSubjects.has(subjectKey)) {
      fail('duplicate_registration_applicant_identity', 'A login identity may have only one registration application');
    }
    applicationSubjects.add(subjectKey);
    const applicantEmail = String(application.email || '');
    if (application.provider === 'firebase' &&
        (applicantEmail !== applicantEmail.trim().toLowerCase() || !applicantEmail.includes('@'))) {
      fail('invalid_registration_applicant_email', 'Registration applicant email must be normalized');
    }
    if (application.provider === 'internal' && applicantEmail !== '') {
      fail('invalid_registration_applicant_email', 'Local registration must not contain an email address');
    }
    requireText(application.displayName, 'registration_display_name', 120);
    requireText(application.jobTitle, 'registration_job_title', 120);
    requireText(application.department || '-', 'registration_department', 120);
    if (application.employeeNumber != null && String(application.employeeNumber).length > 40) {
      fail('invalid_registration_employee_number', 'Employee number is too long');
    }
    if (typeof application.emailVerified !== 'boolean') {
      fail('invalid_registration_email_verification', 'Email verification state must be boolean');
    }
    requireEnum(application.status, ['pending_verification', 'pending', 'approved', 'rejected'], 'registration_application_status');
    requireTimestamp(application.createdAt, 'registration_application_created_at');
    requireTimestamp(application.updatedAt, 'registration_application_updated_at');
    if (application.status === 'approved') {
      if ((application.provider === 'firebase' && !application.emailVerified) ||
          !personIds.has(application.personId) || !state.personAccountLinks.some((link) =>
            link.personId === application.personId && link.status === 'active'
          )) {
        fail('invalid_approved_registration_application', 'Approved application must have a valid login identity and a linked person');
      }
      if (!state.groupMemberships.some((membership) =>
        membership.groupId === application.groupId && membership.personId === application.personId && membership.status === 'active'
      )) {
        fail('approved_registration_missing_membership', 'Approved registration must be an active member of its invited group');
      }
    }
    if (['approved', 'rejected'].includes(application.status)) {
      if (!personIds.has(application.reviewedBy)) fail('orphan_registration_application_reviewer', 'Decided registration application requires a reviewer');
      requireTimestamp(application.reviewedAt, 'registration_application_reviewed_at');
    }
  }

  for (const assignment of state.platformRoleAssignments) {
    if (!personIds.has(assignment.personId)) fail('orphan_platform_role', 'Platform role references a missing person');
  }

  for (const employment of state.employmentRecords) {
    if (!personIds.has(employment.personId) || !groupIds.has(employment.groupId)) {
      fail('orphan_employment_record', 'Employment record references a missing person or group');
    }
  }

  const groupMemberKeys = new Set();
  for (const membership of state.groupMemberships) {
    if (!groupIds.has(membership.groupId) || !personIds.has(membership.personId)) {
      fail('orphan_group_membership', 'Group membership references a missing entity');
    }
    const key = membership.groupId + ':' + membership.personId;
    if (groupMemberKeys.has(key)) fail('duplicate_group_person_membership', 'Person already has a membership in this group');
    groupMemberKeys.add(key);
  }

  const defaultWorkspaceCounts = new Map();
  for (const workspace of state.workspaces) {
    if (!groupIds.has(workspace.groupId) || !personIds.has(workspace.ownerPersonId)) {
      fail('orphan_workspace', 'Workspace references a missing group or owner');
    }
    if (workspace.isDefault) {
      defaultWorkspaceCounts.set(workspace.groupId, (defaultWorkspaceCounts.get(workspace.groupId) || 0) + 1);
      if (workspace.visibility !== 'group_members' || workspace.type !== 'general') {
        fail('invalid_default_workspace', 'The default workspace must be general and group-visible');
      }
    } else if (workspace.visibility === 'group_members') {
      fail('non_default_group_visibility', 'Only the default workspace may be visible to all group members');
    }
  }

  for (const group of state.groups) {
    if (!personIds.has(group.ownerPersonId)) fail('orphan_group_owner', 'Group owner does not exist');
    if (defaultWorkspaceCounts.get(group.groupId) !== 1) {
      fail('invalid_group_default_workspace', 'Each group must have exactly one default workspace');
    }
    const defaultWorkspace = findBy(state.workspaces, 'workspaceId', group.defaultWorkspaceId);
    if (!defaultWorkspace || defaultWorkspace.groupId !== group.groupId || !defaultWorkspace.isDefault) {
      fail('invalid_group_default_workspace', 'Group default workspace reference is invalid');
    }
    const ownerMembership = state.groupMemberships.find((item) =>
      item.groupId === group.groupId && item.personId === group.ownerPersonId &&
      item.role === 'group_owner' && item.status === 'active'
    );
    if (!ownerMembership) fail('missing_group_owner_membership', 'Group owner must have an active owner membership');
    const ownerWorkspaceMembership = state.workspaceMemberships.find((item) =>
      item.groupId === group.groupId && item.workspaceId === group.defaultWorkspaceId &&
      item.personId === group.ownerPersonId && item.role === 'workspace_manager' &&
      item.status === 'active'
    );
    if (!ownerWorkspaceMembership) {
      fail('missing_default_workspace_owner', 'Group owner must manage the default workspace');
    }
  }

  const workspaceMemberKeys = new Set();
  for (const membership of state.workspaceMemberships) {
    if (!groupIds.has(membership.groupId) || !workspaceIds.has(membership.workspaceId) ||
        !personIds.has(membership.personId)) {
      fail('orphan_workspace_membership', 'Workspace membership references a missing entity');
    }
    const workspace = findBy(state.workspaces, 'workspaceId', membership.workspaceId);
    const groupMembership = state.groupMemberships.find((item) =>
      item.groupId === membership.groupId && item.personId === membership.personId
    );
    if (workspace.groupId !== membership.groupId || !groupMembership) {
      fail('workspace_membership_scope_mismatch', 'Workspace membership is outside the person group membership');
    }
    const key = membership.workspaceId + ':' + membership.personId;
    if (workspaceMemberKeys.has(key)) fail('duplicate_workspace_person_membership', 'Person already has a membership in this workspace');
    workspaceMemberKeys.add(key);
  }

  const availabilityKeys = new Set();
  for (const availability of state.toolAvailability) {
    if (!groupIds.has(availability.groupId)) fail('orphan_tool_availability', 'Tool availability references a missing group');
    if (availability.scopeType === 'group') {
      if (availability.scopeId !== availability.groupId) {
        fail('tool_availability_scope_mismatch', 'Group availability scope must equal groupId');
      }
    } else if (availability.scopeType === 'workspace') {
      const workspace = findBy(state.workspaces, 'workspaceId', availability.scopeId);
      if (!workspace || workspace.groupId !== availability.groupId) {
        fail('tool_availability_scope_mismatch', 'Workspace availability must reference a workspace in the same group');
      }
    } else {
      fail('invalid_tool_availability_scope', 'Unsupported tool availability scope');
    }
    const key = availability.scopeType + ':' + availability.scopeId + ':' + availability.toolId;
    if (availabilityKeys.has(key)) fail('duplicate_tool_availability', 'Tool availability is duplicated for this scope');
    availabilityKeys.add(key);
  }

  const grantKeys = new Set();
  for (const grant of state.permissionGrants) {
    if (!groupIds.has(grant.groupId)) fail('orphan_permission_grant', 'Permission grant references a missing group');
    if (grant.scopeType === 'group') {
      if (grant.scopeId !== grant.groupId) fail('permission_scope_mismatch', 'Group grant scope must equal groupId');
      if (grant.subjectType === 'workspace_role') {
        fail('invalid_permission_subject', 'Workspace role cannot grant group-scoped actions');
      }
      if (grant.subjectType === 'group_role' && !GROUP_ROLES.includes(grant.subjectId)) {
        fail('invalid_permission_subject', 'Unsupported group role grant subject');
      }
    } else if (grant.scopeType === 'workspace') {
      const workspace = findBy(state.workspaces, 'workspaceId', grant.scopeId);
      if (!workspace || workspace.groupId !== grant.groupId) {
        fail('permission_scope_mismatch', 'Workspace grant must reference a workspace in the same group');
      }
      if (grant.subjectType === 'group_role') {
        fail('invalid_permission_subject', 'Group roles do not inherit into workspace scope');
      }
      if (grant.subjectType === 'workspace_role' && !WORKSPACE_ROLES.includes(grant.subjectId)) {
        fail('invalid_permission_subject', 'Unsupported workspace role grant subject');
      }
    } else {
      fail('invalid_permission_scope', 'Unsupported permission grant scope');
    }
    if (grant.subjectType === 'person' && !personIds.has(grant.subjectId)) {
      fail('orphan_permission_subject', 'Permission grant references a missing person');
    }
    if (!PERMISSION_ACTIONS.includes(grant.action)) fail('invalid_permission_action', 'Unsupported permission action');
    if (!['allow', 'deny'].includes(grant.effect)) fail('invalid_permission_effect', 'Unsupported permission effect');
    const key = [
      grant.groupId, grant.scopeType, grant.scopeId, grant.toolId, grant.action,
      grant.subjectType, grant.subjectId, grant.resourceId || '', grant.effect, grant.status
    ].join('|');
    if (grantKeys.has(key)) fail('duplicate_permission_grant', 'Duplicate permission grant');
    grantKeys.add(key);
  }

  return true;
}

export function registerPerson(state, input) {
  requireState(state);
  requireObject(input, 'person_input');
  const person = {
    personId: requireId(input.personId, 'person_id'),
    displayName: requireText(input.displayName, 'display_name', 120),
    status: requireEnum(input.status || 'active', PERSON_STATUSES, 'person_status'),
    createdAt: requireTimestamp(input.createdAt, 'created_at'),
    updatedAt: requireTimestamp(input.updatedAt || input.createdAt, 'updated_at')
  };
  if (findBy(state.persons, 'personId', person.personId)) fail('duplicate_person', 'Person already exists');
  return addToState(state, 'persons', person);
}

export function registerAccount(state, input) {
  requireState(state);
  requireObject(input, 'account_input');
  const accountType = requireEnum(input.accountType, ACCOUNT_TYPES, 'account_type');
  const provider = requireEnum(input.provider, PROVIDERS, 'provider');
  if (provider !== accountType) fail('account_provider_mismatch', 'Account type and provider must match');
  const accountId = requireId(input.accountId, 'account_id');
  const providerIdentityId = requireId(input.providerIdentityId, 'provider_identity_id');
  const providerSubject = requireText(input.providerSubject, 'provider_subject', 200);
  const createdAt = requireTimestamp(input.createdAt, 'created_at');
  if (findBy(state.accounts, 'accountId', accountId)) fail('duplicate_account', 'Account already exists');
  if (findBy(state.providerIdentities, 'providerIdentityId', providerIdentityId)) {
    fail('duplicate_provider_identity_id', 'Provider identity id already exists');
  }
  if (state.providerIdentities.some((item) =>
    item.provider === provider && item.providerSubject === providerSubject
  )) fail('duplicate_provider_subject', 'Provider subject is already assigned');

  const account = {
    accountId,
    accountType,
    status: requireEnum(input.status || 'active', ACCOUNT_STATUSES, 'account_status'),
    createdAt
  };
  const identity = {
    providerIdentityId,
    provider,
    providerSubject,
    accountId,
    createdAt
  };
  return replaceState(state, {
    accounts: [...state.accounts, account],
    providerIdentities: [...state.providerIdentities, identity]
  });
}

export function linkAccountToPerson(state, input) {
  requireState(state);
  requireObject(input, 'person_account_link_input');
  const personId = requireId(input.personId, 'person_id');
  const accountId = requireId(input.accountId, 'account_id');
  requirePerson(state, personId, true);
  const account = findBy(state.accounts, 'accountId', accountId);
  if (!account) fail('account_not_found', 'Account does not exist');
  if (account.status !== 'active') fail('account_not_active', 'Only an active account can be linked');
  const verification = requireObject(input.verification, 'verification');
  const method = requireEnum(verification.method, LINK_METHODS, 'verification_method');
  const verifiedBy = requireId(verification.verifiedBy, 'verified_by');
  requirePerson(state, verifiedBy, true);
  const verifiedAt = requireTimestamp(verification.verifiedAt, 'verified_at');
  let verificationRecord = { method, verifiedBy, verifiedAt };
  if (method === 'registration_approval') {
    const applicationId = requireId(verification.applicationId, 'registration_application_id');
    const groupId = requireId(verification.groupId, 'registration_group_id');
    const application = state.registrationApplications.find((item) => item.applicationId === applicationId);
    const pendingApproval = application &&
      application.status === 'pending' &&
      (application.provider === 'internal' || application.emailVerified === true) &&
      application.groupId === groupId &&
      canManageGroupRegistration(state, groupId, verifiedBy) &&
      state.groupMemberships.some((membership) =>
        membership.groupId === groupId &&
        membership.personId === personId &&
        membership.status === 'active'
      );
    const completedApproval = application &&
      application.status === 'approved' &&
      application.personId === personId &&
      application.groupId === groupId &&
      application.reviewedBy === verifiedBy;
    if (!pendingApproval && !completedApproval) {
      fail('registration_approval_link_mismatch', 'Account link must belong to a verified registration application reviewed by an authorized group manager');
    }
    verificationRecord = { ...verificationRecord, applicationId, groupId };
  }
  if (method === 'admin_attestation' && !state.platformRoleAssignments.some((item) =>
    item.personId === verifiedBy && item.role === 'platform_owner' && item.status === 'active'
  )) {
    fail('platform_attestation_not_authorized', 'Administrative identity attestation requires an active platform owner');
  }
  if (method === 'platform_bootstrap' && (
    verifiedBy !== personId ||
    !state.platformRoleAssignments.some((item) =>
      item.personId === personId && item.role === 'platform_owner' && item.status === 'active'
    )
  )) {
    fail('platform_bootstrap_not_authorized', 'Platform bootstrap may only link the first owner identity to its newly created person');
  }
  if (state.personAccountLinks.some((item) => item.accountId === accountId && item.status === 'active')) {
    fail('account_already_linked', 'Account already has an active person link');
  }
  const linkId = requireId(input.linkId, 'link_id');
  if (findBy(state.personAccountLinks, 'linkId', linkId)) {
    fail('duplicate_person_account_link', 'Link id already exists');
  }
  const link = {
    linkId,
    personId,
    accountId,
    verification: verificationRecord,
    status: 'active'
  };
  return addToState(state, 'personAccountLinks', link);
}

export function canManageGroupRegistration(state, groupId, personId) {
  requireState(state);
  const group = requireGroup(state, requireId(groupId, 'group_id'), true);
  const person = requirePerson(state, requireId(personId, 'person_id'), true);
  if (state.platformRoleAssignments.some((item) =>
    item.personId === person.personId && item.role === 'platform_owner' && item.status === 'active'
  )) return true;
  const membership = state.groupMemberships.find((item) =>
    item.groupId === group.groupId && item.personId === person.personId && item.status === 'active'
  );
  if (!membership || !['group_manager', 'group_admin'].includes(membership.role)) return false;
  return state.permissionGrants.some((grant) =>
    grant.groupId === group.groupId &&
    grant.scopeType === 'group' &&
    grant.scopeId === group.groupId &&
    grant.toolId === 'platform_registration' &&
    grant.action === 'members.manage' &&
    grant.subjectType === 'person' &&
    grant.subjectId === person.personId &&
    grant.effect === 'allow' &&
    grant.resourceId == null &&
    grant.status === 'active'
  );
}

export function createRegistrationInvitation(state, input) {
  requireState(state);
  requireObject(input, 'registration_invitation_input');
  const groupId = requireId(input.groupId, 'group_id');
  const createdBy = requireId(input.createdBy, 'created_by');
  requireGroup(state, groupId, true);
  requirePerson(state, createdBy, true);
  if (!canManageGroupRegistration(state, groupId, createdBy)) {
    fail('group_registration_manager_permission_required', 'لا تملك صلاحية إدارة دعوات التسجيل لهذه المجموعة.');
  }
  const invitationId = requireId(input.invitationId, 'invitation_id');
  if (findBy(state.registrationInvitations, 'invitationId', invitationId)) {
    fail('duplicate_registration_invitation', 'Registration invitation id already exists');
  }
  const tokenHash = requireText(input.tokenHash, 'registration_invitation_hash', 64);
  if (!/^[a-f0-9]{64}$/.test(tokenHash) ||
      state.registrationInvitations.some((item) => item.tokenHash === tokenHash)) {
    fail('invalid_registration_invitation_hash', 'Registration invitation hash is invalid or duplicated');
  }
  const createdAt = requireTimestamp(input.createdAt, 'registration_invitation_created_at');
  const expiresAt = requireTimestamp(input.expiresAt, 'registration_invitation_expires_at');
  const lifetime = Date.parse(expiresAt) - Date.parse(createdAt);
  if (lifetime <= 0 || lifetime > 14 * 24 * 60 * 60 * 1000) {
    fail('invalid_registration_invitation_expiry', 'Registration invitation must expire within fourteen days');
  }
  return addToState(state, 'registrationInvitations', {
    invitationId, groupId, createdBy, tokenHash, createdAt, expiresAt,
    role: 'group_member', status: 'pending'
  });
}

export function submitRegistrationApplication(state, input) {
  requireState(state);
  requireObject(input, 'registration_application_input');
  const tokenHash = requireText(input.tokenHash, 'registration_invitation_hash', 64);
  const invitation = state.registrationInvitations.find((item) => item.tokenHash === tokenHash);
  if (!invitation) fail('registration_invitation_not_found', 'Registration invitation is invalid');
  if (invitation.status !== 'pending') fail('registration_invitation_used', 'Registration invitation was already used or revoked');
  const createdAt = requireTimestamp(input.createdAt, 'registration_application_created_at');
  if (Date.parse(invitation.expiresAt) <= Date.parse(createdAt)) {
    fail('registration_invitation_expired', 'Registration invitation has expired');
  }
  const provider = requireEnum(input.provider, ['firebase', 'internal'], 'registration_provider');
  const providerSubject = requireText(input.providerSubject, 'registration_provider_subject', 128);
  if (provider === 'internal' && !/^[\p{L}\p{N}][\p{L}\p{N}._-]{2,31}$/u.test(providerSubject)) {
    fail('invalid_registration_local_username', 'Local registration username is invalid');
  }
  if (state.providerIdentities.some((item) => item.provider === provider && item.providerSubject === providerSubject) ||
      state.registrationApplications.some((item) => item.provider === provider && item.providerSubject === providerSubject)) {
    fail('registration_account_already_used', 'This login account is already linked or has a registration request');
  }
  const applicationId = requireId(input.applicationId, 'application_id');
  if (findBy(state.registrationApplications, 'applicationId', applicationId)) {
    fail('duplicate_registration_application', 'Registration application already exists');
  }
  const email = provider === 'firebase'
    ? requireText(input.email, 'registration_email', 180).toLowerCase()
    : String(input.email || '').trim();
  if (provider === 'firebase' && !email.includes('@')) fail('invalid_registration_email', 'Registration email is invalid');
  if (provider === 'internal' && email) fail('invalid_registration_email', 'Local registration must not include an email');
  const emailVerified = provider === 'firebase' && input.emailVerified === true;
  const application = {
    applicationId,
    invitationId: invitation.invitationId,
    groupId: invitation.groupId,
    provider,
    providerSubject,
    email,
    displayName: requireText(input.displayName, 'display_name', 120),
    jobTitle: requireText(input.jobTitle, 'job_title', 120),
    department: String(input.department || '').trim().slice(0, 120),
    employeeNumber: String(input.employeeNumber || '').trim().slice(0, 40),
    emailVerified,
    status: provider === 'internal' || emailVerified ? 'pending' : 'pending_verification',
    createdAt,
    updatedAt: createdAt
  };
  return replaceState(state, {
    registrationInvitations: state.registrationInvitations.map((item) =>
      item.invitationId === invitation.invitationId
        ? { ...item, status: 'used', applicationId }
        : item
    ),
    registrationApplications: [...state.registrationApplications, application]
  });
}

export function verifyRegistrationApplication(state, input) {
  requireState(state);
  requireObject(input, 'registration_application_verification_input');
  const provider = requireEnum(input.provider, ['firebase'], 'registration_provider');
  const providerSubject = requireText(input.providerSubject, 'registration_provider_subject', 128);
  const application = state.registrationApplications.find((item) =>
    item.provider === provider && item.providerSubject === providerSubject
  );
  if (!application || application.status !== 'pending_verification') {
    return state;
  }
  const now = requireTimestamp(input.verifiedAt, 'registration_email_verified_at');
  return replaceState(state, {
    registrationApplications: state.registrationApplications.map((item) =>
      item.applicationId === application.applicationId
        ? { ...item, emailVerified: true, status: 'pending', updatedAt: now }
        : item
    )
  });
}

export function decideRegistrationApplication(state, input) {
  requireState(state);
  requireObject(input, 'registration_application_decision_input');
  const applicationId = requireId(input.applicationId, 'application_id');
  const reviewerId = requireId(input.reviewedBy, 'reviewed_by');
  requirePerson(state, reviewerId, true);
  const application = findBy(state.registrationApplications, 'applicationId', applicationId);
  if (!application || !['pending', 'pending_verification'].includes(application.status)) {
    fail('registration_application_not_pending', 'Registration application is not pending review');
  }
  if (!canManageGroupRegistration(state, application.groupId, reviewerId)) {
    fail('group_registration_manager_permission_required', 'لا تملك صلاحية مراجعة طلبات هذه المجموعة.');
  }
  const decision = requireEnum(input.decision, ['approved', 'rejected'], 'registration_decision');
  if (decision === 'approved' && application.provider === 'firebase' && !application.emailVerified) {
    fail('registration_email_not_verified', 'Applicant must verify the email address before approval');
  }
  const reviewedAt = requireTimestamp(input.reviewedAt, 'registration_reviewed_at');
  const rejectionReason = decision === 'rejected'
    ? requireText(input.rejectionReason, 'registration_rejection_reason', 500)
    : '';
  return replaceState(state, {
    registrationApplications: state.registrationApplications.map((item) =>
      item.applicationId === applicationId
        ? { ...item, status: decision, personId: decision === 'approved' ? requireId(input.personId, 'person_id') : null,
            reviewedBy: reviewerId, reviewedAt, rejectionReason, updatedAt: reviewedAt }
        : item
    )
  });
}

export function createPersonAccountLinkChallenge(state, input) {
  requireState(state);
  requireObject(input, 'person_account_link_challenge_input');
  const personId = requireId(input.personId, 'person_id');
  const createdBy = requireId(input.createdBy, 'created_by');
  requirePerson(state, personId, true);
  requirePerson(state, createdBy, true);
  if (!state.platformRoleAssignments.some((item) =>
    item.personId === createdBy && item.role === 'platform_owner' && item.status === 'active'
  )) {
    fail('platform_attestation_not_authorized', 'Only the active platform owner can create an account link challenge');
  }
  if (state.personAccountLinks.some((item) => item.personId === personId && item.status === 'active')) {
    fail('person_already_linked', 'This person already has an active account link');
  }
  const challengeId = requireId(input.challengeId, 'challenge_id');
  if (findBy(state.personAccountLinkChallenges, 'challengeId', challengeId)) {
    fail('duplicate_person_account_link_challenge', 'Challenge id already exists');
  }
  const tokenHash = requireText(input.tokenHash, 'challenge_token_hash', 64);
  if (!/^[a-f0-9]{64}$/.test(tokenHash) ||
      state.personAccountLinkChallenges.some((item) => item.tokenHash === tokenHash)) {
    fail('invalid_person_account_link_challenge_hash', 'Challenge token hash is invalid or already used');
  }
  const createdAt = requireTimestamp(input.createdAt, 'challenge_created_at');
  const expiresAt = requireTimestamp(input.expiresAt, 'challenge_expires_at');
  if (Date.parse(expiresAt) <= Date.parse(createdAt) ||
      Date.parse(expiresAt) - Date.parse(createdAt) > 30 * 60 * 1000) {
    fail('invalid_person_account_link_challenge_expiry', 'Challenge expiry must be within thirty minutes');
  }
  const retainedChallenges = state.personAccountLinkChallenges.map((item) =>
    item.personId === personId && item.status === 'pending'
      ? { ...item, status: 'revoked', revokedAt: createdAt }
      : item
  );
  return replaceState(state, {
    personAccountLinkChallenges: [...retainedChallenges, {
      challengeId,
      personId,
      tokenHash,
      createdBy,
      createdAt,
      expiresAt,
      status: 'pending'
    }]
  });
}

export function consumePersonAccountLinkChallenge(state, challengeId, accountId, claimedAt) {
  requireState(state);
  const id = requireId(challengeId, 'challenge_id');
  const account = findBy(state.accounts, 'accountId', requireId(accountId, 'account_id'));
  if (!account || account.status !== 'active') {
    fail('account_not_active', 'Only an active account can complete an account link');
  }
  const timestamp = requireTimestamp(claimedAt, 'challenge_claimed_at');
  const challenge = findBy(state.personAccountLinkChallenges, 'challengeId', id);
  if (!challenge) fail('account_link_challenge_not_found', 'The account link request does not exist');
  if (challenge.status !== 'pending') {
    fail('account_link_challenge_used', 'The account link request has already been used or revoked');
  }
  if (Date.parse(challenge.expiresAt) <= Date.parse(timestamp)) {
    fail('account_link_challenge_expired', 'The account link request has expired');
  }
  return replaceState(state, {
    personAccountLinkChallenges: state.personAccountLinkChallenges.map((item) => {
      if (item.personId !== challenge.personId || item.status !== 'pending') return item;
      if (item.challengeId === id) {
        return { ...item, status: 'claimed', claimedAccountId: accountId, claimedAt: timestamp };
      }
      return { ...item, status: 'revoked', revokedAt: timestamp };
    })
  });
}

export function revokeAccountLink(state, linkId, revokedAt) {
  requireState(state);
  const id = requireId(linkId, 'link_id');
  const timestamp = requireTimestamp(revokedAt, 'revoked_at');
  const link = findBy(state.personAccountLinks, 'linkId', id);
  if (!link) fail('person_account_link_not_found', 'Person-account link does not exist');
  if (link.status === 'revoked') return state;
  return replaceState(state, {
    personAccountLinks: state.personAccountLinks.map((item) =>
      item.linkId === id ? { ...item, status: 'revoked', revokedAt: timestamp } : item
    )
  });
}

export function setPlatformStatus(state, status) {
  requireState(state);
  requireEnum(status, ['active', 'suspended'], 'platform_status');
  return replaceState(state, { platform: { ...state.platform, status } });
}

export function setPersonStatus(state, personId, status, updatedAt) {
  requireState(state);
  const id = requireId(personId, 'person_id');
  requireEnum(status, PERSON_STATUSES, 'person_status');
  const timestamp = requireTimestamp(updatedAt, 'updated_at');
  if (!findBy(state.persons, 'personId', id)) fail('person_not_found', 'Person does not exist');
  return replaceState(state, {
    persons: state.persons.map((item) =>
      item.personId === id ? { ...item, status, updatedAt: timestamp } : item
    )
  });
}

export function setGroupStatus(state, groupId, status, updatedAt) {
  requireState(state);
  const id = requireId(groupId, 'group_id');
  requireEnum(status, GROUP_STATUSES, 'group_status');
  const timestamp = requireTimestamp(updatedAt, 'updated_at');
  if (!findBy(state.groups, 'groupId', id)) fail('group_not_found', 'Group does not exist');
  return replaceState(state, {
    groups: state.groups.map((item) =>
      item.groupId === id ? { ...item, status, updatedAt: timestamp } : item
    )
  });
}

export function setWorkspaceStatus(state, workspaceId, status, updatedAt) {
  requireState(state);
  const id = requireId(workspaceId, 'workspace_id');
  requireEnum(status, ['active', 'suspended', 'archived'], 'workspace_status');
  const timestamp = requireTimestamp(updatedAt, 'updated_at');
  if (!findBy(state.workspaces, 'workspaceId', id)) {
    fail('workspace_not_found', 'Workspace does not exist');
  }
  return replaceState(state, {
    workspaces: state.workspaces.map((item) =>
      item.workspaceId === id ? { ...item, status, updatedAt: timestamp } : item
    )
  });
}

export function assignPlatformRole(state, input) {
  requireState(state);
  requireObject(input, 'platform_role_input');
  const personId = requireId(input.personId, 'person_id');
  requirePerson(state, personId, true);
  const role = requireEnum(input.role, PLATFORM_ROLES, 'platform_role');
  if (state.platformRoleAssignments.some((item) =>
    item.personId === personId && item.role === role && item.status === 'active'
  )) fail('duplicate_platform_role', 'Person already has this active platform role');
  const assignment = {
    assignmentId: requireId(input.assignmentId, 'assignment_id'),
    personId,
    role,
    status: 'active',
    createdAt: requireTimestamp(input.createdAt, 'created_at')
  };
  return addToState(state, 'platformRoleAssignments', assignment);
}

export function addEmploymentRecord(state, input) {
  requireState(state);
  requireObject(input, 'employment_input');
  const personId = requireId(input.personId, 'person_id');
  const groupId = requireId(input.groupId, 'group_id');
  requirePerson(state, personId, false);
  requireGroup(state, groupId, false);
  const employeeNumber = input.employeeNumber == null
    ? null
    : requireText(input.employeeNumber, 'employee_number', 80);
  const record = {
    employmentId: requireId(input.employmentId, 'employment_id'),
    personId,
    groupId,
    entityId: input.entityId == null ? null : requireId(input.entityId, 'entity_id'),
    branchId: input.branchId == null ? null : requireId(input.branchId, 'branch_id'),
    employeeNumber,
    jobTitle: input.jobTitle == null ? '' : requireText(input.jobTitle, 'job_title', 120),
    department: input.department == null ? '' : requireText(input.department, 'department', 120),
    status: requireEnum(input.status || 'active', EMPLOYMENT_STATUSES, 'employment_status'),
    startAt: requireTimestamp(input.startAt, 'start_at'),
    endAt: input.endAt == null ? null : requireTimestamp(input.endAt, 'end_at')
  };
  if (findBy(state.employmentRecords, 'employmentId', record.employmentId)) {
    fail('duplicate_employment_record', 'Employment record already exists');
  }
  return addToState(state, 'employmentRecords', record);
}

export function createGroup(state, input) {
  requireState(state);
  requireObject(input, 'group_input');
  const groupId = requireId(input.groupId, 'group_id');
  if (findBy(state.groups, 'groupId', groupId)) fail('duplicate_group', 'Group already exists');
  const actorPersonId = requireId(input.actorPersonId, 'actor_person_id');
  requirePerson(state, actorPersonId, true);
  if (!state.platformRoleAssignments.some((item) =>
    item.personId === actorPersonId && item.role === 'platform_owner' && item.status === 'active'
  )) {
    fail('platform_owner_required', 'Only an active platform owner may create a group');
  }
  const ownerPersonId = requireId(input.ownerPersonId, 'owner_person_id');
  requirePerson(state, ownerPersonId, true);
  const createdAt = requireTimestamp(input.createdAt, 'created_at');
  const defaultWorkspaceId = requireId(input.defaultWorkspaceId, 'default_workspace_id');
  const group = {
    groupId,
    name: requireText(input.name, 'group_name', 120),
    ownerPersonId,
    defaultWorkspaceId,
    status: 'active',
    sharingBetweenGroupsEnabled: false,
    createdAt,
    updatedAt: requireTimestamp(input.updatedAt || createdAt, 'updated_at')
  };
  const groupMembership = {
    membershipId: requireId(input.ownerMembershipId, 'owner_membership_id'),
    groupId,
    personId: ownerPersonId,
    role: 'group_owner',
    status: 'active',
    joinedAt: createdAt
  };
  const workspace = {
    workspaceId: defaultWorkspaceId,
    groupId,
    name: requireText(input.defaultWorkspaceName || 'المساحة العامة', 'default_workspace_name', 120),
    type: 'general',
    isDefault: true,
    visibility: 'group_members',
    ownerPersonId,
    status: 'active',
    createdAt,
    updatedAt: createdAt
  };
  const workspaceMembership = {
    membershipId: requireId(input.ownerWorkspaceMembershipId, 'owner_workspace_membership_id'),
    groupId,
    workspaceId: defaultWorkspaceId,
    personId: ownerPersonId,
    role: 'workspace_manager',
    status: 'active',
    joinedAt: createdAt
  };
  return replaceState(state, {
    groups: [...state.groups, group],
    groupMemberships: [...state.groupMemberships, groupMembership],
    workspaces: [...state.workspaces, workspace],
    workspaceMemberships: [...state.workspaceMemberships, workspaceMembership]
  });
}

export function addGroupMember(state, input) {
  requireState(state);
  requireObject(input, 'group_membership_input');
  const groupId = requireId(input.groupId, 'group_id');
  const personId = requireId(input.personId, 'person_id');
  requireGroup(state, groupId, true);
  requirePerson(state, personId, true);
  if (state.groupMemberships.some((item) => item.groupId === groupId && item.personId === personId)) {
    fail('duplicate_group_person_membership', 'Person already has a membership in this group');
  }
  const role = requireEnum(
    input.role || 'group_member',
    GROUP_ROLES.filter((item) => item !== 'group_owner'),
    'group_role'
  );
  const membership = {
    membershipId: requireId(input.membershipId, 'membership_id'),
    groupId,
    personId,
    role,
    status: requireEnum(input.status || 'active', MEMBERSHIP_STATUSES, 'membership_status'),
    joinedAt: requireTimestamp(input.joinedAt, 'joined_at')
  };
  return addToState(state, 'groupMemberships', membership);
}

export function setGroupMembershipStatus(state, membershipId, status) {
  requireState(state);
  const id = requireId(membershipId, 'membership_id');
  requireEnum(status, MEMBERSHIP_STATUSES, 'membership_status');
  const membership = findBy(state.groupMemberships, 'membershipId', id);
  if (!membership) fail('group_membership_not_found', 'Group membership does not exist');
  if (membership.role === 'group_owner' && status !== 'active') {
    fail('owner_transfer_required', 'Transfer group ownership before suspending its owner membership');
  }
  return replaceState(state, {
    groupMemberships: state.groupMemberships.map((item) =>
      item.membershipId === id ? { ...item, status } : item
    )
  });
}

export function createWorkspace(state, input) {
  requireState(state);
  requireObject(input, 'workspace_input');
  const groupId = requireId(input.groupId, 'group_id');
  const ownerPersonId = requireId(input.ownerPersonId, 'owner_person_id');
  requireGroup(state, groupId, true);
  requirePerson(state, ownerPersonId, true);
  requireGroupMembership(state, groupId, ownerPersonId, true);
  const createdAt = requireTimestamp(input.createdAt, 'created_at');
  const workspaceId = requireId(input.workspaceId, 'workspace_id');
  if (findBy(state.workspaces, 'workspaceId', workspaceId)) fail('duplicate_workspace', 'Workspace already exists');
  const workspace = {
    workspaceId,
    groupId,
    name: requireText(input.name, 'workspace_name', 120),
    type: requireEnum(input.type, WORKSPACE_TYPES, 'workspace_type'),
    isDefault: false,
    visibility: requireEnum(
      input.visibility || 'members_only',
      WORKSPACE_VISIBILITY.filter((item) => item !== 'group_members'),
      'workspace_visibility'
    ),
    ownerPersonId,
    status: 'active',
    createdAt,
    updatedAt: requireTimestamp(input.updatedAt || createdAt, 'updated_at')
  };
  const ownerMembership = {
    membershipId: requireId(input.ownerMembershipId, 'owner_membership_id'),
    groupId,
    workspaceId,
    personId: ownerPersonId,
    role: 'workspace_manager',
    status: 'active',
    joinedAt: createdAt
  };
  return replaceState(state, {
    workspaces: [...state.workspaces, workspace],
    workspaceMemberships: [...state.workspaceMemberships, ownerMembership]
  });
}

export function addWorkspaceMember(state, input) {
  requireState(state);
  requireObject(input, 'workspace_membership_input');
  const groupId = requireId(input.groupId, 'group_id');
  const workspaceId = requireId(input.workspaceId, 'workspace_id');
  const personId = requireId(input.personId, 'person_id');
  requireGroup(state, groupId, true);
  requireWorkspace(state, workspaceId, groupId, true);
  requirePerson(state, personId, true);
  requireGroupMembership(state, groupId, personId, true);
  if (state.workspaceMemberships.some((item) =>
    item.workspaceId === workspaceId && item.personId === personId
  )) fail('duplicate_workspace_person_membership', 'Person already has a membership in this workspace');
  const membership = {
    membershipId: requireId(input.membershipId, 'membership_id'),
    groupId,
    workspaceId,
    personId,
    role: requireEnum(input.role || 'workspace_member', WORKSPACE_ROLES, 'workspace_role'),
    status: requireEnum(input.status || 'active', MEMBERSHIP_STATUSES, 'workspace_membership_status'),
    joinedAt: requireTimestamp(input.joinedAt, 'joined_at')
  };
  return addToState(state, 'workspaceMemberships', membership);
}

export function setWorkspaceMembershipStatus(state, membershipId, status) {
  requireState(state);
  const id = requireId(membershipId, 'membership_id');
  requireEnum(status, MEMBERSHIP_STATUSES, 'workspace_membership_status');
  const membership = findBy(state.workspaceMemberships, 'membershipId', id);
  if (!membership) fail('workspace_membership_not_found', 'Workspace membership does not exist');
  const workspace = findBy(state.workspaces, 'workspaceId', membership.workspaceId);
  if (workspace.ownerPersonId === membership.personId && status !== 'active') {
    fail('workspace_owner_transfer_required', 'Transfer workspace ownership before suspending its owner membership');
  }
  return replaceState(state, {
    workspaceMemberships: state.workspaceMemberships.map((item) =>
      item.membershipId === id ? { ...item, status } : item
    )
  });
}

export function setAccountStatus(state, accountId, status) {
  requireState(state);
  const id = requireId(accountId, 'account_id');
  requireEnum(status, ACCOUNT_STATUSES, 'account_status');
  if (!findBy(state.accounts, 'accountId', id)) fail('account_not_found', 'Account does not exist');
  return replaceState(state, {
    accounts: state.accounts.map((item) => item.accountId === id ? { ...item, status } : item)
  });
}

export function setToolAvailability(state, input) {
  requireState(state);
  requireObject(input, 'tool_availability_input');
  const groupId = requireId(input.groupId, 'group_id');
  requireGroup(state, groupId, true);
  const scopeType = requireEnum(input.scopeType, ['group', 'workspace'], 'scope_type');
  const scopeId = requireId(input.scopeId, 'scope_id');
  if (scopeType === 'group' && scopeId !== groupId) {
    fail('tool_availability_scope_mismatch', 'Group scope id must equal group id');
  }
  if (scopeType === 'workspace') requireWorkspace(state, scopeId, groupId, true);
  const toolId = requireText(input.toolId, 'tool_id', 120);
  if (typeof input.enabled !== 'boolean') fail('invalid_enabled', 'enabled must be boolean');
  const updatedAt = requireTimestamp(input.updatedAt, 'updated_at');
  const existing = state.toolAvailability.find((item) =>
    item.scopeType === scopeType && item.scopeId === scopeId && item.toolId === toolId
  );
  const availability = {
    availabilityId: existing ? existing.availabilityId : requireId(input.availabilityId, 'availability_id'),
    groupId,
    scopeType,
    scopeId,
    toolId,
    enabled: input.enabled,
    status: 'active',
    updatedAt
  };
  if (existing) {
    return replaceState(state, {
      toolAvailability: state.toolAvailability.map((item) =>
        item.availabilityId === existing.availabilityId ? availability : item
      )
    });
  }
  return addToState(state, 'toolAvailability', availability);
}

export function grantPermission(state, input) {
  requireState(state);
  requireObject(input, 'permission_grant_input');
  const groupId = requireId(input.groupId, 'group_id');
  requireGroup(state, groupId, true);
  const scopeType = requireEnum(input.scopeType, ['group', 'workspace'], 'scope_type');
  const scopeId = requireId(input.scopeId, 'scope_id');
  if (scopeType === 'group' && scopeId !== groupId) {
    fail('permission_scope_mismatch', 'Group grant scope id must equal groupId');
  }
  if (scopeType === 'workspace') requireWorkspace(state, scopeId, groupId, true);
  const subjectType = requireEnum(input.subjectType, ['person', 'group_role', 'workspace_role'], 'subject_type');
  const subjectId = requireText(input.subjectId, 'subject_id', 128);
  if (subjectType === 'person') requirePerson(state, requireId(subjectId, 'subject_person_id'), false);
  if (subjectType === 'group_role' && (scopeType !== 'group' || !GROUP_ROLES.includes(subjectId))) {
    fail('invalid_permission_subject', 'Group role grants must be limited to group scope');
  }
  if (subjectType === 'workspace_role' && (scopeType !== 'workspace' || !WORKSPACE_ROLES.includes(subjectId))) {
    fail('invalid_permission_subject', 'Workspace role grants must be limited to workspace scope');
  }
  const grant = {
    grantId: requireId(input.grantId, 'grant_id'),
    groupId,
    scopeType,
    scopeId,
    toolId: requireText(input.toolId, 'tool_id', 120),
    action: requireEnum(input.action, PERMISSION_ACTIONS, 'permission_action'),
    subjectType,
    subjectId,
    effect: requireEnum(input.effect, ['allow', 'deny'], 'permission_effect'),
    resourceId: input.resourceId == null ? null : requireId(input.resourceId, 'resource_id'),
    createdBy: input.createdBy == null ? null : requireId(input.createdBy, 'created_by'),
    status: 'active',
    createdAt: requireTimestamp(input.createdAt, 'created_at')
  };
  return addToState(state, 'permissionGrants', grant);
}

export function revokePermissionGrant(state, grantId, revokedAt, revokedBy = null) {
  requireState(state);
  const id = requireId(grantId, 'grant_id');
  const timestamp = requireTimestamp(revokedAt, 'revoked_at');
  const actorId = revokedBy == null ? null : requireId(revokedBy, 'revoked_by');
  if (actorId) requirePerson(state, actorId, true);
  const grant = findBy(state.permissionGrants, 'grantId', id);
  if (!grant) fail('permission_grant_not_found', 'Permission grant does not exist');
  if (grant.status === 'revoked') return state;
  return replaceState(state, {
    permissionGrants: state.permissionGrants.map((item) =>
      item.grantId === id ? { ...item, status: 'revoked', revokedAt: timestamp, revokedBy: actorId } : item
    )
  });
}

function isGrantSubjectMatch(grant, personId, groupMembership, workspaceMembership, scopeType) {
  if (grant.subjectType === 'person') return grant.subjectId === personId;
  if (grant.subjectType === 'group_role') {
    return scopeType === 'group' && groupMembership && grant.subjectId === groupMembership.role;
  }
  if (grant.subjectType === 'workspace_role') {
    return scopeType === 'workspace' && workspaceMembership &&
      workspaceMembership.status === 'active' && grant.subjectId === workspaceMembership.role;
  }
  return false;
}

function makeDecision(request, allowed, reasonCode, scopeType, scopeId) {
  return {
    allowed,
    reasonCode,
    policyId: AUTHORIZATION_POLICY_ID,
    scopeType,
    scopeId,
    decisionId: request.decisionId == null ? null : String(request.decisionId),
    evaluatedAt: request.evaluatedAt
  };
}

export function evaluateAuthorization(state, request) {
  requireState(state);
  requireObject(request, 'authorization_request');
  requireObject(request.session, 'session');
  const evaluatedAt = requireTimestamp(request.evaluatedAt, 'evaluated_at');
  const groupId = requireId(request.groupId, 'group_id');
  const toolId = requireText(request.toolId, 'tool_id', 120);
  const action = requireEnum(request.action, PERMISSION_ACTIONS, 'permission_action');
  const workspaceId = request.workspaceId == null ? null : requireId(request.workspaceId, 'workspace_id');
  const scopeType = workspaceId ? 'workspace' : 'group';
  const scopeId = workspaceId || groupId;
  const normalizedRequest = { ...request, evaluatedAt };
  const deny = (reason) => makeDecision(normalizedRequest, false, reason, scopeType, scopeId);

  if (state.platform.status !== 'active') return deny('platform_not_active');
  if (request.session.authenticated !== true) return deny('session_required');
  const personId = requireId(request.session.personId, 'session_person_id');
  const accountId = requireId(request.session.accountId, 'session_account_id');
  const person = findBy(state.persons, 'personId', personId);
  if (!person || person.status !== 'active') return deny('person_not_active');
  const account = findBy(state.accounts, 'accountId', accountId);
  if (!account || account.status !== 'active') return deny('account_not_active');
  const identityLink = state.personAccountLinks.find((item) =>
    item.personId === personId && item.accountId === accountId &&
    item.status === 'active' && item.verification &&
    item.verification.verifiedAt && item.verification.verifiedBy
  );
  if (!identityLink) return deny('identity_link_unverified');

  const group = findBy(state.groups, 'groupId', groupId);
  if (!group || group.status !== 'active') return deny('group_not_active');
  const groupMembership = state.groupMemberships.find((item) =>
    item.groupId === groupId && item.personId === personId
  );
  if (!groupMembership || groupMembership.status !== 'active') return deny('group_membership_required');

  let workspace = null;
  let workspaceMembership = null;
  if (workspaceId) {
    workspace = findBy(state.workspaces, 'workspaceId', workspaceId);
    if (!workspace || workspace.groupId !== groupId) return deny('workspace_not_in_group');
    if (workspace.status !== 'active') return deny('workspace_not_active');
    workspaceMembership = state.workspaceMemberships.find((item) =>
      item.workspaceId === workspaceId && item.groupId === groupId && item.personId === personId
    ) || null;
    if (workspaceMembership && workspaceMembership.status !== 'active') {
      return deny('workspace_membership_not_active');
    }
    const isDefaultGroupWorkspace = workspace.isDefault === true &&
      workspace.type === 'general' && workspace.visibility === 'group_members';
    if (!isDefaultGroupWorkspace && !workspaceMembership) {
      return deny('workspace_membership_required');
    }
  }

  let resourceId = null;
  if (request.resource) {
    requireObject(request.resource, 'resource');
    resourceId = requireId(request.resource.resourceId, 'resource_id');
    if (request.resource.groupId !== groupId) return deny('resource_scope_mismatch');
    const resourceWorkspaceId = request.resource.workspaceId == null ? null : request.resource.workspaceId;
    if (workspaceId) {
      if (resourceWorkspaceId !== workspaceId) return deny('resource_scope_mismatch');
    } else if (resourceWorkspaceId !== null) {
      return deny('resource_scope_mismatch');
    }
  }

  const groupAvailability = state.toolAvailability.find((item) =>
    item.groupId === groupId && item.scopeType === 'group' &&
    item.scopeId === groupId && item.toolId === toolId &&
    item.status === 'active' && item.enabled === true
  );
  if (!groupAvailability) return deny('tool_not_enabled_for_group');

  if (workspaceId) {
    const workspaceAvailability = state.toolAvailability.find((item) =>
      item.groupId === groupId && item.scopeType === 'workspace' &&
      item.scopeId === workspaceId && item.toolId === toolId &&
      item.status === 'active' && item.enabled === true
    );
    if (!workspaceAvailability) return deny('tool_not_enabled_for_workspace');
  }

  const matchingGrants = (permissionAction) => state.permissionGrants.filter((grant) =>
    grant.status === 'active' &&
    grant.groupId === groupId &&
    grant.scopeType === scopeType &&
    grant.scopeId === scopeId &&
    grant.toolId === toolId &&
    grant.action === permissionAction &&
    (grant.resourceId == null || grant.resourceId === resourceId) &&
    isGrantSubjectMatch(grant, personId, groupMembership, workspaceMembership, scopeType)
  );

  const permissionResult = (permissionAction) => {
    const grants = matchingGrants(permissionAction);
    if (grants.some((grant) => grant.effect === 'deny')) return 'deny';
    if (grants.some((grant) => grant.effect === 'allow')) return 'allow';
    return 'none';
  };

  if (action !== 'tool.open') {
    const toolAccess = permissionResult('tool.open');
    if (toolAccess === 'deny') return deny('explicit_deny');
    if (toolAccess !== 'allow') return deny('tool_access_not_granted');
  }

  const actionAccess = permissionResult(action);
  if (actionAccess === 'deny') return deny('explicit_deny');
  if (actionAccess !== 'allow') return deny('action_not_granted');
  return makeDecision(normalizedRequest, true, 'allowed', scopeType, scopeId);
}
