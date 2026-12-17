import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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

function workspace(id, name) {
  return {
    id,
    company: { name, branch: "الفرع الرئيسي", address: "عنوان الشركة", currency: "YER" },
    brand: { primary: "#123456", secondary: "#abcdef", heading: "#222222", logoData: "data:image/png;base64,AAAA", showLogo: true },
    policy: { factors: { ordinary: 1.5, night: 2, rest: 2, holiday: 2 }, monthDivisor: 30, dailyHours: 8, ramadanHours: 6, dailyLimit: 12, ramadan: false },
    employees: [{ id: "employee_1", code: "10001", name: "أحمد", salary: 120000, currency: "YER" }],
    entries: [{
      id: "entry_1", employeeId: "employee_1", employeeName: "أحمد",
      date: "2026-12-10", start: "20:00", end: "22:00", hours: 2,
      amount: 1500, currency: "YER", status: "approved", assignmentId: "assignment_1",
      events: [{ action: "approved", at: "2026-12-10T10:00:00Z", actorName: "المراجع" }]
    }],
    deletedEntries: [{ id: "deleted_1", employeeName: "موظف سابق", hours: 1, amount: 200 }],
    assignments: [{
      id: "assignment_1", number: "OT-001-01", department: "الحسابات",
      masterAssignmentId: "group_1", workflowStatus: "approved",
      employeeReviews: [{ employeeId: "employee_1", status: "approved" }],
      reviewHistory: [{ action: "approved", actorName: "المراجع" }]
    }],
    assignmentGroups: [{
      id: "group_1", number: "OT-001", fromDate: "2026-12-10", toDate: "2026-12-11",
      departments: ["الحسابات"], tabIds: ["assignment_1"],
      reviewHistory: [{ action: "approved", actorName: "المراجع" }]
    }],
    systemEvents: [{ action: "workspace_saved", at: "2026-12-10T10:00:00Z", actorName: "المدير" }]
  };
}

test("reset clears one company's operational data but preserves the database record, company profile and settings", async () => {
  const { store, values } = makeStore();
  const actor = { key: "system-admin", name: "مدير النظام" };
  const target = workspace("company_to_reset", "شركة الاختبار");
  const other = workspace("company_to_keep", "شركة أخرى");

  target.customSettings = { retainForFuture: true, payrollMode: "monthly" };
  const first = await call(store, { command: "create", workspace: target, actor });
  const second = await call(store, { command: "create", workspace: other, actor });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const beforeReset = values.get("overtime:workspace:" + target.id);
  beforeReset.deletedEntries = [{ id: "archive_1", employeeName: "موظف مؤرشف", date: "2026-11-01", amount: 300 }];
  beforeReset.systemEvents = beforeReset.systemEvents.concat(Array.from({ length: 305 }, (_, index) => ({
    action: "historic_event_" + index, details: "سجل سابق محفوظ " + index
  })));
  values.set("overtime:workspace:" + target.id, beforeReset);

  const reset = await call(store, {
    command: "reset-workspace",
    id: target.id,
    expectedRevision: 1,
    confirmCompanyName: "شركة الاختبار",
    actor
  });

  assert.equal(reset.status, 200);
  assert.deepEqual(reset.body.cleared, {
    entries: 1, assignments: 1, assignmentGroups: 1
  });
  assert.deepEqual(reset.body.preserved, {
    employees: 1, deletedEntries: 1, systemEvents: 306
  });
  const current = reset.body.workspace;
  assert.equal(current.id, target.id);
  assert.equal(current.revision, 2);
  assert.deepEqual(current.company, beforeReset.company);
  assert.deepEqual(current.brand, beforeReset.brand);
  assert.deepEqual(current.policy, beforeReset.policy);
  assert.deepEqual(current.employees, beforeReset.employees);
  assert.deepEqual(current.entries, []);
  assert.deepEqual(current.deletedEntries, beforeReset.deletedEntries);
  assert.deepEqual(current.assignments, []);
  assert.deepEqual(current.assignmentGroups, []);
  assert.deepEqual(current.customSettings, beforeReset.customSettings);
  assert.equal(current.systemEvents.length, beforeReset.systemEvents.length + 1);
  assert.equal(current.systemEvents[0].action, "workspace_created");
  assert.equal(current.systemEvents[305].action, "historic_event_304");
  assert.equal(current.systemEvents.at(-1).action, "workspace_reset");
  assert.match(current.systemEvents.at(-1).details, /تم تصفير سجلات العمل الإضافي/);

  assert.ok(values.has("overtime:workspace:company_to_reset"), "the selected company database row must remain");
  assert.ok(values.has("overtime:workspace:company_to_keep"), "other company rows must remain");
  const storedAfterReset = values.get("overtime:workspace:company_to_reset");
  assert.equal(storedAfterReset.employees[0].name, "أحمد");
  assert.equal(storedAfterReset.deletedEntries.length, 1);
  assert.equal(storedAfterReset.customSettings.retainForFuture, true);
  const otherCurrent = await call(store, { command: "get", id: other.id });
  assert.equal(otherCurrent.body.workspace.employees.length, 1);
  assert.equal(otherCurrent.body.workspace.entries.length, 1);
});

test("reset rejects an incorrect company name without changing any stored data", async () => {
  const { store, values } = makeStore();
  const actor = { key: "system-admin", name: "مدير النظام" };
  const target = workspace("company_wrong_name", "شركة صحيحة");
  const created = await call(store, { command: "create", workspace: target, actor });
  assert.equal(created.status, 201);
  const before = values.get("overtime:workspace:" + target.id);

  const result = await call(store, {
    command: "reset-workspace", id: target.id,
    expectedRevision: 1, confirmCompanyName: "اسم خاطئ", actor
  });
  assert.equal(result.status, 400);
  const after = values.get("overtime:workspace:" + target.id);
  assert.deepEqual(after, before);
});

test("reset rejects stale workspace revisions without deleting data", async () => {
  const { store, values } = makeStore();
  const actor = { key: "system-admin", name: "مدير النظام" };
  const target = workspace("company_stale_reset", "شركة قديمة");
  await call(store, { command: "create", workspace: target, actor });
  const current = values.get("overtime:workspace:" + target.id);
  current.revision = 2;
  current.company.name = "اسم أحدث";
  values.set("overtime:workspace:" + target.id, current);

  const result = await call(store, {
    command: "reset-workspace", id: target.id,
    expectedRevision: 1, confirmCompanyName: "شركة قديمة", actor
  });
  assert.equal(result.status, 409);
  const after = values.get("overtime:workspace:" + target.id);
  assert.equal(after.company.name, "اسم أحدث");
  assert.equal(after.employees.length, 1);
});

test("workspace reset UI is system-admin-only, backs up first and requires typing the company name", async () => {
  const html = await readFile(new URL("../overtime.html", import.meta.url), "utf8");
  const client = await readFile(new URL("../assets/overtime.js", import.meta.url), "utf8");
  const worker = await readFile(new URL("../worker/index.js", import.meta.url), "utf8");

  assert.ok(html.includes('id="ot-reset-workspace-dialog"'));
  assert.ok(html.includes('id="ot-reset-confirm-company"'));
  assert.ok(html.includes('id="ot-reset-workspace-confirm"'));
  assert.ok(client.includes('reset.className="btn danger"'));
  assert.ok(client.includes("if(!isOvertimeSystemAdmin()||!state.permissions.overtime_manage_workspaces)"));
  assert.ok(client.includes("var backupOutput=await createExcelBackup(fresh)"));
  assert.ok(client.includes('"/reset-workspace"'));
  const store = await readFile(new URL("../worker/overtime-store.js", import.meta.url), "utf8");
  assert.ok(store.includes("const reset = clone(previous);"));
  assert.ok(html.includes("ستبقى قاعدة الموظفين"));
  assert.doesNotMatch(html, /سيُحذف الموظفون/);
  assert.ok(client.includes("confirmCompanyName:pending.companyName"));
  assert.ok(worker.includes("/reset-workspace"));
  assert.ok(worker.includes('requireOvertimePermission(context, "overtime_delete")'));
  assert.ok(worker.includes('requireOvertimePermission(context, "overtime_manage_policy")'));
  assert.ok(worker.includes('requireOvertimePermission(context, "overtime_manage_brand")'));
});
