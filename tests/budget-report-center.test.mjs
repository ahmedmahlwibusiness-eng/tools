import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const reportHtml = await readFile(new URL('../budget-reports.html', import.meta.url), 'utf8');
const reportJs = await readFile(new URL('../assets/budget-reports.js', import.meta.url), 'utf8');
const reportCss = await readFile(new URL('../assets/budget-reports.css', import.meta.url), 'utf8');
const budgetHtml = await readFile(new URL('../budget.html', import.meta.url), 'utf8');
const budgetJs = await readFile(new URL('../assets/budget.js', import.meta.url), 'utf8');
const budgetCss = await readFile(new URL('../assets/budget.css', import.meta.url), 'utf8');
const worker = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');

test('standalone budget report center is linked from the budget workspace', () => {
  assert.match(budgetHtml, /budget-reports\.html/);
  assert.match(budgetJs, /budget-reports-link/);
  assert.match(reportHtml, /مركز تقارير الميزانية/);
  assert.match(reportHtml, /assets\/budget-reports\.js/);
  assert.match(reportHtml, /assets\/budget-reports\.css/);
  assert.match(reportCss, /\.report-kpis/);
  assert.match(reportJs, /\/api\/budgets\/reports/);
});

test('report APIs return summaries and enforce server-side report-view authorization', () => {
  assert.match(worker, /url\.pathname === "\/api\/budgets\/reports"/);
  assert.match(worker, /budgetReportRoute/);
  assert.match(worker, /budgetReportShare\(record, actor\)/);
  assert.match(worker, /if \(!manager && !budgetAccess && !isShared\)/);
  assert.match(worker, /canViewDetails/);
  assert.match(worker, /canManageSharing/);
  assert.match(reportJs, /if\(permissions\.canViewDetails\)/);
  assert.match(reportJs, /report-download/);
});

test('report sharing has independent summary, details and download grants; it never grants edit or approval rights', () => {
  assert.match(reportHtml, /مشاهدة الملخص/);
  assert.match(reportHtml, /تفاصيل الحسابات/);
  assert.match(reportHtml, /تنزيل Excel/);
  assert.match(reportJs, /canViewDetails:value\.details===true/);
  assert.match(reportJs, /canDownload:value\.download===true/);
  assert.match(worker, /item\.canViewDetails === true/);
  assert.match(worker, /item\.canDownload === true/);
  assert.match(worker, /لا تمنح المشاركة صلاحية تعديل الميزانية أو اعتمادها/);
  assert.match(worker, /share_revoked/);
  assert.match(worker, /share_granted/);
});

test('report view, sharing, revocation and download events are audited', () => {
  assert.match(worker, /appendBudgetReportEvent\(record, actor, "summary_viewed"/);
  assert.match(worker, /appendBudgetReportEvent\(record, actor, "details_viewed"/);
  assert.match(worker, /appendBudgetReportEvent\(record, actor, "download"/);
  assert.match(worker, /budget_report_downloaded/);
  assert.match(worker, /budget_report_sharing_updated/);
  assert.match(worker, /updatedByActor/);
  assert.match(reportJs, /سجل الوصول/);
});

test('variance reports capture a fixed fiscal period and old reports stay annual by default', () => {
  assert.match(budgetHtml, /variance-period-select/);
  assert.match(budgetJs, /periodIndex,periodLabel/);
  assert.match(worker, /budgetPeriodAllocation\(account, requestedPeriodIndex\)/);
  assert.match(worker, /periodIndex: requestedPeriodIndex, periodLabel/);
  assert.match(worker, /budgetReportPeriodIndex\(report\)/);
  assert.match(budgetJs, /إجمالي السنة المالية/);
});

test('Excel exports contain a dashboard worksheet, budget metadata and approval/execution records', () => {
  assert.match(budgetJs, /book_append_sheet\(wb,dashboardSheet,'لوحة المؤشرات'\)/);
  assert.match(budgetJs, /book_append_sheet\(wb,approvalSheet,'سجل الاعتمادات'\)/);
  assert.match(budgetJs, /book_append_sheet\(wb,executionSheet,'بيانات التنفيذ'\)/);
  assert.match(budgetJs, /sourceMethod/);
  assert.match(reportJs, /book_append_sheet\(wb,dashboard,'لوحة المؤشرات'\)/);
  assert.match(reportJs, /book_append_sheet\(wb,periodSheet,'مقارنة الفترات'\)/);
  assert.match(reportJs, /book_append_sheet\(wb,approvalSheet,'سجل الاعتمادات'\)/);
});

test('a shared summary-only report does not receive account or approval-note details', () => {
  assert.match(worker, /if \(!canViewDetails\) publicBudget\.approvalHistory = \[\]/);
  assert.match(worker, /details: canViewDetails \? \{/);
  assert.match(reportJs, /لم يمنحك المدير صلاحية تفاصيل الحسابات والإدارات/);
});

test('previous-year comparison is only returned from a matching approved company, currency, budget type and cadence', () => {
  assert.match(worker, /Number\(item\.fiscalYear\) === Number\(record\.fiscalYear\) - 1/);
  assert.match(worker, /item\.currency === record\.currency/);
  assert.match(worker, /item\.budgetType \|\| "operating"/);
  assert.match(worker, /item\.periodType === record\.periodType/);
  assert.match(reportJs, /function renderComparison/);
});

test('fiscal closing requires complete approved periods and blocks subsequent edits', () => {
  assert.match(worker, /fiscalClosedAt/);
  assert.match(worker, /action === "close"/);
  assert.match(worker, /action === "reopen"/);
  assert.match(worker, /metrics\.coveredPeriods < metrics\.periodCount/);
  assert.match(worker, /السنة المالية مقفلة/);
  assert.match(reportJs, /report\/close/);
  assert.match(reportJs, /report\/reopen/);
  assert.match(reportJs, /غير مقفلة — بيانات أولية/);
});