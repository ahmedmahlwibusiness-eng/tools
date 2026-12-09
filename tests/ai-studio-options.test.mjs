import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../assets/ai-studio.js", import.meta.url), "utf8");

test("each AI tool exposes controls suited to its task", () => {
  for (const key of [
    "answerFormat", "wordCount", "sourceLang", "summarySize",
    "summaryFormat", "planDays", "dailyMinutes", "ideaCount",
    "ideaType", "editLevel", "proofFormat",
  ]) {
    assert.match(source, new RegExp("taskControls\\." + key));
  }
});

test("AI prompts preserve facts and avoid invented information", () => {
  assert.match(source, /لا تخترعها/);
  assert.match(source, /لا تختلق إحصاءات أو مصادر/);
  assert.match(source, /حافظ حرفياً على الأسماء والأرقام والتواريخ والمبالغ/);
  assert.match(source, /لا تضف توصيات أو حقائق من خارج النص/);
});

test("tool-specific options are rendered and included in the generated prompt", () => {
  assert.match(source, /concat\\(taskFields\\)/);
  assert.match(source, /taskControls\\.wordCount\\.value/);
  assert.match(source, /taskControls\\.summarySize\\.value/);
  assert.match(source, /taskControls\\.planDays\\.value/);
  assert.match(source, /taskControls\\.ideaCount\\.value/);
  assert.match(source, /taskControls\\.editLevel\\.value/);
});
