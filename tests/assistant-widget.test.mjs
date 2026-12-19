import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const widget = await readFile(new URL('../assets/assistant-widget.js', import.meta.url), 'utf8');
const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../assets/assistant-widget.css', import.meta.url), 'utf8');

test('assistant widget JavaScript parses successfully', () => {
  const file = new URL('../assets/assistant-widget.js', import.meta.url);
  const result = spawnSync(process.execPath, ['--check', file.pathname], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('global assistant is mounted through the shared core on authenticated pages', () => {
  assert.match(core, /function loadAssistantWidget\(\)/);
  assert.match(core, /loadAssistantWidget\(\)/);
  assert.match(widget, /tg-global-assistant/);
  assert.match(widget, /G\.loggedIn\(\)/);
});

test('assistant sends through existing ai_assistant permission and Gemini engine', () => {
  assert.match(widget, /toolId:\s*'ai_assistant'/);
  assert.match(widget, /AI\.ask\(prompt/);
  assert.match(widget, /G\.allowedIds\(\)/);
  assert.match(widget, /ai_assistant/);
});

test('contextual guides exist for the main tools', () => {
  for (const route of ['account-tree.html', 'pdf-to-excel.html', 'image-to-text.html', 'reconcile.html', 'budget.html', 'overtime.html', 'admin.html', 'academy.html', 'org-chart.html', 'member-status.html']) {
    assert.ok(widget.includes("'" + route + "'"), 'missing route guide: ' + route);
  }
  assert.match(widget, /pageContext\(\)/);
});

test('assistant context does not read form inputs or user-entered work data', () => {
  assert.doesNotMatch(widget, /querySelectorAll\(['"](?:input|textarea|select)/);
  assert.doesNotMatch(widget, /localStorage/);
  const targetScanner = widget.slice(widget.indexOf('function collectGuideTargets'), widget.indexOf('function parseGuidedPlan'));
  assert.doesNotMatch(targetScanner, /\.value/);
  assert.match(widget, /sessionStorage\.setItem\(GUIDE_SESSION_KEY/);
  assert.match(widget, /sessionStorage\.removeItem\(GUIDE_SESSION_KEY/);
});

test('assistant output is inserted as plain text and widget is responsive', () => {
  assert.match(widget, /body\.textContent\s*=/);
  assert.ok(widget.includes('node.appendData'));
  assert.match(css, /@media\(max-width:540px\)/);
  assert.match(css, /prefers-reduced-motion/);
});

test('outside pointer click closes the assistant without hijacking focus', () => {
  assert.ok(widget.includes("addEventListener('pointerdown'"));
  assert.ok(widget.includes('!root.contains(event.target)'));
  assert.ok(widget.includes('closePanel(false)'));
});

test('assistant responses are typed by grapheme and step lists use a separate message', () => {
  assert.ok(widget.includes('function typeText(target, text)'));
  assert.ok(widget.includes('Intl.Segmenter'));
  assert.ok(widget.includes('var baseDelay = reduced ? 34 : 28;'));
  assert.ok(widget.includes('target.classList.add(\'is-typing\')'));
  assert.ok(widget.includes('/[.!?؟۔]/.test(character)'));
  assert.ok(widget.includes('renderAssistantAnswer(answer, !!result.truncated)'));
  assert.ok(widget.includes("section.type === 'steps' ? ' is-steps' : ''"));
  assert.ok(widget.includes("className = 'tg-assistant-step-list'"));
  assert.ok(css.includes('.tg-assistant-message.is-steps'));
  assert.ok(css.includes('.tg-assistant-step-number'));
});

test('assistant panel prioritizes the conversation area and compacts fixed sections', () => {
  assert.match(css, /width:min\(570px,calc\(100vw - 40px\)\)/);
  assert.match(css, /bottom:16px/);
  assert.match(css, /max-height:none/);
  assert.match(css, /min-height:0/);
  assert.match(css, /\.tg-assistant-context[\s\S]*?min-height:27px/);
  assert.match(css, /\.tg-assistant-messages[\s\S]*?flex:1 1 auto/);
  assert.match(css, /\.tg-assistant-message-body[\s\S]*?font-size:14px/);
});

test('assistant uses an animated robot avatar and state-aware speaking motion', () => {
  assert.match(widget, /function robotMarkup\(\)/);
  assert.match(widget, /tg-assistant-trigger-robot/);
  assert.match(widget, /tg-assistant-head-robot/);
  assert.match(widget, /function setRobotState\(state\)/);
  assert.match(widget, /setRobotState\('thinking'\)/);
  assert.match(widget, /setRobotState\('speaking'\)/);
  assert.match(widget, /setRobotState\('idle'\)/);
  assert.match(css, /@keyframes tgRobotWave/);
  assert.match(css, /@keyframes tgRobotMouth/);
  assert.match(css, /\.is-speaking \.tg-robot-mouth-open/);
  assert.match(css, /z-index:2147483000/);
  assert.match(css, /max-height:640px/);
  assert.match(css, /@keyframes tgRobotGesture/);
  assert.match(css, /@keyframes tgRobotTalk/);
  assert.match(css, /is-typing:after/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('assistant prompt requests a separate numbered execution section only when useful', () => {
  assert.ok(widget.includes('قسم مستقل بعنوان «خطوات التنفيذ»'));
  assert.ok(widget.includes('لا تنشئ قائمة خطوات شكلية'));
});

test('interactive guided tour builds targets from real visible controls', () => {
  assert.match(widget, /function collectGuideTargets\(\)/);
  assert.match(widget, /function guideElementContext/);
  assert.match(widget, /area: area/);
  assert.match(widget, /function isGuideField/);
  assert.match(widget, /var kind = isGuideField\(node\)/);
  assert.match(widget, /if \(isGuideField\(node\)\)/);
  assert.match(widget, /data-tg-guide-target/);
  assert.match(widget, /isGuideElementVisible\(node\)/);
  assert.match(widget, /guideElementLabel\(node\)/);
  assert.match(widget, /requires_explicit_goal/);
  assert.match(widget, /function parseGuidedPlan/);
  assert.match(widget, /var node = byKey\[target\]/);
  assert.match(widget, /function requestGuidedPlan/);
});

test('guided tour starts from natural language and a dedicated quick action', () => {
  assert.match(widget, /function looksLikeGuidedRequest/);
  assert.match(widget, /علمني عملياً/);
  assert.ok(widget.includes('كيف|على|طريقة|الضغط'));
  assert.match(widget, /await startGuidedTour\(question, \[\], false\)/);
  assert.match(widget, /علمني عملياً كيف أستخدم الأداة الحالية/);
});

test('guided tour highlights a target, waits for user action and follows same-origin navigation', () => {
  assert.match(widget, /function showGuidedStep/);
  assert.match(widget, /tg-guide-spotlight/);
  assert.match(widget, /node\.addEventListener\('click', guideTargetHandler, true\)/);
  assert.match(widget, /savePendingGuidedTour\(destination\)/);
  assert.match(widget, /function readPendingGuidedTour/);
  assert.match(widget, /data\.pathname !== location\.pathname/);
  assert.match(css, /\.tg-guide-spotlight/);
  assert.match(css, /\.tg-guide-card/);
  assert.match(css, /@keyframes tgGuideHop/);
  assert.match(css, /@keyframes tgGuideArmWalk/);
});

test('guided tour refreshes the page after the last planned step instead of ending', () => {
  const start = widget.indexOf('function advanceGuidedTour');
  const end = widget.indexOf('function showGuidedPlanEmpty', start);
  const advance = widget.slice(start, end);
  assert.ok(advance.includes('guidedTour.index >= guidedTour.steps.length'));
  assert.ok(advance.includes('regenerateGuidedPlan();'));
  assert.equal(advance.includes('endGuidedTour'), false);
  assert.ok(widget.includes('function showGuidedPlanEmpty'));
  assert.ok(widget.includes('guidedTour.waitingForPlan = true'));
  assert.ok(widget.includes('if (guidedTour.waitingForPlan) regenerateGuidedPlan()'));
  assert.ok(widget.includes('if (!guidedTour || guidedTour.waitingForPlan) return'));
  assert.ok(widget.includes("guideNextButton.textContent = 'تم، التالي'"));
  assert.ok(widget.includes("guideNextButton.textContent = 'إعادة فحص الصفحة'"));
});

test('guided tour supports optional Arabic speech controlled by the user', () => {
  assert.match(widget, /function speakGuideInstruction/);
  assert.match(widget, /SpeechSynthesisUtterance/);
  assert.match(widget, /guideVoiceButton/);
  assert.match(css, /\.tg-guide-voice/);
  assert.match(css, /\.is-speaking \.tg-robot-mouth-open/);
});

test('guided tour uses only ai_assistant and never invokes page actions on its own', () => {
  assert.match(widget, /AI\.ask\(prompt, \[\], \{ toolId: 'ai_assistant'/);
  assert.match(widget, /لا تجعل الروبوت ينقر نيابة عن المستخدم/);
  assert.match(widget, /guideGuardHandler/);
  assert.match(widget, /advanceGuidedTour/);
});
