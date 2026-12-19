import test from 'node:test';
import assert from 'node:assert/strict';
import OT from '../assets/overtime-model.js';

const base = () => OT.defaults();

test('overnight shift splits at midnight and calculates night hours', () => {
  const state = base();
  const parts = OT.splitShift('2026-12-18','21:30','02:00',0,state.policy,null);
  assert.equal(OT.totalHours(parts),4.5);
  assert.equal(OT.totalNightHours(parts),4);
  assert.deepEqual(parts.map(x=>x.hours),[2.5,2]);
  assert.deepEqual(parts.map(x=>x.dayType),['friday','normal']);
});

test('public holiday takes priority over Friday classification', () => {
  const state = base();
  state.policy.holidays = ['2026-12-18'];
  const parts = OT.splitShift('2026-12-18','21:30','23:30',0,state.policy,null);
  assert.equal(parts.length,1);
  assert.equal(parts[0].dayType,'holiday');
  assert.equal(parts[0].multiplier,state.policy.holidayMultiplier);
});

test('break is deducted from shift end and does not exceed worked time', () => {
  const state = base();
  const parts = OT.splitShift('2026-12-18','21:30','02:00',30,state.policy,null);
  assert.equal(OT.totalHours(parts),4);
  assert.equal(OT.totalNightHours(parts),3.5);
  assert.throws(()=>OT.splitShift('2026-12-18','21:30','22:00',30,state.policy,null),/الاستراحة/);
});

test('daily wage is converted to hourly rate using configured workday length', () => {
  const state = base();
  state.policy.hoursPerDay = 8;
  state.policy.normalMultiplier = 1.5;
  state.policy.nightMultiplier = 1.5;
  const person = {dailyWage:800,hourlyRate:0};
  const entry = {transportAllowance:10,segments:[{hours:2,nightHours:1,multiplier:1.5}]};
  assert.equal(OT.employeeHourlyRate(person,state.policy),100);
  assert.equal(OT.calculateAmount(entry,person,state.policy),385);
});

test('policy validity dates are enforced for every day in an overnight shift', () => {
  const state = base();
  state.policy.validFrom = '2026-12-18';
  state.policy.validTo = '2026-12-18';
  const parts = OT.splitShift('2026-12-18','23:00','01:00',0,state.policy,null);
  assert.equal(OT.inPolicyPeriod(parts[0].date,state.policy),true);
  assert.equal(OT.inPolicyPeriod(parts[1].date,state.policy),false);
});

test('exceptional-day factor is recorded separately from normal calendar multipliers', () => {
  const state = base();
  const parts = OT.splitShift('2026-12-19','09:00','11:00',0,state.policy,'2.75');
  assert.equal(parts[0].dayType,'exceptional');
  assert.equal(parts[0].multiplier,2.75);
});

test('equal start and end times are rejected rather than treated as a 24-hour shift', () => {
  const state = base();
  assert.throws(()=>OT.splitShift('2026-12-19','08:00','08:00',0,state.policy,null),/وقت النهاية/);
});

test('backup normalization preserves settings and working records while bounding arrays', () => {
  const state = base();
  state.identity.companyName = 'مصنع تجريبي';
  state.policy.hourlyRate = 125;
  state.employees.push({id:'e1',number:'10001',name:'موظف تجريبي',department:'الإنتاج',dailyWage:0,hourlyRate:0});
  state.assignments.push({id:'a1',number:'OT-1',title:'تكليف',from:'2026-12-18',to:'2026-12-19',departments:['الإنتاج']});
  const restored = OT.normalizeState(JSON.parse(JSON.stringify(state)));
  assert.equal(restored.identity.companyName,'مصنع تجريبي');
  assert.equal(restored.policy.hourlyRate,125);
  assert.equal(restored.employees[0].number,'10001');
  assert.equal(restored.assignments[0].number,'OT-1');
  assert.throws(()=>OT.normalizeState({entries:new Array(100001).fill({})}),/الحد الأقصى/);
});

test('new shift validation requires a valid date and well-formed segment hours', () => {
  const state = base();
  assert.throws(()=>OT.validateNewEntry({employeeId:'e1',date:'not-a-date',segments:[{hours:1,nightHours:0}]},state),/التاريخ/);
  assert.throws(()=>OT.validateNewEntry({employeeId:'e1',date:'2026-12-19',segments:[{hours:1,nightHours:2}]},state),/توزيع الساعات/);
});

test('impossible calendar dates are rejected', () => {
  assert.equal(OT.validDate('2026-02-29'),false);
  assert.equal(OT.validDate('2026-12-19'),true);
});

test('policy hourly rate is used when an employee has no individual rate', () => {
  const state = base();
  state.policy.hourlyRate = 120;
  assert.equal(OT.employeeHourlyRate({dailyWage:0,hourlyRate:0},state.policy),120);
  const entry = {transportAllowance:0,segments:[{hours:1,nightHours:0,multiplier:1.5}]};
  assert.equal(OT.calculateAmount(entry,{dailyWage:0,hourlyRate:0},state.policy),180);
});