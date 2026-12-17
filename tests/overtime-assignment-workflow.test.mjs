import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { deriveAssignmentWorkflowStatus, validateAssignmentGroupStartDates, validateAssignmentTabRemovals } from "../worker/overtime-store.js";

test("legacy duplicate start dates remain editable while new duplicate master tasks are rejected", () => {
  const legacy = [
    { id: "master_old_a", fromDate: "2026-12-08" },
    { id: "master_old_b", fromDate: "2026-12-08" }
  ];
  assert.equal(validateAssignmentGroupStartDates(legacy, structuredClone(legacy)), true);

  assert.throws(
    () => validateAssignmentGroupStartDates(legacy, [
      ...structuredClone(legacy),
      { id: "master_new", fromDate: "2026-12-08" }
    ]),
    error => error && error.status === 409
  );

  assert.throws(
    () => validateAssignmentGroupStartDates(legacy, [
      { id: "master_old_a", fromDate: "2026-12-09" },
      { id: "master_old_b", fromDate: "2026-12-09" }
    ]),
    error => error && error.status === 409
  );

  assert.equal(validateAssignmentGroupStartDates(legacy, [
    { id: "master_old_a", fromDate: "2026-12-09" },
    { id: "master_old_b", fromDate: "2026-12-08" }
  ]), true);

  assert.equal(validateAssignmentGroupStartDates(legacy, [
    ...structuredClone(legacy),
    { id: "master_new", fromDate: "2026-12-09" }
  ]), true);
});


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

test("duplicate historical master tasks merge without losing tabs, reviews, or overtime records", async () => {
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
  const actor = { key: "owner-user", name: "مدير النظام" };
  const workspaceId = "ws_merge_legacy";
  const firstGroup = {
    id: "master_merge_first", number: "OT-20261208-001",
    title: "تكليف ديسمبر", description: "", fromDate: "2026-12-08", toDate: "2026-12-15",
    departments: ["ادارة العامة"], tabIds: ["asg_merge_first"],
    createdAt: "2026-12-08T07:00:00.000Z", reviewHistory: []
  };
  const secondGroup = {
    id: "master_merge_second", number: "OT-20261208-002",
    title: "تكليف ديسمبر (نسخة مكررة)", description: "", fromDate: "2026-12-08", toDate: "2026-12-15",
    departments: ["ادارة الحسابات"], tabIds: ["asg_merge_second"],
    createdAt: "2026-12-08T08:00:00.000Z",
    reviewHistory: [{
      action: "tab_note", actionLabel: "ملاحظة تبويب",
      comment: "تمت مراجعة مستند الإدارة.", at: "2026-12-10T10:00:00.000Z",
      actorName: "المراجع", employeeId: ""
    }]
  };
  const workspace = {
    id: workspaceId, company: { name: "شركة اختبار" }, policy: {}, employees: [],
    revision: 1,
    assignmentGroups: [firstGroup, secondGroup],
    assignments: [
      {
        id: "asg_merge_first", number: "OT-20261208-001-01",
        department: "ادارة العامة", fromDate: firstGroup.fromDate, toDate: firstGroup.toDate,
        title: firstGroup.title, workflowStatus: "pending_review",
        masterAssignmentId: firstGroup.id, masterNumber: firstGroup.number,
        employeeReviews: [{ employeeId: "employee-1", status: "pending_review", history: [] }]
      },
      {
        id: "asg_merge_second", number: "OT-20261208-002-01",
        department: "ادارة الحسابات", fromDate: secondGroup.fromDate, toDate: secondGroup.toDate,
        title: secondGroup.title, workflowStatus: "draft",
        masterAssignmentId: secondGroup.id, masterNumber: secondGroup.number,
        employeeReviews: []
      }
    ],
    entries: [
      {
        id: "entry_merge_first", employeeId: "employee-1", employeeName: "موظف أول",
        date: "2026-12-10", start: "20:00", end: "22:00", hours: 2, amount: 100,
        currency: "YER", type: "night", status: "pending_hours",
        assignmentId: "asg_merge_first", events: []
      },
      {
        id: "entry_merge_second", employeeId: "employee-2", employeeName: "موظف ثان",
        date: "2026-12-11", start: "20:00", end: "22:00", hours: 2, amount: 90,
        currency: "YER", type: "night", status: "draft",
        assignmentId: "asg_merge_second", events: []
      }
    ]
  };
  const sourceEntries = workspace.entries;
  workspace.entries = [];
  const created = await call({ command: "create", workspace, actor });
  assert.equal(created.status, 201);
  const storageKey = "overtime:workspace:" + workspaceId;
  const storedWorkspace = values.get(storageKey);
  storedWorkspace.entries = structuredClone(sourceEntries);
  values.set(storageKey, structuredClone(storedWorkspace));

  const merged = await call({
    command: "assignment-groups-merge-duplicates",
    id: workspaceId,
    actor
  });
  assert.equal(merged.status, 200);
  assert.equal(merged.body.merged.length, 1);
  assert.deepEqual(merged.body.merged[0].mergedNumbers, ["OT-20261208-002"]);
  assert.equal(merged.body.workspace.assignmentGroups.length, 1);

  const master = merged.body.workspace.assignmentGroups[0];
  assert.equal(master.id, "master_merge_first");
  assert.deepEqual(master.tabIds, ["asg_merge_first", "asg_merge_second"]);
  assert.deepEqual(master.departments, ["ادارة العامة", "ادارة الحسابات"]);
  assert.deepEqual(master.mergedFrom, ["OT-20261208-002"]);
  assert.ok(master.reviewHistory.some(event => event.action === "tab_note"));
  assert.ok(master.reviewHistory.some(event => event.action === "legacy_groups_merged"));

  const moved = merged.body.workspace.assignments.find(item => item.id === "asg_merge_second");
  assert.equal(moved.masterAssignmentId, master.id);
  assert.equal(moved.masterNumber, master.number);
  assert.equal(moved.number, "OT-20261208-002-01");
  assert.equal(moved.workflowStatus, "draft");

  assert.equal(merged.body.workspace.entries.length, 2);
  assert.equal(merged.body.workspace.entries.find(entry => entry.id === "entry_merge_first").status, "pending_hours");
  assert.equal(merged.body.workspace.entries.find(entry => entry.id === "entry_merge_second").status, "draft");

  const again = await call({
    command: "assignment-groups-merge-duplicates",
    id: workspaceId,
    actor
  });
  assert.equal(again.status, 409);
  assert.equal(again.body.error, "لا توجد تكليفات رئيسية مكررة تحتاج إلى معالجة.");
});

test("duplicate master merge refuses broken tab links without persisting partial changes", async () => {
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
  const actor = { key: "owner-user", name: "مدير النظام" };
  const workspace = {
    id: "ws_merge_invalid", company: { name: "شركة اختبار" }, policy: {},
    assignmentGroups: [
      { id: "master_invalid_a", number: "A", fromDate: "2026-12-08", toDate: "2026-12-15", departments: ["A"], tabIds: [] },
      { id: "master_invalid_b", number: "B", fromDate: "2026-12-08", toDate: "2026-12-15", departments: ["B"], tabIds: ["asg_invalid_b"] }
    ],
    assignments: [{
      id: "asg_invalid_b", number: "B-01", department: "B",
      fromDate: "2026-12-08", toDate: "2026-12-15",
      masterAssignmentId: "wrong-master", masterNumber: "X",
      workflowStatus: "draft", employeeReviews: []
    }],
    employees: [], entries: []
  };
  const originalAssignments = workspace.assignments;
  workspace.assignments = [{
    id: "asg_invalid_b", number: "B-01", department: "B",
    fromDate: "2026-12-08", toDate: "2026-12-15",
    masterAssignmentId: "wrong-master", masterNumber: "X",
    workflowStatus: "draft", employeeReviews: []
  }];
  const created = await call({ command: "create", workspace, actor });
  assert.equal(created.status, 201);
  const before = values.get("overtime:workspace:ws_merge_invalid");
  const result = await call({ command: "assignment-groups-merge-duplicates", id: workspace.id, actor });
  assert.equal(result.status, 409);
  const after = values.get("overtime:workspace:ws_merge_invalid");
  assert.equal(after.revision, before.revision);
  assert.equal(after.assignmentGroups.length, 2);
  assert.equal(after.assignments[0].masterAssignmentId, "wrong-master");
});


test("a main task reserves its start date even before any department is attached", () => {
  const reserved = {
    id: "master_reserved_date", number: "OT-20261220-001",
    title: "تكليف تجريبي", fromDate: "2026-12-20", toDate: "2026-12-24",
    departments: [], tabIds: []
  };
  assert.equal(validateAssignmentGroupStartDates([], [reserved]), true);
  assert.throws(
    () => validateAssignmentGroupStartDates([reserved], [
      reserved,
      { ...reserved, id: "master_duplicate", number: "OT-20261220-002" }
    ]),
    error => error && error.status === 409
  );
  const attachedLater = {
    ...reserved,
    departments: ["الإنتاج"],
    tabIds: ["assignment_production"]
  };
  assert.equal(validateAssignmentGroupStartDates([reserved], [attachedLater]), true);
});

test("the workspace save route allows draft department tabs to be attached after date reservation", async () => {
  const worker = await readFile(new URL("../worker/index.js", import.meta.url), "utf8");
  assert.ok(worker.includes("const allExistingDraft = existingTabs.every"));
  assert.ok(worker.includes("const allExistingApproved = existingTabs.length > 0"));
  assert.ok(worker.includes("allExistingDraft && newTabs.some"));
  assert.ok(worker.includes("allExistingApproved && newTabs.some"));
  assert.doesNotMatch(worker, /!String\(item\.title \|\| ""\)\.trim\(\) \|\| !departments\.length/);
});


test("an empty draft department can be removed without deleting its master task", () => {
  const master = { id:"master_remove_empty", fromDate:"2026-12-20", departments:["الإنتاج"], tabIds:["tab_production"] };
  const tab = { id:"tab_production", department:"الإنتاج", masterAssignmentId:master.id, workflowStatus:"draft", employeeReviews:[], reviewHistory:[] };
  const next = { ...master, departments:[], tabIds:[] };
  assert.equal(validateAssignmentTabRemovals(master,next,[tab],[],[]),true);
});

test("a department cannot be removed once an employee, hour record, review or approval exists", () => {
  const master = { id:"master_protected", fromDate:"2026-12-20", departments:["الإنتاج"], tabIds:["tab_production"] };
  const tab = { id:"tab_production", department:"الإنتاج", masterAssignmentId:master.id, workflowStatus:"draft", employeeReviews:[], reviewHistory:[] };
  const next = { ...master, departments:[], tabIds:[] };
  const hourRecord = { id:"entry_1", assignmentId:tab.id, employeeId:"employee_1", date:"2026-12-20" };
  assert.throws(() => validateAssignmentTabRemovals(master,next,[tab],[],[hourRecord]), error => error && error.status===409);
  assert.throws(() => validateAssignmentTabRemovals(master,next,[{...tab,employeeReviews:[{employeeId:"employee_1",status:"pending_review"}]}],[],[]), error => error && error.status===409);
  assert.throws(() => validateAssignmentTabRemovals(master,next,[{...tab,workflowStatus:"approved"}],[],[]), error => error && error.status===409);
});

test("a department remains listed while another empty tab still belongs to it", () => {
  const master = { id:"master_shared_department", fromDate:"2026-12-20", departments:["الإنتاج"], tabIds:["tab_a","tab_b"] };
  const a = { id:"tab_a", department:"الإنتاج", masterAssignmentId:master.id, workflowStatus:"draft", employeeReviews:[], reviewHistory:[] };
  const b = { id:"tab_b", department:"الإنتاج", masterAssignmentId:master.id, workflowStatus:"draft", employeeReviews:[], reviewHistory:[] };
  const next = { ...master, tabIds:["tab_b"] };
  assert.equal(validateAssignmentTabRemovals(master,next,[a,b],[b],[]),true);
});


test("archived hour records also permanently protect their department tab", () => {
  const master = { id:"master_archived", fromDate:"2026-12-20", departments:["الإنتاج"], tabIds:["tab_production"] };
  const tab = { id:"tab_production", department:"الإنتاج", masterAssignmentId:master.id, workflowStatus:"draft", employeeReviews:[], reviewHistory:[] };
  const next = { ...master, departments:[], tabIds:[] };
  const archivedEntry = { id:"archived_entry", assignmentId:tab.id, employeeId:"employee_1", deletedAt:"2026-12-21T12:00:00.000Z" };
  assert.throws(() => validateAssignmentTabRemovals(master,next,[tab],[],[archivedEntry]), error => error && error.status===409);
});
