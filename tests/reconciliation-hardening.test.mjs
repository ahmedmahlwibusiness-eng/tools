import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
globalThis.PX = require("../assets/engine-pdf.js");
const RC = require("../assets/engine-recon.js");

function entry({dir, amount, date="2026-12-01T00:00:00Z", currency="YER", tokens={}}) {
  return {
    f: 0,
    r: 2,
    date: date ? new Date(date) : null,
    doc: "",
    ref: "",
    desc: "حركة مالية",
    cur: currency,
    dir,
    c: amount,
    t: tokens
  };
}

const baseOptions = {
  tol: 0,
  win: "off",
  same: false,
  splitCur: true,
  requireKnownCurrency: true,
  conflict: true,
  combo: {on: false, max: 3, win: "off"},
  resid: false
};

test("a strong reference is not auto-paired when two counterpart rows have equal evidence", () => {
  const key = {"INV-2026-0042": 4};
  const left = [entry({dir:"d", amount:10000, tokens:key})];
  const right = [
    entry({dir:"c", amount:10000, tokens:key}),
    entry({dir:"c", amount:10000, tokens:key})
  ];

  const result = RC.match(left, right, baseOptions);

  assert.equal(result.pairs.length, 0);
  assert.ok(result.amb.includes(left[0]));
  assert.ok(right.every(row => result.amb.includes(row)));
  assert.equal(left[0].used, false);
  assert.ok(right.every(row => row.used === false));
});

test("amount-only candidates with equal amount and date remain unmatched for review", () => {
  const left = [entry({dir:"d", amount:12500})];
  const right = [
    entry({dir:"c", amount:12500}),
    entry({dir:"c", amount:12500})
  ];

  const result = RC.match(left, right, {...baseOptions, win:"5"});

  assert.equal(result.pairs.length, 0);
  assert.equal(result.amb.length, 3);
  assert.equal(left[0].used, false);
  assert.ok(right.every(row => row.used === false));
});

test("a missing date never breaks a tie or becomes a date match", () => {
  const left = [entry({dir:"d", amount:5000, date:null})];
  const right = [entry({dir:"c", amount:5000, date:null})];

  const result = RC.match(left, right, {...baseOptions, win:"5"});

  assert.equal(result.pairs.length, 1);
  assert.equal(result.pairs[0].kind, "amount");
  assert.equal(result.pairs[0].conf, "maybe");
  assert.equal(result.pairs[0].approved, false);
});

test("multiple subset-sum solutions are quarantined instead of choosing the first", () => {
  const target = entry({dir:"d", amount:10000});
  const candidates = [
    entry({dir:"c", amount:7000}),
    entry({dir:"c", amount:6000}),
    entry({dir:"c", amount:4000}),
    entry({dir:"c", amount:3000})
  ];

  const result = RC.match([target], candidates, {
    ...baseOptions,
    combo: {on:true, max:2, win:"5"}
  });

  assert.equal(result.pairs.length, 0);
  assert.ok(result.amb.includes(target));
  assert.ok(candidates.every(row => result.amb.includes(row)));
  assert.equal(target.used, false);
  assert.ok(candidates.every(row => row.used === false));
});

test("exact duplicate source rows are flagged and are not auto-confirmed", () => {
  const headers = ["التاريخ", "رقم المستند", "البيان", "مدين", "دائن", "العملة"];
  function source(name, rows) {
    const detected = RC.detect(rows);
    assert.equal(detected.found, true);
    return {name, rows, start:detected.start, map:detected.map, notes:[]};
  }
  const repeated = ["2026-12-01", "INV-9001", "توريد مواد", "100.00", "", "YER"];
  const left = source("الأول.xlsx", [headers, repeated, repeated.slice()]);
  const right = source("الثاني.xlsx", [
    headers,
    ["2026-12-01", "INV-9001", "تسوية توريد مواد", "", "100.00", "YER"]
  ]);

  const extracted = RC.extract(left, 0, {skip:true, audit:true, dateOrder:"dmy"});
  assert.equal(extracted.ents.filter(row => row.duplicate).length, 2);

  const result = RC.reconcileLocal(left, right, {
    mode:"two", same:false, invoiceSide:"debit", tolerance:0,
    amountWindow:"off", comboWindow:"off", comboMax:3,
    splitCur:true, skipTotals:true, dateOrder:"dmy"
  });
  assert.equal(result.matches.filter(match => match.status === "confirmed").length, 0);
  assert.ok(result.warnings.some(w => w.includes("مكررة محتملة")));
});
