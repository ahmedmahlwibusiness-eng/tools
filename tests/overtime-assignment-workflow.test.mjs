import test from "node:test";
import assert from "node:assert/strict";
import { deriveAssignmentWorkflowStatus } from "../worker/overtime-store.js";

test("empty review list cannot mark an assignment approved", () => {
  assert.equal(deriveAssignmentWorkflowStatus([]), "pending_review");
});
test("all employees must be approved before assignment is ready to print", () => {
  assert.equal(deriveAssignmentWorkflowStatus([{status:"approved"},{status:"pending_review"}]), "pending_review");
  assert.equal(deriveAssignmentWorkflowStatus([{status:"approved"},{status:"approved"}]), "approved");
});
test("any returned employee moves the assignment to the changes queue", () => {
  assert.equal(deriveAssignmentWorkflowStatus([{status:"approved"},{status:"changes_requested"},{status:"pending_review"}]), "needs_changes");
});
test("after a corrected employee is resubmitted the assignment returns to review", () => {
  assert.equal(deriveAssignmentWorkflowStatus([{status:"approved"},{status:"pending_review"}]), "pending_review");
});

test("assignment review stores a full correction and re-approval history", async () => {
  const { OvertimeStore } = await import("../worker/overtime-store.js");
  const values = new Map();
  const storage = {
    get: async key => values.has(key) ? structuredClone(values.get(key)) : undefined,
    put: async (key, value) => values.set(key, structuredClone(value)),
    transaction: async callback => callback(),
    list: async () => new Map()
  };
  const store = new OvertimeStore({ storage }, {});
  const call = async payload => {
    const response = await store.fetch(new Request("https://store.test/command", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }));
    return { status: response.status, body: await response.json() };
  };
  const actor = { key: "input-user", name: "مدخل البيانات" };
  const workspace = {
    id: "ws_assignment_test",
    company: { name: "شركة اختبار" },
    policy: {},
    employees: [],
    entries: [],
    assignments: [{
      id: "asg_assignment_test", number: "OT-TEST-001",
      department: "الإدارة العامة", fromDate: "2026-12-01", toDate: "2026-12-03",
      title: "اختبار", workflowStatus: "draft", employeeReviews: [], reviewHistory: []
    }]
  };
  const created = await call({ command: "create", workspace, actor });
  assert.equal(created.status, 201);
  const draft = structuredClone(created.body.workspace);
  draft.entries.push({
    id: "entry_assignment_test", employeeId: "employee-1", employeeCode: "10001",
    employeeName: "موظف اختبار", date: "2026-12-01", start: "20:00", end: "23:00",
    hours: 3, amount: 100, currency: "YER", type: "night",
    assignmentId: "asg_assignment_test", note: ""
  });
  const saved = await call({ command: "save", workspace: draft, expectedRevision: draft.revision, actor });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.workspace.entries[0].status, "draft");

  const submitted = await call({ command: "assignment-submit", id: workspace.id, assignmentId: "asg_assignment_test", actor });
  assert.equal(submitted.status, 200);
  assert.equal(submitted.body.assignment.workflowStatus, "pending_review");
  assert.equal(submitted.body.workspace.entries[0].status, "pending_hours");

  const reviewer = { key: "review-user", name: "المراجع" };
  const returned = await call({
    command: "assignment-review", id: workspace.id, assignmentId: "asg_assignment_test",
    employeeId: "employee-1", decision: "return", reason: "يرجى تصحيح وقت الانتهاء.", actor: reviewer
  });
  assert.equal(returned.status, 200);
  assert.equal(returned.body.assignment.workflowStatus, "needs_changes");
  assert.equal(returned.body.assignment.employeeReviews[0].history[1].comment, "يرجى تصحيح وقت الانتهاء.");
  assert.equal(returned.body.workspace.entries[0].status, "rejected_hours");

  const resubmitted = await call({
    command: "assignment-resubmit", id: workspace.id, assignmentId: "asg_assignment_test",
    employeeId: "employee-1", actor
  });
  assert.equal(resubmitted.status, 200);
  assert.equal(resubmitted.body.assignment.workflowStatus, "pending_review");
  assert.equal(resubmitted.body.assignment.employeeReviews[0].history.length, 3);
  assert.equal(resubmitted.body.assignment.employeeReviews[0].history[1].comment, "يرجى تصحيح وقت الانتهاء.");
  assert.equal(resubmitted.body.workspace.entries[0].status, "pending_hours");

  const approved = await call({
    command: "assignment-review", id: workspace.id, assignmentId: "asg_assignment_test",
    employeeId: "employee-1", decision: "approve", actor: reviewer
  });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.assignment.workflowStatus, "approved");
  assert.equal(approved.body.workspace.entries[0].status, "pending_payroll");
  assert.equal(approved.body.assignment.employeeReviews[0].history.length, 4);
});

test("tab notes, returning a tab, bulk approval and approved-record voiding keep an audit trail", async () => {
  const { OvertimeStore } = await import("../worker/overtime-store.js");
  const values = new Map();
  const storage = {
    get: async key => values.has(key) ? structuredClone(values.get(key)) : undefined,
    put: async (key, value) => values.set(key, structuredClone(value)),
    transaction: async callback => callback(),
    list: async () => new Map()
  };
  const store = new OvertimeStore({ storage }, {});
  const call = async payload => {
    const response = await store.fetch(new Request("https://store.test/command", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }));
    return { status: response.status, body: await response.json() };
  };
  const inputActor = { key: "input-user", name: "مدخل البيانات" };
  const reviewer = { key: "review-user", name: "المراجع" };
  const workspace = {
    id: "ws_bulk_review_test",
    company: { name: "شركة اختبار" },
    policy: {},
    employees: [],
    entries: [],
    assignments: [{
      id: "asg_bulk_review_test", number: "OT-TEST-002",
      department: "إدارة الإنتاج", fromDate: "2026-12-01", toDate: "2026-12-03",
      title: "اختبار اعتماد تبويب", workflowStatus: "draft",
      employeeReviews: [], reviewHistory: []
    }]
  };
  const created = await call({ command: "create", workspace, actor: inputActor });
  assert.equal(created.status, 201);
  const draft = structuredClone(created.body.workspace);
  draft.entries = ["employee-1", "employee-2"].map((employeeId, index) => ({
    id: "entry_bulk_" + index, employeeId, employeeCode: "1000" + index,
    employeeName: "موظف " + (index + 1), date: "2026-12-01",
    start: "20:00", end: "23:00", hours: 3, amount: 100 + index,
    currency: "YER", type: "night", assignmentId: "asg_bulk_review_test",
    transportAmount: 0, note: ""
  }));
  const saved = await call({
    command: "save", workspace: draft,
    expectedRevision: draft.revision, actor: inputActor
  });
  assert.equal(saved.status, 200);

  const submitted = await call({
    command: "assignment-submit", id: workspace.id,
    assignmentId: "asg_bulk_review_test", actor: inputActor
  });
  assert.equal(submitted.status, 200);
  assert.equal(submitted.body.assignment.employeeReviews.length, 2);

  const tabNote = await call({
    command: "assignment-tab-review", id: workspace.id,
    assignmentId: "asg_bulk_review_test", decision: "note",
    comment: "يرجى التأكد من وقت انتهاء جميع الموظفين.",
    actor: reviewer
  });
  assert.equal(tabNote.status, 200);
  assert.ok(tabNote.body.assignment.reviewHistory.some(event => event.action === "tab_note"));

  const returned = await call({
    command: "assignment-tab-review", id: workspace.id,
    assignmentId: "asg_bulk_review_test", decision: "return",
    comment: "يوجد خطأ في بيانات الفترة، يرجى المراجعة.",
    actor: reviewer
  });
  assert.equal(returned.status, 200);
  assert.equal(returned.body.assignment.workflowStatus, "needs_changes");
  assert.ok(returned.body.assignment.employeeReviews.every(r => r.status === "changes_requested"));

  for (const employeeId of ["employee-1", "employee-2"]) {
    const resubmitted = await call({
      command: "assignment-resubmit", id: workspace.id,
      assignmentId: "asg_bulk_review_test", employeeId, actor: inputActor
    });
    assert.equal(resubmitted.status, 200);
  }
  const bulkApproved = await call({
    command: "assignment-review-bulk", id: workspace.id,
    assignmentId: "asg_bulk_review_test", actor: reviewer
  });
  assert.equal(bulkApproved.status, 200);
  assert.equal(bulkApproved.body.approvedCount, 2);
  assert.equal(bulkApproved.body.assignment.workflowStatus, "approved");
  assert.ok(bulkApproved.body.workspace.entries.every(r => r.status === "pending_payroll"));

  const voided = await call({
    command: "assignment-void-entry", id: workspace.id,
    entryId: "entry_bulk_0",
    reason: "إدخال مكرر حسب محضر المراجعة.",
    actor: reviewer
  });
  assert.equal(voided.status, 200);
  assert.equal(voided.body.record.status, "voided");
  assert.equal(voided.body.record.voidReason, "إدخال مكرر حسب محضر المراجعة.");
  assert.equal(voided.body.record.voidedBy.name, "المراجع");
  assert.ok(voided.body.record.events.some(e => e.action === "approved_record_voided"));
});

test("individual day review, correction, and department bulk approval stay independent", async () => {
  const { OvertimeStore } = await import("../worker/overtime-store.js");
  const values = new Map();
  const storage = {
    get: async key => values.has(key) ? structuredClone(values.get(key)) : undefined,
    put: async (key, value) => values.set(key, structuredClone(value)),
    transaction: async callback => callback(),
    list: async () => new Map()
  };
  const store = new OvertimeStore({ storage }, {});
  const call = async payload => {
    const response = await store.fetch(new Request("https://store.test/command", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }));
    return { status: response.status, body: await response.json() };
  };
  const inputActor = { key: "input-user", name: "مدخل البيانات" };
  const reviewer = { key: "review-user", name: "المراجع" };
  const assignmentId = "asg_individual_days";
  const workspaceId = "ws_individual_days";
  const workspace = {
    id: workspaceId,
    company: { name: "شركة اختبار" },
    policy: {},
    employees: [],
    entries: [],
    assignments: [{
      id: assignmentId, number: "OT-TEST-DAYS",
      department: "إدارة الحسابات", fromDate: "2026-12-01", toDate: "2026-12-03",
      title: "اختبار مراجعة يومية", workflowStatus: "draft",
      employeeReviews: [], reviewHistory: []
    }]
  };
  const created = await call({ command: "create", workspace, actor: inputActor });
  assert.equal(created.status, 201);
  const draft = structuredClone(created.body.workspace);
  draft.entries = [
    { id: "entry_emp1_day1", employeeId: "employee-1", employeeCode: "10001", employeeName: "موظف أول", date: "2026-12-01", start: "20:00", end: "22:00", hours: 2, amount: 100, currency: "YER", type: "night", assignmentId: assignmentId, note: "" },
    { id: "entry_emp1_day2", employeeId: "employee-1", employeeCode: "10001", employeeName: "موظف أول", date: "2026-12-02", start: "21:00", end: "23:00", hours: 2, amount: 100, currency: "YER", type: "night", assignmentId: assignmentId, note: "" },
    { id: "entry_emp2_day1", employeeId: "employee-2", employeeCode: "10002", employeeName: "موظف ثان", date: "2026-12-01", start: "20:00", end: "22:00", hours: 2, amount: 90, currency: "YER", type: "night", assignmentId: assignmentId, note: "" }
  ];
  const saved = await call({ command: "save", workspace: draft, expectedRevision: draft.revision, actor: inputActor });
  assert.equal(saved.status, 200);

  const submitted = await call({ command: "assignment-submit", id: workspaceId, assignmentId, actor: inputActor });
  assert.equal(submitted.status, 200);
  assert.equal(submitted.body.assignment.employeeReviews.length, 2);

  const dayOneApproved = await call({
    command: "assignment-day-review", id: workspaceId, assignmentId,
    entryId: "entry_emp1_day1", decision: "approve", actor: reviewer
  });
  assert.equal(dayOneApproved.status, 200);
  assert.equal(dayOneApproved.body.record.status, "pending_payroll");

  const dayTwoReturned = await call({
    command: "assignment-day-review", id: workspaceId, assignmentId,
    entryId: "entry_emp1_day2", decision: "return",
    reason: "يرجى تصحيح وقت الانتهاء لهذا اليوم فقط.", actor: reviewer
  });
  assert.equal(dayTwoReturned.status, 200);
  assert.equal(dayTwoReturned.body.record.status, "rejected_hours");
  assert.equal(dayTwoReturned.body.record.assignmentDayChangeRequested, true);
  assert.equal(dayTwoReturned.body.workspace.entries.find(entry => entry.id === "entry_emp1_day1").status, "pending_payroll");
  assert.equal(dayTwoReturned.body.assignment.workflowStatus, "needs_changes");

  const partialBulk = await call({ command: "assignment-review-bulk", id: workspaceId, assignmentId, actor: reviewer });
  assert.equal(partialBulk.status, 200);
  assert.equal(partialBulk.body.approvedDays, 1);
  assert.equal(partialBulk.body.approvedCount, 1);
  assert.equal(partialBulk.body.workspace.entries.find(entry => entry.id === "entry_emp2_day1").status, "pending_payroll");
  assert.equal(partialBulk.body.workspace.entries.find(entry => entry.id === "entry_emp1_day2").status, "rejected_hours");
  assert.equal(partialBulk.body.assignment.workflowStatus, "needs_changes");

  const correctedDayResubmitted = await call({
    command: "submit", id: workspaceId, entryId: "entry_emp1_day2", actor: inputActor
  });
  assert.equal(correctedDayResubmitted.status, 200);
  assert.equal(correctedDayResubmitted.body.record.status, "pending_hours");
  assert.equal(correctedDayResubmitted.body.record.assignmentDayChangeRequested, false);
  assert.equal(correctedDayResubmitted.body.workspace.assignments[0].workflowStatus, "pending_review");

  const correctedDayApproved = await call({
    command: "assignment-day-review", id: workspaceId, assignmentId,
    entryId: "entry_emp1_day2", decision: "approve", actor: reviewer
  });
  assert.equal(correctedDayApproved.status, 200);
  assert.equal(correctedDayApproved.body.record.status, "pending_payroll");
  assert.equal(correctedDayApproved.body.assignment.employeeReviews.find(review => review.employeeId === "employee-1").status, "approved");
  assert.equal(correctedDayApproved.body.assignment.workflowStatus, "approved");
});
