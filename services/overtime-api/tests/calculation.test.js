import test from "node:test";
import assert from "node:assert/strict";
import { calculateOvertimeSegments, summarizeSegments } from "../server/domain/calculation.js";

const basePolicy={
  settings_id:"policy-v1",
  regular_multiplier:"1.50",
  friday_multiplier:"2.00",
  holiday_multiplier:"2.00"
};
const settingsForDate=()=>basePolicy;
const common={
  timeZone:"Asia/Aden",
  hourlyRate:"100.0000",
  currencyCode:"YER",
  departmentId:"dept-a",
  purpose:"تشغيل خط الإنتاج وإنهاء طلبية عاجلة"
};

test("splits a Thursday night shift into Thursday and Friday multiplier segments",()=>{
  const segments=calculateOvertimeSegments({
    ...common,
    startAt:"2026-12-24T19:00:00Z",
    endAt:"2026-12-24T23:00:00Z",
    settingsForDate,
    holidays:[]
  });
  assert.equal(segments.length,2);
  assert.equal(segments[0].workDate,"2026-12-24");
  assert.equal(segments[0].dayType,"regular");
  assert.equal(segments[0].rawHours,"2.0000");
  assert.equal(segments[0].multiplierSnapshot,"1.50");
  assert.equal(segments[0].equivalentHours,"3.0000");
  assert.equal(segments[0].overtimeAmount,"300.00");
  assert.equal(segments[1].workDate,"2026-12-25");
  assert.equal(segments[1].dayType,"friday");
  assert.equal(segments[1].rawHours,"2.0000");
  assert.equal(segments[1].multiplierSnapshot,"2.00");
  assert.equal(segments[1].equivalentHours,"4.0000");
  assert.equal(segments[1].overtimeAmount,"400.00");
  assert.deepEqual(summarizeSegments(segments),{rawHours:"4.0000",equivalentHours:"7.0000",amount:"700.00"});
});

test("holiday classification takes precedence over Friday classification",()=>{
  const segments=calculateOvertimeSegments({
    ...common,
    startAt:"2026-12-25T00:00:00Z",
    endAt:"2026-12-25T02:00:00Z",
    settingsForDate,
    holidays:[{name:"عيد رسمي",start_date:"2026-12-25",end_date:"2026-12-25",department_id:null}]
  });
  assert.equal(segments.length,1);
  assert.equal(segments[0].dayType,"holiday");
  assert.equal(segments[0].holidayName,"عيد رسمي");
  assert.equal(segments[0].multiplierSnapshot,"2.00");
});

test("holiday days and overnight splits are classified for each local date",()=>{
  const segments=calculateOvertimeSegments({
    ...common,
    startAt:"2026-12-24T19:00:00Z",
    endAt:"2026-12-24T23:00:00Z",
    settingsForDate,
    holidays:[{name:"عيد",start_date:"2026-12-25",end_date:"2026-12-26",department_id:null}]
  });
  assert.deepEqual(segments.map(s=>s.dayType),["regular","holiday"]);
  assert.deepEqual(segments.map(s=>s.multiplierSnapshot),["1.50","2.00"]);
});

test("new multiplier policy changes only newly calculated segments",()=>{
  const oldPolicy={...basePolicy,regular_multiplier:"1.50"};
  const newPolicy={...basePolicy,settings_id:"policy-v2",regular_multiplier:"2.00"};
  const input={...common,startAt:"2026-12-20T06:00:00Z",endAt:"2026-12-20T08:00:00Z"};
  const old=calculateOvertimeSegments({...input,settingsForDate:()=>oldPolicy,holidays:[]});
  const next=calculateOvertimeSegments({...input,settingsForDate:()=>newPolicy,holidays:[]});
  assert.equal(old[0].multiplierSnapshot,"1.50");
  assert.equal(old[0].settingsVersionId,"policy-v1");
  assert.equal(old[0].overtimeAmount,"300.00");
  assert.equal(next[0].multiplierSnapshot,"2.00");
  assert.equal(next[0].settingsVersionId,"policy-v2");
  assert.equal(next[0].overtimeAmount,"400.00");
});

test("purpose is mandatory and zero or negative durations are rejected",()=>{
  assert.throws(()=>calculateOvertimeSegments({
    ...common,purpose:"  ",startAt:"2026-12-20T06:00:00Z",endAt:"2026-12-20T08:00:00Z",settingsForDate,holidays:[]
  }),/الغرض/);
  assert.throws(()=>calculateOvertimeSegments({
    ...common,startAt:"2026-12-20T08:00:00Z",endAt:"2026-12-20T08:00:00Z",settingsForDate,holidays:[]
  }),/بعد وقت بدايتها/);
  assert.throws(()=>calculateOvertimeSegments({
    ...common,startAt:"2026-12-20T09:00:00Z",endAt:"2026-12-20T08:00:00Z",settingsForDate,holidays:[]
  }),/بعد وقت بدايتها/);
});

test("manual multiplier override requires a reason and a recorded administrator",()=>{
  const input={...common,startAt:"2026-12-20T06:00:00Z",endAt:"2026-12-20T08:00:00Z",settingsForDate,holidays:[],multiplierOverride:"2.25"};
  assert.throws(()=>calculateOvertimeSegments(input),/سبب تجاوز المعامل/);
  const valid=calculateOvertimeSegments({...input,overrideReason:"حالة تشغيل استثنائية",overrideBy:"admin-id"});
  assert.equal(valid[0].multiplierSnapshot,"2.25");
  assert.equal(valid[0].overrideReason,"حالة تشغيل استثنائية");
  assert.equal(valid[0].overrideBy,"admin-id");
});