import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../assets/tools.js", import.meta.url), "utf8");
const start = source.indexOf("function headerForms(");
const end = source.indexOf("/* ============================================================\n   PDF → Excel", start);
assert.ok(start >= 0 && end > start, "PDF aggregator helpers must exist in tools.js");

const signature = (row) => (row || []).map((cell) =>
  String(cell == null ? "" : cell).normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()
).join("|");
const context = vm.createContext({
  pdfTableSignature: signature,
  guessHeader: () => 0,
});
vm.runInContext(
  source.slice(start, end) + "\nthis.aggregate = assemblePdfPlumberPages;",
  context,
);

test("aligns rows when a later PDF page has an extra blank column", () => {
  const firstHeader = [
    "التاريخ", "نوع المستند", "رقم المستند", "البيان",
    "رقم المرجع", "مدين", "دائن", "الرصيد", "العملة",
  ];
  const shiftedHeader = [
    "التاريخ", "", "نوع المستند", "رقم المستند", "البيان",
    "رقم المرجع", "مدين", "دائن", "الرصيد", "العملة",
  ];
  const result = context.aggregate([
    {
      page: 12,
      tables: 1,
      table_data: [{
        table_index: 1,
        currency: "USD",
        rows: [
          firstHeader,
          ["24/11/2026", "قيد يومية", "301139", "حوالة المورد", "", "", "800.00", "799.85", "USD"],
        ],
        row_sources: [
          [{ page: 12, table: 1, row: 3 }],
          [{ page: 12, table: 1, row: 15 }],
        ],
        excluded_rows: [],
      }],
    },
    {
      page: 13,
      tables: 1,
      table_data: [{
        table_index: 1,
        currency: "USD",
        rows: [
          shiftedHeader,
          ["26/11/2026", "", "فاتورة مشتريات آجل", "32090", "قيمة شاشة تحكم شنيدر", "6614", "", "800.00", "-0.15", "USD"],
        ],
        row_sources: [
          [{ page: 13, table: 1, row: 3 }],
          [
            { page: 13, table: 1, row: 5 },
            { page: 14, table: 1, row: 4 },
          ],
        ],
        excluded_rows: [{
          row: ["إجمالي العمليات", "23,043.56", "23,123.57"],
          reason: "total",
          currency: "USD",
          source: { page: 13, table: 1, row: 11 },
        }],
      }],
    },
  ], [], { mode: "one", clean: true, hdr: "once", mark: "none" });

  const rows = result.sheets[0].rows;
  const movement = rows.find((row) => row[0] === "26/11/2026");
  assert.ok(movement);
  assert.equal(movement[1], "فاتورة مشتريات آجل");
  assert.equal(movement[2], "32090");
  assert.equal(movement[3], "قيمة شاشة تحكم شنيدر");
  assert.equal(movement[4], "6614");
  assert.equal(movement[6], "800.00");
  assert.equal(movement[7], "-0.15");
  assert.equal(movement[8], "USD");
  assert.equal(movement[9], "13، 14");
  assert.match(movement[10], /ص13\/ج1\/ر5/);
  assert.match(movement[10], /ص14\/ج1\/ر4/);
  assert.equal(result.excludedRows.length, 1);
  assert.equal(result.excludedRows[0].reason, "total");
  assert.equal(result.excludedRows[0].currency, "USD");
});

test("keeps page and original-row references when a movement spans pages", () => {
  const header = [
    "التاريخ", "نوع المستند", "رقم المستند", "البيان",
    "رقم المرجع", "مدين", "دائن", "الرصيد", "العملة",
  ];
  const result = context.aggregate([
    {
      page: 108,
      tables: 1,
      table_data: [{
        table_index: 1,
        rows: [header, ["05/12/2026", "فاتورة", "32135", "بيان الحركة\nتوريد رقم ٦٦٦٩", "6669", "167500.00", "", "-459258.33", "YER"]],
        row_sources: [[], [
          { page: 108, table: 1, row: 29 },
          { page: 109, table: 1, row: 4 },
        ]],
      }],
    },
    {
      page: 109,
      tables: 1,
      table_data: [{
        table_index: 1,
        rows: [header],
        row_sources: [[]],
      }],
    },
  ], [], { mode: "one", clean: true, hdr: "once", mark: "none" });

  const movement = result.sheets[0].rows.find((row) => row[0] === "05/12/2026");
  assert.ok(movement);
  assert.equal(movement[3], "بيان الحركة\nتوريد رقم ٦٦٦٩");
  assert.equal(movement[9], "108، 109");
  assert.match(movement[10], /ص108\/ج1\/ر29/);
  assert.match(movement[10], /ص109\/ج1\/ر4/);
});
