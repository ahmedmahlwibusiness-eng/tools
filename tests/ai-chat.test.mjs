import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const page = await readFile(new URL("../ai-chat.html", import.meta.url), "utf8");
const core = await readFile(new URL("../assets/core.js", import.meta.url), "utf8");

test("the AI assistant entry opens the official Google Gemini app directly", () => {
  assert.match(core, /id:'ai_workspace',t:'المساعد الذكي',u:'ai-chat\.html'/);
  assert.match(page, /https:\/\/gemini\.google\.com\/app/);
  assert.match(page, /window\.location\.replace/);
  assert.match(page, /افتح Gemini الآن/);
  assert.doesNotMatch(page, /assets\/ai-chat\.js/);
  assert.doesNotMatch(page, /assets\/engine-ai\.js/);
});
