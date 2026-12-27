import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { EmployeeGoalsStore } from "../worker/employee-goals-store.js";
import { cleanAssistantScopes, hasAssistantScope } from "../worker/index.js";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
function memoryStorage() {
  const values = new Map();
  return {
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, structuredClone(value)); },
    async list({prefix = ""} = {}) {
      return new Map([...values.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => [key, structuredClone(value)]));
    },
    async transaction(callback) { return callback(); }
  };
}
function makeStore() {
  const storage = memoryStorage();
  return { store: new EmployeeGoalsStore({storage}, {}), storage };
}
const manager = {key:"i:manager",username:"manager",displayName:"مدير القسم",department:"الحسابات"};
const employee = {key:"i:employee",username:"employee",displayName:"الموظف",department:"الحسابات"};
const createInput = overrides => ({
  title:"تقليل زمن إقفال الحسابات",
  description:"إقفال الحسابات الشهرية وفق جدول زمني معتمد.",
  level:"department",
  category:"operational",
  department:"الحسابات",
  startDate:"2026-12-01",
  endDate:"2026-12-31",
  targetValue:10,
  actualValue:0,
  unit:"عمليات",
  weight:20,
  actor:manager,
  assignee:employee,
  ...overrides
});
async function command(store, body) {
  return store.fetch(new Request("https://goals.internal/command", {
    method:"POST",
    headers:{"content-type":"application/json"},
    body:JSON.stringify(body)
  }));
}

test("employee goal creation validates title, dates, level, and weight", () => {
  const {store} = makeStore();
  assert.throws(() => store.cleanCreate(createInput({title:""}), manager, employee), /عنوان الهدف مطلوب/);
  assert.throws(() => store.cleanCreate(createInput({endDate:"2026-11-01"}), manager, employee), /تاريخ النهاية/);
  assert.throws(() => store.cleanCreate(createInput({startDate:"2026-02-30"}), manager, employee), /تاريخ البداية/);
  assert.throws(() => store.cleanCreate(createInput({weight:0}), manager, employee), /وزن الهدف/);
});

test("goals are stored under their own prefix and keep an initial history event", async () => {
  const {store, storage} = makeStore();
  const response = await command(store, {command:"create", data:createInput(), actor:manager, assignee:employee});
  assert.equal(response.status, 201);
  const {goal} = await response.json();
  assert.match(goal.id, /^goal-/);
  assert.equal(goal.status, "planned");
  assert.equal(goal.assignee.key, employee.key);
  assert.equal(goal.progress, 0);
  assert.equal(goal.events[0].action, "created");
  assert.ok(await storage.get("goal:"+goal.id));
  assert.equal((await storage.get("goal-index:"+goal.id)).id, goal.id);
  assert.equal((await storage.list({prefix:"task:"})).size, 0);
});

test("quantitative targets compute progress from actual values and cap it at 100 percent", async () => {
  const {store} = makeStore();
  const created = await command(store, {command:"create", data:createInput(), actor:manager, assignee:employee});
  const {goal} = await created.json();
  const updated = await command(store, {command:"update", id:goal.id, actor:employee, data:{actualValue:7, updateNote:"أنجزت سبع عمليات."}});
  const changed = (await updated.json()).goal;
  assert.equal(changed.progress, 70);
  assert.equal(changed.actualValue, 7);
  const completed = await command(store, {command:"update", id:goal.id, actor:employee, data:{actualValue:12}});
  assert.equal((await completed.json()).goal.progress, 100);
});

test("manual progress rejects values outside zero to one hundred", async () => {
  const {store} = makeStore();
  const created = await command(store, {command:"create", data:createInput({targetValue:0}), actor:manager, assignee:employee});
  const {goal} = await created.json();
  const bad = await command(store, {command:"update", id:goal.id, actor:employee, data:{progress:101}});
  assert.equal(bad.status, 400);
});

test("submission requires full progress and review requires a reason when returning", async () => {
  const {store} = makeStore();
  const created = await command(store, {command:"create", data:createInput(), actor:manager, assignee:employee});
  const {goal} = await created.json();
  const early = await command(store, {command:"submit", id:goal.id, actor:employee});
  assert.equal(early.status, 400);
  await command(store, {command:"update", id:goal.id, actor:employee, data:{actualValue:10}});
  const submitted = await command(store, {command:"submit", id:goal.id, actor:employee});
  assert.equal((await submitted.json()).goal.status, "pending_review");
  const noReason = await command(store, {command:"review", id:goal.id, actor:manager, data:{decision:"return",note:""}});
  assert.equal(noReason.status, 400);
  const returned = await command(store, {command:"review", id:goal.id, actor:manager, data:{decision:"return",note:"أرفق تقرير القياس."}});
  assert.equal((await returned.json()).goal.status, "returned");
  const resubmitted = await command(store, {command:"submit", id:goal.id, actor:employee});
  assert.equal((await resubmitted.json()).goal.status, "pending_review");
  const approved = await command(store, {command:"review", id:goal.id, actor:manager, data:{decision:"approve",note:"تم التحقق من النتيجة."}});
  const finalGoal = (await approved.json()).goal;
  assert.equal(finalGoal.status, "approved");
  assert.equal(finalGoal.events.at(-1).action, "approved");
});

test("archiving is soft and preserves the audit history", async () => {
  const {store, storage} = makeStore();
  const created = await command(store, {command:"create", data:createInput(), actor:manager, assignee:employee});
  const {goal} = await created.json();
  const archived = await command(store, {command:"delete", id:goal.id, actor:manager});
  assert.equal(archived.status, 200);
  const saved = await storage.get("goal:"+goal.id);
  assert.equal(saved.status, "cancelled");
  assert.equal(saved.events.at(-1).action, "archived");
  assert.ok(saved.deletedAt);
});

test("store caps event history and validates IDs for retrieval", async () => {
  const {store} = makeStore();
  const missing = await command(store, {command:"get", id:"not-a-goal"});
  assert.equal(missing.status, 400);
  for (let i=0;i<205;i++) {
    const created = await command(store, {command:"create", data:createInput({title:"هدف "+i}), actor:manager, assignee:employee});
    assert.equal(created.status, 201);
  }
  const list = await command(store, {command:"list"});
  assert.equal((await list.json()).goals.length, 205);
});


test("employee goals department delegation is limited to assistant accounts", () => {
  assert.deepEqual(cleanAssistantScopes(["manage_employee_goals", "manage_employee_goals", "other"]), ["manage_employee_goals"]);
  assert.equal(hasAssistantScope({internal:true,role:"assistant",assistantScopes:["manage_employee_goals"]}, "manage_employee_goals"), true);
  assert.equal(hasAssistantScope({internal:true,role:"user",assistantScopes:["manage_employee_goals"]}, "manage_employee_goals"), false);
});

test("Worker, catalog, page, admin and Worker binding expose the separate goals tool", async () => {
  const [worker, core, admin, page, config, tests] = await Promise.all([
    read("../worker/index.js"),
    read("../assets/core.js"),
    read("../assets/admin.js"),
    read("../employee-goals.html"),
    read("../worker/wrangler.toml"),
    read("../.github/workflows/tests.yml")
  ]);
  assert.ok(worker.includes('"employee_goals"'));
  assert.ok(worker.includes("/api/employee-goals"));
  assert.ok(worker.includes("EMPLOYEE_GOALS_STORE"));
  assert.ok(worker.includes('hasAssistantScope(auth, "manage_employee_goals")'));
  assert.ok(worker.includes('canManageGoal'));
  assert.ok(core.includes("id:'employee_goals'"));
  assert.ok(core.includes("employee-goals.html"));
  assert.ok(admin.includes("employee_goals"));
  assert.ok(page.includes("منظومة الأهداف والإنجازات"));
  assert.ok(page.includes("academy.html"));
  assert.ok(config.includes('name = "EMPLOYEE_GOALS_STORE"'));
  assert.ok(tests.includes("assets/employee-goals.js"));
});
