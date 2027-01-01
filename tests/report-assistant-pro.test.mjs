import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const report = await readFile(new URL("../assets/report-assistant.js", import.meta.url), "utf8");
const engine = await readFile(new URL("../assets/engine-ai.js", import.meta.url), "utf8");
const page = await readFile(new URL("../ai-tool.html", import.meta.url), "utf8");
const css = await readFile(new URL("../assets/report-assistant.css", import.meta.url), "utf8");

test("report assistant captures purpose, audience, department, reporting period and wider domains", () => {
  for (const value of [
    "الغرض من التقرير", "الإدارة / القسم", "الفترة محل التقرير",
    "رقابية وتدقيقية", "سلامة ومخاطر", "تقنية ومعلومات",
    "خدمات وعملاء", "طلب قرار أو اعتماد",
  ]) assert.ok(report.includes(value), "Missing report context field: " + value);
});

test("report assistant accepts bounded PDF and image evidence with explicit user notice", () => {
  assert.match(report, /var MAX_FILES=5,MAX_BYTES=7\*1024\*1024/);
  assert.match(report, /application\/pdf/);
  assert.match(report, /image\/png/);
  assert.match(report, /image\/jpeg/);
  assert.match(report, /image\/webp/);
  assert.match(report, /المرفقات التي تختارها وملاحظات المستندات المستخرجة إلى مزود الذكاء الاصطناعي/);
  assert.match(report, /لا يدعم هذا الإصدار ملفات Excel وWord مباشرة/);
  assert.match(report, /attachmentMetadata/);
  assert.match(report, /clearFilesButton.hidden=false/);
  assert.match(report, /if\(replacingDraft\)clearAttachments\(\)/);
  assert.match(report, /رقم التقرير \(اختياري\)/);
  assert.match(report, /تاريخ التقرير/);
  assert.match(report, /function localDateString/);
});

test("drafts are restored per signed-in user in the current browser session", () => {
  assert.match(report, /sessionStorage\.setItem\(draftKey/);
  assert.match(report, /sessionStorage\.getItem\(draftKey/);
  assert.match(report, /auth\.uid/);
  assert.match(report, /لم تُحفظ الملفات نفسها/);
  assert.match(report, /12\*60\*60\*1000/);
});

test("report readiness is reviewed without relying on an invented percentage", () => {
  assert.match(report, /ready_for_review/);
  assert.match(report, /needs_completion/);
  assert.match(report, /not_ready/);
  assert.match(report, /criticalGaps/);
  assert.match(report, /function localQualityAudit/);
  assert.match(report, /var placeholders=/);
  assert.match(report, /absent\.length\|\|placeholders/);
  assert.match(report, /contradictions/);
  assert.match(report, /فحص جودة التقرير بشكل نقدي/);
  assert.match(report, /هذا التقييم ليس اعتماداً رسمياً/);
  assert.doesNotMatch(report, /scorePercent|completionPercent|نسبة اكتمال/);
});

test("evidence and recommendations are traceable through rendered matrices and an action plan", () => {
  assert.match(report, /riskMatrix/);
  assert.match(report, /alternativesMatrix/);
  assert.match(report, /سجل المخاطر والضوابط/);
  assert.match(report, /مقارنة البدائل والحلول/);
  assert.match(report, /evidenceMatrix/);
  assert.match(report, /مصفوفة ربط النتائج بالأدلة/);
  assert.match(report, /حالة الإثبات/);
  assert.match(report, /حدود الدليل/);
  assert.match(report, /actionPlan/);
  assert.match(report, /خطة المعالجة والتنفيذ/);
  assert.match(report, /مؤشر الإنجاز/);
  assert.match(report, /priority/);
});

test("failed requests expose a retry of the last step and keep the draft recoverable", () => {
  assert.match(report, /إعادة المحاولة دون فقد المحادثة/);
  assert.match(report, /retryMode=mode/);
  assert.match(report, /questionCount=0/);
  assert.match(report, /جولة استكمال جديدة/);
  assert.match(report, /function retry\(\)/);
  assert.match(report, /saveDraft\(\)/);
  assert.match(report, /تعذّر إكمال هذه الخطوة/);
});

test("manual editing marks previous review stale and offers a Word-compatible export", () => {
  assert.match(report, /تم تعديل نص التقرير يدوياً/);
  assert.match(report, /أعد فحص الجودة/);
  assert.match(report, /application\/msword/);
  assert.match(report, /تقرير-مهني\.doc/);
  assert.match(report, /تنزيل Word/);
  assert.match(report, /function wordTable/);
  assert.match(report, /var riskRows=/);
  assert.match(report, /var alternativeRows=/);
  assert.match(report, /مصفوفة ربط النتائج بالأدلة/);
  assert.match(report, /خطة المعالجة والتنفيذ/);
});

test("shared AI requests retry only transient gateway and service-unavailable failures", () => {
  assert.match(engine, /retryDelays=\[1200,2600\]/);
  assert.match(engine, /var temporary=\(res\.status===502\|\|res\.status===503\|\|res\.status===504\)/);
  assert.match(engine, /await sleep\(retryDelays\[attempt\]\)/);
  assert.match(engine, /لا نكرر أخطاء الصلاحيات أو الحصة/);
});

test("the report page loads the versioned assistant stylesheet and cache-busted scripts", () => {
  assert.match(page, /assets\/report-assistant\.css\?v=2/);
  assert.match(page, /assets\/engine-ai\.js\?v=12/);
  assert.match(page, /assets\/report-assistant\.js\?v=2/);
  assert.match(css, /@page\{size:A4/);
  assert.match(css, /\.ai-report-risk,\.ai-report-alternatives,\.ai-report-evidence,\.ai-report-plan\{page-break-inside:auto/);
  assert.doesNotMatch(css, /\.ai-report-output \.ai-report-evidence,\.ai-report-output \.ai-report-plan/);
  assert.match(css, /@media\(max-width:760px\)/);
});
