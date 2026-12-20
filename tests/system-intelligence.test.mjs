import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const architect = require('../assets/system-intelligence-architect.js');
const architectSource = await readFile(new URL('../assets/system-intelligence-architect.js', import.meta.url), 'utf8');

const page = await readFile(new URL('../system-intelligence.html', import.meta.url), 'utf8');
const script = await readFile(new URL('../assets/system-intelligence.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../assets/system-intelligence.css', import.meta.url), 'utf8');
const aiScript = await readFile(new URL('../assets/system-intelligence-ai.js', import.meta.url), 'utf8');
const e2eScript = await readFile(new URL('../scripts/system-intelligence-e2e.mjs', import.meta.url), 'utf8');
const e2eWorkflow = await readFile(new URL('../.github/workflows/system-intelligence-e2e.yml', import.meta.url), 'utf8');
const worker = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const workerWrangler = await readFile(new URL('../worker/wrangler.toml', import.meta.url), 'utf8');
const admin = await readFile(new URL('../assets/admin.js', import.meta.url), 'utf8');
const adminHtml = await readFile(new URL('../admin.html', import.meta.url), 'utf8');
const inspector = await readFile(new URL('../assets/system-inspector.js', import.meta.url), 'utf8');
const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');
const memberStatus = await readFile(new URL('../member-status.html', import.meta.url), 'utf8');
const adminRecovery = await readFile(new URL('../admin-recovery.html', import.meta.url), 'utf8');
const ownerRecovery = await readFile(new URL('../owner-password-recovery.html', import.meta.url), 'utf8');
const academyVerify = await readFile(new URL('../academy-verify.html', import.meta.url), 'utf8');
const accountTreeScript = await readFile(new URL('../assets/account-tree.js', import.meta.url), 'utf8');
const aiToolPage = await readFile(new URL('../ai-tool.html', import.meta.url), 'utf8');
const whiteboardPage = await readFile(new URL('../whiteboard.html', import.meta.url), 'utf8');
const transferMemoPage = await readFile(new URL('../transfer-memos.html', import.meta.url), 'utf8');
const transferMemoScript = await readFile(new URL('../assets/transfer-memos.js', import.meta.url), 'utf8');

test('page architect classifies page purpose from route, title and structural signals', () => {
  const report = architect.classifyPage({
    path: '/budget-reports.html',
    title: 'تقارير الموازنة',
    headings: 'تقرير الموازنة الشهرية',
    signals: { hasExport: true, hasDateFilter: true, hasResultArea: true }
  });
  assert.equal(report.type, 'report');
  assert.ok(report.confidence >= 60);
  assert.ok(report.label.includes('تقارير'));

  const listing = architect.classifyPage({
    path: '/members.html',
    title: 'إدارة الأعضاء',
    signals: { hasSearch: true, hasRecordList: true }
  });
  assert.equal(listing.type, 'listing');
});

test('static security scan reports the total number of HTML insertion sinks and capped line evidence', () => {
  const source = Array.from({ length: 25 }, (_, index) => 'node.innerHTML = value' + index + ';').join('\n');
  const result = architect.auditClientScript(source, 'assets/example.js');
  const finding = result.findings.find(item => item.id === 'SEC-HTML-SINK');
  assert.ok(finding);
  assert.equal(finding.matchCount, 25);
  assert.equal(finding.files[0].count, 25);
  assert.equal(finding.files[0].lines.length, 20);
  assert.equal(finding.files[0].truncated, true);
  assert.match(finding.evidence, /إجمالي المواضع: 25/);
  assert.doesNotMatch(finding.evidence, /value\d/);
});

test('page architect suggests role-specific capabilities without claiming missing functionality as fact', () => {
  const review = architect.capabilityReview('tool', {
    hasInputArea: true, hasRunAction: true, hasResultArea: false,
    hasCancelAction: false, hasExport: false
  });
  assert.ok(review.possibleGaps.some(item => item.key === 'output'));
  assert.ok(review.possibleGaps.every(item => item.confirmationRequired === true));
  assert.match(review.disclaimer, /لا تعتبر الوظيفة مفقودة/);
});

test('layout planner returns a page-specific order and action grouping suggestions', () => {
  const plan = architect.buildLayoutPlan({
    classification: { type: 'report' },
    signals: { hasSearch: true, hasDateFilter: true, hasExport: true, hasPrint: true },
    layout: { consistencyNotes: ['تفاوت ارتفاع الأزرار'] }
  });
  assert.equal(plan.type, 'report');
  assert.ok(plan.orderedZones.indexOf('فلاتر الفترة والمعايير') < plan.orderedZones.indexOf('الجدول أو الرسم البياني'));
  assert.ok(plan.actionOrganization.some(item => /التصدير والطباعة/.test(item)));
  assert.equal(plan.mode, 'proposal-only');
});


test('diagnostics pages are classified from purpose and visible page content', () => {
  const result = architect.classifyPage({
    path: '/tools/system-intelligence.html',
    title: 'مركز ذكاء النظام',
    headings: 'نتائج الفحص والمراجعة الأمنية',
    bodyText: 'الفحص الشامل ومؤشرات الأمن السيبراني وحالة الخدمات',
    signals: { hasDiagnostics: true, hasSecurityReview: true, hasResultArea: true, hasExport: true }
  });
  assert.equal(result.type, 'diagnostics');
  assert.ok(result.confidence >= 75);
  assert.match(result.label, /تشخيص/);
});

test('page inventory ignores hidden landmarks and forms', () => {
  function node(text, hidden) {
    const view = null;
    return {
      textContent: text || '',
      ownerDocument: { defaultView: view },
      getAttribute() { return null; },
      getBoundingClientRect() { return { x: 0, y: 0, width: hidden ? 0 : 100, height: hidden ? 0 : 24 }; },
      closest(selector) { return hidden && /\[hidden|\[aria-hidden/.test(selector) ? this : null; },
      querySelector() { return null; }
    };
  }
  const visibleMain = node('المحتوى الرئيسي', false);
  const hiddenMain = node('لوحة مخفية', true);
  const visibleForm = node('', false);
  const hiddenForm = node('', true);
  const doc = {
    title: 'مركز ذكاء النظام',
    body: { innerText: 'مركز ذكاء النظام الفحص الشامل الأمن السيبراني نتائج الفحص' },
    querySelectorAll(selector) {
      if (selector === 'h1,h2,h3') return [node('مركز ذكاء النظام', false)];
      if (selector === 'main') return [visibleMain, hiddenMain];
      if (selector === 'form') return [visibleForm, hiddenForm];
      return [];
    }
  };
  const profile = architect.profileDocument(doc, { path: '/tools/system-intelligence.html', source: 'static-html' });
  assert.equal(profile.components.landmarks.main, 1);
  assert.equal(profile.components.forms, 1);
  assert.ok(!profile.layout.consistencyNotes.some(note => /أكثر من منطقة main/.test(note)));
  assert.equal(profile.classification.type, 'diagnostics');
});


test('button height diagnostics compare only buttons inside the same action group', () => {
  const buttonSelector = 'button,[role="button"],input[type="submit"],input[type="button"]';
  const actionSelector = '[class*="action"],[class*="toolbar"],[class*="button-group"],[class*="form-footer"],[class*="actions"]';
  function makeButton(height, group) {
    return {
      nodeType: 1, textContent: 'تنفيذ', ownerDocument: { defaultView: null },
      getAttribute() { return null; }, hasAttribute() { return false; },
      closest(selector) {
        if (selector === '[hidden],[aria-hidden="true"]') return null;
        return selector === actionSelector ? group : null;
      },
      getBoundingClientRect() { return { x: 0, y: 0, width: 100, height }; }
    };
  }
  const heading = { textContent: 'تشخيص النظام', getAttribute() { return null; }, closest() { return null; } };
  function profile(buttons) {
    const doc = {
      title: 'مركز ذكاء النظام', body: { innerText: 'الفحص الشامل ومراجعة أمنية' },
      querySelectorAll(selector) {
        if (selector === 'h1,h2,h3') return [heading];
        if (selector === buttonSelector) return buttons;
        return [];
      }
    };
    return architect.profileDocument(doc, { path: '/tools/system-intelligence.html', source: 'runtime' });
  }
  const left = { id: 'left-actions', className: 'left-actions' };
  const right = { id: 'right-actions', className: 'right-actions' };
  const unrelated = profile([makeButton(30, left), makeButton(77, right)]);
  assert.equal(unrelated.layout.buttonHeightSpread, 0);
  assert.ok(!unrelated.layout.consistencyNotes.some(note => /ارتفاع أزرار داخل مجموعة/.test(note)));
  const sameGroup = profile([makeButton(30, left), makeButton(47, left)]);
  assert.equal(sameGroup.layout.buttonHeightSpread, 17);
  assert.ok(sameGroup.layout.consistencyNotes.some(note => /ارتفاع أزرار داخل مجموعة/.test(note)));
  const ungrouped = profile([
    makeButton(36, null), makeButton(36, null),
    makeButton(36, null), makeButton(36, null)
  ]);
  assert.ok(ungrouped.layout.consistencyNotes.some(note => /دون حاوية إجراء واضحة/.test(note)));
});

test('static HTML analysis preserves structural elements without a live browser layout', () => {
  const heading = { textContent: 'منشئ الأشجار', ownerDocument: { defaultView: null }, getAttribute() { return null; }, closest() { return null; } };
  const main = { nodeType: 1, textContent: 'المحتوى الرئيسي', ownerDocument: { defaultView: null }, getAttribute() { return null; }, hasAttribute() { return false; }, closest() { return null; }, querySelector() { return null; }, getBoundingClientRect() { return { x: 0, y: 0, width: 0, height: 0 }; } };
  const doc = { title: 'منشئ الأشجار', body: { textContent: 'منشئ الأشجار المحاسبية والإدارية' }, querySelectorAll(selector) { if (selector === 'h1,h2,h3') return [heading]; if (selector === 'main') return [main]; return []; } };
  const profile = architect.profileDocument(doc, { path: '/account-tree.html', source: 'static-html' });
  assert.equal(profile.components.landmarks.main, 1);
});

test('visual inspector scopes page checks and reports duplicate IDs with exact targets', () => {
  assert.ok(inspector.includes("function pageRoot()"));
  assert.ok(inspector.includes("function pageNodes(root,selector)"));
  assert.ok(inspector.includes("n.parentElement===D.body"));
  assert.ok(inspector.includes("if(id)n.id=id;"));
  assert.ok(inspector.includes("duplicateIds:duplicateEvidence"));
  assert.ok(inspector.includes("emptyIdTargets:emptyIdTargets"));
  assert.ok(inspector.includes("schemaVersion:3"));
  assert.ok(inspector.includes("trigger.addEventListener('click',function(){overlay.hidden=false;runAudit();close.focus()})"));
  assert.ok(inspector.includes("setAttribute('aria-label','تحديد الموضع')"));
});

test('credential and recovery forms explicitly use POST and dynamic UI avoids direct string insertion', () => {
  assert.match(memberStatus, /<form[^>]*id="member-status-form"[^>]*method="post"/i);
  assert.match(adminRecovery, /<form[^>]*id="recovery-form"[^>]*method="post"/i);
  assert.match(ownerRecovery, /<form[^>]*id="request-form"[^>]*method="post"/i);
  assert.match(ownerRecovery, /<form[^>]*id="reset-form"[^>]*method="post"/i);
  assert.doesNotMatch(core, /\.innerHTML\s*=|\.insertAdjacentHTML\s*\(/);
  assert.doesNotMatch(academyVerify, /\.innerHTML\s*=|\.insertAdjacentHTML\s*\(/);
  assert.doesNotMatch(accountTreeScript, /\.innerHTML\s*=|\.insertAdjacentHTML\s*\(/);
});

test('passive security audit reports review indicators only and does not execute tests or mutations', () => {
  const doc = { querySelectorAll() { return []; } };
  const result = architect.auditSecurityDocument(doc, {}, 'https://center.example/tools');
  assert.equal(result.headers.csp, false);
  assert.ok(result.findings.some(item => item.id === 'SEC-HEADER-content-security-policy'));
  assert.ok(result.findings.every(item => item.confirmed === false));
  assert.match(result.disclaimer, /ليست إثباتاً نهائياً/);
  assert.doesNotMatch(architectSource, /fetch\s*\(|FormData|localStorage|\.value\b|eval\s*\(/);
});


test('passive security audit recognizes Report-Only CSP as observation mode, not a missing header', () => {
  const doc = { querySelectorAll() { return []; } };
  const result = architect.auditSecurityDocument(
    doc,
    { 'Content-Security-Policy-Report-Only': "default-src 'self'; object-src 'none'" },
    'https://center.example/tools/index.html'
  );
  assert.equal(result.headers.csp, false, 'Report-Only is not an enforcing policy');
  assert.equal(result.headers.cspReportOnly, true);
  assert.equal(result.headers.cspMode, 'report-only');
  assert.ok(result.findings.some(item =>
    item.id === 'SEC-HEADER-content-security-policy-report-only' &&
    item.severity === 'info' &&
    /وضع المراقبة فقط/.test(item.title)
  ));
  assert.ok(!result.findings.some(item => item.id === 'SEC-HEADER-content-security-policy'));
});

test('passive security audit does not flag CSP when an enforcing policy is present', () => {
  const doc = { querySelectorAll() { return []; } };
  const result = architect.auditSecurityDocument(
    doc,
    { 'Content-Security-Policy': "default-src 'self'; object-src 'none'" },
    'https://center.example/tools/index.html'
  );
  assert.equal(result.headers.csp, true);
  assert.equal(result.headers.cspReportOnly, false);
  assert.equal(result.headers.cspMode, 'enforced');
  assert.ok(!result.findings.some(item => item.id.startsWith('SEC-HEADER-content-security-policy')));
});

test('static client script review identifies risky patterns without copying matched values into the report', () => {
  const review = architect.auditClientScript(
    'const marker = "-----BEGIN PRIVATE KEY-----";\nconst markup = element.innerHTML = untrustedInput;\nconst result = eval(candidate);',
    'assets/example.js'
  );
  assert.ok(review.findings.some(item => item.id === 'SEC-HARDCODED-SECRET'));
  assert.ok(review.findings.some(item => item.id === 'SEC-HTML-SINK'));
  assert.ok(review.findings.some(item => item.id === 'SEC-DYNAMIC-CODE'));
  assert.doesNotMatch(JSON.stringify(review), /BEGIN PRIVATE KEY|untrustedInput|candidate/);
  assert.match(review.disclaimer, /لا يثبت وجود XSS/);
});

test('system intelligence dashboard exposes page architecture, layout and security review sections', () => {
  assert.match(page, /system-intelligence-architect\.js/);
  assert.match(page, /id="si-architecture-list"/);
  assert.match(page, /id="si-layout-plan"/);
  assert.match(page, /id="si-security-list"/);
  assert.match(script, /Architect\.profileDocument/);
  assert.match(script, /Architect\.buildLayoutPlan/);
  assert.match(script, /Architect\.auditSecurityDocument/);
  assert.match(script, /Architect\.auditClientScript/);
  assert.match(script, /scanClientScript/);
  assert.match(script, /securityAssets/);
  assert.match(script, /schemaVersion:2/);
  assert.match(script, /schemaVersion:2/);
  assert.match(script, /architecture:\{/);
  assert.match(script, /security:\{/);
  assert.match(e2eScript, /report\.architecture/);
  assert.match(e2eScript, /report\.security/);
  assert.match(e2eScript, /si-layout-plan/);
  assert.match(e2eScript, /si-e2e-extra-main/);
  assert.match(e2eScript, /منطقة المحتوى الرئيسية/);
  assert.match(e2eScript, /tg-si-inspector-highlight/);
  assert.match(e2eScript, /mainTarget/);


});


test('system intelligence dashboard JavaScript parses successfully', () => {
  const file = new URL('../assets/system-intelligence.js', import.meta.url);
  const result = spawnSync(process.execPath, ['--check', file.pathname], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('system intelligence page loads the shared Arabic center shell and diagnostics app', () => {
  assert.match(page, /lang="ar" dir="rtl"/);
  assert.match(page, /name="referrer" content="strict-origin-when-cross-origin"/);
  assert.match(worker, /Content-Security-Policy-Report-Only/);
  assert.match(worker, /X-Content-Type-Options/);
  assert.match(worker, /Referrer-Policy/);
  assert.match(worker, /Strict-Transport-Security/);
  assert.ok(workerWrangler.includes('"/tools/*"'));
  assert.match(page, /id="si-app"/);
  assert.match(page, /مركز ذكاء النظام/);
  assert.match(page, /system-intelligence\.css/);
  assert.match(page, /system-intelligence\.js/);
  assert.match(page, /TG\.init\(\)/);
  assert.match(script, /system-intelligence\.html/);
});

test('diagnostics dashboard is linked from admin only when the system intelligence scope is granted', () => {
  assert.match(adminHtml, /id="system-intelligence-link"[^>]*hidden/);
  assert.doesNotMatch(adminHtml, /id="system-intelligence-shortcut"/);
  assert.match(adminHtml, /id="system-intelligence-link"[^>]*hidden/);
  assert.match(admin, /canManageSystemIntelligence===true/);
  assert.match(admin, /manage_system_intelligence/);
  assert.match(admin, /فحص النظام وإعداد تقارير التشخيص/);
});

test('diagnostics page verifies the authenticated admin context before showing results', () => {
  assert.match(script, /api\('\s*\/api\/admin\/context'\s*,\s*'GET'\)/);
  assert.match(script, /context\.canManageSystemIntelligence/);
  assert.match(script, /TG\.loggedIn/);
  assert.match(script, /TG\.getIdToken/);
});

test('delegated system intelligence is read-only and cannot mutate settings or work records', () => {
  assert.match(script, /\/api\/admin\/system-health/);
  assert.match(script, /\/api\/admin\/system-settings/);
  assert.match(script, /api\('\/api\/admin\/system-settings','GET'\)/);
  assert.doesNotMatch(script, /method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/i);
  assert.doesNotMatch(script, /localStorage|indexedDB\.open/);
  assert.match(worker, /"manage_system_intelligence"/);
  assert.match(worker, /canManageSystemIntelligence\(auth, env\)/);
  assert.match(worker, /hasAssistantScope\(identity, "manage_system_intelligence"\)/);
  assert.ok(worker.includes('if (url.pathname === "/api/admin/system-health" && request.method === "GET")'));
});

test('dashboard runs safe page and asset checks plus current-page layout diagnostics', () => {
  assert.match(script, /function scanPage/);
  assert.match(script, /function checkAsset/);
  assert.match(script, /function visualAudit/);
  assert.match(script, /scrollWidth/);
  assert.match(script, /meta\[name="viewport"\]/);
  assert.match(script, /querySelectorAll\('script\[src\],link\[rel~="stylesheet"\]\[href\]'\)/);
  assert.match(script, /method:'HEAD'/);
  assert.match(script, /function runFullAudit/);
});

test('dashboard produces downloadable JSON and CSV reports and a printable report', () => {
  assert.match(script, /function finalizeReport/);
  assert.match(script, /function exportJson/);
  assert.match(script, /function exportCsv/);
  assert.match(script, /window\.print\(\)/);
  assert.match(page, /si-export-json/);
  assert.match(page, /si-export-csv/);
  assert.match(page, /si-print-report/);
  assert.match(page, /actions\/workflows\/system-intelligence-e2e\.yml/);
});

test('dashboard UI styles are responsive and include report print layout', () => {
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /@media\(max-width:520px\)/);
  assert.match(css, /@media print/);
  assert.match(css, /\.si-kpi-grid/);
  assert.match(css, /\.si-findings-list/);
});

test('AI vision analyzer and E2E lab scripts parse successfully', () => {
  for (const source of [
    new URL('../assets/system-intelligence-ai.js', import.meta.url),
    new URL('../scripts/system-intelligence-e2e.mjs', import.meta.url)
  ]) {
    const result = spawnSync(process.execPath, ['--check', source.pathname], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  }
});

test('image analysis requires an explicit user upload and click, and never saves the image', () => {
  assert.match(page, /id="si-ai-image-file"/);
  assert.match(page, /id="si-ai-analyze"/);
  assert.match(aiScript, /5\*1024\*1024/);
  assert.match(aiScript, /window\.AI\.ask/);
  assert.match(aiScript, /تم إرسال الصورة بطلب صريح للتحليل/);
  assert.doesNotMatch(aiScript, /localStorage|indexedDB/);
  assert.match(aiScript, /fetch\(url\.href,\{method:'GET',credentials:'same-origin',cache:'no-store'/);
  assert.doesNotMatch(aiScript, /fetch\([^)]*(?:imageData|selectedFile)/);
});

test('repair approvals create a review plan only and cannot apply or deploy code', () => {
  assert.match(page, /si-export-repair-plan/);
  assert.match(aiScript, /اعتماد ضمن خطة المراجعة/);
  assert.match(aiScript, /applied:false/);
  assert.match(aiScript, /لا يعني تعديل الملفات أو نشرها/);
  assert.doesNotMatch(aiScript, /github\.com\/repos|git push|wrangler deploy|method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/i);
});

test('Playwright workflow is main-only, uses dummy data, blocks external network and compares prior commit screenshots', () => {
  assert.match(e2eWorkflow, /branches:\s*\n\s*- main/);
  assert.match(e2eWorkflow, /workflow_dispatch/);
  assert.match(e2eWorkflow, /upload-artifact@v4/);
  assert.match(e2eWorkflow, /retention-days: 30/);
  assert.match(e2eScript, /chromium\.launch/);
  assert.match(e2eScript, /pixelmatch/);
  assert.match(e2eScript, /blockedbyclient/);
  assert.match(e2eScript, /playwright-dummy-token/);
  assert.match(e2eScript, /synthetic-screen\.png/);
  assert.match(e2eScript, /E2E_BASELINE_DIR/);
  assert.match(e2eScript, /system-intelligence-dashboard-mobile\.png/);
  assert.match(e2eScript, /system-intelligence-dashboard-report-desktop\.png/);
  assert.match(e2eScript, /system-intelligence-dashboard-proposals-desktop\.png/);
});


test('shared visual inspector parses and is permission-gated on authenticated pages', () => {
  const result = spawnSync(process.execPath, ['--check', new URL('../assets/system-inspector.js', import.meta.url).pathname], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(core, /function loadSystemInspectorWidget/);
  assert.match(core, /loadSystemInspectorWidget\(\)/);
  assert.match(core, /if\(loggedIn\(\)&&!onLoginPage\(\)\)\{loadRemindersWidget\(\);loadSystemInspectorWidget\(\);\}/);
  assert.match(core, /system-inspector\.js\?v=7/);
  assert.match(inspector, /\/api\/admin\/context/);
  assert.match(inspector, /canManageSystemIntelligence===true/);
  assert.match(inspector, /tg-si-inspector-open/);
  assert.match(inspector, /tg-si-inspector-export/);
  assert.match(inspector, /schemaVersion:3/);
  assert.match(inspector, /تفرد معرفات العناصر/);
  assert.match(inspector, /الأزرار والروابط الفارغة/);
  assert.match(inspector, /تحميل الصور/);
  assert.match(inspector, /function signature\(report\)/);
  assert.match(inspector, /أُجري فحص أولي تلقائي خفيف/);
  assert.match(inspector, /تحديد الموضع/);
  assert.match(inspector, /summary\.score/);
  assert.match(inspector, /mainNodes=pageNodes\(root,'main'\)/);
  assert.match(inspector, /duplicateMain=mainNodes\.length>1\?mainNodes\[1\]:null/);
  assert.match(inspector, /selectorFor\(duplicateMain\)/);

  assert.match(inspector, /target:selectorFor\(target\)/);
  assert.match(inspector, /while\(current&&current\.nodeType===1/);
  assert.match(inspector, /if\(!check\.ok&&targetSelector\)/);
  assert.match(inspector, /scrollIntoView\(\{behavior:'smooth',block:'center',inline:'nearest'\}\)/);
  assert.match(inspector, /tg-si-inspector-highlight/);
  assert.match(inspector, /resultList\.id='tg-si-inspector-results'/);
  assert.match(inspector, /summary\.id='tg-si-inspector-summary'/);
  assert.match(inspector, /kpis\.id='tg-si-inspector-kpis'/);


  assert.doesNotMatch(inspector, /localStorage|indexedDB|FormData/);

  assert.match(inspector, /لا يقرأ قيم الحقول/);
  assert.doesNotMatch(inspector, /localStorage|indexedDB|FormData/);
  assert.doesNotMatch(inspector, /\.value\b/);
});

test('screenshot analysis renders a before-after responsive layout preview with a separate review decision', () => {
  assert.match(page, /id="si-ai-page-context"/);
  assert.match(page, /id="si-ai-layout-preview"/);
  assert.match(aiScript, /function normalizeLayout\(raw,data\)/);
  assert.match(aiScript, /function renderLayoutPreview\(\)/);
  assert.match(aiScript, /function drawMockLayout\(parent,layout\)/);
  assert.match(aiScript, /frame.dataset.device=layoutDevice/);
  assert.match(aiScript, /layoutProposal\.review='approved'/);
  assert.match(aiScript, /layoutProposal\.review='rejected'/);
  assert.match(aiScript, /applied:false/);
  assert.match(aiScript, /proposedLayout:includeLayout\?layoutProposal:null/);
  assert.match(aiScript, /لا تغيّر الصفحة الحقيقية/);
  assert.match(css, /\.si-ai-compare/);
  assert.match(css, /\.si-mock-frame\[data-device="mobile"\]/);
  assert.match(script, /إجمالي المواضع المرصودة/);
  assert.match(script, /اختبار استعادة النسخ الاحتياطي/);
  assert.match(worker, /getPythonCapabilities\(env\)/);
  assert.match(worker, /camera=\(self\), microphone=\(self\), geolocation=\(\)/);
});

test('page redesign creates a script-free isolated HTML copy with locked forms and a separate approval package', () => {
  assert.match(aiScript, /function sandboxRoute\(\)/);
  assert.match(aiScript, /function sanitizeSandboxDocument\(markup,baseUrl,layout\)/);
  assert.match(aiScript, /frame\.setAttribute\('sandbox','allow-same-origin'\)/);
  assert.doesNotMatch(aiScript, /allow-scripts/);
  assert.match(aiScript, /script-src 'none'/);
  assert.match(aiScript, /form-action 'none'/);
  assert.match(aiScript, /node\.setAttribute\('disabled','disabled'\)/);
  assert.match(aiScript, /function applyLayoutToSandbox\(doc,layout\)/);
  assert.match(aiScript, /function runSandboxTests\(\)/);
  assert.match(aiScript, /safeForReview/);
  assert.match(aiScript, /function exportFinalApproval\(\)/);
  assert.match(aiScript, /production:\{changed:false,committed:false,deployed:false/);
  assert.match(aiScript, /credentials:'same-origin',cache:'no-store'/);
  assert.match(page, /id="si-ai-sandbox-panel"/);
  assert.match(page, /id="si-ai-create-sandbox"/);
  assert.match(page, /id="si-ai-sandbox-workspace"/);
  assert.match(aiScript, /check\.id='si-ai-final-approval-check'/);
  assert.match(e2eScript, /system-intelligence-page-sandbox-desktop\.png/);
  assert.match(e2eScript, /sandboxSafety/);
  assert.match(e2eScript, /finalPageApproval/);
});

test('page headings are verified correctly for static and intentionally dynamic pages', () => {
  assert.match(aiToolPage, /<h1[^>]*>أداة الذكاء الاصطناعي<\/h1>/);
  assert.match(whiteboardPage, /<h1 class="wb-visually-hidden">استوديو الإبداع والتخطيط الذكي<\/h1>/);
  assert.match(transferMemoPage, /data-si-runtime-heading/);
  assert.match(transferMemoScript, /<h1>مذكرات التحويل<\/h1>/);
  assert.match(script, /data-si-runtime-heading/);
});

test('form diagnostics inspect real accessible field names rather than requiring a heading inside every form', () => {
  assert.match(script, /function accessibleName\(node\)/);
  assert.match(script, /aria-labelledby/);
  assert.match(script, /node\.labels&&node\.labels\.length/);
  assert.match(script, /تسمية حقول النماذج/);
  assert.doesNotMatch(script, /querySelectorAll\('form'\)\)\.filter\(function\(form\)\{return !form\.getAttribute\('aria-label'\)/);
});

test('missing backup registration is reported as unverified information, not proof no backup exists', () => {
  assert.match(script, /addFinding\('النسخ الاحتياطي','info','لا يوجد سجل لعملية نسخة احتياطية مشفرة'/);
  assert.match(script, /هذا لا يثبت عدم وجود نسخة محفوظة خارج المركز/);
  assert.match(script, /تاريخ سجل النسخ الاحتياطي غير صالح/);
});


test('Playwright page heading checks distinguish the unauthenticated login gate from a missing tool heading', () => {
  assert.match(e2eScript, /authenticationGate:document\.title===.تسجيل الدخول إلى مركز الأدوات/);
  assert.match(e2eScript, /!\(x\.metrics&&x\.metrics\.authenticationGate\)/);
  assert.match(e2eScript, /runtimeHeadingExpected/);
});


test('page redesign selector catalog contains every tracked HTML page and tool', async () => {
  const catalog = JSON.parse(await readFile(new URL('../assets/system-intelligence-pages.json', import.meta.url), 'utf8'));
  assert.equal(catalog.schemaVersion, 1);
  assert.ok(Array.isArray(catalog.pages));
  const paths = catalog.pages.map(item => item.path);
  assert.equal(new Set(paths).size, paths.length, 'Catalog paths must be unique.');
  const tracked = spawnSync('git', ['ls-files', '--', '*.html'], { encoding: 'utf8' });
  assert.equal(tracked.status, 0, 'Git must enumerate tracked HTML pages.');
  const trackedPaths = tracked.stdout.trim().split(/\r?\n/).filter(Boolean).filter(file => !file.includes('/')).sort();
  assert.deepEqual([...paths].sort(), trackedPaths, 'Catalog must cover every active root-level HTML page.');
  assert.ok(paths.length > 20, 'The active catalog should include the full set of current pages and tools.');
  assert.ok(paths.every(file => !file.startsWith('tools-site/')), 'Archived duplicate pages must not appear.');
  assert.ok(!paths.some(file => file.startsWith('tools-site/')));
  assert.match(page, /<select id="si-ai-page-context"/);
  assert.doesNotMatch(page, /<input id="si-ai-page-context"/);
  assert.match(page, /id="si-ai-scan-selected-page"/);
  assert.match(aiScript, /function loadPageCatalog\(\)/);
  assert.match(aiScript, /function scanSelectedPage\(\)/);
  assert.match(aiScript, /pageCatalog.some/);
  assert.match(aiScript, /sanitizeSandboxDocument\(markup,url/);
  assert.match(aiScript, /selectedScanCard/);
});


test('selected-page scan is explicit, isolated, and reports responsive structure', () => {
  assert.match(page, /id="si-ai-scan-selected-page"/);
  assert.match(page, /id="si-ai-selected-scan-results"/);
  assert.match(aiScript, /function clearSelectedPageScan\(\)/);
  assert.match(aiScript, /async function scanSelectedPage\(\)/);
  assert.match(aiScript, /credentials:'same-origin',cache:'no-store'/);
  assert.match(aiScript, /function measureSelectedPageFrame\(frame,width\)/);
  assert.match(aiScript, /frame.style.width=width\+'px'/);
  assert.match(aiScript, /activeScripts:doc.querySelectorAll\('script'\).length/);
  assert.match(aiScript, /node\.closest\('\[hidden\],\[aria-hidden="true"\]'\)/);
  assert.match(aiScript, /node\.matches\('input\[type="hidden"\]'\)/);
  assert.match(css, /\.si-ai-selected-scan-grid/);
  assert.match(css, /\.si-ai-page-select-row/);
});
