import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PX = require("../assets/engine-pdf.js");
const XC = require("../assets/engine-convert.js");
const XL = require("../assets/engine-xl.js");

const readerTG = {
  ocrWorker: async () => { throw new Error("simulated OCR worker failure"); },
};
globalThis.TG = readerTG;
globalThis.pdfjsLib = { OPS: { paintImageXObject: 99, paintJpegXObject: 100 } };
const RD = require("../assets/reader.js");

test("Arabic-Indic and Persian digits plus Arabic separators convert safely", () => {
  const a = XC.parseCell("١٬٢٣٤٫٥٠ ريال سعودي", { numberFormat: "auto" });
  const p = XC.parseCell("۱۲۳۴٫۵۶", { numberFormat: "auto" });
  assert.equal(a.type, "number");
  assert.equal(a.value, 1234.5);
  assert.equal(p.type, "number");
  assert.equal(p.value, 1234.56);
});

test("US and European grouped decimals are inferred when both separators are present", () => {
  assert.equal(XC.parseCell("1,234.56", {}).value, 1234.56);
  assert.equal(XC.parseCell("1.234,56", {}).value, 1234.56);
  assert.equal(XC.parseCell("1,234,567", {}).value, 1234567);
  assert.equal(XC.parseCell("1.234.567", {}).value, 1234567);
});

test("a single separator followed by three digits is retained as text in auto mode", () => {
  for (const input of ["1,234", "1.234", "12,345", "12.345"]) {
    const parsed = XC.parseCell(input, { numberFormat: "auto" });
    assert.equal(parsed.type, "text", input);
    assert.match(parsed.review, /ملتبس|فاصل/);
  }
});

test("explicit number-format selection resolves decimal and grouping ambiguity", () => {
  assert.equal(XC.parseCell("1,234", { numberFormat: "dot" }).value, 1234);
  assert.equal(XC.parseCell("1.234", { numberFormat: "comma" }).value, 1234);
  assert.equal(XC.parseCell("1,25", { numberFormat: "comma" }).value, 1.25);
  assert.equal(XC.parseCell("1.25", { numberFormat: "dot" }).value, 1.25);
});

test("explicit locale never silently accepts separators in the opposite convention", () => {
  assert.equal(XC.parseCell("1.234,56", { numberFormat: "dot" }).type, "text");
  assert.equal(XC.parseCell("1,234.56", { numberFormat: "comma" }).type, "text");
});

test("space-separated thousands with a decimal fraction are supported", () => {
  const parsed = XC.parseCell("1 234 567,89", { numberFormat: "auto" });
  assert.equal(parsed.type, "number");
  assert.equal(parsed.value, 1234567.89);
});

test("parentheses, leading/trailing minus, and currency labels are handled", () => {
  assert.equal(XC.parseCell("(1,234.50 SAR)", { numberFormat: "dot" }).value, -1234.5);
  assert.equal(XC.parseCell("-250.75", { numberFormat: "dot" }).value, -250.75);
  assert.equal(XC.parseCell("250.75-", { numberFormat: "dot" }).value, -250.75);
  assert.equal(XC.parseCell("ر.س. ٢٥٠٫٧٥", { numberFormat: "auto" }).value, 250.75);
});

test("percentages are converted to Excel fractional values", () => {
  const parsed = XC.parseCell("12.5%", { numberFormat: "dot" });
  assert.equal(parsed.type, "number");
  assert.equal(parsed.value, 0.125);
  assert.equal(parsed.format, "0.0%");
});

test("zero is numeric, while zero-padded identifiers remain text", () => {
  assert.equal(XC.parseCell("0", {}).value, 0);
  const padded = XC.parseCell("000123", {});
  assert.equal(padded.type, "text");
  assert.match(padded.review, /تبدأ بصفر/);
});

test("identifiers and amounts beyond Excel's precision are never rounded", () => {
  for (const input of ["012345678901", "123456789012", "1234567890123456", "123456789012345.67"]) {
    const parsed = XC.parseCell(input, {});
    assert.equal(parsed.type, "text", input);
    assert.match(parsed.review, /نص|دقة|صفر/);
  }
});

test("ambiguous dates remain text until the user selects a date order", () => {
  const automatic = XC.parseCell("03/04/2024", { dateOrder: "auto" });
  const dmy = XC.parseCell("03/04/2024", { dateOrder: "dmy" });
  const mdy = XC.parseCell("03/04/2024", { dateOrder: "mdy" });
  assert.equal(automatic.type, "text");
  assert.match(automatic.review, /تاريخ ملتبس/);
  assert.equal(dmy.type, "date");
  assert.equal(mdy.type, "date");
  assert.notEqual(dmy.value, mdy.value);
});

test("unambiguous dates and ISO dates become Excel date serials", () => {
  assert.equal(XC.parseCell("31/04/2024", { dateOrder: "auto" }).type, "text");
  assert.equal(XC.parseCell("13/04/2024", { dateOrder: "auto" }).type, "date");
  assert.equal(XC.parseCell("2024-02-29", {}).type, "date");
  assert.equal(XC.parseCell("29/02/2024", { dateOrder: "dmy" }).type, "date");
  assert.equal(XC.parseCell("29/02/2023", { dateOrder: "dmy" }).type, "text");
});

test("Arabic month names keep compatibility with the existing date parser", () => {
  const parsed = XC.parseCell("1 يناير 2024", {});
  assert.equal(parsed.type, "date");
  assert.equal(parsed.value, PX.date("1 يناير 2024"));
});

test("invalid numeric-looking strings are preserved with a review reason", () => {
  const parsed = XC.parseCell("12,34,56", { numberFormat: "auto" });
  assert.equal(parsed.type, "text");
  assert.ok(parsed.review);
});

test("ordinary text and formula-looking strings are never coerced into formulas", () => {
  const formula = XL.typed('=HYPERLINK("https://example.invalid","Open")', true, {});
  assert.equal(formula.v, '=HYPERLINK("https://example.invalid","Open")');
  assert.equal(formula.text, true);
  assert.equal(XC.parseCell("اسم العميل", {}).type, "text");
});

test("the conversion audit sheet identifies each ambiguous source cell", () => {
  const prepared = XL.prepareSheets([{
    name: "كشف الحساب",
    header: 0,
    rows: [
      ["المبلغ", "التاريخ", "رقم الحساب"],
      ["1,234", "03/04/2024", "001234"],
    ],
  }], { numberFormat: "auto", dateOrder: "auto", conversionReview: true });
  const audit = prepared.find((sheet) => sheet.name === "مراجعة التحويل");
  assert.ok(audit);
  assert.equal(audit.header, 0);
  assert.equal(audit.rows.length, 3);
  assert.deepEqual(audit.rows[1].slice(1, 4), [2, 1, "1,234"]);
  assert.deepEqual(audit.rows[2].slice(1, 4), [2, 2, "03/04/2024"]);
});

test("the audit sheet is omitted when all cells are safely convertible or ordinary text", () => {
  const prepared = XL.prepareSheets([{
    name: "Data",
    header: 0,
    rows: [["Amount", "Date"], ["1,234.56", "2024-04-03"], ["Customer", "Paid"]],
  }], { numberFormat: "auto", dateOrder: "auto", conversionReview: true });
  assert.equal(prepared.length, 1);
});

test("SheetJS fallback explicitly stores formula-like content as text", () => {
  globalThis.XLSX = {
    utils: {
      encode_cell: ({ r, c }) => "C" + (c + 1) + "R" + (r + 1),
      encode_range: ({ s, e }) => s.r + "," + s.c + ":" + e.r + "," + e.c,
    },
  };
  const ws = XL.makeSheet([["Header"], ["=1+1", "1,234"]], {
    num: true, numberFormat: "auto", dateOrder: "auto",
  }, 0);
  assert.equal(ws.C1R2.t, "s");
  assert.equal(ws.C1R2.v, "=1+1");
  assert.equal(ws.C2R2.t, "s");
  assert.equal(ws.C2R2.v, "1,234");
  assert.match(ws["!ref"], /0,0:1,1/);
  delete globalThis.XLSX;
});

test("PDF page classification catches a short text layer over an image", () => {
  assert.equal(RD.classifyPage([{ s: "كشف" }], true), "mixed");
  assert.equal(RD.classifyPage([], false), "scanned");
  assert.equal(RD.classifyPage([{ s: "عنوان قصير" }], false), "sparse");
  assert.equal(RD.classifyPage([{ s: "هذا نص طويل ".repeat(30) }], true), "text");
});

test("image operator-list detection recognizes PDF raster operations", () => {
  assert.equal(RD.hasRasterOperatorList({ fnArray: [99, 1] }, globalThis.pdfjsLib.OPS), true);
  assert.equal(RD.hasRasterOperatorList({ fnArray: [1, 2] }, globalThis.pdfjsLib.OPS), false);
  assert.equal(RD.hasRasterOperatorList({ fnArray: [] }, globalThis.pdfjsLib.OPS), false);
});

test("an OCR failure preserves existing text, records a warning, and releases the PDF document", async () => {
  const originalOpenPdf = RD.openPdf;
  let destroyed = false;
  const page = {
    getViewport: () => ({ width: 612, height: 792 }),
    getTextContent: async () => ({
      items: [{ str: "كشف", transform: [1, 0, 0, 10, 20, 700], width: 20, height: 10 }],
    }),
    getOperatorList: async () => ({ fnArray: [99] }),
  };
  const doc = {
    numPages: 1,
    getPage: async () => page,
    destroy: async () => { destroyed = true; },
  };
  RD.openPdf = async () => doc;
  try {
    const result = await RD.readPdf({ size: 100, name: "mixed.pdf" }, { ocr: true });
    assert.equal(result.pages.length, 1);
    assert.equal(result.pages[0].items[0].s, "كشف");
    assert.equal(result.pages[0].ocrFailed, true);
    assert.ok(result.notes.some((note) => note.includes("تعذر إكمال OCR")));
    assert.equal(destroyed, true);
  } finally {
    RD.openPdf = originalOpenPdf;
  }
});

test("PDF reading preserves one output slot and a note when a page cannot be opened", async () => {
  const originalOpenPdf = RD.openPdf;
  const doc = {
    numPages: 2,
    getPage: async (index) => {
      if (index === 1) throw new Error("broken page");
      return {
        getViewport: () => ({ width: 612, height: 792 }),
        getTextContent: async () => ({ items: [{ str: "نص الصفحة الثانية", transform: [1, 0, 0, 10, 20, 700], width: 80, height: 10 }] }),
      };
    },
    destroy: async () => {},
  };
  RD.openPdf = async () => doc;
  try {
    const result = await RD.readPdf({ size: 100, name: "partial.pdf" }, { ocr: false });
    assert.equal(result.pages.length, 2);
    assert.equal(result.pages[0].failed, true);
    assert.equal(result.pages[1].items[0].s, "نص الصفحة الثانية");
    assert.ok(result.notes.some((note) => note.includes("تعذرت قراءة طبقة النص")));
  } finally {
    RD.openPdf = originalOpenPdf;
  }
});

test("blank cells are left empty and original values are not mutated", () => {
  const input = [["Header"], ["", "0", "  5  "]];
  const copy = input.map((row) => row.slice());
  const parsed = XL.prepareSheets([{ name: "T", rows: input, header: 0 }], {
    numberFormat: "auto", dateOrder: "auto",
  });
  assert.deepEqual(input, copy);
  assert.deepEqual(parsed[0].rows, copy);
});

test("legacy conversion remains available when the new options are not supplied", () => {
  const parsed = XL.typed("1,234.50", true, {});
  assert.equal(parsed.v, 1234.5);
});

test("account and identifier columns remain text based on their header labels", () => {
  const sheet = {
    name: "كشف",
    header: 0,
    rows: [["رقم الحساب", "المبلغ"], ["1234567890", "250.00"]],
  };
  const identifiers = XL.identifierColumns(sheet);
  assert.equal(identifiers[0], true);
  assert.equal(XL.typed(sheet.rows[1][0], !identifiers[0], {}).v, "1234567890");
  assert.equal(XL.typed(sheet.rows[1][1], !identifiers[1], { numberFormat: "dot" }).v, 250);
  const prepared = XL.prepareSheets([sheet], { numberFormat: "auto", dateOrder: "auto" });
  assert.equal(prepared.length, 1);
});

test("Arabic percent glyph and currency-before-minus forms are supported", () => {
  assert.equal(XC.parseCell("١٢٫٥٪", { numberFormat: "auto" }).value, 0.125);
  assert.equal(XC.parseCell("-SAR 1,250.00", { numberFormat: "dot" }).value, -1250);
  assert.equal(XC.parseCell("-ر.س. ٢٥٠٫٧٥", { numberFormat: "auto" }).value, -250.75);
});

test("ExcelJS writer keeps ambiguous values as strings and includes the review worksheet", async () => {
  const originalTG = globalThis.TG;
  const originalExcelJS = globalThis.ExcelJS;
  let capturedWorkbook;
  class FakeWorksheet {
    constructor(name, options) { this.name = name; this.options = options; this.cells = {}; this.columns = {}; }
    getCell(row, column) {
      const key = row + "," + column;
      if (!this.cells[key]) this.cells[key] = {};
      return this.cells[key];
    }
    getColumn(column) {
      if (!this.columns[column]) this.columns[column] = {};
      return this.columns[column];
    }
  }
  class FakeWorkbook {
    constructor() {
      this.worksheets = [];
      this.xlsx = { writeBuffer: async () => new Uint8Array([1, 2, 3]) };
      capturedWorkbook = this;
    }
    addWorksheet(name, options) {
      const sheet = new FakeWorksheet(name, options);
      this.worksheets.push(sheet);
      return sheet;
    }
  }
  globalThis.ExcelJS = { Workbook: FakeWorkbook };
  globalThis.TG = { lib: async () => {}, dl: () => {} };
  try {
    await XL.save([{
      name: "كشف",
      header: 0,
      rows: [["المبلغ", "رقم الحساب"], ["1,234", "1234567890"]],
    }], { num: true, numberFormat: "auto", dateOrder: "auto", conversionReview: true });
    assert.equal(capturedWorkbook.worksheets.length, 2);
    assert.equal(capturedWorkbook.worksheets[0].getCell(2, 1).value, "1,234");
    assert.equal(capturedWorkbook.worksheets[0].getCell(2, 2).value, "1234567890");
    assert.equal(capturedWorkbook.worksheets[1].name, "مراجعة التحويل");
  } finally {
    if (originalTG === undefined) delete globalThis.TG; else globalThis.TG = originalTG;
    if (originalExcelJS === undefined) delete globalThis.ExcelJS; else globalThis.ExcelJS = originalExcelJS;
  }
});

test("SheetJS writer applies the same conservative parsing and creates a review sheet", async () => {
  const originalTG = globalThis.TG;
  const originalXLSX = globalThis.XLSX;
  let saved;
  const sheets = {};
  const XLSX = {
    utils: {
      book_new: () => ({ SheetNames: [], Sheets: {} }),
      book_append_sheet: (wb, ws, name) => {
        wb.SheetNames.push(name);
        wb.Sheets[name] = ws;
        sheets[name] = ws;
      },
      encode_cell: ({ r, c }) => "C" + (c + 1) + "R" + (r + 1),
      encode_range: ({ s, e }) => s.r + "," + s.c + ":" + e.r + "," + e.c,
      decode_range: () => ({ s: { r: 0, c: 0 }, e: { r: 0, c: 0 } }),
    },
    writeFile: (wb, name) => { saved = { wb, name }; },
  };
  globalThis.XLSX = XLSX;
  globalThis.TG = { lib: async () => {}, dl: () => {} };
  try {
    await XL.lite([{
      name: "كشف",
      header: 0,
      rows: [["المبلغ"], ["1,234"], ["=1+1"]],
    }], { num: true, numberFormat: "auto", dateOrder: "auto" });
    assert.ok(saved);
    assert.equal(sheets["كشف"].C1R2.t, "s");
    assert.equal(sheets["كشف"].C1R2.v, "1,234");
    assert.equal(sheets["كشف"].C1R3.t, "s");
    assert.ok(sheets["مراجعة التحويل"]);
  } finally {
    if (originalTG === undefined) delete globalThis.TG; else globalThis.TG = originalTG;
    if (originalXLSX === undefined) delete globalThis.XLSX; else globalThis.XLSX = originalXLSX;
  }
});

test("manual OCR-all fallback processes text pages while preserving the original when OCR fails", async () => {
  const originalOpenPdf = RD.openPdf;
  const originalWorker = readerTG.ocrWorker;
  let calls = 0;
  readerTG.ocrWorker = async () => {
    calls++;
    throw new Error("simulated worker unavailable");
  };
  const items = Array.from({ length: 6 }, (_, index) => ({
    str: "نص رقمي طويل في الصفحة رقم " + (index + 1) + " يحتوي تفاصيل مستندية قابلة للاستخراج ",
    transform: [1, 0, 0, 10, 20, 700 - index * 20], width: 180, height: 10,
  }));
  const page = {
    getViewport: () => ({ width: 612, height: 792 }),
    getTextContent: async () => ({ items }),
  };
  const doc = { numPages: 1, getPage: async () => page, destroy: async () => {} };
  RD.openPdf = async () => doc;
  try {
    const result = await RD.readPdf({ size: 100, name: "text-with-image-table.pdf" }, {
      ocr: true, ocrAll: true,
    });
    assert.equal(calls, 1);
    assert.equal(result.pages[0].scanned, false);
    assert.equal(result.pages[0].ocrFailed, true);
    assert.ok(result.pages[0].items.length > 0);
    assert.ok(result.notes.some((note) => note.includes("تعذر إكمال OCR")));
  } finally {
    RD.openPdf = originalOpenPdf;
    readerTG.ocrWorker = originalWorker;
  }
});

test("two-digit years remain text regardless of day/month selection", () => {
  for (const input of ["03/04/24", "13/04/24", "1 يناير 24", "Jan 1, 24"]) {
    for (const dateOrder of ["auto", "dmy", "mdy"]) {
      const parsed = XC.parseCell(input, { dateOrder });
      assert.equal(parsed.type, "text", input + " " + dateOrder);
      assert.match(parsed.review, /السنة مكوّنة من رقمين/);
    }
  }
});

test("disabling numeric conversion does not create a conversion review worksheet", () => {
  const prepared = XL.prepareSheets([{
    name: "كشف",
    header: 0,
    rows: [["المبلغ"], ["1,234"], ["03/04/2024"]],
  }], { num: false, numberFormat: "auto", dateOrder: "auto" });
  assert.equal(prepared.length, 1);
});

test("accounting negatives and any explicit minus sign keep a negative result", () => {
  for (const input of ["(1,234)", "(-1,234)", "-1,234", "1,234-", "-1,234-"]) {
    const parsed = XC.parseCell(input, { numberFormat: "dot" });
    assert.equal(parsed.type, "number", input);
    assert.ok(parsed.value < 0, input);
  }
});

test("Excel's 1900 date-system offset is handled correctly around the leap-year boundary", () => {
  assert.equal(XC.parseCell("1900-01-01", {}).value, 1);
  assert.equal(XC.parseCell("1900-02-28", {}).value, 59);
  assert.equal(XC.parseCell("1900-03-01", {}).value, 61);
  assert.equal(XC.parseCell("1900-02-29", {}).type, "text");
});
