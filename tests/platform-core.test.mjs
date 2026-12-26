import test from 'node:test';
import assert from 'node:assert/strict';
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
  verifyRegistrationApplication,
  decideRegistrationApplication,
  assignPlatformRole,
  addEmploymentRecord,
  createGroup,
  addGroupMember,
  createWorkspace,
  addWorkspaceMember,
  setGroupMembershipStatus,
  setWorkspaceMembershipStatus,
  setAccountStatus,
  setPlatformStatus,
  setPersonStatus,
  setGroupStatus,
  setWorkspaceStatus,
  setToolAvailability,
  grantPermission,
  revokePermissionGrant,
  canManageGroupRegistration,
  evaluateAuthorization,
  assertPlatformState
} from '../platform/core.mjs';
import { readFile } from 'node:fs/promises';

const NOW = '2026-12-25T00:00:00.000Z';
const TOOL = 'whiteboard';

function person(state, personId) {
  return registerPerson(state, {
    personId,
    displayName: 'عضو ' + personId,
    status: 'active',
    createdAt: NOW,
    updatedAt: NOW
  });
}

function account(state, accountId, providerSubject) {
  return registerAccount(state, {
    accountId,
    accountType: 'internal',
    provider: 'internal',
    providerSubject: providerSubject || accountId,
    providerIdentityId: 'provider-' + accountId,
    status: 'active',
    createdAt: NOW
  });
}

function linkedActor(state, personId, accountId) {
  let next = person(state, personId);
  next = account(next, accountId);
  next = linkAccountToPerson(next, {
    linkId: 'link-' + accountId,
    personId,
    accountId,
    verification: {
      method: 'dual_account_proof',
      verifiedBy: personId,
      verifiedAt: NOW
    }
  });
  return next;
}

function group(state, groupId, ownerPersonId, suffix = groupId) {
  let next = state;
  if (!next.platformRoleAssignments.some((item) =>
    item.personId === ownerPersonId && item.role === 'platform_owner' && item.status === 'active'
  )) {
    next = assignPlatformRole(next, {
      assignmentId: 'platform-owner-' + suffix,
      personId: ownerPersonId,
      role: 'platform_owner',
      createdAt: NOW
    });
  }
  return createGroup(next, {
    groupId,
    actorPersonId: ownerPersonId,
    name: 'مجموعة ' + groupId,
    ownerPersonId,
    defaultWorkspaceId: 'ws-default-' + suffix,
    ownerMembershipId: 'gm-owner-' + suffix,
    ownerWorkspaceMembershipId: 'wm-owner-' + suffix,
    createdAt: NOW
  });
}

function enableTool(state, groupId, workspaceId) {
  let next = setToolAvailability(state, {
    availabilityId: 'av-group-' + groupId,
    groupId,
    scopeType: 'group',
    scopeId: groupId,
    toolId: TOOL,
    enabled: true,
    updatedAt: NOW
  });
  if (workspaceId) {
    next = setToolAvailability(next, {
      availabilityId: 'av-workspace-' + workspaceId,
      groupId,
      scopeType: 'workspace',
      scopeId: workspaceId,
      toolId: TOOL,
      enabled: true,
      updatedAt: NOW
    });
  }
  return next;
}

function grant(state, input) {
  return grantPermission(state, {
    grantId: input.grantId,
    groupId: input.groupId,
    scopeType: input.scopeType || 'workspace',
    scopeId: input.scopeId,
    toolId: TOOL,
    action: input.action,
    subjectType: input.subjectType || 'person',
    subjectId: input.subjectId,
    effect: input.effect || 'allow',
    resourceId: input.resourceId,
    createdAt: NOW
  });
}

function request(personId, accountId, groupId, workspaceId, action, extra = {}) {
  return {
    session: { authenticated: true, personId, accountId },
    groupId,
    workspaceId,
    toolId: TOOL,
    action,
    evaluatedAt: NOW,
    ...extra
  };
}

function seeded() {
  let state = createEmptyPlatformState({ platformId: 'web-preview', createdAt: NOW });
  state = linkedActor(state, 'person-a', 'account-a');
  state = group(state, 'group-a', 'person-a', 'a');
  state = enableTool(state, 'group-a', 'ws-default-a');
  state = grant(state, {
    grantId: 'grant-open-a',
    groupId: 'group-a',
    scopeId: 'ws-default-a',
    action: 'tool.open',
    subjectId: 'person-a'
  });
  state = grant(state, {
    grantId: 'grant-view-a',
    groupId: 'group-a',
    scopeId: 'ws-default-a',
    action: 'records.view',
    subjectId: 'person-a'
  });
  return state;
}

test('group registration management requires an explicit owner grant and stops immediately when revoked', () => {
  let state = seeded();
  state = linkedActor(state, 'person-manager', 'account-manager');
  state = addGroupMember(state, {
    membershipId: 'manager-membership-a',
    groupId: 'group-a',
    personId: 'person-manager',
    role: 'group_manager',
    status: 'active',
    joinedAt: NOW
  });

  assert.equal(canManageGroupRegistration(state, 'group-a', 'person-a'), true);
  assert.equal(canManageGroupRegistration(state, 'group-a', 'person-manager'), false);
  assert.throws(() => createRegistrationInvitation(state, {
    invitationId: 'registration-invite-denied',
    groupId: 'group-a',
    createdBy: 'person-manager',
    tokenHash: 'e'.repeat(64),
    createdAt: NOW,
    expiresAt: '2026-12-31T00:00:00.000Z'
  }), (error) => error.code === 'group_registration_manager_permission_required');

  state = grantPermission(state, {
    grantId: 'registration-manager-grant-a',
    groupId: 'group-a',
    scopeType: 'group',
    scopeId: 'group-a',
    toolId: 'platform_registration',
    action: 'members.manage',
    subjectType: 'person',
    subjectId: 'person-manager',
    effect: 'allow',
    createdBy: 'person-a',
    createdAt: NOW
  });
  assert.equal(canManageGroupRegistration(state, 'group-a', 'person-manager'), true);
  state = createRegistrationInvitation(state, {
    invitationId: 'registration-invite-allowed',
    groupId: 'group-a',
    createdBy: 'person-manager',
    tokenHash: 'f'.repeat(64),
    createdAt: NOW,
    expiresAt: '2026-12-31T00:00:00.000Z'
  });
  assert.equal(state.registrationInvitations[0].createdBy, 'person-manager');

  state = revokePermissionGrant(state, 'registration-manager-grant-a', '2026-12-25T00:10:00.000Z', 'person-a');
  assert.equal(canManageGroupRegistration(state, 'group-a', 'person-manager'), false);
  assert.equal(state.permissionGrants.find((item) => item.grantId === 'registration-manager-grant-a').revokedBy, 'person-a');
});

test('registration invitation collects applicant details and creates the person only after owner approval', () => {
  let state = seeded();
  const originalPersonCount = state.persons.length;
  state = createRegistrationInvitation(state, {
    invitationId: 'registration-invitation-a',
    groupId: 'group-a',
    createdBy: 'person-a',
    tokenHash: 'a'.repeat(64),
    createdAt: NOW,
    expiresAt: '2026-12-31T00:00:00.000Z'
  });
  assert.equal(state.persons.length, originalPersonCount);
  assert.equal(state.registrationInvitations[0].status, 'pending');

  state = submitRegistrationApplication(state, {
    applicationId: 'registration-application-a',
    tokenHash: 'a'.repeat(64),
    provider: 'firebase',
    providerSubject: 'firebase-employee-001',
    email: 'employee@example.invalid',
    displayName: 'موظف جديد',
    jobTitle: 'محاسب',
    department: 'الشؤون المالية',
    employeeNumber: '1042',
    emailVerified: false,
    createdAt: '2026-12-25T00:01:00.000Z'
  });
  assert.equal(state.persons.length, originalPersonCount);
  assert.equal(state.registrationApplications[0].status, 'pending_verification');
  assert.equal(state.registrationInvitations[0].status, 'used');

  state = verifyRegistrationApplication(state, {
    provider: 'firebase',
    providerSubject: 'firebase-employee-001',
    verifiedAt: '2026-12-25T00:02:00.000Z'
  });
  const application = state.registrationApplications[0];
  assert.equal(application.status, 'pending');
  assert.equal(application.emailVerified, true);
  assert.equal(state.persons.length, originalPersonCount);

  state = registerPerson(state, {
    personId: 'person-new-employee',
    displayName: application.displayName,
    status: 'active',
    createdAt: '2026-12-25T00:03:00.000Z',
    updatedAt: '2026-12-25T00:03:00.000Z'
  });
  state = registerAccount(state, {
    accountId: 'account-new-employee',
    accountType: 'firebase',
    provider: 'firebase',
    providerSubject: application.providerSubject,
    providerIdentityId: 'provider-new-employee',
    status: 'active',
    createdAt: '2026-12-25T00:03:00.000Z'
  });
  state = linkAccountToPerson(state, {
    linkId: 'link-new-employee',
    personId: 'person-new-employee',
    accountId: 'account-new-employee',
    verification: {
      method: 'admin_attestation',
      verifiedBy: 'person-a',
      verifiedAt: '2026-12-25T00:03:00.000Z'
    }
  });
  state = addGroupMember(state, {
    membershipId: 'membership-new-employee',
    groupId: 'group-a',
    personId: 'person-new-employee',
    role: 'group_member',
    status: 'active',
    joinedAt: '2026-12-25T00:03:00.000Z'
  });
  state = decideRegistrationApplication(state, {
    applicationId: 'registration-application-a',
    decision: 'approved',
    reviewedBy: 'person-a',
    reviewedAt: '2026-12-25T00:03:00.000Z',
    personId: 'person-new-employee'
  });
  assert.equal(state.registrationApplications[0].status, 'approved');
  assert.equal(state.registrationApplications[0].personId, 'person-new-employee');
  assert.equal(assertPlatformState(state), true);
});

test('local username registration can be approved without email verification and linked to its invited group', () => {
  let state = seeded();
  state = createRegistrationInvitation(state, {
    invitationId: 'registration-local-invitation',
    groupId: 'group-a',
    createdBy: 'person-a',
    tokenHash: 'c'.repeat(64),
    createdAt: NOW,
    expiresAt: '2026-12-31T00:00:00.000Z'
  });
  state = submitRegistrationApplication(state, {
    applicationId: 'registration-local-application',
    tokenHash: 'c'.repeat(64),
    provider: 'internal',
    providerSubject: 'localmember',
    email: '',
    displayName: 'عضو محلي',
    jobTitle: 'محاسب',
    department: 'الشؤون المالية',
    employeeNumber: '2048',
    emailVerified: false,
    createdAt: '2026-12-25T00:01:00.000Z'
  });
  assert.equal(state.registrationApplications[0].status, 'pending');
  assert.equal(state.registrationApplications[0].provider, 'internal');
  assert.equal(state.registrationApplications[0].email, '');
  assert.equal(state.registrationApplications[0].emailVerified, false);
  assert.equal(state.persons.length, 1);

  state = registerPerson(state, {
    personId: 'person-local-member',
    displayName: 'عضو محلي',
    status: 'active',
    createdAt: '2026-12-25T00:02:00.000Z',
    updatedAt: '2026-12-25T00:02:00.000Z'
  });
  state = registerAccount(state, {
    accountId: 'account-local-member',
    accountType: 'internal',
    provider: 'internal',
    providerSubject: 'localmember',
    providerIdentityId: 'provider-local-member',
    status: 'active',
    createdAt: '2026-12-25T00:02:00.000Z'
  });
  state = addGroupMember(state, {
    membershipId: 'membership-local-member',
    groupId: 'group-a',
    personId: 'person-local-member',
    role: 'group_member',
    status: 'active',
    joinedAt: '2026-12-25T00:02:00.000Z'
  });
  state = linkAccountToPerson(state, {
    linkId: 'link-local-member',
    personId: 'person-local-member',
    accountId: 'account-local-member',
    verification: {
      method: 'registration_approval',
      verifiedBy: 'person-a',
      verifiedAt: '2026-12-25T00:02:00.000Z',
      applicationId: 'registration-local-application',
      groupId: 'group-a'
    }
  });
  state = decideRegistrationApplication(state, {
    applicationId: 'registration-local-application',
    decision: 'approved',
    reviewedBy: 'person-a',
    reviewedAt: '2026-12-25T00:02:00.000Z',
    personId: 'person-local-member'
  });
  assert.equal(state.registrationApplications[0].status, 'approved');
  assert.equal(state.personAccountLinks.find((item) => item.personId === 'person-local-member').status, 'active');
  assert.equal(state.groupMemberships.find((item) => item.personId === 'person-local-member').status, 'active');
  assert.equal(assertPlatformState(state), true);
});

test('registration invitation is single-use, cannot be submitted twice, and cannot be approved before email verification', () => {
  let state = seeded();
  state = createRegistrationInvitation(state, {
    invitationId: 'registration-invitation-once',
    groupId: 'group-a',
    createdBy: 'person-a',
    tokenHash: 'b'.repeat(64),
    createdAt: NOW,
    expiresAt: '2026-12-31T00:00:00.000Z'
  });
  state = submitRegistrationApplication(state, {
    applicationId: 'registration-application-once',
    tokenHash: 'b'.repeat(64),
    provider: 'firebase',
    providerSubject: 'firebase-unverified',
    email: 'unverified@example.invalid',
    displayName: 'متقدم غير مؤكد',
    jobTitle: 'مراجع',
    department: '',
    emailVerified: false,
    createdAt: '2026-12-25T00:01:00.000Z'
  });
  assert.throws(() => submitRegistrationApplication(state, {
    applicationId: 'registration-application-replay',
    tokenHash: 'b'.repeat(64),
    provider: 'firebase',
    providerSubject: 'firebase-replay',
    email: 'replay@example.invalid',
    displayName: 'إعادة استخدام',
    jobTitle: 'مراجع',
    emailVerified: true,
    createdAt: '2026-12-25T00:02:00.000Z'
  }), (error) => error.code === 'registration_invitation_used');
  assert.throws(() => decideRegistrationApplication(state, {
    applicationId: 'registration-application-once',
    decision: 'approved',
    reviewedBy: 'person-a',
    reviewedAt: '2026-12-25T00:03:00.000Z',
    personId: 'person-not-created'
  }), (error) => error.code === 'registration_email_not_verified');
});

test('one-time account link challenges require an owner, expire, and revoke sibling invitations after claim', () => {
  let state = seeded();
  state = person(state, 'person-link-target');

  const first = {
    challengeId: 'challenge-first',
    personId: 'person-link-target',
    tokenHash: 'a'.repeat(64),
    createdBy: 'person-a',
    createdAt: NOW,
    expiresAt: '2026-12-25T00:15:00.000Z'
  };
  state = createPersonAccountLinkChallenge(state, first);
  assert.equal(state.personAccountLinkChallenges[0].status, 'pending');

  const second = {
    ...first,
    challengeId: 'challenge-second',
    tokenHash: 'b'.repeat(64)
  };
  state = createPersonAccountLinkChallenge(state, second);
  assert.equal(state.personAccountLinkChallenges.find((item) => item.challengeId === 'challenge-first').status, 'revoked');
  assert.equal(state.personAccountLinkChallenges.find((item) => item.challengeId === 'challenge-second').status, 'pending');

  state = account(state, 'account-link-target');
  state = consumePersonAccountLinkChallenge(
    state,
    'challenge-second',
    'account-link-target',
    '2026-12-25T00:05:00.000Z'
  );
  assert.equal(state.personAccountLinkChallenges.find((item) => item.challengeId === 'challenge-second').status, 'claimed');
  assert.equal(state.personAccountLinkChallenges.find((item) => item.challengeId === 'challenge-second').claimedAccountId, 'account-link-target');
  assert.equal(assertPlatformState(state), true);
});

test('one-time account link challenge cannot be created by a non-owner or claimed after expiry', () => {
  let state = createEmptyPlatformState({ platformId: 'preview', createdAt: NOW });
  state = person(state, 'person-owner-candidate');
  state = person(state, 'person-target');
  assert.throws(() => createPersonAccountLinkChallenge(state, {
    challengeId: 'challenge-not-owner',
    personId: 'person-target',
    tokenHash: 'c'.repeat(64),
    createdBy: 'person-owner-candidate',
    createdAt: NOW,
    expiresAt: '2026-12-25T00:15:00.000Z'
  }), (error) => error.code === 'platform_attestation_not_authorized');

  state = group(state, 'group-owner', 'person-owner-candidate', 'link-challenge');
  state = createPersonAccountLinkChallenge(state, {
    challengeId: 'challenge-expired',
    personId: 'person-target',
    tokenHash: 'd'.repeat(64),
    createdBy: 'person-owner-candidate',
    createdAt: NOW,
    expiresAt: '2026-12-25T00:15:00.000Z'
  });
  state = account(state, 'account-expired-claim');
  assert.throws(() => consumePersonAccountLinkChallenge(
    state,
    'challenge-expired',
    'account-expired-claim',
    '2026-12-25T00:16:00.000Z'
  ), (error) => error.code === 'account_link_challenge_expired');
});

test('v2 state starts empty and exposes a separate contract version', () => {
  const state = createEmptyPlatformState({ platformId: 'preview', createdAt: NOW });
  assert.equal(state.contractVersion, PLATFORM_CONTRACT_VERSION);
  assert.equal(state.persons.length, 0);
  assert.equal(state.groups.length, 0);
  assert.equal(assertPlatformState(state), true);
});

test('account and provider identity remain separate from a person until explicitly verified', () => {
  let state = createEmptyPlatformState({ platformId: 'preview', createdAt: NOW });
  state = person(state, 'p1');
  state = account(state, 'a1');
  const unlinked = group(state, 'g1', 'p1', 'one');
  const enabled = enableTool(unlinked, 'g1', 'ws-default-one');
  const noLink = evaluateAuthorization(enabled, request('p1', 'a1', 'g1', 'ws-default-one', 'tool.open'));
  assert.equal(noLink.allowed, false);
  assert.equal(noLink.reasonCode, 'identity_link_unverified');

  state = linkAccountToPerson(state, {
    linkId: 'link-1',
    personId: 'p1',
    accountId: 'a1',
    verification: { method: 'dual_account_proof', verifiedBy: 'p1', verifiedAt: NOW }
  });
  assert.equal(state.personAccountLinks[0].status, 'active');
});

test('only an active platform owner may create a group', () => {
  let state = createEmptyPlatformState({ platformId: 'preview', createdAt: NOW });
  state = person(state, 'regular-person');
  const input = {
    groupId: 'g-locked',
    actorPersonId: 'regular-person',
    ownerPersonId: 'regular-person',
    name: 'مجموعة تجريبية',
    defaultWorkspaceId: 'ws-default-locked',
    ownerMembershipId: 'gm-owner-locked',
    ownerWorkspaceMembershipId: 'wm-owner-locked',
    createdAt: NOW
  };
  assert.throws(() => createGroup(state, input), { code: 'platform_owner_required' });

  state = assignPlatformRole(state, {
    assignmentId: 'platform-owner-regular',
    personId: 'regular-person',
    role: 'platform_owner',
    createdAt: NOW
  });
  state = createGroup(state, input);
  assert.equal(state.groups[0].groupId, 'g-locked');
});

test('first platform owner can explicitly bootstrap only their own new identity link', () => {
  let state = createEmptyPlatformState({ platformId: 'preview', createdAt: NOW });
  state = person(state, 'bootstrap-owner');
  state = account(state, 'bootstrap-account');
  state = assignPlatformRole(state, {
    assignmentId: 'bootstrap-owner-role',
    personId: 'bootstrap-owner',
    role: 'platform_owner',
    createdAt: NOW
  });
  state = linkAccountToPerson(state, {
    linkId: 'bootstrap-owner-link',
    personId: 'bootstrap-owner',
    accountId: 'bootstrap-account',
    verification: {
      method: 'platform_bootstrap',
      verifiedBy: 'bootstrap-owner',
      verifiedAt: NOW
    }
  });
  assert.equal(state.personAccountLinks[0].status, 'active');
  assert.throws(() => linkAccountToPerson(state, {
    linkId: 'bootstrap-other-person-link',
    personId: 'another-person',
    accountId: 'bootstrap-account',
    verification: {
      method: 'platform_bootstrap',
      verifiedBy: 'bootstrap-owner',
      verifiedAt: NOW
    }
  }), { code: 'person_not_found' });
});

test('a provider subject cannot be registered twice', () => {
  let state = createEmptyPlatformState({ platformId: 'preview', createdAt: NOW });
  state = person(state, 'p1');
  state = account(state, 'a1', 'same-subject');
  assert.throws(() => account(state, 'a2', 'same-subject'), { code: 'duplicate_provider_subject' });
});

test('creating a group creates a general default workspace but no automatic tool grants', () => {
  const state = seeded();
  const defaultWorkspace = state.workspaces.find((item) => item.workspaceId === 'ws-default-a');
  assert.equal(defaultWorkspace.isDefault, true);
  assert.equal(defaultWorkspace.visibility, 'group_members');
  assert.equal(state.groups[0].sharingBetweenGroupsEnabled, false);
  assert.equal(state.permissionGrants.length, 2);
});

test('a member without a matching grant is denied even when the group and workspace tool are enabled', () => {
  let state = seeded();
  state = linkedActor(state, 'person-b', 'account-b');
  state = addGroupMember(state, {
    membershipId: 'gm-b',
    groupId: 'group-a',
    personId: 'person-b',
    role: 'group_manager',
    joinedAt: NOW
  });
  const result = evaluateAuthorization(state, request('person-b', 'account-b', 'group-a', 'ws-default-a', 'records.view'));
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, 'tool_access_not_granted');
});

test('a platform owner role does not bypass group membership or tenant isolation', () => {
  let state = seeded();
  state = linkedActor(state, 'person-platform', 'account-platform');
  state = assignPlatformRole(state, {
    assignmentId: 'platform-owner-assignment',
    personId: 'person-platform',
    role: 'platform_owner',
    createdAt: NOW
  });
  const result = evaluateAuthorization(state, request(
    'person-platform', 'account-platform', 'group-a', 'ws-default-a', 'tool.open'
  ));
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, 'group_membership_required');
});

test('a person from another group cannot enter by changing group or workspace identifiers', () => {
  let state = seeded();
  state = linkedActor(state, 'person-b', 'account-b');
  state = group(state, 'group-b', 'person-b', 'b');
  state = enableTool(state, 'group-b', 'ws-default-b');
  const result = evaluateAuthorization(state, request(
    'person-b', 'account-b', 'group-a', 'ws-default-a', 'tool.open'
  ));
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, 'group_membership_required');
});

test('a workspace from another group is rejected even when the caller belongs to the selected group', () => {
  let state = seeded();
  state = linkedActor(state, 'person-b', 'account-b');
  state = group(state, 'group-b', 'person-b', 'b');
  state = addGroupMember(state, {
    membershipId: 'gm-b-in-a',
    groupId: 'group-a',
    personId: 'person-b',
    role: 'group_member',
    joinedAt: NOW
  });
  const result = evaluateAuthorization(state, request(
    'person-b', 'account-b', 'group-a', 'ws-default-b', 'tool.open'
  ));
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, 'workspace_not_in_group');
});

test('private workspaces require explicit active workspace membership', () => {
  let state = seeded();
  state = linkedActor(state, 'person-b', 'account-b');
  state = addGroupMember(state, {
    membershipId: 'gm-b',
    groupId: 'group-a',
    personId: 'person-b',
    role: 'group_member',
    joinedAt: NOW
  });
  state = createWorkspace(state, {
    workspaceId: 'ws-private',
    groupId: 'group-a',
    name: 'مشروع خاص',
    type: 'project',
    visibility: 'private',
    ownerPersonId: 'person-a',
    ownerMembershipId: 'wm-private-owner',
    createdAt: NOW
  });
  state = enableTool(state, 'group-a', 'ws-private');
  const result = evaluateAuthorization(state, request(
    'person-b', 'account-b', 'group-a', 'ws-private', 'tool.open'
  ));
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, 'workspace_membership_required');
});

test('group role grants cannot be used in workspace scope', () => {
  const state = seeded();
  assert.throws(() => grant(state, {
    grantId: 'invalid-workspace-inheritance',
    groupId: 'group-a',
    scopeType: 'workspace',
    scopeId: 'ws-default-a',
    action: 'records.view',
    subjectType: 'group_role',
    subjectId: 'group_manager'
  }), { code: 'invalid_permission_subject' });
});

test('tool availability is separate from tool and action permissions', () => {
  let state = seeded();
  state = setToolAvailability(state, {
    availabilityId: 'av-workspace-a',
    groupId: 'group-a',
    scopeType: 'workspace',
    scopeId: 'ws-default-a',
    toolId: TOOL,
    enabled: false,
    updatedAt: NOW
  });
  const disabled = evaluateAuthorization(state, request('person-a', 'account-a', 'group-a', 'ws-default-a', 'records.view'));
  assert.equal(disabled.reasonCode, 'tool_not_enabled_for_workspace');

  state = setToolAvailability(state, {
    availabilityId: 'av-workspace-a',
    groupId: 'group-a',
    scopeType: 'workspace',
    scopeId: 'ws-default-a',
    toolId: TOOL,
    enabled: true,
    updatedAt: NOW
  });
  const actionMissing = evaluateAuthorization(state, request('person-a', 'account-a', 'group-a', 'ws-default-a', 'records.create'));
  assert.equal(actionMissing.allowed, false);
  assert.equal(actionMissing.reasonCode, 'action_not_granted');
});

test('explicit deny wins over a matching allow grant', () => {
  let state = seeded();
  state = grant(state, {
    grantId: 'deny-view-a',
    groupId: 'group-a',
    scopeId: 'ws-default-a',
    action: 'records.view',
    subjectId: 'person-a',
    effect: 'deny'
  });
  const result = evaluateAuthorization(state, request('person-a', 'account-a', 'group-a', 'ws-default-a', 'records.view'));
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, 'explicit_deny');
});

test('resource group and workspace identifiers are checked against the active context', () => {
  const state = seeded();
  const mismatch = evaluateAuthorization(state, request(
    'person-a', 'account-a', 'group-a', 'ws-default-a', 'records.view',
    { resource: { resourceId: 'record-1', groupId: 'group-b', workspaceId: 'ws-default-a' } }
  ));
  assert.equal(mismatch.allowed, false);
  assert.equal(mismatch.reasonCode, 'resource_scope_mismatch');
});

test('employment attributes do not act as permissions or identity links', () => {
  let state = seeded();
  state = addEmploymentRecord(state, {
    employmentId: 'employment-a',
    personId: 'person-a',
    groupId: 'group-a',
    employeeNumber: null,
    jobTitle: 'مدير النظام',
    department: 'الإدارة المالية',
    status: 'active',
    startAt: NOW
  });
  const result = evaluateAuthorization(state, request(
    'person-a', 'account-a', 'group-a', 'ws-default-a', 'records.delete'
  ));
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, 'action_not_granted');
  assert.equal(state.employmentRecords[0].employeeNumber, null);
});

test('suspended accounts and memberships block further access while preserving the group owner', () => {
  let state = seeded();
  state = setAccountStatus(state, 'account-a', 'suspended');
  const suspended = evaluateAuthorization(state, request('person-a', 'account-a', 'group-a', 'ws-default-a', 'records.view'));
  assert.equal(suspended.reasonCode, 'account_not_active');

  state = setAccountStatus(state, 'account-a', 'active');
  state = linkedActor(state, 'person-b', 'account-b');
  state = addGroupMember(state, {
    membershipId: 'gm-b',
    groupId: 'group-a',
    personId: 'person-b',
    role: 'group_member',
    joinedAt: NOW
  });
  state = grant(state, {
    grantId: 'grant-open-b',
    groupId: 'group-a',
    scopeId: 'ws-default-a',
    action: 'tool.open',
    subjectId: 'person-b'
  });
  state = grant(state, {
    grantId: 'grant-view-b',
    groupId: 'group-a',
    scopeId: 'ws-default-a',
    action: 'records.view',
    subjectId: 'person-b'
  });
  state = setGroupMembershipStatus(state, 'gm-b', 'suspended');
  const revokedMembership = evaluateAuthorization(state, request(
    'person-b', 'account-b', 'group-a', 'ws-default-a', 'records.view'
  ));
  assert.equal(revokedMembership.reasonCode, 'group_membership_required');

  assert.throws(
    () => setGroupMembershipStatus(state, 'gm-owner-a', 'suspended'),
    { code: 'owner_transfer_required' }
  );
  assert.throws(
    () => setWorkspaceMembershipStatus(state, 'wm-owner-a', 'revoked'),
    { code: 'workspace_owner_transfer_required' }
  );
});

test('suspending the platform, person or group denies authorization', () => {
  let state = seeded();
  state = setPlatformStatus(state, 'suspended');
  assert.equal(
    evaluateAuthorization(state, request('person-a', 'account-a', 'group-a', 'ws-default-a', 'records.view')).reasonCode,
    'platform_not_active'
  );

  state = setPlatformStatus(state, 'active');
  state = setPersonStatus(state, 'person-a', 'suspended', NOW);
  assert.equal(
    evaluateAuthorization(state, request('person-a', 'account-a', 'group-a', 'ws-default-a', 'records.view')).reasonCode,
    'person_not_active'
  );

  state = setPersonStatus(state, 'person-a', 'active', NOW);
  state = setGroupStatus(state, 'group-a', 'suspended', NOW);
  assert.equal(
    evaluateAuthorization(state, request('person-a', 'account-a', 'group-a', 'ws-default-a', 'records.view')).reasonCode,
    'group_not_active'
  );

  state = setGroupStatus(state, 'group-a', 'active', NOW);
  state = setWorkspaceStatus(state, 'ws-default-a', 'archived', NOW);
  assert.equal(
    evaluateAuthorization(state, request('person-a', 'account-a', 'group-a', 'ws-default-a', 'records.view')).reasonCode,
    'workspace_not_active'
  );
});

test('revoked workspace membership blocks access to a private workspace', () => {
  let state = seeded();
  state = linkedActor(state, 'person-b', 'account-b');
  state = addGroupMember(state, {
    membershipId: 'gm-b',
    groupId: 'group-a',
    personId: 'person-b',
    role: 'group_member',
    joinedAt: NOW
  });
  state = createWorkspace(state, {
    workspaceId: 'ws-private',
    groupId: 'group-a',
    name: 'مشروع خاص',
    type: 'project',
    visibility: 'private',
    ownerPersonId: 'person-a',
    ownerMembershipId: 'wm-private-owner',
    createdAt: NOW
  });
  state = addWorkspaceMember(state, {
    membershipId: 'wm-b',
    groupId: 'group-a',
    workspaceId: 'ws-private',
    personId: 'person-b',
    role: 'workspace_member',
    joinedAt: NOW
  });
  state = enableTool(state, 'group-a', 'ws-private');
  state = grant(state, {
    grantId: 'private-open-b',
    groupId: 'group-a',
    scopeId: 'ws-private',
    action: 'tool.open',
    subjectId: 'person-b'
  });
  state = setWorkspaceMembershipStatus(state, 'wm-b', 'revoked');
  const result = evaluateAuthorization(state, request(
    'person-b', 'account-b', 'group-a', 'ws-private', 'tool.open'
  ));
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, 'workspace_membership_not_active');
});

test('revoked grants stop authorizing subsequent requests', () => {
  let state = seeded();
  state = revokePermissionGrant(state, 'grant-view-a', NOW);
  const result = evaluateAuthorization(state, request('person-a', 'account-a', 'group-a', 'ws-default-a', 'records.view'));
  assert.equal(result.allowed, false);
  assert.equal(result.reasonCode, 'action_not_granted');
});

test('state updates are immutable and every snapshot preserves referential integrity', () => {
  const initial = createEmptyPlatformState({ platformId: 'preview', createdAt: NOW });
  const next = person(initial, 'p1');
  assert.equal(initial.persons.length, 0);
  assert.equal(next.persons.length, 1);
  assert.equal(assertPlatformState(seeded()), true);
});

test('v2 schema documents core relationships while v1 remains intact', async () => {
  const schema = JSON.parse(await readFile(new URL('../contracts/center-platform.v2.schema.json', import.meta.url), 'utf8'));
  const legacy = JSON.parse(await readFile(new URL('../contracts/center-platform.v1.schema.json', import.meta.url), 'utf8'));
  assert.equal(schema.properties.contractVersion.const, '2.0.0');
  assert.ok(schema.properties.persons && schema.properties.accounts && schema.properties.personAccountLinks);
  assert.ok(schema.properties.groups && schema.properties.workspaces && schema.properties.permissionGrants);
  assert.equal(schema.$defs.group.properties.sharingBetweenGroupsEnabled.const, false);
  assert.deepEqual(legacy.properties.contractVersion.const, '1.0.0');
});


test('administrative account linking requires a platform owner attestation', () => {
  let state = createEmptyPlatformState({ platformId: 'preview', createdAt: NOW });
  state = person(state, 'verifier');
  state = person(state, 'target');
  state = account(state, 'target-account');
  const attestation = {
    linkId: 'admin-link',
    personId: 'target',
    accountId: 'target-account',
    verification: {
      method: 'admin_attestation',
      verifiedBy: 'verifier',
      verifiedAt: NOW
    }
  };
  assert.throws(
    () => linkAccountToPerson(state, attestation),
    { code: 'platform_attestation_not_authorized' }
  );
  state = assignPlatformRole(state, {
    assignmentId: 'verifier-owner-role',
    personId: 'verifier',
    role: 'platform_owner',
    createdAt: NOW
  });
  state = linkAccountToPerson(state, attestation);
  assert.equal(state.personAccountLinks[0].status, 'active');
});

test('inactive accounts cannot be linked to a person', () => {
  let state = createEmptyPlatformState({ platformId: 'preview', createdAt: NOW });
  state = person(state, 'target');
  state = account(state, 'inactive-account');
  state = setAccountStatus(state, 'inactive-account', 'suspended');
  assert.throws(() => linkAccountToPerson(state, {
    linkId: 'inactive-link',
    personId: 'target',
    accountId: 'inactive-account',
    verification: {
      method: 'dual_account_proof',
      verifiedBy: 'target',
      verifiedAt: NOW
    }
  }), { code: 'account_not_active' });
});
