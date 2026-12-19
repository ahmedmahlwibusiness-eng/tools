import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidIsoDate,
  expandOrgUnitScope,
  enterpriseUnitAllowed
} from '../worker/index.js';

test('ISO date validation accepts real calendar dates and leap days', () => {
  assert.equal(isValidIsoDate('2024-02-29'), true);
  assert.equal(isValidIsoDate('2026-12-19'), true);
  assert.equal(isValidIsoDate('2026-02-29'), false);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('2026-2-01'), false);
  assert.equal(isValidIsoDate('2026-01-01T00:00:00Z'), false);
  assert.equal(isValidIsoDate('not-a-date'), false);
});

test('unit grants expand to descendants but not sibling branches', () => {
  const units = [
    { org_unit_id: 'root', parent_org_unit_id: null },
    { org_unit_id: 'dept-a', parent_org_unit_id: 'root' },
    { org_unit_id: 'section-a1', parent_org_unit_id: 'dept-a' },
    { org_unit_id: 'dept-b', parent_org_unit_id: 'root' },
    { org_unit_id: 'other-root', parent_org_unit_id: null }
  ];
  const scope = expandOrgUnitScope(units, ['dept-a'], []);
  assert.deepEqual([...scope.allowedOrgUnitIds].sort(), ['dept-a', 'section-a1']);
  assert.equal(enterpriseUnitAllowed({
    allowed: true, companyWide: false,
    allowedOrgUnitIds: scope.allowedOrgUnitIds,
    deniedOrgUnitIds: scope.deniedOrgUnitIds
  }, 'section-a1'), true);
  assert.equal(enterpriseUnitAllowed({
    allowed: true, companyWide: false,
    allowedOrgUnitIds: scope.allowedOrgUnitIds,
    deniedOrgUnitIds: scope.deniedOrgUnitIds
  }, 'dept-b'), false);
  assert.equal(enterpriseUnitAllowed({
    allowed: true, companyWide: false,
    allowedOrgUnitIds: scope.allowedOrgUnitIds,
    deniedOrgUnitIds: scope.deniedOrgUnitIds
  }, null), false);
});

test('explicit deny subtree overrides an overlapping allow subtree', () => {
  const units = [
    { org_unit_id: 'root', parent_org_unit_id: null },
    { org_unit_id: 'dept', parent_org_unit_id: 'root' },
    { org_unit_id: 'section', parent_org_unit_id: 'dept' },
    { org_unit_id: 'team', parent_org_unit_id: 'section' }
  ];
  const scope = expandOrgUnitScope(units, ['dept'], ['section']);
  const access = {
    allowed: true, companyWide: false,
    allowedOrgUnitIds: scope.allowedOrgUnitIds,
    deniedOrgUnitIds: scope.deniedOrgUnitIds
  };
  assert.equal(enterpriseUnitAllowed(access, 'dept'), true);
  assert.equal(enterpriseUnitAllowed(access, 'section'), false);
  assert.equal(enterpriseUnitAllowed(access, 'team'), false);
});

test('company-wide allow can be narrowed by a denied subtree; unassigned records remain company-wide only', () => {
  const units = [
    { org_unit_id: 'root', parent_org_unit_id: null },
    { org_unit_id: 'dept', parent_org_unit_id: 'root' },
    { org_unit_id: 'child', parent_org_unit_id: 'dept' }
  ];
  const scope = expandOrgUnitScope(units, [], ['dept']);
  const access = {
    allowed: true, companyWide: true,
    allowedOrgUnitIds: scope.allowedOrgUnitIds,
    deniedOrgUnitIds: scope.deniedOrgUnitIds
  };
  assert.equal(enterpriseUnitAllowed(access, 'root'), true);
  assert.equal(enterpriseUnitAllowed(access, 'dept'), false);
  assert.equal(enterpriseUnitAllowed(access, 'child'), false);
  assert.equal(enterpriseUnitAllowed(access, null), true);
});

test('malformed and cyclic hierarchies do not loop or grant unknown units', () => {
  const units = [
    { org_unit_id: 'a', parent_org_unit_id: 'b' },
    { org_unit_id: 'b', parent_org_unit_id: 'a' },
    { org_unit_id: 'c', parent_org_unit_id: null }
  ];
  const scope = expandOrgUnitScope(units, ['a', 'missing'], []);
  assert.deepEqual([...scope.allowedOrgUnitIds].sort(), ['a', 'b']);
  assert.equal(scope.allowedOrgUnitIds.has('missing'), false);
});
