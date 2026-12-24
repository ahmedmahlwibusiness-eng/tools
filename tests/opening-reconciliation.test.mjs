import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const OR = require("../assets/engine-opening.js");

function record(overrides = {}) {
  return {
    id: "",
    category: "العملاء",
    code: "1001",
    name: "شركة النور للتجارة",
    currency: "SAR",
    region: "عدن",
    source: "sample.xlsx",
    sheet: "العملاء",
    row: 2,
    debit: 10000,
    credit: 0,
    net: 10000,
    glCode: "",
    ...overrides
  };
}

test("Arabic normalization, currency aliases, and half-up cents", () => {
  assert.equal(OR.norm("أَحْمَدُ / محلوي"), OR.norm("احمد محلوي"));
  assert.equal(OR.currency("USN"), "USD-OLD");
  assert.equal(OR.currency("$$-old"), "USD-OLD");
  assert.equal(OR.currency("ري"), "YER");
  assert.equal(OR.cents("12.005"), 1201);
  assert.equal(OR.cents("(1,234.50)"), -123450);
});

test("exact account match is one-to-one and amount is retained in cents", () => {
  const result = OR.match(
    [record({id:"legacy"})],
    [record({id:"new", code:"9001"})]
  );
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].status, "مطابق تماماً");
  assert.equal(result.matches[0].old.length, 1);
  assert.equal(result.matches[0].fresh.length, 1);
  assert.equal(OR.summary(result).exact, 1);
});

test("ambiguous exact candidates are held for a human decision", () => {
  const old = record({name:"صندوق فرع المكلا", net:25000, debit:25000});
  const fresh = [
    record({code:"N-1", name:"صندوق فرع المكلا", net:25000, debit:25000}),
    record({code:"N-2", name:"صندوق فرع المكلا", net:25000, debit:25000, region:"حضرموت"})
  ];
  const result = OR.match([old], fresh);
  assert.equal(result.review.length, 1);
  assert.equal(OR.summary(result).review, 1);
  assert.equal(OR.unmatched(result).old.length, 0);
  assert.equal(OR.approve(result, result.review[0], 1), true);
  assert.equal(OR.summary(result).review, 0);
  assert.equal(result.matches.at(-1).status, "مطابق باختلاف الاسم");
});

test("employee temporary and permanent advances are matched as one aggregate", () => {
  const old = record({
    category:"سلف وعهد الموظفين",
    code:"EMP-7",
    name:"احمد محمد علي",
    net:30000,
    debit:30000
  });
  const fresh = [
    record({category:"سلف وعهد الموظفين",code:"EMP-7",name:"احمد محمد علي",net:10000,debit:10000}),
    record({category:"سلف وعهد الموظفين",code:"EMP-7",name:"احمد محمد علي",net:20000,debit:20000})
  ];
  const result = OR.match([old], fresh);
  const aggregate = result.matches.find(x => x.status === "مطابق إجمالاً");
  assert.ok(aggregate);
  assert.equal(aggregate.old.length, 1);
  assert.equal(aggregate.fresh.length, 2);
});

test("new regional independent balances are not duplicated beside analytic rows", () => {
  const letters = n => {
    let s = "";
    for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };
  globalThis.XLSX = {
    utils: {
      encode_cell: ({r,c}) => letters(c) + (r + 1),
      decode_range: ref => {
        const parse = part => {
          const m = /^([A-Z]+)(\d+)$/.exec(part);
          let c = 0;
          for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64;
          return {r:Number(m[2])-1,c:c-1};
        };
        const [a,b] = ref.split(":");
        return {s:parse(a),e:parse(b)};
      }
    }
  };
  const makeSheet = (headers, rows) => {
    const ws = {};
    const all = [headers, ...rows];
    all.forEach((row,r) => row.forEach((v,c) => { ws[letters(c)+(r+1)] = {v}; }));
    ws["!ref"] = "A1:" + letters(Math.max(...all.map(r => r.length))-1) + all.length;
    return ws;
  };

  const old = {
    SheetNames:["العملاء","الصناديق والبنوك والذمم"],
    Sheets:{
      "العملاء":makeSheet(
        ["الرقم","الاسم / الحساب","العملة","مدين","دائن"],
        [["1001","شركة النور","SAR",100,0]]
      ),
      "الصناديق والبنوك والذمم":makeSheet(
        ["الرقم","الاسم / الحساب","العملة","مدين","دائن"],
        [["12021001001","حساب عملاء رقابي","SAR",100,0]]
      )
    }
  };
  const newer = {
    SheetNames:["العملاء","صناديق وذمم وصرافة"],
    Sheets:{
      "العملاء":makeSheet(
        ["رقم الحساب","اسم الحساب","الرقم التحليلي","الاسم التحليلي","العملة","مدين","دائن"],
        [["500","حساب العملاء","9001","شركة النور","SAR",100,0]]
      ),
      "صناديق وذمم وصرافة":makeSheet(
        ["رقم الحساب","اسم الحساب","العملة","مدين","دائن"],
        [["500","حساب العملاء","SAR",100,0]]
      )
    }
  };

  const oldRead = OR.readWorkbook(old,"old","old.xlsx","النظام القديم");
  const newRead = OR.readWorkbook(newer,"new","new.xlsx","عدن");
  assert.equal(oldRead.records.length,1);
  assert.equal(newRead.records.length,1);
  assert.equal(oldRead.controls.length,1);
  assert.equal(newRead.controls.length,1);
  assert.equal(oldRead.controls[0].difference,0);
  assert.equal(newRead.controls[0].difference,0);
  assert.equal(newRead.records[0].glCode,"500");
  delete globalThis.XLSX;
});
