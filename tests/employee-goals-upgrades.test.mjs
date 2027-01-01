import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("employee-goals.js has zero innerHTML, alert, and confirm calls", async () => {
  const js = await read("../assets/employee-goals.js");
  assert.equal(js.includes(".innerHTML"), false, "innerHTML must not be used");
  assert.equal(/\balert\s*\(/.test(js), false, "alert() must not be used");
  assert.equal(/\bconfirm\s*\(/.test(js), false, "confirm() must not be used");
  assert.ok(js.includes("eg-detail-status"), "inline detail status element expected");
  assert.ok(js.includes("function openConfirmDialog("), "native dialog confirmation helper expected");
});

test("employee-goals wires dueSoon, clickable KPI cards, and weight-sum indicator", async () => {
  const js = await read("../assets/employee-goals.js");
  const html = await read("../employee-goals.html");
  const css = await read("../assets/employee-goals.css");

  const dueSoonCalls = js.match(/\bdueSoon\b/g) || [];
  assert.ok(dueSoonCalls.length >= 3, "dueSoon must be both defined and invoked");
  assert.ok(js.includes("data-stat-filter"));
  assert.ok(js.includes("aria-pressed"));
  assert.ok(js.includes("renderWeightIndicator"));
  assert.ok(js.includes("is-overdue"));

  assert.ok(html.includes('id="eg-weight-indicator"'));
  assert.ok(html.includes('value="due_soon"'));
  assert.ok(css.includes(".eg-stat.is-active"));
  assert.ok(css.includes(".eg-card.is-overdue"));
  assert.ok(css.includes(".eg-weight-indicator.is-exact"));
  assert.ok(css.includes(".eg-weight-indicator.is-warn"));
});

test("employee-goals.html includes extra filter controls and bumped cache versions", async () => {
  const html = await read("../employee-goals.html");
  assert.ok(html.includes('id="eg-category-filter"'));
  assert.ok(html.includes('id="eg-dept-filter"'));
  assert.ok(html.includes('id="eg-assignee-filter"'));
  assert.ok(html.includes('id="eg-hide-closed"'));
  assert.ok(html.includes("assets/employee-goals.css?v=2"));
  assert.ok(html.includes("assets/employee-goals.js?v=2"));
});
