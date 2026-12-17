import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../overtime-simple.html", import.meta.url), "utf8");
const js = await readFile(new URL("../assets/overtime-lite.js", import.meta.url), "utf8");

test("lightweight overtime page preserves the shared authentication bootstrap", () => {
  assert.match(html, /assets\/config\.js/);
  assert.match(html, /assets\/core\.js/);
  assert.match(html, /TG\.init\(\)/);
  assert.match(html, /assets\/overtime-lite\.js/);
});

test("lightweight overtime UI uses the existing authenticated overtime API", () => {
  assert.match(js, /TG\.getIdToken\(\)/);
  assert.match(js, /TG\.allowedIds\(\)/);
  assert.match(js, /\/api\/permissions/);
  assert.match(js, /\/api\/overtime\/workspaces\/summary/);
  assert.match(js, /\/api\/overtime\/workspaces\//);
  assert.match(js, /assignments\/.*\/entries\/batch/);
  assert.match(js, /assignments\/.*\/submit/);
  assert.match(js, /employees\/.*\/review/);
});

test("lightweight overtime UI does not persist operational data in browser storage", () => {
  assert.doesNotMatch(js, /localStorage|sessionStorage|indexedDB/i);
});

test("lightweight overtime UI exposes the core shared workflows", () => {
  for (const id of [
    "lite-employee-form", "lite-assignment-form", "lite-entry-form",
    "lite-assignments", "lite-entries", "lite-stat-hours", "lite-stat-amount"
  ]) assert.ok(html.includes(id), "missing UI element " + id);
  assert.match(html, /21:30/);
  assert.match(js, /date < assignment\.fromDate \|\| date > assignment\.toDate/);
  assert.match(js, /status === "approved"/);
});

test("workspace writes use server revision checks and refresh on conflict", () => {
  assert.match(js, /"PUT", \{ workspace: next \}/);
  assert.match(js, /status === 409|تعديل مساحة العمل من مستخدم آخر/);
  assert.match(js, /loadWorkspace\(next\.id\)/);
});


test("rendering uses guarded DOM targets instead of unsafe null innerHTML writes", () => {
  assert.match(js, /function setHTML\(id, value\)/);
  assert.match(js, /Missing render target/);
  assert.doesNotMatch(js, /\$\("lite-(employees|assignments|entries|employee-select|assignment-select)"\)\.innerHTML/);
});
