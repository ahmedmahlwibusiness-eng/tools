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


test("save confirmation only follows a successful IndexedDB write", () => {
  assert.match(js, /BK\\.saveProject\\("whiteboard", snapshot\\)/);
  assert.match(js, /if \\(saved && !dirty\\)/);
  assert.match(js, /لم يتم تأكيد الحفظ/);
});

test("unsaved changes are protected before navigation and project replacement", () => {
  assert.match(js, /beforeunload/);
  assert.match(js, /توجد تعديلات غير محفوظة/);
  assert.match(js, /saveProject\\(true\\)\\.then\\(function \\(saved\\) \\{ if \\(saved\\) openProject\\(\\); \\}\\)/);
});

test("project import validates size, node limits, images and relationship cycles", () => {
  assert.match(js, /file\\.size>20\\*1024\\*1024/);
  assert.match(js, /data\\.nodes\\.length>500/);
  assert.match(js, /data\\.edges\\.length>1000/);
  assert.match(js, /بيانات إحدى الصور غير آمنة أو غير مدعومة/);
  assert.match(js, /المشروع يحتوي على حلقة في شجرة العلاقات/);
});

test("SVG and PNG exports include the full diagram bounds", () => {
  assert.match(js, /function exportBounds\\(\\)/);
  assert.match(js, /copy\\.setAttribute\\("viewBox", \\[bounds\\.x,bounds\\.y,bounds\\.width,bounds\\.height\\]\\.join\\(" "\\)\\)/);
  assert.match(js, /image\\.naturalWidth/);
  assert.match(js, /image\\.naturalHeight/);
});

test("print size is applied on first load and restores the canvas viewport after printing", () => {
  assert.match(js, /applyPrintPageSize\\(\\$\\("wb-page-size"\\)\\.value\\)/);
  assert.match(js, /addEventListener\\("beforeprint"/);
  assert.match(js, /addEventListener\\("afterprint"/);
});
