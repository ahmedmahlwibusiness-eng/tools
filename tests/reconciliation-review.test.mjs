import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
globalThis.PX = require("../assets/engine-pdf.js");
const RC = require("../assets/engine-recon.js");

function entry({dir, amount, date, currency="SAR", tokens={}}) {
  return {
    f: 0,
    r: 2,
    date: new Date(date),
    doc: "",
    ref: "",
    desc: "حركة بنكية",
    cur: currency,
    dir,
    c: amount,
    t: tokens
  };
}

const options = {
  tol: 0,
  win: "10",
  same: false,
  splitCur: true,
  conflict: false,
  combo: {on: false, max: 3, win: "off"},
  resid: false
};

test("amount-only match is a candidate, not an automatic clearance", () => {
  const left = [entry({dir: "d", amount: 125000, date: "2026-11-10T00:00:00Z"})];
  const right = [entry({dir: "c", amount: 125000, date: "2026-11-11T00:00:00Z"})];
  const result = RC.match(left, right, options);
  const candidate = result.pairs.find(pair => pair.kind === "amount");

  assert.ok(candidate, "the amount/date similarity should be surfaced for review");
  assert.equal(candidate.conf, "maybe");
  assert.equal(candidate.approved, false);

  const grid = RC.grid(result, {mode: "two", tol: 0, same: false, titles: {}});
  assert.equal(grid.review.length, 1);
  assert.equal(grid.stats[grid.S.review], 1);
  assert.equal(grid.cur.SAR.openL, 125000);
  assert.equal(grid.cur.SAR.openR, 125000);

  RC.approve(result, candidate, true);
  const approved = RC.grid(result, {mode: "two", tol: 0, same: false, titles: {}});
  assert.equal(approved.review.length, 0);
  assert.equal(approved.stats[approved.S.amt], 1);
});

test("invoice/reference match remains automatic when both sides share a strong key", () => {
  const key = {"INV-2026-0042": 4};
  const left = [entry({dir: "d", amount: 42000, date: "2026-11-10T00:00:00Z", tokens: key})];
  const right = [entry({dir: "c", amount: 42000, date: "2026-11-11T00:00:00Z", tokens: key})];
  const result = RC.match(left, right, {...options, win: "off"});
  const exact = result.pairs.find(pair => pair.kind === "exact");

  assert.ok(exact);
  assert.equal(exact.conf, "sure");
  assert.equal(exact.approved, true);
  const grid = RC.grid(result, {mode: "two", tol: 0, same: false, titles: {}});
  assert.equal(grid.review.length, 0);
  assert.equal(grid.stats[grid.S.ok], 1);
});

test("different currencies are not paired when currency separation is enabled", () => {
  const left = [entry({dir: "d", amount: 75000, date: "2026-11-10T00:00:00Z", currency: "SAR"})];
  const right = [entry({dir: "c", amount: 75000, date: "2026-11-10T00:00:00Z", currency: "USD"})];
  const result = RC.match(left, right, options);
  assert.equal(result.pairs.length, 0);
});

test("matching page defaults to conservative mode and keeps manual review controls", async () => {
  const ui = await readFile(new URL("../assets/tools-recon.js", import.meta.url), "utf8");
  assert.match(ui, /win:'off'/);
  assert.match(ui, /combo:'off'/);
  assert.match(ui, /اعتماد هذا الاقتراح/);
  assert.match(ui, /رفض الاقتراح وإعادة الحركات لغير المصفى/);
  assert.match(ui, /مطابقات مؤكدة/);
});

test("OCR page has editable text and table review controls", async () => {
  const ui = await readFile(new URL("../assets/tools.js", import.meta.url), "utf8");
  assert.match(ui, /data-ocr-table/);
  assert.match(ui, /ocr-text-output/);
  assert.match(ui, /data-a="table-fullscreen"/);
  assert.match(ui, /row\[Number\(target\.dataset\.c\)\]=target\.textContent/);
  assert.match(ui, /var rows=tabRows\.map/);
});
