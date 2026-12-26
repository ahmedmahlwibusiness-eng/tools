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
  assert.equal(OR.currency("$-old"), "USD-OLD");
  assert.equal(OR.currency("$"), "USD");
  assert.equal(OR.currency("$"), "USD");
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
        [["12021001001","حساب عملاء رقابي","SAR",120,20]]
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
  assert.equal(oldRead.controls[0].debitDifference,2000);
  assert.equal(oldRead.controls[0].creditDifference,2000);
  assert.equal(newRead.controls[0].difference,0);
  assert.equal(newRead.controls[0].debitDifference,0);
  assert.equal(newRead.controls[0].creditDifference,0);
  assert.equal(newRead.records[0].glCode,"500");
  delete globalThis.XLSX;
});


test("Arabic thousands and decimal separators are parsed without losing cents", () => {
  assert.equal(OR.cents("١٬٢٣٤٫٥٠"), 123450);
  assert.equal(OR.cents("(1,234.50)"), -123450);
  assert.equal(OR.parseCents("مبلغ غير مفهوم").valid, false);
});

test("zero debit and zero credit balances are matched before zero-untransferred classification", () => {
  const old = record({code:"OLD-ZERO", debit:0, credit:0, net:0});
  const fresh = record({code:"NEW-ZERO", debit:0, credit:0, net:0});
  const result = OR.match([old], [fresh]);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].status, "مطابق تماماً");
  assert.equal(OR.summary(result).zero, 0);
});

test("equal net balances with different debit and credit sides are never exact matches", () => {
  const old = record({debit:10000, credit:5000, net:5000});
  const fresh = record({code:"NEW-500", debit:5000, credit:0, net:5000});
  const result = OR.match([old], [fresh]);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].status, "فرق في الرصيد");
  assert.equal(result.matches[0].kind, "side-difference");
});

test("different customer surnames are not automatically paired on first name and amount alone", () => {
  const old = record({category:"العملاء", name:"محمد علي باصيور", net:25000, debit:25000});
  const fresh = record({category:"العملاء", code:"NEW-PERSON", name:"محمد علي باظروس", net:25000, debit:25000});
  const result = OR.match([old], [fresh]);
  assert.equal(result.matches.some(x => x.status === "مطابق تماماً" || x.status === "مطابق باختلاف الاسم"), false);
  assert.equal(result.review.length, 0);
  assert.equal(OR.unmatched(result).old.length, 1);
  assert.equal(OR.unmatched(result).fresh.length, 1);
});

test("multi-account aggregation compares debit and credit totals independently", () => {
  const old = record({name:"شركة النور للتجارة", category:"العملاء", debit:10000, credit:0, net:10000});
  const fresh = [
    record({code:"NEW-D", name:"شركة النور للتجارة", category:"العملاء", debit:15000, credit:0, net:15000}),
    record({code:"NEW-C", name:"شركة النور للتجارة", category:"العملاء", debit:0, credit:5000, net:-5000})
  ];
  const result = OR.match([old], fresh);
  assert.equal(result.matches.some(x => x.status === "مطابق إجمالاً"), false);
  assert.equal(result.matches.some(x => x.status === "مطابق تماماً" || x.status === "مطابق باختلاف الاسم"), false);
});

test("unreadable amounts and unknown currencies are warned and excluded from automatic matching", () => {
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
  try {
    const wb = {
      SheetNames:["العملاء"],
      Sheets:{
        "العملاء":makeSheet(
          ["رقم الحساب","اسم الحساب","العملة","مدين","دائن"],
          [["1001","شركة النور","XYZ","قيمة غير رقمية",0]]
        )
      }
    };
    const read = OR.readWorkbook(wb,"old","قديم.xlsx","النظام القديم");
    assert.equal(read.records.length,1);
    assert.equal(read.records[0].amountValid,false);
    assert.equal(read.records[0].currencyKnown,false);
    assert.ok(read.warnings.some(x => x.reason.includes("مبلغ غير مقروء")));
    assert.ok(read.warnings.some(x => x.reason.includes("رمز العملة غير معروف")));
    const result = OR.match(read.records,[record({code:"N-1"})]);
    assert.equal(result.matches.some(x => x.old.length && x.fresh.length),false);
  } finally {
    delete globalThis.XLSX;
  }
});


test("split employee advances are grouped before a matching segment is consumed individually", () => {
  const old = record({
    category:"سلف وعهد الموظفين",
    code:"OLD-EMP-7",
    name:"احمد محمد علي",
    debit:30000,
    credit:0,
    net:30000
  });
  const fresh = [
    record({category:"سلف وعهد الموظفين",code:"EMP-7",name:"احمد محمد علي",debit:30000,credit:0,net:30000}),
    record({category:"سلف وعهد الموظفين",code:"EMP-7",name:"احمد محمد علي",debit:0,credit:0,net:0,row:3})
  ];
  const result = OR.match([old], fresh);
  const aggregate = result.matches.find(x => x.kind === "group" && x.status === "مطابق إجمالاً");
  assert.ok(aggregate);
  assert.equal(aggregate.fresh.length, 2);
  assert.equal(result.matches.some(x => x.fresh.length === 1 && x.fresh[0].net === 30000), false);
});

test("reversed debit and credit on a split employee advance is linked only as a difference for review", () => {
  const old = record({
    category:"سلف وعهد الموظفين",
    code:"OLD-EMP-8",
    name:"احمد محمد علي",
    debit:30000,
    credit:0,
    net:30000
  });
  const fresh = [
    record({category:"سلف وعهد الموظفين",code:"EMP-8",name:"احمد محمد علي",debit:0,credit:15000,net:-15000}),
    record({category:"سلف وعهد الموظفين",code:"EMP-8",name:"احمد محمد علي",debit:0,credit:15000,net:-15000,row:3})
  ];
  const result = OR.match([old], fresh);
  const reversed = result.matches.find(x => x.kind === "reverse-group");
  assert.ok(reversed);
  assert.equal(reversed.status, "فرق في الرصيد");
  assert.equal(reversed.fresh.length, 2);
});


test("dashboard model preserves separate debit and credit totals for grouped matches", () => {
  const old = record({
    category:"سلف وعهد الموظفين",
    name:"فيصل علي أحمد باحجري",
    debit:1890000,
    credit:0,
    net:1890000
  });
  const fresh = [
    record({category:"سلف وعهد الموظفين",name:"فيصل علي أحمد باحجري",debit:3000000,credit:0,net:3000000,region:"عدن"}),
    record({category:"سلف وعهد الموظفين",name:"فيصل علي أحمد باحجري",debit:0,credit:1110000,net:-1110000,region:"عدن"})
  ];
  const aggregate = {old:[old],fresh,status:"مطابق إجمالاً",kind:"group",note:"اختبار عرض المجاميع الأصلية"};
  const model = OR.dashboardModel({old:[old],fresh, matches:[aggregate]});
  assert.equal(model.rows.length,1);
  assert.equal(model.rows[0].oldDebit,18900);
  assert.equal(model.rows[0].newDebit,30000);
  assert.equal(model.rows[0].newCredit,11100);
  assert.equal(model.rows[0].oldNet,18900);
  assert.equal(model.rows[0].newNet,18900);
  assert.equal(model.rows[0].difference,0);
});


test("ExcelJS fallback export builds the dashboard workbook including the differences sheet", async () => {
  const old = record({id:"old-export", debit:10000, credit:0, net:10000});
  const fresh = record({id:"new-export", code:"N-EXPORT", debit:9000, credit:0, net:9000});
  const result = OR.match([old], [fresh]);
  const originalXLSX = globalThis.XLSX;
  const captured = {sheets:[],filename:null};
  globalThis.XLSX = {
    utils: {
      book_new: () => ({SheetNames:[],Sheets:{}}),
      aoa_to_sheet: rows => ({rows}),
      book_append_sheet: (wb, sheet, name) => {
        wb.SheetNames.push(name);
        wb.Sheets[name] = sheet;
        captured.sheets.push(name);
      }
    },
    writeFile: (wb, filename) => {
      captured.filename = filename;
      captured.workbook = wb;
    }
  };
  try {
    await OR.export(result, [], []);
    assert.ok(captured.sheets.includes("لوحة المعلومات"));
    assert.ok(captured.sheets.includes("الفوارق"));
    assert.ok(captured.sheets.includes("الخلاصة"));
    assert.equal(captured.filename, "تقرير_مطابقة_الأرصدة_لوحة_تفاعلية.xlsx");
  } finally {
    if (originalXLSX === undefined) delete globalThis.XLSX;
    else globalThis.XLSX = originalXLSX;
  }
});


test("dashboard dropdown defined names are added using ExcelJS location-then-name order", () => {
  const calls = [];
  const workbook = {
    definedNames: {
      add: (location, name) => calls.push({location, name})
    }
  };
  const ok = OR.addDashboardDropdownNames(workbook, {
    OpeningCategories:"'حسابات_اللوحة'!$S$2:$S$9",
    OpeningRegions:"'حسابات_اللوحة'!$T$2:$T$5",
    OpeningCurrencies:"'حسابات_اللوحة'!$U$2:$U$8",
    OpeningStatuses:"'حسابات_اللوحة'!$V$2:$V$9"
  });
  assert.equal(ok, true);
  assert.deepEqual(calls.map(x => x.name), [
    "OpeningCategories","OpeningRegions","OpeningCurrencies","OpeningStatuses"
  ]);
  assert.equal(calls[0].location, "'حسابات_اللوحة'!$S$2:$S$9");
  assert.equal(OR.addDashboardDropdownNames({}, {}), false);
});


test("coverage audit accounts for source rows held for manual review and leftover candidates", () => {
  const old = record({name:"صندوق فرع المكلا",net:25000,debit:25000});
  const fresh = [
    record({code:"N-COV-1",name:"صندوق فرع المكلا",net:25000,debit:25000}),
    record({code:"N-COV-2",name:"صندوق فرع المكلا",net:25000,debit:25000,region:"حضرموت"})
  ];
  const result = OR.match([old], fresh);
  const pendingAudit = OR.auditCoverage(result);
  assert.equal(pendingAudit.ok, true);
  assert.equal(pendingAudit.oldAccounted, 1);
  assert.equal(pendingAudit.newAccounted, 2);
  assert.equal(pendingAudit.pendingOld, 1);
  assert.equal(pendingAudit.pendingNew, 2);
  assert.equal(OR.approve(result, result.review[0], 0), true);
  const approvedAudit = OR.auditCoverage(result);
  assert.equal(approvedAudit.ok, true);
  assert.equal(approvedAudit.oldAccounted, 1);
  assert.equal(approvedAudit.newAccounted, 2);
  assert.equal(approvedAudit.pendingOld, 0);
  assert.equal(approvedAudit.pendingNew, 0);
});

test("cents parser accepts European separators and currency text without silent zero conversion", () => {
  assert.equal(OR.cents("1.234,56"), 123456);
  assert.equal(OR.cents("1 234,50"), 123450);
  assert.equal(OR.cents("12 ريال"), 1200);
  assert.equal(OR.parseCents("12 ريال").valid, true);
  assert.equal(OR.parseCents("1.23.45,6").valid, false);
});

test("compatibility export includes source balance audit and read warnings sheets", async () => {
  const old = record({id:"old-audit",debit:10000,credit:0,net:10000});
  const fresh = record({id:"new-audit",code:"N-AUDIT",debit:9000,credit:0,net:9000});
  const result = OR.match([old],[fresh]);
  result.warnings=[["sample.xlsx","ورقة تجريبية",4,"مبلغ غير مقروء في عمود دائن"]];
  const originalXLSX=globalThis.XLSX;
  const captured={sheets:[],filename:null};
  globalThis.XLSX={
    utils:{
      book_new:()=>({SheetNames:[],Sheets:{}}),
      aoa_to_sheet:rows=>({rows}),
      book_append_sheet:(wb,ws,name)=>{wb.SheetNames.push(name);wb.Sheets[name]=ws;captured.sheets.push(name);}
    },
    writeFile:(wb,filename)=>{captured.filename=filename;captured.workbook=wb;}
  };
  try{
    await OR.export(result,[],[]);
    assert.ok(captured.sheets.includes("تدقيق التوازن"));
    assert.ok(captured.sheets.includes("تقرير السلامة"));
    assert.ok(captured.sheets.includes("ملاحظات القراءة"));
    assert.ok(captured.sheets.includes("اقليم عدن"));
    const quality=captured.workbook.Sheets["تقرير السلامة"].rows;
    assert.ok(quality.some(row=>row[0]==="سلامة تغطية السجلات"&&row[1]==="ناجح"));
  }finally{
    if(originalXLSX===undefined)delete globalThis.XLSX;
    else globalThis.XLSX=originalXLSX;
  }
});


test("dashboard filters include source currencies, categories, and regions held for manual review", () => {
  const old = record({
    name:"صندوق فرع المكلا",
    category:"الصناديق والبنوك والمخازن",
    currency:"SAR",
    net:25000,
    debit:25000
  });
  const fresh = [
    record({code:"N-FILTER-1",name:"صندوق فرع المكلا",category:"الصناديق والبنوك والمخازن",net:25000,debit:25000,region:"عدن"}),
    record({code:"N-FILTER-2",name:"صندوق فرع المكلا",category:"الصناديق والبنوك والمخازن",net:25000,debit:25000,region:"حضرموت"})
  ];
  const result=OR.match([old],fresh);
  const model=OR.dashboardModel(result);
  assert.ok(model.categories.includes("الصناديق والبنوك والمخازن"));
  assert.ok(model.regions.includes("عدن"));
  assert.ok(model.regions.includes("حضرموت"));
  assert.ok(model.currencies.includes("SAR"));
});
