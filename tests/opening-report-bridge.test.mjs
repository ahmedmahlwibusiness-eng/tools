import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const OR = require("../assets/engine-opening.js");

test("multi-region records receive globally unique IDs before Python matching", () => {
  const old = [{id:"O0"},{id:"O1"}];
  const fresh = [
    {id:"N0",region:"حضرموت"},
    {id:"N1",region:"حضرموت"},
    {id:"N0",region:"عدن"},
    {id:"N1",region:"عدن"}
  ];
  OR.assignUniqueIds(old,fresh);
  assert.deepEqual(old.map(row=>row.id),["O0","O1"]);
  assert.deepEqual(fresh.map(row=>row.id),["N0","N1","N2","N3"]);
  assert.equal(new Set(fresh.map(row=>row.id)).size,fresh.length);
});

test("Python dashboard bridge serializes matcher records with original debit and credit sides", () => {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  globalThis.window = { OR };
  globalThis.document = {
    currentScript: { src: "http://localhost/assets/opening-report-python.js" },
    baseURI: "http://localhost/"
  };
  try {
    require("../assets/opening-report-python.js");
    assert.equal(typeof globalThis.window.TG_OPENING_PYTHON.match, "function");
    const old = {
      id:"O0",category:"سلف وعهد الموظفين",code:"OLD-1",name:"فيصل علي أحمد",
      currency:"SAR",region:"النظام القديم",source:"old.xlsx",sheet:"السلف",
      row:2,debit:1890000,credit:0,net:1890000,debitRaw:18900.00135,creditRaw:0,netRaw:18900.00135,amountValid:true,currencyKnown:true
    };
    const fresh = [
      {
        id:"N0",category:"سلف وعهد الموظفين",code:"NEW-1",name:"فيصل علي أحمد",
        currency:"SAR",region:"عدن",source:"aden.xlsx",sheet:"السلف المؤقتة",
        row:2,debit:3000000,credit:0,net:3000000,amountValid:true,currencyKnown:true
      },
      {
        id:"N1",category:"سلف وعهد الموظفين",code:"NEW-1",name:"فيصل علي أحمد",
        currency:"SAR",region:"عدن",source:"aden.xlsx",sheet:"السلف الدائمة",
        row:3,debit:0,credit:1110000,net:-1110000,amountValid:true,currencyKnown:true
      }
    ];
    const result = {
      old:[old],fresh,
      matches:[{old:[old],fresh,status:"مطابق إجمالاً",note:"تجميع تجريبي"}],
      review:[],usedOld:{O0:true},usedNew:{N0:true,N1:true},
      pendingOld:{},pendingNew:{},warnings:[],
      controls:[{
        source:"عدن",region:"عدن",sheet:"ميزان",code:"12025",name:"حساب رقابي",
        currency:"SAR",mainDebit:300000,detailDebit:300000,debitDifference:0,
        mainCredit:100000,detailCredit:100000,creditDifference:0,
        mainNet:200000,detailNet:200000,difference:0,amountValid:true,note:""
      }]
    };
    const payload = globalThis.window.TG_OPENING_PYTHON.buildPayload(result,result.controls);
    assert.equal(payload.coverage.ok,true);
    assert.deepEqual(payload.matches[0].oldIds,["O0"]);
    assert.deepEqual(payload.matches[0].newIds,["N0","N1"]);
    assert.equal(payload.old[0].debit,1890000);
    assert.equal(payload.old[0].debitRaw,18900.00135);
    assert.equal(payload.old[0].netRaw,18900.00135);
    assert.equal(payload.fresh[0].debit,3000000);
    assert.equal(payload.fresh[1].credit,1110000);
    assert.equal(payload.controls[0].mainDebit,300000);
  } finally {
    if(previousWindow===undefined)delete globalThis.window;
    else globalThis.window=previousWindow;
    if(previousDocument===undefined)delete globalThis.document;
    else globalThis.document=previousDocument;
  }
});
