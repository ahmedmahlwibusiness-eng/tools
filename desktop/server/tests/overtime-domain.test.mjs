import test from "node:test";
import assert from "node:assert/strict";
import { calculateShift, canAccessDepartment, summarizeSegments, transitionBatch } from "../src/overtime-domain.mjs";

const settings = [{
  settings_id: "policy-1",
  effective_from: "2020-01-01",
  regular_multiplier: "1.50",
  friday_multiplier: "2.00",
  holiday_multiplier: "2.25"
}];

test("Thursday-to-Friday shift is split and uses the correct multiplier for each date", () => {
  const segments = calculateShift({
    startLocal: "2026-12-17T22:00",
    endLocal: "2026-12-18T02:00",
    timeZone: "Asia/Aden",
    hourlyRate: "100.00",
    currencyCode: "YER",
    purpose: "إكمال أمر إنتاج عاجل",
    settingsRows: settings,
    holidays: []
  });
  assert.equal(segments.length, 2);
  assert.deepEqual(segments.map(x => x.rawHours), ["2.0000","2.0000"]);
  assert.deepEqual(segments.map(x => x.dayType), ["regular","friday"]);
  assert.deepEqual(segments.map(x => x.multiplierSnapshot), ["1.50","2.00"]);
  assert.deepEqual(segments.map(x => x.equivalentHours), ["3.0000","4.0000"]);
  assert.deepEqual(segments.map(x => x.overtimeAmount), ["300.00","400.00"]);
  assert.deepEqual(summarizeSegments(segments), {
    rawHours: "4.0000", equivalentHours: "7.0000", amount: "700.00"
  });
});

test("a public holiday takes priority over Friday classification", () => {
  const segments = calculateShift({
    startLocal: "2026-12-18T00:00",
    endLocal: "2026-12-18T02:00",
    timeZone: "Asia/Aden",
    hourlyRate: "100",
    purpose: "تشغيل خلال عطلة رسمية",
    settingsRows: settings,
    holidays: [{name:"عيد",start_date:"2026-12-18",end_date:"2026-12-18"}]
  });
  assert.equal(segments[0].dayType,"holiday");
  assert.equal(segments[0].multiplierSnapshot,"2.25");
  assert.equal(segments[0].overtimeAmount,"450.00");
});

test("missing overtime purpose and zero-duration shifts are rejected", () => {
  assert.throws(() => calculateShift({
    startLocal:"2026-12-17T22:00",endLocal:"2026-12-17T23:00",
    timeZone:"Asia/Aden",hourlyRate:100,purpose:" ",settingsRows:settings
  }),/الغرض/);
  assert.throws(() => calculateShift({
    startLocal:"2026-12-17T22:00",endLocal:"2026-12-17T22:00",
    timeZone:"Asia/Aden",hourlyRate:100,purpose:"عمل فعلي",settingsRows:settings
  }),/وقت نهاية الوردية/);
});

test("historical settings are selected by each segment date", () => {
  const rows = [
    {...settings[0],regular_multiplier:"1.50"},
    {...settings[0],settings_id:"policy-2",effective_from:"2026-12-18",regular_multiplier:"2.00"}
  ];
  const segments = calculateShift({
    startLocal:"2026-12-17T22:00",endLocal:"2026-12-18T02:00",
    timeZone:"Asia/Aden",hourlyRate:100,purpose:"تنفيذ مهمة متصلة",
    settingsRows:rows,holidays:[]
  });
  assert.deepEqual(segments.map(x=>x.multiplierSnapshot),["1.50","2.00"]);
  assert.deepEqual(segments.map(x=>x.settingsId),["policy-1","policy-2"]);
});

test("approval state machine prevents skipped steps and requires return reasons", () => {
  assert.throws(() => transitionBatch("draft","approve","auditor"),/غير مسموح/);
  assert.throws(() => transitionBatch("pending_admin","return","admin_affairs"," "),/سبب الإرجاع/);
  assert.equal(transitionBatch("draft","submit","department_head").status,"pending_admin");
  assert.equal(transitionBatch("pending_admin","approve","admin_affairs").status,"pending_audit");
  assert.equal(transitionBatch("pending_audit","approve","auditor").status,"approved_for_print");
});

test("department head scope is restricted to the assigned department", () => {
  assert.equal(canAccessDepartment("department_head","dept-a","dept-a"),true);
  assert.equal(canAccessDepartment("department_head","dept-a","dept-b"),false);
  assert.equal(canAccessDepartment("admin_affairs",null,"dept-b"),true);
  assert.equal(canAccessDepartment("auditor",null,"dept-b"),true);
});