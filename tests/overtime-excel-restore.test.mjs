import test from "node:test";
import assert from "node:assert/strict";
import { OvertimeStore } from "../worker/overtime-store.js";

function makeStore() {
  const values = new Map();
  const storage = {
    get: async key => values.has(key) ? structuredClone(values.get(key)) : undefined,
    put: async (key, value) => values.set(key, structuredClone(value)),
    transaction: async callback => callback(),
    list: async ({ prefix = "" } = {}) => new Map(
      Array.from(values.entries()).filter(([key]) => key.startsWith(prefix))
    )
  };
  return { store: new OvertimeStore({ storage }, {}), values };
}

async function call(store, payload) {
  const response = await store.fetch(new Request("https://store.test/command", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  }));
  return { status: response.status, body: await response.json() };
}

function backupWorkspace() {
  return {
    id: "company_excel_restore",
    company: { name: "شركة الاستعادة", branch: "الفرع الرئيسي", currency: "YER" },
    brand: { primary: "#24496a", secondary: "#a57e42", heading: "#19364f", logoData: "data:image/png;base64,AAAA" },
    policy: { factors: { ordinary: 1.5, night: 2, rest: 2, holiday: 2 }, dailyHours: 8 },
    employees: [{
      id: "employee_1", code: "10001", name: "موظف النسخة", salary: 120000,
      currency: "YER", history: [{ action: "manual-update", at: "2026-12-10T10:00:00Z", by: "المدير" }]
    }],
    assignmentGroups: [{
      id: "group_1", number: "OT-20261210-001", title: "تكليف ديسمبر",
      fromDate: "2026-12-10", toDate: "2026-12-15", departments: ["ادارة الحسابات"],
      tabIds: ["assignment_1"], mergedFrom: ["OT-20261210-002"],
      reviewHistory: [{ action: "tab_note", at: "2026-12-11T08:00:00Z", actorName: "المراجع", comment: "تمت المراجعة" }]
    }],
    assignments: [{
      id: "assignment_1", number: "OT-20261210-001-01", department: "ادارة الحسابات",
      masterAssignmentId: "group_1", masterNumber: "OT-20261210-001",
      workflowStatus: "approved",
      employeeReviews: [{
        employeeId: "employee_1", status: "approved",
        history: [{ action: "approved", at: "2026-12-12T10:00:00Z", actorName: "المراجع", comment: "اعتماد" }]
      }],
      reviewHistory: [{ action: "approved", at: "2026-12-12T10:00:00Z", actorName: "المراجع" }]
    }],
    entries: [{
      id: "entry_1", employeeId: "employee_1", employeeName: "موظف النسخة",
      date: "2026-12-12", start: "20:00", end: "22:00", hours: 2,
      amount: 1500, currency: "YER", status: "approved",
      hoursApprovedAt: "2026-12-12T10:00:00Z", payrollApprovedAt: "2026-12-13T10:00:00Z",
      assignmentId: "assignment_1",
      events: [{ action: "hours_approved", at: "2026-12-12T10:00:00Z", actorName: "المراجع", details: "تم اعتماد الساعات" }]
    }],
    deletedEntries: [{
      id: "entry_deleted_1", employeeId: "employee_1", employeeName: "موظف محذوف",
      date: "2026-12-09", hours: 1, amount: 500, currency: "YER",
      deletedAt: "2026-12-10T12:00:00Z", deletedBy: { key: "manager", name: "مدير النظام" },
      events: [{ action: "deleted", at: "2026-12-10T12:00:00Z", actorName: "مدير النظام", details: "سبب الحذف" }]
    }],
    systemEvents: [{ action: "previous_restore", at: "2026-12-01T10:00:00Z", actorKey: "admin", actorName: "مدير سابق", details: "سجل قديم" }],
    revision: 7,
    createdAt: "2026-12-01T08:00:00Z",
    createdBy: "منشئ الشركة"
  };
}

test("Excel restore recreates a full workspace and records the restoration in the database", async () => {
  const { store, values } = makeStore();
  const backup = backupWorkspace();
  const result = await call(store, {
    command: "restore-from-excel",
    id: backup.id,
    workspace: backup,
    expectedRevision: 0,
    backupExportedAt: "2026-12-14T08:00:00Z",
    backupFileName: "نسخة ديسمبر.xlsx",
    actor: { key: "owner-key", name: "مدير النظام" }
  });

  assert.equal(result.status, 200);
  assert.equal(result.body.created, true);
  assert.equal(result.body.workspace.revision, 1);
  assert.equal(result.body.workspace.company.name, "شركة الاستعادة");
  assert.equal(result.body.workspace.brand.logoData, backup.brand.logoData);
  assert.equal(result.body.workspace.employees[0].history[0].action, "manual-update");
  assert.equal(result.body.workspace.assignmentGroups[0].mergedFrom[0], "OT-20261210-002");
  assert.equal(result.body.workspace.assignments[0].workflowStatus, "approved");
  assert.equal(result.body.workspace.assignments[0].employeeReviews[0].history[0].comment, "اعتماد");
  assert.equal(result.body.workspace.entries[0].status, "approved");
  assert.equal(result.body.workspace.entries[0].events[0].action, "hours_approved");
  assert.equal(result.body.workspace.deletedEntries[0].deletedBy.name, "مدير النظام");
  assert.equal(result.body.workspace.deletedEntries[0].events[0].details, "سبب الحذف");
  assert.ok(result.body.workspace.systemEvents.some(event => event.action === "restored_from_excel"));
  assert.equal(values.get("overtime:workspace:company_excel_restore").entries[0].payrollApprovedAt, "2026-12-13T10:00:00Z");
});

test("Excel restore replaces the selected workspace atomically and preserves existing and imported audit history", async () => {
  const { store } = makeStore();
  const actor = { key: "owner-key", name: "مدير النظام" };
  const initial = backupWorkspace();
  const first = await call(store, {
    command: "restore-from-excel", id: initial.id, workspace: initial,
    expectedRevision: 0, backupExportedAt: "2026-12-14T08:00:00Z", actor
  });
  assert.equal(first.status, 200);

  const priorDatabaseEvent = {
    action: "database_only_event", at: "2026-12-15T08:00:00Z",
    actorKey: "finance-key", actorName: "المالية", details: "حدث بعد النسخة"
  };
  const nextBackup = backupWorkspace();
  nextBackup.company.name = "اسم الشركة في النسخة السابقة";
  nextBackup.entries[0].amount = 999;
  nextBackup.systemEvents.push(priorDatabaseEvent);

  const restored = await call(store, {
    command: "restore-from-excel", id: nextBackup.id, workspace: nextBackup,
    expectedRevision: 1, backupExportedAt: "2026-12-14T08:00:00Z",
    backupFileName: "backup.xlsx", actor
  });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.created, false);
  assert.equal(restored.body.workspace.revision, 2);
  assert.equal(restored.body.workspace.company.name, "اسم الشركة في النسخة السابقة");
  assert.equal(restored.body.workspace.entries[0].amount, 999);
  assert.ok(restored.body.workspace.systemEvents.some(event => event.action === "database_only_event"));
  assert.ok(restored.body.workspace.systemEvents.filter(event => event.action === "restored_from_excel").length >= 2);
});

test("Excel restore refuses stale revisions without overwriting newer database changes", async () => {
  const { store } = makeStore();
  const actor = { key: "owner-key", name: "مدير النظام" };
  const backup = backupWorkspace();
  const first = await call(store, {
    command: "restore-from-excel", id: backup.id, workspace: backup,
    expectedRevision: 0, actor
  });
  assert.equal(first.status, 200);

  const stale = backupWorkspace();
  stale.company.name = "نسخة قديمة لا يجب أن تستبدل أحدث البيانات";
  const result = await call(store, {
    command: "restore-from-excel", id: stale.id, workspace: stale,
    expectedRevision: 0, actor
  });
  assert.equal(result.status, 409);
  assert.match(result.body.error, /تغيرت بيانات الشركة/);
  const current = await call(store, { command: "get", id: backup.id });
  assert.equal(current.body.workspace.company.name, "شركة الاستعادة");
  assert.equal(current.body.workspace.revision, 1);
});

test("Excel restore rejects a mismatched workspace id and an incomplete workbook payload", async () => {
  const { store } = makeStore();
  const backup = backupWorkspace();
  const mismatch = await call(store, {
    command: "restore-from-excel", id: "different_id", workspace: backup,
    expectedRevision: 0, actor: { key: "owner" }
  });
  assert.equal(mismatch.status, 400);

  const incomplete = await call(store, {
    command: "restore-from-excel", id: backup.id,
    workspace: { id: backup.id, company: backup.company, entries: [] },
    expectedRevision: 0, actor: { key: "owner" }
  });
  assert.equal(incomplete.status, 400);
});

test("database logs workspace creation and every central save", async () => {
  const { store } = makeStore();
  const actor = { key: "owner-key", name: "مدير النظام" };
  const workspace = {
    id: "company_event_log",
    company: { name: "شركة سجل العمليات", currency: "YER" },
    employees: [], entries: [], assignments: [], assignmentGroups: [],
    policy: {}, brand: {}
  };
  const created = await call(store, { command: "create", workspace, actor });
  assert.equal(created.status, 201);
  assert.ok(created.body.workspace.systemEvents.some(event => event.action === "workspace_created"));

  const update = structuredClone(created.body.workspace);
  update.company.name = "اسم محدث";
  const saved = await call(store, {
    command: "save", workspace: update, expectedRevision: 1, actor
  });
  assert.equal(saved.status, 200);
  assert.ok(saved.body.workspace.systemEvents.some(event => event.action === "workspace_created"));
  assert.ok(saved.body.workspace.systemEvents.some(event => event.action === "workspace_saved"));
  assert.equal(saved.body.workspace.systemEvents.at(-1).actorName, "مدير النظام");
});
