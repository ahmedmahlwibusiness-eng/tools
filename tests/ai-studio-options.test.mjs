import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../assets/ai-studio.js", import.meta.url), "utf8");
const reportAssistant = await readFile(new URL("../assets/report-assistant.js", import.meta.url), "utf8");
const core = await readFile(new URL("../assets/core.js", import.meta.url), "utf8");
const admin = await readFile(new URL("../assets/admin.js", import.meta.url), "utf8");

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
  assert.match(source, /concat\(taskFields\)/);
  assert.match(source, /taskControls\.wordCount\.value/);
  assert.match(source, /taskControls\.summarySize\.value/);
  assert.match(source, /taskControls\.planDays\.value/);
  assert.match(source, /taskControls\.ideaCount\.value/);
  assert.match(source, /taskControls\.editLevel\.value/);
});

test("the professional report assistant is registered and permissioned independently", () => {
  assert.match(source, /report:\{id:'ai_report'/);
  assert.match(source, /window\.TGReportStudio/);
  assert.match(reportAssistant, /function reportStudio\(slot,m\)/);
  assert.match(reportAssistant, /اختر الصياغة الأدق للموضوع/);
  assert.match(reportAssistant, /إنشاء التقرير بالمعلومات المتاحة/);
  assert.match(reportAssistant, /AI\.ask\(promptFor\(mode\),payload,\{toolId:m\.id,json:true/);
  assert.match(reportAssistant, /لا تخترع أسماء أو تواريخ أو مبالغ أو نسباً/);
  assert.match(reportAssistant, /var MAX_QUESTIONS=12/);
  assert.match(reportAssistant, /questionCount>=MAX_QUESTIONS/);
  assert.match(reportAssistant, /طباعة التقرير \/ حفظ PDF/);
  assert.match(reportAssistant, /window\.print\(\)/);
  assert.match(core, /id:'ai_report'/);
  assert.match(admin, /ai_report:'مساعد صانع التقارير'/);
});
