import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

test("every ./python/... asset fetched in pdf-python-worker.js exists and has ?v=", async () => {
  const worker = await readFile(path.join(rootDir, "assets/pdf-python-worker.js"), "utf8");
  assert.ok(worker.includes('const ASSET_VERSION = "9";'), "ASSET_VERSION should be set");

  const directMatches = [...worker.matchAll(/new URL\("\.\/python\/([^"]+)"\s*\+\s*ASSET_VERSION,\s*import\.meta\.url\)/g)];
  assert.ok(directMatches.length >= 21, `expected >=21 versioned python URLs, got ${directMatches.length}`);

  for (const match of directMatches) {
    const raw = match[1];
    assert.ok(raw.includes("?v="), `missing ?v= on ${raw}`);
    const relPath = raw.split("?")[0];
    await access(path.join(rootDir, "assets/python", relPath));
  }

  // Ensure no bare unversioned ./python/*.py or .b64 URL remains
  const bare = [...worker.matchAll(/new URL\("\.\/python\/([^"?]+)"\s*,\s*import\.meta\.url\)/g)];
  assert.equal(bare.length, 0, `found unversioned python URLs: ${bare.map((m) => m[1]).join(", ")}`);
});

test("universal export options are wired from HTML to bridge, worker fallback, and Python", async () => {
  const html = await readFile(path.join(rootDir, "pdf-to-excel.html"), "utf8");
  const bridge = await readFile(path.join(rootDir, "assets/pdf-python.js"), "utf8");
  const worker = await readFile(path.join(rootDir, "assets/pdf-python-worker.js"), "utf8");
  const py = await readFile(path.join(rootDir, "assets/python/pdf_to_excel.py"), "utf8");

  assert.ok(html.includes('id="pdf-sheet-mode"'));
  assert.ok(html.includes('id="pdf-strip-headers"'));
  assert.ok(html.includes('value="single_sheet"'));
  assert.ok(html.includes('value="per_page"'));
  assert.ok(html.includes("assets/pdf-python.js?v=9"));

  assert.ok(bridge.includes("assets/pdf-python-worker.js?v=9"));
  assert.ok(bridge.includes("readUniversalExportOptions"));
  assert.ok(bridge.includes("sheet_mode"));
  assert.ok(bridge.includes("strip_headers"));

  assert.ok(worker.includes('fallbackResult.fallback = "pdfplumber"'));
  assert.ok(worker.includes("تم التبديل تلقائياً من Camelot إلى pdfplumber"));

  assert.ok(py.includes("def apply_universal_export_options("));
  assert.ok(py.includes("ws.freeze_panes"));
  assert.ok(py.includes("_sheets_contain_arabic"));
});
