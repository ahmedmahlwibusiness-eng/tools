import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../budget.html', import.meta.url), 'utf8');
const adminHtml = await readFile(new URL('../admin.html', import.meta.url), 'utf8');
const js = await readFile(new URL('../assets/budget.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../assets/budget.css', import.meta.url), 'utf8');
const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const admin = await readFile(new URL('../assets/admin.js', import.meta.url), 'utf8');

test('budget logo preview uses a validated data URL and DOM image node', () => {
  assert.match(js, /data:image/);
  assert.match(js, /preview\.replaceChildren\(\)/);
  assert.match(js, /logoImage\.src=data/);
  assert.doesNotMatch(js, /budget-logo-preview'\)\.innerHTML=.*\+data/);
});

test('budget workspace is linked from the signed-in tools catalog', () => {
  assert.match(core, /api\/budgets\/access/);
  assert.match(core, /budget\.html/);
  assert.match(html, /assets\/budget\.js/);
  assert.match(html, /assets\/budget\.css/);
});

test('budget tool name is displayed as موازنة تقديرية in the tools center and module', () => {
  assert.ok(core.includes('إنشاء موازنة تقديرية'));
  assert.ok(html.includes('<title>الموازنة التقديرية - مركز الأدوات</title>'));
  assert.ok(html.includes('<h1>الموازنة التقديرية</h1>'));
  assert.ok(admin.includes("budget:'الموازنة التقديرية'"));
  assert.match(html, /id="budget-overview-panel"/);
  assert.match(html, /id="tab-overview"/);
  assert.match(js, /function renderBudgetOverview\(\)/);
});
test('budget is a grantable tool in both member and staff permission consoles', () => {
  assert.match(admin, /budget:'الموازنة التقديرية'/);
  assert.match(admin, /budget:false/);
  assert.match(admin, /managementAccess\.users/);
  assert.match(admin, /Object\.keys\(labels\)\.forEach/);
  assert.match(worker, /const TOOL_IDS = \[\.\.\.AI_TOOL_IDS, "pdf", "ocr", "rec", "account_tree", "budget", "whiteboard", "certificates", "transfer_memos", "overtime", "employee_academy", "forms_center", "team_tasks", "employee_custody", "employee_goals"\]/);
  assert.match(worker, /budget: false/);
  assert.match(worker, /async function canUseBudgetTool/);
  assert.match(worker, /canUse = await canUseBudgetTool\(auth, env\)/);
  assert.ok(core.includes("'/api/budgets/access'"));
  assert.ok(core.includes('budgetAccess.canUse===true'));
  assert.match(core, /budgetAccess\.canUse===true/);
});

test('budget supports all five fiscal periods and a configurable fiscal year start', () => {
  for (const period of ['weekly', 'monthly', 'quarterly', 'semiannual', 'annual']) {
    assert.match(js, new RegExp("['\"]" + period + "['\"]"));
    assert.match(html, new RegExp('value="' + period + '"'));
  }
  assert.match(html, /budget-start-month/);
  assert.match(js, /periodList\(type,year,startMonth\)/);
});

test('Excel import supports accounts-only and accounts-with-amounts workflows', () => {
  for (const id of ['map-code', 'map-name', 'map-parent', 'map-total', 'import-amounts']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(js, /sheet_to_json/);
  assert.match(js, /renderPeriodColumnMapping/);
  assert.match(js, /downloadTemplate/);
  assert.match(js, /applyImport/);
});

test('company image produces dashboard brand colors and remains part of the budget record', () => {
  assert.match(html, /budget-logo-file/);
  assert.match(js, /createPalette/);
  assert.match(js, /canvas\.toDataURL/);
  assert.match(js, /logoData/);
  assert.match(js, /setTheme/);
  assert.match(css, /--budget-primary/);
  assert.match(css, /budget-brand-banner/);
});

test('budget privacy requires explicit creator and member grants with separate read/edit levels', () => {
  assert.match(js, /مشاهدة فقط/);
  assert.match(js, /مشاهدة وتعديل/);
  assert.match(js, /viewers/);
  assert.match(js, /editors/);
  assert.match(js, /createdBy\.key===userKey/);
  assert.match(js, /لا يحصل منشئ الميزانية/);
  assert.match(worker, /Access is explicit: the creator receives no implicit visibility or editing right/);
  assert.match(worker, /allowedUsers\.has\(userKey\)/);
  assert.match(js, /\/sharing/);
});

test('dashboard and Excel export are present', () => {
  assert.match(html, /budget-dashboard/);
  assert.match(html, /budget-period-chart/);
  assert.match(html, /budget-export/);
  assert.match(js, /XLSX\.writeFile/);
  assert.match(js, /budget-kpis/);
});


test('budget approval uses an owner-configured multi-stage internal workflow', () => {
  assert.match(adminHtml, /budget-approval-mode-panel/);
  assert.match(adminHtml, /budget-multi-stage-enabled/);
  assert.match(adminHtml, /مدير النظام فقط/);
  assert.match(admin, /adminContext\.isOwner===true&&adminContext\.role==='owner'/);
  assert.match(admin, /saveBudgetMultiStageSetting/);
  assert.match(admin, /\/api\/budgets\/settings/);
  assert.match(html, /budget-approval-mode-note/);
  assert.match(js, /data\.multiStageEnabled===true/);
  assert.match(js, /الاعتماد متعدد المراحل متوقف من إعدادات مركز الأدوات/);
  assert.doesNotMatch(js, /select\.disabled=!multiStageEnabled/);
  assert.match(html, /budget-approval-settings/);
  for (const id of ['budget-approver-select','budget-approver-select-2','budget-approver-select-3','budget-approver-select-4','budget-approver-select-5']) assert.match(html,new RegExp('id="'+id+'"'));
  assert.match(html, /مسار اعتماد الميزانيات/);
  assert.match(html, /save-budget-approver/);
  assert.match(js, /approverUsernames/);
  assert.match(js, /returnBudget/);
  assert.match(worker, /approvalWorkflow/);
  assert.match(worker, /approvalStep/);
  assert.match(worker, /مرحلة الاعتماد/);
  assert.match(worker, /budget_approval_stage_completed/);
  assert.match(js, /canApprove/);
  assert.match(js, /\/approval/);
  assert.match(js, /approveBudget/);
  assert.match(js, /loadApprovalSettings/);
  assert.match(js, /user\.role==='owner'\?'مالك النظام':'مدير'/);
  assert.match(js, /canDelete/);
  assert.match(js, /isOwner/);
});

test('budget types and immutable revision history are supported', () => {
  for (const [id,value] of [['budget-type','operating']]) assert.match(html,new RegExp('id="'+id+'"'));
  for (const type of ['operating','capital','cashflow','revenue','project','department']) assert.match(html,new RegExp('value="'+type+'"'));
  assert.match(js, /budgetType:\$\('#budget-type'\)\.value/);
  assert.match(worker, /BUDGET_TYPES/);
  assert.match(worker, /BUDGET_VERSION_PREFIX/);
  assert.match(worker, /versionSnapshot/);
  assert.match(worker, /budgetRoute.*sharing.*approval.*versions/);
  assert.match(worker, /سبب تعديل الميزانية مطلوب/);
  assert.match(html, /budget-version-history/);
  assert.match(js, /loadBudgetVersions/);
  assert.match(js, /versionReason/);
  assert.match(js, /budget-version-refresh/);
});

test('budget audit identifies preparer, approver, and product source in dashboard and export', () => {
  assert.match(html, /budget-audit-strip/);
  assert.match(js, /أُعدّت بواسطة/);
  assert.match(js, /اعتمدها/);
  assert.match(js, /مركز أدوات - تطوير الذات/);
  assert.match(js, /approvedBy/);
  assert.match(js, /createdBy/);
  assert.match(js, /sourceName/);
});

test('budget assigns each line to one of the ten departments and includes payroll', () => {
  const departments = [
    'مكتب المدير العام','إدارة الشؤون المالية','الإدارة الفنية','إدارة الإنتاج',
    'الشؤون الإدارية','الشؤون التجارية','الصيانة','مخازن التام','المشاريع','مخازن الحوش'
  ];
  for (const department of departments) assert.ok(js.includes(department), 'missing department: ' + department);
  assert.match(js, /المرتبات والأجور/);
  assert.match(html, /budget-department-filter/);
  assert.match(html, /budget-department-summary/);
  assert.match(js, /function renderDepartmentSummary/);
  assert.match(js, /function renderDashboardDetails/);
});

test('budget keeps the provided model fields in the Worker and exports quarterly totals', () => {
  for (const field of ['department','expenseCategory','detail','quantity','priorHalfYearAmount','monthlyAverage','assumptions','linkCode']) {
    assert.ok(worker.includes(field), 'Worker does not preserve ' + field);
    assert.ok(js.includes(field), 'UI does not support ' + field);
  }
  for (const heading of ['إجمالي Q1','إجمالي Q2','إجمالي Q3','إجمالي Q4','إجمالي المصروف السنوي']) {
    assert.ok(js.includes(heading), 'missing export heading: ' + heading);
  }
  assert.match(js, /selected==='all'\?'جميع-الإدارات':selected/);
  assert.match(html, /map-department/);
  assert.match(html, /map-category/);
  assert.match(html, /map-prior/);
  assert.match(html, /map-assumptions/);
});

test('deleting a filtered department line also removes it from the source general budget', () => {
  assert.match(js, /target\.id==='budget-table-scroll'&&state\.current/);
  assert.match(js, /state\.current\.accounts\.splice\(originalIndex,1\)/);
  assert.match(js, /renderDashboardDetails\(state\.current\)/);
});

test('Excel import detects matching header rows across department worksheets', () => {
  assert.match(js, /const headerHints=\['فئة النفقة','بند المصروف','التفصيلي','كميات','المتوسط الشهري','يناير','إجمالي المصروف السنوي'\]/);
  assert.match(js, /const headerIndex=sheetRows\.findIndex/);
  assert.match(js, /sheetRows\.slice\(sheet\.headerIndex\+1\)/);
  assert.match(js, /workbook\.SheetNames\.forEach/);
});
test('dashboard refreshes department totals and rows after moving a line or saving edits', () => {
  assert.match(js, /input\.dataset\.field==='department'&&state\.current/);
  assert.match(js, /renderDepartmentSummary\(state\.current\);renderDashboardDetails\(state\.current\)/);
  assert.match(js, /approvalStatus:'pending',approvalStep:0,approvedBy:null,approvedAt:''/);
  assert.match(js, /showDashboard\(state\.current\)/);
});


test('Excel template download is available before selecting an import file', () => {
  const buttonIndex = html.indexOf('id="download-template"');
  const mappingIndex = html.indexOf('id="budget-import-mapping"');
  assert.ok(buttonIndex >= 0, 'template download button is missing');
  assert.ok(mappingIndex >= 0 && buttonIndex < mappingIndex, 'template button must be outside the hidden mapping panel');
  assert.match(html, /تنزيل نموذج Excel للتعبئة/);
  assert.match(css, /budget-template-actions/);
  assert.match(js, /async function downloadTemplate/);
});

test('Excel template adapts its period columns and has a separate instruction sheet', () => {
  assert.match(js, /periods=periodList\(type,year,startMonth\)/);
  assert.match(js, /type==='weekly'/);
  assert.match(js, /type==='quarterly'/);
  assert.match(js, /type==='semiannual'/);
  assert.match(js, /type==='annual'/);
  assert.match(js, /الأسبوع/);
  assert.match(js, /المخصص السنوي/);
  assert.match(js, /book_append_sheet\(wb,guide,'تعليمات'\)/);
  assert.match(js, /'رمز البند'/);
  assert.match(js, /\['رمز الحساب','رمز الحساب الرئيسي','الإدارة'/);
});


test('department workbook creates ten department tabs with automatic formulas for each fiscal period', () => {
  assert.match(js, /DEPARTMENTS\.forEach\(department=>/);
  assert.match(js, /book_append_sheet\(wb,ws,department\)/);
  assert.match(js, /book_append_sheet\(wb,summarySheet,'ملخص الميزانية'\)/);
  assert.match(js, /wb\.SheetNames\.unshift\(wb\.SheetNames\.pop\(\)\)/);
  assert.match(js, /الإجمالي العام/);
  assert.match(js, /type==='monthly'/);
  assert.match(js, /إجمالي الربع/);
  assert.match(js, /IF\(COUNT\(/);
  assert.match(js, /SUM\(/);
  assert.match(js, /fullCalcOnLoad:true/);
  assert.match(js, /type==='weekly'/);
  assert.match(js, /type==='quarterly'/);
  assert.match(js, /type==='semiannual'/);
  assert.match(js, /type==='annual'/);
});

test('Excel import reads all compatible department sheets and assigns each line to its sheet department', () => {
  assert.match(js, /workbook\.SheetNames\.forEach/);
  assert.match(js, /state\.rowDepartments/);
  assert.match(js, /state\.importSheetNames/);
  assert.match(js, /mapped\(row,'map-department'\)\|\|sheetDepartment/);
  assert.match(js, /ترتيب الأعمدة مختلف في ورقة/);
});

test('manual budget entry supports native fullscreen with enlarged table controls', () => {
  assert.match(html, /id="budget-accounts-section"/);
  assert.match(html, /id="budget-grid-fullscreen"/);
  assert.match(js, /section\.requestFullscreen/);
  assert.match(js, /document\.exitFullscreen/);
  assert.match(js, /fullscreenchange/);
  assert.match(css, /#budget-accounts-section:fullscreen/);
  assert.match(css, /budget-account-head-actions/);
});

test('budget account catalog is preloaded into every department worksheet with parent account codes', async () => {
  const catalog = JSON.parse(await readFile(new URL('../assets/budget-accounts.json', import.meta.url), 'utf8'));
  assert.equal(catalog.mainAccountCount, 64);
  assert.equal(catalog.subAccountCount, 30);
  assert.equal(catalog.accounts.length, 94);
  assert.equal(new Set(catalog.accounts.map(account => account.code)).size, 94);
  assert.ok(catalog.accounts.some(account => account.parentCode && account.detail.includes('حساب فرعي')));
  assert.match(js, /loadBudgetAccountCatalog/);
  assert.match(js, /accountCatalog\[index\]/);
  assert.match(js, /row\[1\]=account\.parentCode/);
  assert.match(js, /row\[4\]=account\.name/);
  assert.match(js, /row\[2\]=department/);
  assert.match(js, /رمز الحساب الرئيسي/);
});

test('budget export produces a separate account statement for every department with account codes', () => {
  assert.match(js, /DEPARTMENTS\.forEach\(department=>/);
  assert.match(js, /makeSheet\(all\.filter\(a=>departmentOf\(a\)===department\),department\)/);
  assert.match(js, /رمز الحساب/);
  assert.match(js, /رمز الحساب الرئيسي/);
  assert.match(js, /ملخص الميزانية/);
});

test('fullscreen table zoom buttons support zoom in, zoom out, and reset without touch gestures', () => {
  for (const id of ['budget-grid-zoom-in','budget-grid-zoom-out','budget-grid-zoom-reset','budget-grid-zoom-level']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(js, /setBudgetGridZoom/);
  assert.match(js, /BUDGET_GRID_ZOOM_MIN=0\.6/);
  assert.match(js, /BUDGET_GRID_ZOOM_MAX=1\.5/);
  assert.match(js, /budget-grid-zoom-in.*setBudgetGridZoom/);
  assert.match(css, /#budget-account-grid \.budget-table\{zoom:var\(--budget-grid-zoom,1\)\}/);
  assert.match(css, /#budget-accounts-section:fullscreen \.budget-grid-zoom-controls/);
});


test('approved budgets include isolated variance entry, calculated deviations, reasons, and return-to-approval flow', () => {
  assert.match(html, /id="budget-variance-panel"/);
  for (const id of ['variance-new-report','variance-save-draft','variance-submit','variance-approve','variance-return','budget-variance-review','budget-variance-kpis','budget-variance-table','budget-variance-history']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /قيمة الانحراف = المصروف الفعلي − المخصص المعتمد/);
  assert.match(js, /function varianceAmount\(item\)/);
  assert.match(js, /Number\(item\.actualAmount\)-Number\(item\.allocationAmount/);
  assert.match(js, /function varianceRate\(item\)/);
  assert.match(js, /سبب الزيادة أو النقصان/);
  assert.match(js, /loadVarianceReports/);
  assert.match(js, /createVarianceReport/);
  assert.match(js, /submitVarianceReport/);
  assert.match(js, /reviewVarianceReport/);
  assert.match(js, /exportVarianceReport/);
  assert.match(js, /XLSX\.utils\.aoa_to_sheet\(summary\)/);
  assert.match(js, /تفاصيل الانحرافات/);
  assert.match(html, /id="variance-export"/);
  assert.match(js, /\/variances\/submit/);
  assert.match(js, /\/variances\/approval/);
  assert.match(worker, /varianceReports/);
  assert.match(worker, /budget_variance_submitted/);
  assert.match(worker, /budget_variance_approved/);
  assert.match(worker, /يجب اعتماد الميزانية الأصلية أولاً/);
  assert.match(worker, /سبب الزيادة أو النقصان/);
  assert.match(css, /budget-variance-table/);
  assert.match(css, /budget-variance-status/);
});

test('only managers may edit budget allocations from the dashboard table', () => {
  assert.match(js, /editable=!record\.fiscalClosedAt&&state\.access&&state\.access\.canManage===true/);
  assert.match(js, /تعديل المخصصات في لوحة المتابعة متاح لمدير النظام فقط/);
  assert.match(worker, /!isBudgetManager\(auth, env\) && record\.approvalStatus !== "returned"/);
  assert.match(worker, /لا يمكن للموظف تعديل المخصصات من شاشة المتابعة/);
});

test('returned employee budgets are revised through the initial preparation form and resubmitted with a reason', () => {
  assert.match(html, /budget-return-to-setup/);
  assert.match(html, /cancel-budget-revision/);
  assert.match(js, /function prepareReturnedBudgetRevision/);
  assert.match(js, /record\.approvalStatus!=='returned'/);
  assert.match(js, /state\.editingBudgetId/);
  assert.match(js, /api\('\/api\/budgets\/'\+encodeURIComponent\(editingId\),'PUT'/);
  assert.match(js, /سبب تعديل الميزانية بعد إعادتها من المدير/);
  assert.match(worker, /changeReasonBy/);
  assert.match(worker, /changeReasonAt/);
  assert.match(worker, /updatedByActor/);
});

test('variance Excel template unlocks only actual values and validates immutable rows on upload', () => {
  assert.match(html, /variance-download-template/);
  assert.match(html, /variance-upload-file/);
  assert.match(js, /await TG\.lib\('exc'\)/);
  assert.match(js, /sheet\.protect/);
  assert.match(js, /cell\.protection=\{locked:column!==4\}/);
  assert.match(js, /column===4/);
  assert.match(js, /TGC_VARIANCE_INPUT_V1/);
  assert.match(js, /async function importVarianceInputTemplate/);
  assert.match(js, /تم تعديل خلية مقفلة/);
  assert.match(js, /actualCell&&actualCell\.f/);
  assert.match(js, /payload=items\.map\(item=>\(\{/);
  assert.match(js, /actualAmount:mapped\.get\(String\(item\.accountKey\)\)/);
  assert.match(js, /reason:item\.reason\|\|''/);
});

test('manager can send an approved budget back to an explicitly assigned employee', () => {
  assert.match(js, /data-reopen/);
  assert.match(js, /reopenBudgetForRevision/);
  assert.match(worker, /isReopenRoute/);
  assert.match(worker, /\(record\.approvalStatus \|\| "approved"\) !== "approved"/);
  assert.match(worker, /لا يوجد موظف لديه صلاحية تعديل صريحة/);
  assert.match(worker, /budget_reopened_for_employee_revision/);
  assert.match(worker, /record\.approvalStatus = "returned"/);
});

test('variance workflow never changes the approved budget amounts', () => {
  assert.match(worker, /allocationAmount: budgetAccountAllocation\(account\)/);
  assert.match(worker, /baseBudgetRevision/);
  assert.match(worker, /report\.items = saveItems\(report, body\.items\)/);
  assert.match(worker, /actualAmount - base\.allocationAmount/);
  assert.match(worker, /canApproveBudgets\(auth, env\)/);
  assert.match(worker, /يجب اعتماد الميزانية الأصلية أولاً/);
  assert.match(html, /لا تتغير أرقام الميزانية المعتمدة/);
});
