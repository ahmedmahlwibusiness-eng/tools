import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
globalThis.PX = require("../assets/engine-pdf.js");
const RC = require("../assets/engine-recon.js");

const customerRows = [
  ["", "", "", "", "", ""],
  ["رقم العميل ", "اسم العميل ", "رقم العميل ", "Ac_Y", "الرصيد الحالي", "الرصيد الحالي"],
  [" ", " ", " ", "", "مدين", "دائن"],
  ["", "", "", "", "", ""],
  [5002, "محلات حسان حسني قاسم", 5002, "$$", "", 19095.484],
  [5003, "بن دول للحديد - فرع سيئون/05407351", 5003, "$$", 28442.15, ""],
  [5002, "محلات حسان حسني قاسم", 5002, "ري", 1200, ""],
  [5003, "بن دول للحديد - فرع سيئون/05407351", 5003, "درهم", "", 75.8],
  [51365, "مجموعة ماجد الحبيشي - سقطرى رس", 51365, "رس", 6.08, ""],
  [51400, "مجموعه الاتحاد/علي احمد هندي رس", 51400, "رس", "", 945.5]
];

function customerSource(name) {
  const detected = RC.detect(customerRows);
  return {
    name,
    rows: customerRows,
    start: detected.start,
    map: detected.map,
    layout: detected.layout,
    notes: []
  };
}

const baseSettings = {
  mode: "two",
  same: true,
  invoiceSide: "debit",
  tolerance: 0,
  amountWindow: "off",
  comboWindow: "off",
  comboMax: 3,
  splitCur: true,
  skipTotals: true,
  dateOrder: "auto"
};

test("detects the two-row customer balance header and maps customer id, name, currency, debit and credit", () => {
  const detected = RC.detect(customerRows);
  assert.equal(detected.found, true);
  assert.equal(detected.layout, "customer-balance");
  assert.equal(detected.start, 3);
  assert.equal(detected.map.ref, 2);
  assert.equal(detected.map.desc, 1);
  assert.equal(detected.map.cur, 3);
  assert.equal(detected.map.debit, 4);
  assert.equal(detected.map.credit, 5);
});

test("customer balance reconciliation preserves customer identity and currency and matches same-side balances", () => {
  const left = customerSource("العملاء - النظام القديم.xlsx");
  const right = customerSource("العملاء - النظام الجديد.xlsx");
  const result = RC.reconcileLocal(left, right, baseSettings);

  assert.equal(result.left.length, 6);
  assert.equal(result.right.length, 6);
  assert.equal(result.matches.length, 6);
  assert.ok(result.matches.every(item => item.status === "confirmed"));
  assert.equal(result.unmatched_left.length, 0);
  assert.equal(result.unmatched_right.length, 0);

  const customer = result.left.find(item => item.reference === "51365");
  assert.ok(customer);
  assert.equal(customer.description, "مجموعة ماجد الحبيشي - سقطرى رس");
  assert.equal(customer.currency, "SAR");
  assert.ok(!result.warnings.some(item => item.includes("العملة غير محددة")));
});

test("customer id plus currency is not treated as a duplicate across different currencies", () => {
  const left = customerSource("كشف العملاء.xlsx");
  const extracted = RC.extract(left, 0, {skip: true, audit: true, dateOrder: "auto"});
  const target = extracted.ents.filter(item => item.ref === "5002");
  assert.equal(target.length, 2);
  assert.equal(new Set(target.map(item => item.cur)).size, 2);
  assert.ok(target.every(item => !item.duplicate));
  assert.ok(!extracted.warn.some(item => item.r === 7 && item.k === "dup"));
});

test("customer names beginning with مجموعة are not skipped as total rows", () => {
  const left = customerSource("كشف العملاء.xlsx");
  const extracted = RC.extract(left, 0, {skip: true, audit: true, dateOrder: "auto"});
  assert.ok(extracted.ents.some(item => item.ref === "51365"));
  assert.ok(extracted.ents.some(item => item.ref === "51400"));
  assert.ok(!extracted.warn.some(item => [9, 10].includes(item.r) && item.k === "skip"));
});

test("reconciliation defaults same-side comparison for two customer balance files and preserves identifier text in Excel", async () => {
  const ui = await readFile(new URL("../assets/tools-recon.js", import.meta.url), "utf8");
  const excel = await readFile(new URL("../assets/engine-xl.js", import.meta.url), "utf8");
  assert.match(ui, /function effectiveSame\(\)/);
  assert.match(ui, /layout==='customer-balance'/);
  assert.match(ui, /same:effectiveSame\(\)/);
  assert.match(ui, /textColumns:customerBalanceReport\?\[0,4,5,10,11\]:\[0,4,5,11,12\]/);
  assert.match(ui, /customerBalanceReport\?'تقرير مطابقة أرصدة العملاء/);
  assert.match(ui, /'رقم العميل الأول','اسم العميل الأول','العملة الأولى'/);
  assert.match(ui, /'رقم العميل الثاني','اسم العميل الثاني','العملة الثانية'/);
  assert.match(excel, /textCols\.indexOf\(ci\)<0/);
  assert.match(excel, /cell\.t='s';cell\.v=String\(v\)/);
});
