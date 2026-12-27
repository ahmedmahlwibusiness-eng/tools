import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const aiSource = await readFile(new URL("../assets/engine-ai.js", import.meta.url), "utf8");
const toolsSource = await readFile(new URL("../assets/tools.js", import.meta.url), "utf8");
const readerSource = await readFile(new URL("../assets/reader.js", import.meta.url), "utf8");
const workerSource = await readFile(new URL("../worker/index.js", import.meta.url), "utf8");
const markupStart = toolsSource.indexOf("function pdfTool(node){");
const markupEnd = toolsSource.indexOf("function ocrTool(node){", markupStart);
const pdfMarkup = toolsSource.slice(markupStart, markupEnd);

const sandbox = { module: { exports: {} } };
sandbox.globalThis = sandbox;
vm.runInNewContext(aiSource, sandbox, { filename: "engine-ai.js" });
const AI = sandbox.module.exports;

test("Gemini page review requires every numeric cell to be supported by its cited PDF.js lines", () => {
  const local = [["البيان", "المبلغ"], ["شراء مواد", "1,000"]];
  const good = {
    rows: [{ source_line_ids: [2], cells: ["شراء مواد", "1,000"], confidence: "high" }],
    rtl: true,
    truncated: false,
  };
  const lines = [{ id: 1, text: "البيان المبلغ" }, { id: 2, text: "شراء مواد 1,000" }];
  const valid = AI.validatePdfPageReview(good, local, lines);
  assert.equal(valid.valid, true);
  assert.deepEqual(Array.from(valid.rows[0]), ["شراء مواد", "1,000"]);
});

test("Gemini cannot alter the amount or invent a number", () => {
  const local = [["البيان", "المبلغ"], ["شراء مواد", "1,000"]];
  const changed = {
    rows: [{ source_line_ids: [2], cells: ["شراء مواد", "1,500"], confidence: "high" }],
    rtl: true,
    truncated: false,
  };
  const lines = [{ id: 2, text: "شراء مواد 1,000" }];
  assert.equal(AI.validatePdfPageReview(changed, local, lines).valid, false);
});

test("Gemini rows must cite real source lines and high confidence", () => {
  const local = [["الوصف", "المبلغ"], ["صرف", "٢٥٠"]];
  const base = { rows: [{ source_line_ids: [7], cells: ["صرف", "250"], confidence: "high" }], truncated: false };
  assert.equal(AI.validatePdfPageReview(base, local, [{ id: 1, text: "صرف ٢٥٠" }]).valid, false);
  const lowConfidence = { rows: [{ source_line_ids: [1], cells: ["صرف", "250"], confidence: "medium" }], truncated: false };
  assert.equal(AI.validatePdfPageReview(lowConfidence, local, [{ id: 1, text: "صرف ٢٥٠" }]).valid, false);
});

test("currency is accepted only when Gemini cites matching heading text outside the table", () => {
  const review = {
    rows: [{ source_line_ids: [2], cells: ["إيراد", "700"], confidence: "high" }],
    currency: { code: "YER", text: "ريال يمني", source_line_ids: [1], confidence: "high" },
    truncated: false,
  };
  const valid = AI.validatePdfPageReview(
    review,
    [["الوصف", "المبلغ"], ["إيراد", "700"]],
    [{ id: 1, text: "العملة: ريال يمني" }, { id: 2, text: "إيراد 700" }],
  );
  assert.equal(valid.valid, true);
  assert.equal(valid.currency.code, "YER");
});

test("scanned pages without a local table remain explicitly provisional", () => {
  const review = { rows: [{ source_line_ids: [1], cells: ["رسوم", "45"], confidence: "high" }], truncated: false };
  const result = AI.validatePdfPageReview(review, [], [{ id: 1, text: "رسوم 45" }]);
  assert.equal(result.valid, true);
  assert.equal(result.provisional, true);
});

test("PDF review UI, source image capture, and fixed free-tier route are wired", () => {
  assert.match(pdfMarkup, /data-o="aiReview"/);
  assert.match(pdfMarkup, /AI\.reconcilePdfPage/);
  assert.match(readerSource, /capturePages/);
  assert.match(readerSource, /RD\.evidenceLines/);
  assert.match(aiSource, /spans:\(line\.items\|\|\[\]\)/);
  assert.match(aiSource, /if\(selectedTool==='pdf'\)requestOptions\.freeModel='pdf-page-review'/);
  assert.match(pdfMarkup, /useAiFallback=aiEnabled&&aiReviewMode===\'off\'/);
  assert.equal((pdfMarkup.match(/var camelotPagesUsed=0;/g) || []).length, 1);
  assert.match(aiSource, /gemini-3\.1-flash-lite/);
  assert.match(aiSource, /\/api\/ai\/pdf-review/);
  assert.match(workerSource, /const isPdfPageReview/);
  assert.match(workerSource, /isPdfPageReview \? "gemini-3\.1-flash-lite"/);
});
