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
