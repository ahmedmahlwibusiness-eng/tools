import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync(new URL("../whiteboard.html", import.meta.url), "utf8");
const js = fs.readFileSync(new URL("../assets/whiteboard.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../assets/whiteboard.css", import.meta.url), "utf8");

test("Smart Creative Studio script parses", () => {
  assert.doesNotThrow(() => new vm.Script(js));
});

test("all newly wired controls exist in the page", () => {
  for (const id of ["wb-add-child","wb-remove-parent","wb-tree","wb-fullscreen","wb-background","wb-page-size","wb-image-upload","wb-ai-prompt","wb-copy-prompt"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
    assert.ok(js.includes('$("' + id + '")'), id + " must be wired");
  }
});

test("studio includes organization, workflow and planning templates", () => {
  for (const type of ["org","process","project","meeting","floorplan","infographic"]) {
    assert.match(html, new RegExp('value="' + type + '"'));
    assert.ok(js.includes('type === "' + type + '"'));
  }
});

test("Nano Banana workflow is explicit and does not auto-send user prompts", () => {
  assert.match(html, /gemini\.google\.com\/app/);
  assert.match(html, /لا يتم إرسال الوصف أو الصورة تلقائياً/);
  assert.ok(js.includes("navigator.clipboard.writeText"));
});

test("tree and image insertion styles are present", () => {
  assert.match(css, /\.wb-tree-item/);
  assert.match(css, /\.wb-ai-panel/);
  assert.match(js, /node\.image/);
  assert.match(js, /renderTree\(\)/);
});


test("saving reports success only after the IndexedDB write and serializes saves", () => {
  assert.match(js, /saveQueue = saveQueue\\.catch/);
  assert.match(js, /return BK\\.saveProject\\("whiteboard", snapshot\\)/);
  assert.match(js, /if \\(saved\\) msg\\("تم حفظ المشروع بنجاح\\."\\)/);
  assert.match(js, /تعذّر حفظ المشروع/);
});

test("text editing preserves the caret while the canvas redraws", () => {
  assert.match(js, /document\\.activeElement !== text/);
});

test("print size is applied on initial load and immediately before printing", () => {
  assert.match(js, /\\$\\("wb-page-size"\\)\\.value = applyPrintSize/);
  assert.match(js, /applyPrintSize\\(\\$\\("wb-page-size"\\)\\.value\\); window\\.print\\(\\)/);
});

test("project import validates item counts, identifiers, node geometry, images and edge references", () => {
  for (const check of [/data\\.nodes\\.length > 500/, /ids\\[node\\.id\\]/, /Number\\.isFinite\\(node\\[key\\]\\)/, /data:image\\\\\\//, /!ids\\[edge\\.from\\]/]) assert.match(js, check);
});

test("loading a different project first protects unsaved changes", () => {
  assert.match(js, /توجد تعديلات غير محفوظة/);
  assert.match(js, /if \\(dirty\\) saveProject\\(true\\)/);
});
