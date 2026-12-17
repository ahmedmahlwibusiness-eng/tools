import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile(new URL("../overtime.html", import.meta.url), "utf8");
const client = await readFile(new URL("../assets/overtime.js", import.meta.url), "utf8");
const assignments = await readFile(new URL("../assets/overtime-assignments.js", import.meta.url), "utf8");
const css = await readFile(new URL("../assets/overtime.css", import.meta.url), "utf8");

test("overtime client scripts parse after the card-layout changes", () => {
  assert.doesNotThrow(() => new vm.Script(client));
  assert.doesNotThrow(() => new vm.Script(assignments));
});

test("every overtime table receives vertical field labels from its actual column heading", () => {
  assert.match(client, /function labelOvertimeCardTables\(/);
  assert.match(client, /cell\.setAttribute\("data-label",label\)/);
  assert.match(client, /cell\.setAttribute\("aria-label",label/);
  assert.match(client, /new MutationObserver/);
  assert.match(css, /\.ot-table tbody td:before\{content:attr\(data-label\)/);
  assert.match(css, /\.ot-table tbody tr\{display:grid/);
});

test("the overtime screens prevent horizontal overflow and use responsive card grids", () => {
  assert.match(css, /html,body\{max-width:100%;overflow-x:clip\}/);
  assert.match(css, /\.ot-table tbody\{display:grid/);
  assert.match(css, /@media\(max-width:700px\)/);
  assert.match(css, /@media\(max-width:390px\)/);
  assert.ok(css.includes(".ot-assignment-matrix-wrap{max-height:none;overflow:visible}"));
  assert.ok(css.includes(".ot-assignment-table,.ot-assignment-batch-table,.ot-assignment-matrix{display:block;width:100%;max-width:100%;min-width:0"));
  assert.match(css, /\.ot-table tbody tr,\s*\.ot-assignment-matrix tbody tr,\s*\.ot-assignment-batch-table tbody tr\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css, /\.ot-import-preview table tbody tr\{grid-template-columns:minmax\(0,1fr\)\}/);
});

test("all overtime record lists use one primary vertical column with field values underneath labels", () => {
  for (const selector of [
    ".ot-table tbody,",
    ".ot-assignment-matrix tbody,",
    ".ot-assignment-batch-table tbody,",
    ".ot-deleted-records .ot-table tbody,",
    ".ot-import-preview table tbody"
  ]) assert.ok(css.includes(selector), "missing single-column container " + selector);
  for (const selector of [
    ".ot-table tbody tr,",
    ".ot-assignment-matrix tbody tr,",
    ".ot-assignment-batch-table tbody tr,",
    ".ot-review-day-table tbody tr,",
    ".ot-import-preview table tbody tr{"
  ]) assert.ok(css.includes(selector), "missing stacked record selector " + selector);
  assert.ok(css.includes("grid-template-columns:minmax(0,1fr)!important;"));
  assert.ok(css.includes(".ot-review-days>div{grid-template-columns:minmax(0,1fr)!important}"));
  assert.ok(css.includes(".ot-table tbody td:before{content:attr(data-label)"));
});

test("large employee and cumulative assignment lists have live search controls", () => {
  for (const id of ["ot-employee-list-search", "ot-assignment-matrix-search", "ot-employee-list-count"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(client, /\$\("ot-employee-list-search"\)\.addEventListener\("input",renderEmployees\)/);
  assert.match(assignments, /\$\("ot-assignment-matrix-search"\)\.addEventListener\("input"/);
});

test("legacy duplicate assignments can be repaired from the screen without deleting their child tabs", () => {
  assert.match(html, /id="ot-assignment-merge-duplicates"/);
  assert.match(assignments, /function duplicateMasterSets\(/);
  assert.match(assignments, /assignment-groups\/merge-duplicates/);
  assert.match(assignments, /معالجة .* تاريخ مكرر وضم التبويبات/);
});

test("mobile cards retain the original table data and action controls", () => {
  assert.match(css, /\.ot-table tbody td:last-child\{grid-column:1\/-1\}/);
  assert.match(css, /\.ot-table tbody td \.btn\{max-width:100%/);
  assert.match(client, /data-history-entry/);
  assert.match(assignments, /data-review-day-approve/);
  assert.match(assignments, /data-correction-edit/);
});
