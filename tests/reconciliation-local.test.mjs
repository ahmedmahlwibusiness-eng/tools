import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
globalThis.PX = require("../assets/engine-pdf.js");
const RC = require("../assets/engine-recon.js");

function source(name, rows) {
  const detected = RC.detect(rows);
  assert.equal(detected.found, true, "test ledger headers should be detected");
  return {
    name,
    rows,
    start: detected.start,
    map: detected.map,
    notes: []
  };
}

function settings(overrides = {}) {
  return {
    mode: "two",
    same: false,
    invoiceSide: "debit",
    tolerance: 0,
    amountWindow: "off",
    comboWindow: "off",
    comboMax: 3,
    splitCur: true,
    skipTotals: true,
    dateOrder: "auto",
    ...overrides
  };
}

const headers = ["التاريخ", "رقم المستند", "البيان", "مدين", "دائن", "العملة"];

test("local reconciliation confirms only a strong reference with matching currency, direction and amount", () => {
  const left = source("الفواتير.xlsx", [
    headers,
    ["2026-12-01", "INV-1001", "فاتورة عميل", "100.00", "", "USD"]
  ]);
  const right = source("التسويات.xlsx", [
    headers,
    ["2026-12-02", "INV-1001", "سداد الفاتورة", "", "100.00", "USD"]
  ]);

  const result = RC.reconcileLocal(left, right, settings());
  assert.equal(result.local, true);
  assert.equal(result.model, "محرك المطابقة المحلي");
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].status, "confirmed");
  assert.equal(result.matches[0].approved, true);
  assert.deepEqual(result.matches[0].validation, {
    shared_reference: true,
    every_row_has_reference: true,
    currency: true,
    direction: true,
    amount: true,
    positive_amounts: true,
    distinct_source_rows: true,
    duplicate_free: true
  });
  assert.equal(result.unmatched_left.length, 0);
  assert.equal(result.unmatched_right.length, 0);
});

test("amount-only candidates remain pending review and are never auto-approved", () => {
  const left = source("الفواتير.xlsx", [
    headers,
    ["2026-12-01", "", "فاتورة خدمات", "125.00", "", "YER"]
  ]);
  const right = source("التسويات.xlsx", [
    headers,
    ["2026-12-02", "", "تحويل بنكي", "", "125.00", "YER"]
  ]);

  const result = RC.reconcileLocal(left, right, settings({amountWindow: "3"}));
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].status, "review");
  assert.equal(result.matches[0].approved, false);
  assert.equal(result.matches[0].validation.shared_reference, false);
});

test("different currencies are not paired, even if the amount and reference are identical", () => {
  const left = source("الفواتير.xlsx", [
    headers,
    ["2026-12-01", "INV-2001", "فاتورة", "75.00", "", "USD"]
  ]);
  const right = source("التسويات.xlsx", [
    headers,
    ["2026-12-01", "INV-2001", "تسوية", "", "75.00", "YER"]
  ]);

  const result = RC.reconcileLocal(left, right, settings());
  assert.equal(result.matches.length, 0);
  assert.equal(result.unmatched_left.length, 1);
  assert.equal(result.unmatched_right.length, 1);
});

test("unknown currency does not qualify for an automatic match", () => {
  const left = source("الفواتير.xlsx", [
    headers,
    ["2026-12-01", "INV-3001", "فاتورة", "50.00", "", "USD"]
  ]);
  const right = source("التسويات.xlsx", [
    headers,
    ["2026-12-01", "INV-3001", "تسوية", "", "50.00", ""]
  ]);

  const result = RC.reconcileLocal(left, right, settings());
  assert.equal(result.matches.length, 0);
  assert.ok(result.warnings.some(item => item.includes("العملة غير محددة")));
});

test("single-ledger mode separates debit invoices from credit settlements", () => {
  const ledger = source("الحساب الوسيط.xlsx", [
    headers,
    ["2026-12-01", "INV-4001", "فاتورة", "100.00", "", "YER"],
    ["2026-12-03", "INV-4001", "تحصيل", "", "100.00", "YER"]
  ]);

  const result = RC.reconcileLocal(ledger, null, settings({
    mode: "mid",
    invoiceSide: "debit"
  }));
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].status, "confirmed");
  assert.equal(result.left.length, 1);
  assert.equal(result.right.length, 1);
  assert.equal(result.sources.right, "الحساب الوسيط.xlsx");
});

test("single-ledger mode never auto-confirms debit and credit taken from the same source row", () => {
  const ledger = source("الحساب الوسيط.xlsx", [
    headers,
    ["2026-12-01", "INV-5001", "فاتورة وتسوية في صف واحد", "100.00", "100.00", "YER"]
  ]);

  const result = RC.reconcileLocal(ledger, null, settings({
    mode: "mid",
    invoiceSide: "debit"
  }));
  assert.ok(result.matches.every(item => item.status !== "confirmed"));
  assert.ok(result.matches.every(item => item.validation.distinct_source_rows === false));
});

test("a reference with an amount difference remains a review item", () => {
  const left = source("الفواتير.xlsx", [
    headers,
    ["2026-12-01", "INV-6001", "فاتورة", "100.00", "", "YER"]
  ]);
  const right = source("التسويات.xlsx", [
    headers,
    ["2026-12-01", "INV-6001", "تسوية", "", "90.00", "YER"]
  ]);

  const result = RC.reconcileLocal(left, right, settings());
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].status, "review");
  assert.equal(result.matches[0].approved, false);
  assert.equal(result.matches[0].validation.amount, false);
  assert.equal(result.matches[0].difference, 10);
});

test("reconciliation page uses local processing by default and requires explicit consent for AI", async () => {
  const ui = await readFile(new URL("../assets/tools-recon.js", import.meta.url), "utf8");
  assert.match(ui, /analysisMode:'local'/);
  assert.match(ui, /how:readHow/);
  assert.match(ui, /readHow=st\.analysisMode==='ai'\?'ai-all':'auto'/);
  assert.match(ui, /RC\.reconcileLocal/);
  assert.match(ui, /useAI&&!st\.aiConsent/);
  assert.match(ui, /لا تُرسل ملفاتك أو صفوفها إلى مزوّد AI/);
  assert.match(ui, /الموافقة الصريحة/);
  assert.match(ui, /distinct_source_rows===false/);
});
