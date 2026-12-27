import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOrganizationDirectory } from '../worker/index.js';

const valid = () => ({
  departments: [
    { id: 'operations', name: 'العمليات', active: true, parentId: '' },
    { id: 'finance', name: 'الإدارة المالية', active: true, parentId: 'operations' }
  ],
  jobTitles: [{ id: 'accountant', name: 'محاسب', active: true }],
  specializations: [{ id: 'cost-accounting', name: 'محاسبة التكاليف', active: true }]
});

test('organization directory normalizes stable ids, names and optional parent links', () => {
  const result = normalizeOrganizationDirectory(valid());
  assert.equal(result.schemaVersion, 1);
  assert.equal(result.departments[1].parentId, 'operations');
  assert.equal(result.jobTitles[0].id, 'accountant');
  assert.equal(result.specializations[0].active, true);
});

test('organization directory supports empty initial setup without migration', () => {
  assert.deepEqual(normalizeOrganizationDirectory({}), {
    schemaVersion: 1, departments: [], jobTitles: [], specializations: []
  });
});

test('organization directory rejects duplicate ids and duplicate labels within a list', () => {
  const data = valid();
  data.departments.push({ id: 'finance', name: 'المحاسبة' });
  assert.throws(() => normalizeOrganizationDirectory(data), /مكرر/);
  const duplicateName = valid();
  duplicateName.jobTitles.push({ id: 'accountant-2', name: 'محاسب' });
  assert.throws(() => normalizeOrganizationDirectory(duplicateName), /مكرر/);
});

test('organization directory rejects missing parents and hierarchy cycles', () => {
  const missing = valid();
  missing.departments[1].parentId = 'missing';
  assert.throws(() => normalizeOrganizationDirectory(missing), /غير موجود/);
  const cycle = valid();
  cycle.departments[0].parentId = 'finance';
  assert.throws(() => normalizeOrganizationDirectory(cycle), /دورة/);
});

test('organization directory enforces stable id syntax, non-empty names and list limits', () => {
  const badId = valid();
  badId.jobTitles[0].id = 'محاسب';
  assert.throws(() => normalizeOrganizationDirectory(badId), /معرّف غير صالح/);
  const blankName = valid();
  blankName.specializations[0].name = ' ';
  assert.throws(() => normalizeOrganizationDirectory(blankName), /اسم غير صالح/);
  const tooMany = valid();
  tooMany.departments = Array.from({ length: 301 }, (_, i) => ({
    id: 'dept-' + i, name: 'قسم ' + i, active: true, parentId: ''
  }));
  assert.throws(() => normalizeOrganizationDirectory(tooMany), /تجاوزت 300/);
});

test('inactive organization values remain in the directory but are not selectable by default', () => {
  const data = valid();
  data.departments[1].active = false;
  assert.equal(normalizeOrganizationDirectory(data).departments[1].active, false);
});
