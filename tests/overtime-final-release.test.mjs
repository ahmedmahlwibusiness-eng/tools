import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { OvertimePayStore, calculateOvertimeShift, transitionOvertimeBatch } from '../worker/overtime-store.js';

function createMemoryCtx() {
  const store = new Map();
  return {
    storage: {
      async get(key) { return store.has(key) ? JSON.parse(JSON.stringify(store.get(key))) : undefined; },
      async put(key, val) { store.set(key, JSON.parse(JSON.stringify(val))); }
    }
  };
}

async function callStore(doInstance, method, path, body = {}, actor = { key: 'admin@test.com', email: 'admin@test.com', displayName: 'مدير النظام', isAdmin: true }, query = {}) {
  const res = await doInstance.fetch(new Request('https://overtime.internal/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, path, body, actor, query })
  }));
  const json = await res.json();
  return { status: res.status, json };
}

test('calculateOvertimeShift splits overnight shifts, deducts breaks, computes night multiplier, and adds transport allowance', () => {
  const settings = [{
    settings_id: 's1',
    effective_from: '2025-01-01',
    regular_multiplier: 1.5,
    friday_multiplier: 2.0,
    holiday_multiplier: 3.0,
    night_multiplier: 1.25,
    night_start: '22:00',
    night_end: '06:00',
    transport_allowance: 500,
    max_shift_hours: 12,
    is_active: true
  }];
  // 2027-01-07 is Thursday, 2027-01-08 is Friday. 21:00 to 02:30 = 5.5h gross, 30m break => ends 02:00 (5h net)
  // Day 1 (Thu): 21:00-22:00 (1h day * 1.5 = 1.5) + 22:00-00:00 (2h night * 1.5 * 1.25 = 3.75) = 5.25 equiv
  // Day 2 (Fri): 00:00-02:00 (2h night * 2.0 * 1.25 = 5.0)
  // Total equiv = 10.25 * 1000 = 10250 + 500 transport = 10750
  const result = calculateOvertimeShift({
    purpose: 'إقفال شهري',
    startLocal: '2027-01-07T21:00',
    endLocal: '2027-01-08T02:30',
    breakMinutes: 30,
    hourlyRate: 1000,
    departmentId: 'dept_prod',
    settingsList: settings,
    holidays: []
  });
  assert.equal(result.segments.length, 2);
  assert.equal(result.raw_hours, 5);
  assert.equal(result.night_hours, 4);
  assert.equal(result.equivalent_hours, 10.25);
  assert.equal(result.transport_allowance, 500);
  assert.equal(result.amount, 10750);
});

test('OvertimePayStore completes full lifecycle including bulk import, preview, returned_for_edit revision, approval, payment, and payroll', async () => {
  const store = new OvertimePayStore(createMemoryCtx(), {});
  const admin = { key: 'owner@test.com', email: 'owner@test.com', displayName: 'المدير العام', isAdmin: true };
  const head = { key: 'head@test.com', email: 'head@test.com', displayName: 'رئيس الإنتاج', isAdmin: false };
  const hr = { key: 'hr@test.com', email: 'hr@test.com', displayName: 'الشؤون الإدارية', isAdmin: false };
  const auditor = { key: 'audit@test.com', email: 'audit@test.com', displayName: 'مراجع الحسابات', isAdmin: false };

  // 1. Assign roles
  await callStore(store, 'POST', '/v1/users', { email: head.email, fullName: head.displayName, role: 'department_head', departmentId: 'dept_prod' }, admin);
  await callStore(store, 'POST', '/v1/users', { email: hr.email, fullName: hr.displayName, role: 'admin_affairs' }, admin);
  await callStore(store, 'POST', '/v1/users', { email: auditor.email, fullName: auditor.displayName, role: 'auditor' }, admin);

  // 2. Bulk import employees
  const imp = await callStore(store, 'POST', '/v1/employees/import', {
    employees: [
      { employeeNo: '1001', fullName: 'أحمد صالح', department: 'الإنتاج', jobTitle: 'مشغل', hourlyRate: 1000 },
      { employeeNo: '1002', fullName: 'سالم محمد', department: 'الإنتاج', jobTitle: 'فني', hourlyRate: 800 }
    ]
  }, admin);
  assert.equal(imp.status, 200);
  assert.equal(imp.json.created, 2);

  const empList = await callStore(store, 'GET', '/v1/employees', {}, head);
  const emp1 = empList.json.employees[0];

  // 3. Preview dry-run
  const prev = await callStore(store, 'POST', '/v1/preview', {
    batchPurpose: 'صيانة خط',
    shifts: [{ employeeId: emp1.employee_id, startLocal: '2027-01-04T16:00', endLocal: '2027-01-04T18:00', breakMinutes: 0 }]
  }, head);
  assert.equal(prev.status, 200);
  assert.equal(prev.json.readOnly, true);
  assert.equal(prev.json.estimatedAmount, 3000); // 2h * 1.5 * 1000

  // 4. Quick-entry submit
  const qe = await callStore(store, 'POST', '/v1/quick-entry', {
    fromDate: '2027-01-04',
    toDate: '2027-01-04',
    batchPurpose: 'صيانة خط',
    shifts: [{ employeeId: emp1.employee_id, startLocal: '2027-01-04T16:00', endLocal: '2027-01-04T18:00' }]
  }, head);
  assert.equal(qe.status, 201);
  assert.equal(qe.json.batch.status, 'pending_admin');
  const batchId = qe.json.batch.batch_id;
  const shiftId = qe.json.shifts[0].shift_id;

  // 5. Overlap prevented while reserved
  const overlapTry = await callStore(store, 'POST', '/v1/quick-entry', {
    fromDate: '2027-01-04',
    toDate: '2027-01-04',
    batchPurpose: 'تكرار',
    shifts: [{ employeeId: emp1.employee_id, startLocal: '2027-01-04T17:00', endLocal: '2027-01-04T19:00' }]
  }, head);
  assert.equal(overlapTry.status, 409);

  // 6. HR returns batch for edit with reason
  const ret = await callStore(store, 'POST', `/v1/batches/${batchId}/return`, { reason: 'يرجى تعديل وقت النهاية' }, hr);
  assert.equal(ret.status, 200);
  assert.equal(ret.json.batch.status, 'returned_for_edit');
  assert.equal(ret.json.batch.return_reason, 'يرجى تعديل وقت النهاية');

  // 7. Department head edits shift on returned batch and resubmits
  const edit = await callStore(store, 'PUT', `/v1/batches/${batchId}/shifts/${shiftId}`, {
    startLocal: '2027-01-04T16:00',
    endLocal: '2027-01-04T19:00',
    purpose: 'صيانة خط مكتملة'
  }, head);
  assert.equal(edit.status, 200);
  assert.equal(edit.json.shift.raw_hours, 3);
  assert.equal(edit.json.shift.amount, 4500);

  const resub = await callStore(store, 'POST', `/v1/batches/${batchId}/submit`, {}, head);
  assert.equal(resub.status, 200);
  assert.equal(resub.json.batch.status, 'pending_admin');

  // 8. HR approves -> Auditor approves -> Auditor records payment
  const a1 = await callStore(store, 'POST', `/v1/batches/${batchId}/approve`, {}, hr);
  assert.equal(a1.json.batch.status, 'pending_audit');
  const a2 = await callStore(store, 'POST', `/v1/batches/${batchId}/approve`, {}, auditor);
  assert.equal(a2.json.batch.status, 'approved_for_print');
  const paid = await callStore(store, 'POST', `/v1/batches/${batchId}/pay`, { paymentReference: 'PV-2027-001' }, auditor);
  assert.equal(paid.json.batch.status, 'paid');

  // 9. Cumulative payroll reflects paid batch
  const payroll = await callStore(store, 'GET', '/v1/payroll', {}, auditor, { status: 'paid' });
  assert.equal(payroll.status, 200);
  assert.equal(payroll.json.rows.length, 1);
  assert.equal(payroll.json.totals.total_amount, 4500);
});

test('final release removes beta tags, dead files, and browser prompt/confirm dialogs', async () => {
  const [webJs, webHtml, desktopIdx, desktopOtHtml, desktopSimpleJs, coreJs, wrangler] = await Promise.all([
    readFile(new URL('../assets/overtime.js', import.meta.url), 'utf8'),
    readFile(new URL('../overtime.html', import.meta.url), 'utf8'),
    readFile(new URL('../desktop/client/public/index.html', import.meta.url), 'utf8'),
    readFile(new URL('../desktop/client/public/overtime/index.html', import.meta.url), 'utf8'),
    readFile(new URL('../desktop/client/public/overtime/overtime-simple.js', import.meta.url), 'utf8'),
    readFile(new URL('../assets/core.js', import.meta.url), 'utf8'),
    readFile(new URL('../worker/wrangler.toml', import.meta.url), 'utf8')
  ]);

  assert.ok(coreJs.includes("u:'overtime.html'"), 'hub catalog must point to final overtime.html');
  assert.ok(!desktopIdx.includes('>بيتا<'), 'desktop hub must not show beta badge');
  assert.ok(!desktopOtHtml.includes('>بيتا<'), 'desktop overtime header must not show beta badge');
  assert.ok(!existsSync(new URL('../desktop/client/public/overtime/overtime.js', import.meta.url)), 'legacy duplicate desktop overtime.js should be removed');

  assert.ok(webHtml.includes('id="ot-dialog"'), 'web overtime must expose native dialog');
  assert.ok(desktopOtHtml.includes('id="ot-dialog"'), 'desktop overtime must expose native dialog');
  assert.ok(!/\b(?:window\.)?(?:prompt|confirm|alert)\s*\(/.test(webJs), 'web overtime.js must not use native browser prompt/confirm/alert');
  assert.ok(!/\b(?:window\.)?(?:prompt|confirm|alert)\s*\(/.test(desktopSimpleJs), 'desktop overtime-simple.js must not use native browser prompt/confirm/alert');

  assert.ok(wrangler.includes('name = "OVERTIME_PAY_STORE"'), 'wrangler.toml must bind OVERTIME_PAY_STORE');
  assert.ok(wrangler.includes('new_sqlite_classes = ["OvertimePayStore"]'), 'wrangler.toml must migrate OvertimePayStore');
});
