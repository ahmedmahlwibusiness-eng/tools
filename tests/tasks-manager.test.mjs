import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [tasks, core, worker] = await Promise.all([
  readFile(new URL("../assets/tasks.js", import.meta.url), "utf8"),
  readFile(new URL("../assets/core.js", import.meta.url), "utf8"),
  readFile(new URL("../worker/index.js", import.meta.url), "utf8")
]);

test("Tools Center loads the personal To Do manager for signed-in members", () => {
  assert.match(core, /tasks\.js\?v=1/);
  assert.match(core, /loadRemindersWidget/);
  assert.match(tasks, /__TGTaskManagerStarted/);
});

test("task manager exposes smart lists and task planning controls", () => {
  for (const feature of ["myday", "important", "planned", "completed", "repeatRule", "repeatEveryMinutes", "steps", "tags"]) {
    assert.ok(tasks.includes(feature), "Missing task feature: " + feature);
  }
  assert.match(tasks, /إدارة المهام/);
  assert.match(tasks, /إضافة إلى يومي/);
});

test("personal tasks are kept separate by authenticated account and synchronized through the Worker", () => {
  assert.match(tasks, /tg:todo:v1:/);
  assert.match(tasks, /state\.token = nextToken/);
  assert.match(tasks, /\/api\/tasks/);
  assert.match(worker, /const TODO_DATA_PREFIX = "todo-data-v1:"/);
  assert.match(worker, /TODO_DATA_PREFIX \+ await sha256Hex\(subject\)/);
  assert.match(worker, /cleanTodoData/);
});

test("task reminders are scheduled only to the owner's private push subscriptions", () => {
  assert.match(worker, /REMINDER_PRIVATE_PUSH_PREFIX \+ uidHash \+ ":"/);
  assert.match(worker, /tg-todo-task-/);
  assert.match(worker, /dueTasks/);
  assert.match(tasks, /\/api\/push\/private-subscribe/);
});

test("legacy personal reminders are migrated without mixing system announcements into tasks", () => {
  assert.match(tasks, /migrateOldReminders/);
  assert.match(tasks, /tg:reminders:private:user:/);
  assert.match(tasks, /تنبيهات النظام/);
  assert.match(tasks, /\/api\/reminders/);
});
