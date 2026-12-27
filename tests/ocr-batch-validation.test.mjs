import test from "node:test";
import assert from "node:assert/strict";

await import("../assets/engine-ocr.js");
const OC = globalThis.OC;

test("OCR batch validation accepts supported images within limits", () => {
  const a = { name: "scan.png", type: "image/png", size: 1024 };
  const b = { name: "photo.jpg", type: "image/jpeg", size: 2048 };
  const result = OC.validateBatch([a, b]);
  assert.deepEqual(result.accepted, [a, b]);
  assert.deepEqual(result.rejected, []);
});

test("OCR batch validation rejects non-image and oversized files", () => {
  const invalid = { name: "notes.pdf", type: "application/pdf", size: 100 };
  const huge = { name: "large.png", type: "image/png", size: 21 * 1024 * 1024 };
  const valid = { name: "ok.webp", type: "image/webp", size: 200 };
  const result = OC.validateBatch([invalid, huge, valid]);
  assert.deepEqual(result.accepted, [valid]);
  assert.equal(result.rejected.length, 2);
  assert.match(result.rejected[0], /صيغة صورة غير مدعومة/);
  assert.match(result.rejected[1], /أكبر من 20 MB/);
});

test("OCR batch validation enforces the remaining image-count allowance", () => {
  const files = Array.from({ length: 4 }, (_, i) => ({
    name: "scan-" + i + ".png", type: "image/png", size: 100
  }));
  const result = OC.validateBatch(files, { maxFiles: 2, maxBytes: 1000 });
  assert.equal(result.accepted.length, 2);
  assert.equal(result.rejected.length, 2);
});

test("OCR batch validation handles a full queue without accepting extra files", () => {
  const file = { name: "extra.png", type: "image/png", size: 100 };
  const result = OC.validateBatch([file], { maxFiles: 0 });
  assert.deepEqual(result.accepted, []);
  assert.equal(result.rejected.length, 1);
});
