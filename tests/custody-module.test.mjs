import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const worker = read("worker/index.js");
const store = read("worker/custody-store.js");
const wrangler = read("worker/wrangler.toml");
const core = read("assets/core.js");
const admin = read("assets/admin.js");
const page = read("custody.html");
const ui = read("assets/custody.js");
const css = read("assets/custody.css");

test("employee custody is a separately permission-gated Center tool", () => {
  assert.match(worker, /"employee_custody"/);
  assert.match(worker, /isToolAllowed\(identity\.email \|\| "", "employee_custody"/);
  assert.match(worker, /employee_custody: false/);
  assert.match(core, /id:'employee_custody',t:'إدارة عهد الموظفين'/);
  assert.ok(core.includes("'team-tasks.html','custody.html'].indexOf(here)>=0;"));
  assert.match(admin, /employee_custody:'إدارة عهد الموظفين'/);
  assert.match(admin, /employee_custody:false/);
});

test("custody store captures create, update, and deletion attribution", () => {
  for (const column of [
    "created_by TEXT NOT NULL",
    "created_by_name TEXT NOT NULL",
    "created_at TEXT NOT NULL",
    "updated_by TEXT NOT NULL",
    "updated_by_name TEXT NOT NULL",
    "updated_at TEXT NOT NULL",
    "deleted_by TEXT",
    "deleted_by_name TEXT",
    "deleted_at TEXT",
    "delete_reason TEXT"
  ]) assert.ok(store.includes(column), "missing audit metadata column: " + column);
  assert.match(store, /this\.audit\(id,kind,"created",actor,null,payload\)/);
  assert.ok(store.includes('this.audit(id,kind,"updated",actor,before,{...payload,status:nextStatus})'));
  assert.ok(store.includes('this.audit(id,kind,"deleted",actor,before,null,parentReason)'));
  assert.ok(store.includes('this.audit(doc.id,"documents","deleted",actor,doc,null,childReason)'));
  assert.ok(store.includes('this.audit(record.id,record.entityType,"restored",actor'));
});

test("custody permissions are enforced at the data layer", () => {
  assert.match(store, /permissionsFor\(actor\)/);
  assert.match(store, /this\.require\(actor,perms,kind==="documents"\?"documents\.add":kind\+"\.add"\)/);
  assert.match(store, /this\.require\(actor,perms,kind\+"\.edit"\)/);
  assert.match(store, /this\.require\(actor,perms,kind\+"\.delete"\)/);
  assert.match(store, /if\(!actor\.isAdmin\) fail\("إدارة صلاحيات وحدة العهد متاحة لمدير النظام فقط\."/);
  assert.match(worker, /const actorIsAdmin = isAdmin\(identity\.email \|\| "", env, identity\)/);
});

test("ordinary deletion is soft; only the administrator full-reset command physically clears all records", () => {
  assert.match(store, /is_deleted=1,deleted_by=\?,deleted_by_name=\?,deleted_at=\?,delete_reason=\?,revision=revision\+1/);
  assert.ok(store.includes('before.status!=="draft"'));
  assert.ok(store.includes("before.createdBy!==actor.key"));
  assert.match(store, /deletionOrder:\"newest_to_oldest\"/);
  const purgeCommand = store.indexOf('if(command==="purge_all")');
  const hardDelete = store.indexOf("DELETE FROM custody_records");
  assert.ok(purgeCommand >= 0 && hardDelete > purgeCommand);
  assert.equal(store.indexOf("DELETE FROM custody_records"), store.lastIndexOf("DELETE FROM custody_records"));
});

test("document numbering and stock balance protections are present", () => {
  assert.match(store, /function isValidCustodyDate/);
  assert.match(store, /custody_sequences/);
  assert.match(store, /payload\.documentNo="CUS-"/);
  assert.match(store, /UPDATE custody_sequences SET last_number=last_number\+1/);
  assert.match(store, /const requested=new Map\(\)/);
  assert.match(store, /\["issue","return","transfer","disposal"\]/);
  assert.doesNotMatch(store, /inventory/);
  assert.match(store, /this\.balances\(id\)/);
  assert.match(store, /لا يمكن إلغاء السند لأن كمياته استُخدمت في حركات لاحقة/);
});

test("custody page uses Center login and the shared application shell", () => {
  assert.match(page, /firebase-app-compat\.js/);
  assert.match(page, /firebase-auth-compat\.js/);
  assert.match(page, /assets\/core\.js\?v=\d+/);
  assert.ok(page.includes("assets/custody.js?v=71"));
  assert.match(ui, /TG\.getIdToken\(\)/);
  assert.ok(ui.includes("$$('[data-tab=\"audit\"]')"));
  assert.ok(ui.includes("$$('[data-tab=\"permissions\"]')"));
  assert.match(ui, /مدخل السجل/);
  assert.match(ui, /معدل السجل/);
  assert.match(ui, /حذف السجل بواسطة/);
  assert.match(ui, /set_permissions/);
  assert.match(css, /dialog\.custody-dialog/);
});

test("custody workspace uses grouped RTL navigation and the shared Center theme", () => {
  assert.match(page, /dir="rtl"/);
  assert.ok(page.includes('class="custody-shell"'));
  assert.ok(page.includes('data-tab="documents" data-filter="submitted"'));
  assert.ok(page.includes('data-tab="documents" data-filter="returned"'));
  assert.ok(page.includes('data-tab="documents" data-filter="draft"'));
  assert.ok(page.includes('data-tab="documents" data-filter="approved"'));
  assert.ok(page.includes('id="custody-menu-toggle"'));
  assert.ok(css.includes("var(--c1)"));
  assert.ok(css.includes("var(--c2)"));
  assert.ok(css.includes("var(--bg)"));
  assert.ok(css.includes(".custody-shell.is-collapsed"));
  assert.ok(css.includes("@media(max-width:760px)"));
});

test("custody dashboard shows real activity and state-filtered document queues", () => {
  assert.ok(ui.includes("async function renderDashboard()"));
  assert.ok(ui.includes("api({command:'list',entity:'documents'})"));
  assert.ok(ui.includes("r.status===state.documentFilter"));
  assert.ok(ui.includes("function syncCustodyNavigation()"));
  assert.ok(ui.includes("Array.prototype.forEach.call(D.querySelectorAll(\'#custody-tabs button\')"));
  assert.ok(page.includes('data-count-for="submitted"'));
  assert.ok(ui.includes("فتح قائمة الاعتماد"));
});

test("custody reports support analytical multi-employee and aggregate employee views", () => {
  assert.ok(store.includes("employeeStatements(employeeIds,fromDate"));
  assert.ok(store.includes('command==="employee_statements"'));
  assert.ok(store.includes('command==="employee_balance_summary"'));
  assert.ok(store.includes("movementValue:signedValue"));
  assert.ok(ui.includes("function makeReportEmployeePicker()"));
  assert.ok(ui.includes("تحديد جميع الموظفين"));
  assert.ok(ui.includes("function analyticalRows(movements,currency)"));
  assert.ok(ui.includes("function renderBalanceStatementPage(page,statement)"));
  assert.ok(ui.includes("'رقم الصنف / اسم الصنف'"));
  assert.ok(ui.includes("'رقم السند / التاريخ / المرجع'"));
  assert.ok(ui.includes("function analyticalVoucherCell(movement)"));
  assert.ok(ui.includes("'رقم السند / التاريخ / المرجع','نوع الحركة','رقم الصنف / اسم الصنف'"));
  assert.ok(ui.includes("كشف أرصدة العهد"));
  assert.ok(ui.includes("عرض كشف الأرصدة"));
  assert.ok(store.includes('CURRENCIES=["YER","SAR","UNSPECIFIED"]'));
});

test("analytical employee statement shows employee identity and compact currency tables", () => {
  const analytical = ui.slice(ui.indexOf("function renderAnalyticalStatementPage"),ui.indexOf("function custodyStatementNeedsLandscape"));
  const rows = ui.slice(ui.indexOf("function analyticalRows("),ui.indexOf("function analyticalStatementRepeatHeader"));
  assert.ok(rows.includes("var incoming=m.direction==='in'?reportNumber(m.quantity):'—';"));
  assert.ok(rows.includes("var outgoing=m.direction==='out'?reportNumber(m.quantity):'—';"));
  assert.ok(ui.includes("function analyticalReportItemCell(itemCode,itemName)"));
  assert.ok(ui.includes("function analyticalUnitCell(movement)"));
  assert.ok(ui.includes("function analyticalReportItemCell(itemCode,itemName)"));
  assert.ok(analytical.includes("custody-report-employee-panel"));
  assert.ok(analytical.includes("statement.employee.employeeName"));
  assert.ok(analytical.includes("statement.employee.employeeNo"));
  assert.ok(!analytical.includes("custody-report-summary-panel"));
  assert.ok(analytical.includes("reportCurrencyCode(page.currency)"));
  assert.ok(analytical.includes("page.totals.incomingQuantity"));
  assert.ok(analytical.includes("page.totals.outgoingQuantity"));
  assert.ok(analytical.includes("custody-report-detail-panel"));
  assert.ok(analytical.includes("var analyticalHeaders=["));
  assert.ok(analytical.includes("orientation==='portrait'"));
  assert.ok(analytical.includes("page.closing.totalValue"));
  assert.ok(!rows.includes("movement.narration"));
  assert.ok(!rows.includes("البيان"));
  assert.ok(css.includes(".custody-report-employee-panel"));
  assert.ok(css.includes(".custody-report-detail-panel .custody-table thead th"));
  assert.ok(css.includes(".custody-analysis-detail-standard"));
  assert.ok(css.includes(".custody-report-item-code"));
});test("employee statement print keeps currency totals and copyright with each currency report", () => {
  assert.ok(ui.includes("function statementCopyrightNode()"));
  assert.ok(ui.includes("reportCurrencyCode(page.currency)"));
  assert.ok(ui.includes("custody-statement-copyright"));
  assert.ok(ui.includes("جميع حقوق الحفظ والنشر محفوظة © مدونة تطوير الذات وتنمية المهارات"));
  assert.ok(css.includes("@page custody-employee-statement"));
  assert.ok(css.includes("page:custody-employee-statement!important"));
  assert.ok(css.includes("break-inside:avoid!important;page-break-inside:avoid!important"));
  assert.ok(css.includes(".custody-print-session--statement .custody-analysis-page .custody-statement-copyright"));
});
test("custody print letterhead is separately editable and centrally stored", () => {
  assert.ok(store.includes("CREATE TABLE IF NOT EXISTS custody_settings"));
  assert.ok(store.includes('command==="print_header_get"'));
  assert.ok(store.includes('command==="print_header_save"'));
  assert.ok(store.includes("if(!actor.isAdmin) fail(\"تعديل ترويسة الطباعة متاح لمدير النظام فقط.\""));
  assert.ok(store.includes("650 كيلوبايت"));
  assert.ok(store.includes("hasLogo:!!value.logoDataUrl"));
  assert.ok(page.includes('data-tab="printSettings"'));
  assert.ok(ui.includes(String.fromCharCode(36,36) + "('[data-tab=\"printSettings\"]').forEach("));
  assert.ok(store.includes("clean.logoDataUrl=logo;"));
  assert.ok(!store.includes("DELETE FROM custody_settings"));
  assert.ok(ui.includes("async function renderPrintSettings()"));
  assert.ok(ui.includes("اختيار صورة الشعار"));
  assert.ok(ui.includes("حفظ بيانات الترويسة والشعار"));
  assert.ok(ui.includes("function makeCustodyPrintHeader()"));
  assert.ok(ui.includes("aggregateLetterhead"));
  assert.ok(css.includes(".custody-print-letterhead"));
  assert.ok(css.includes(".custody-logo-settings"));
});

test("aggregate custody report prints in portrait A4 with currency totals, printer details and a repeating rights imprint", () => {
  assert.ok(page.includes("assets/custody.css?v=46"));
  assert.ok(page.includes("assets/custody.js?v=71"));
  assert.ok(ui.includes("index+1"));
  assert.ok(ui.includes("row.employee.employeeNo||'—'"));
  assert.ok(ui.includes("row.employee.employeeName||'—'"));
  assert.ok(ui.includes("['م','الرقم الوظيفي','اسم الموظف','إجمالي YER','إجمالي SAR','كشف الأرصدة']"));
  const aggregate = ui.slice(ui.indexOf("function renderAggregateReport"),ui.indexOf("async function renderReports"));
  assert.ok(aggregate.includes("custody-aggregate-total-row"));
  assert.ok(ui.includes("function downloadAggregateCustodyExcel("));
  assert.ok(aggregate.includes("تنزيل الكشف Excel"));
  assert.ok(ui.includes("X.utils.aoa_to_sheet(rows)"));
  assert.ok(aggregate.includes("كشف أرصدة العهد"));
  assert.ok(ui.includes("بيانات التقرير"));
  assert.ok(aggregate.includes("custody-aggregate-first-block"));
  assert.ok(aggregate.includes("custody-aggregate-print-area"));
  assert.ok(aggregate.includes("printArea.appendChild(printPages.cloneNode(true))"));
  assert.ok(aggregate.includes("D.body.appendChild(printArea)"));
  assert.ok(aggregate.includes("afterprint"));
  assert.ok(!aggregate.includes("custody-aggregate-print-footer"));
  assert.ok(aggregate.includes("custody-print-settings-hint"));
  assert.ok(css.includes("body>.custody-aggregate-print-area"));
  assert.ok(css.includes("body>*:not(.custody-aggregate-print-area)"));
  assert.ok(css.includes("break-inside:auto!important"));
  assert.ok(css.includes("border:0!important"));
  assert.ok(css.includes("font-size:7.6pt!important"));
  assert.ok(css.includes("position:fixed!important;left:1.5mm!important;top:50%"));
  assert.ok(aggregate.includes("firstBlock.appendChild(aggregateLetterhead)"));
  assert.ok(aggregate.includes("printPages.appendChild(firstBlock)"));
  assert.ok(ui.includes('ws["!autofilter"]'));
  assert.ok(css.includes(".custody-aggregate-first-block"));
  assert.ok(css.includes("break-inside:avoid-page"));
  assert.ok(aggregate.includes("formatCustodyNumber(totals.YER)"));
  assert.ok(aggregate.includes("formatCustodyNumber(totals.SAR)"));
  assert.ok(!aggregate.includes("UNSPECIFIED"));
  assert.ok(aggregate.includes("طُبع بواسطة"));
  assert.ok(aggregate.includes("تاريخ ووقت الطباعة"));
  assert.ok(aggregate.includes("printedBy.textContent"));
  assert.ok(aggregate.includes("printedAt.textContent"));
  assert.ok(aggregate.includes("جميع حقوق الحفظ والنشر محفوظة"));
  assert.ok(css.includes("size:A4 portrait"));
  assert.ok(css.includes("counter(page)"));
  assert.ok(css.includes("display:table-header-group"));
  assert.ok(css.includes(".custody-aggregate-rights"));
  assert.ok(css.includes("writing-mode:vertical-rl"));
  assert.ok(css.includes("rotate(180deg)"));
  assert.ok(css.includes(".custody-aggregate-total-row"));
});
test("custody Durable Object has a SQLite binding and a migration", () => {
  assert.match(wrangler, /name = "CUSTODY_STORE"/);
  assert.match(wrangler, /class_name = "CustodyStore"/);
  assert.match(wrangler, /tag = "v7"[\s\S]*new_sqlite_classes = \["CustodyStore"\]/);
});


test("Excel templates are generated right-to-left", () => {
  assert.match(ui, /wb\\.Workbook=wb\\.Workbook\\|\\|\\{\\};wb\\.Workbook\\.Views=\\[\\{RTL:true\\}\\]/);
});
test("voucher employee selection opens a separate searchable picker dialog", () => {
  assert.ok(ui.includes("function makeEmployeeLookup(label,onChange)"));
  assert.ok(ui.includes("api({command:'list',entity:'employees',limit:50,search:search.value.trim()})"));
  assert.ok(ui.includes("loadEmployeeById(id)"));
  assert.ok(ui.includes("custody-employee-picker-dialog"));
  assert.ok(ui.includes("custody-employee-picker-search"));
  assert.ok(ui.includes("fromLookup=makeEmployeeLookup"));
  assert.ok(ui.includes("toLookup=makeEmployeeLookup"));
  assert.ok(ui.includes("employeeLookup.getId()"));
  assert.ok(css.includes("custody-employee-picker-row"));
});

test("employee and item Excel template import is permission-gated and audited", () => {
  assert.match(store, /"employees\.import"/);
  assert.match(store, /"items\.import"/);
  assert.match(store, /command==="preview_import" \|\| command==="import"/);
  assert.match(store, /1000 سجل/);
  assert.match(store, /مفتاح مكرر داخل ملف Excel/);
  assert.match(store, /استيراد Excel/);
  assert.match(store, /this\.audit\(entry\.recordId,kind,"imported_updated"/);
  assert.match(store, /this\.audit\(id,kind,"imported_created"/);
  assert.ok(ui.includes("تنزيل نموذج '+subject"));
  assert.ok(ui.includes("رفع قاعدة '+subject"));
  assert.match(ui, /preview_import/);
  assert.match(ui, /اعتماد الاستيراد/);
  assert.match(ui, /نموذج_استيراد_الموظفين\.xlsx/);
  assert.match(ui, /نموذج_استيراد_الأصناف\.xlsx/);
});


test("employee statement report returns independent YER, SAR and unspecified currency pages", () => {
  assert.ok(store.includes("employeeStatement(employeeId,fromDate"));
  assert.ok(store.includes('CURRENCIES=["YER","SAR","UNSPECIFIED"]'));
  assert.ok(store.includes("currencyLabels"));
  assert.ok(store.includes("pages,generatedAt"));
  assert.ok(store.includes("incomingValue"));
  assert.ok(store.includes("outgoingValue"));
  assert.ok(store.includes("closing:closingSummary"));
  assert.ok(store.includes('command==="employee_statement"'));
  assert.ok(ui.includes("الكشف التحليلي"));
  assert.ok(ui.includes("إعداد الكشف التحليلي"));
  assert.ok(ui.includes("custody-statement-page"));
  assert.ok(ui.includes("طباعة الكشف"));
  assert.ok(ui.includes("إجمالي مبلغ العهدة"));
  assert.ok(ui.includes("مصدر القيمة"));
  assert.ok(css.includes("break-after:page"));
  assert.ok(css.includes("@page{size:A4 portrait"));
});
test("audit operation labels identify what was created, imported, changed or cancelled", () => {
  assert.ok(ui.includes("function auditOperationLabel(event)"));
  assert.ok(ui.includes('settings:"إعدادات الطباعة"'));
  assert.ok(ui.includes("إنشاء سند "));
  assert.ok(ui.includes("إضافة موظف جديد"));
  assert.ok(ui.includes("استيراد "));
  assert.ok(ui.includes("العملية بالتفصيل"));
});

test("employee picker modal has bounded dimensions and consistent control sizes", () => {
  assert.ok(css.includes("dialog.custody-employee-picker-dialog"));
  assert.ok(css.includes("max-height:min(48vh,420px)"));
  assert.ok(css.includes("height:48px;min-height:48px"));
  assert.ok(css.includes("width:min(760px,calc(100vw - 24px))"));
  assert.ok(css.includes("min-height:50px"));
});
test("custody approval workflow supports submit, review, return and bulk approval", () => {
  assert.ok(store.includes('command==="submit"'));
  assert.ok(store.includes('command==="return_for_correction"'));
  assert.ok(store.includes('command==="bulk_approve"'));
  assert.ok(ui.includes("تحديد كل السندات المنتظرة"));
  assert.ok(ui.includes("اعتماد المحدد"));
  assert.ok(ui.includes("إرجاع للتعديل"));
  assert.ok(ui.includes("تعديل وإعادة الإرسال"));
  assert.ok(ui.includes("عرض التفاصيل"));
});
test("custody document essential fields are mandatory and narration is generated", () => {
  assert.ok(store.includes("قيمة الوحدة إلزامية"));
  assert.ok(store.includes("حدد عملة صحيحة"));
  assert.ok(store.includes("رقم المرجع إلزامي"));
  assert.ok(ui.includes("reference.required=true"));
  assert.ok(ui.includes("value.required=true"));
  assert.ok(ui.includes("currency.required=true"));
  assert.ok(ui.includes("qty.required=true"));
  assert.ok(ui.includes("notes.readOnly=true"));
  assert.ok(store.includes("narration:notes"));
});


test("item master data requires only item code, name and unit; price and currency are optional", () => {
  assert.ok(store.includes('if(!itemCode || !itemName || !unit) fail("كود الصنف واسم الصنف ووحدة القياس مطلوبة.")'));
  assert.ok(store.includes('value=d.referenceValue==="" || d.referenceValue==null ? null : Number(d.referenceValue)'));
  assert.ok(store.includes('if(value!==null && (!Number.isFinite(value) || value<0))'));
  assert.ok(store.includes('if(currency && !["YER","SAR"].includes(currency))'));
  assert.ok(!store.includes("سعر الوحدة المرجعي إلزامي"));
  assert.ok(!store.includes("عملة الصنف إلزامية"));
  assert.ok(ui.includes("{key:'itemCode',label:'كود الصنف',required:true}"));
  assert.ok(ui.includes("{key:'itemName',label:'اسم الصنف',required:true}"));
  assert.ok(ui.includes("{key:'unit',label:'وحدة القياس',required:true}"));
  assert.ok(ui.includes("{key:'referenceValue',label:'سعر الوحدة المرجعي',type:'number'}"));
  assert.ok(ui.includes("{key:'currency',label:'العملة',options:"));
  assert.ok(ui.includes("['referenceValue','سعر الوحدة المرجعي',22]"));
  assert.ok(ui.includes("['currency','العملة (YER/SAR)',18]"));
  assert.ok(ui.includes("سعر الوحدة المرجعي والعملة حقول اختيارية؛ يمكن تركهما فارغين."));
  assert.ok(!ui.includes("سعر الوحدة المرجعي والعملة إلزاميان لكل صنف."));
});
test("document workflow keeps creator records private and shows separate queue counts", () => {
  assert.ok(store.includes("visibleDocuments=actor.isAdmin"));
  assert.ok(store.includes("documents.filter(x=>x.createdBy===actor.key)"));
  assert.ok(store.includes("submittedDocuments"));
  assert.ok(store.includes("returnedDocuments"));
  assert.ok(ui.includes("بانتظار الاعتماد"));
  assert.ok(ui.includes("معادة للتعديل"));
  assert.ok(ui.includes("state.data.actor.key"));
});


test("only submitted custody documents enter the manager approval queue", () => {
  assert.ok(store.includes('if(before.status!=="submitted") fail("السند "+(before.documentNo||id)+" لم يرسله منشئه بعد للاعتماد.",409);'));
  assert.ok(store.includes('if(before.status!=="submitted") fail("المستند لم يرسله منشئه للاعتماد بعد.",409);'));
  assert.ok(ui.includes("r.status==='submitted'&&can('documents.approve')"));
  assert.ok(ui.includes("!r.isDeleted&&r.status==='submitted'"));
});


test("custody document detail modal offers approve and return-for-correction actions", () => {
  assert.ok(ui.includes("اعتماد السند"));
  assert.ok(ui.includes("رفض الاعتماد وإرجاع للتعديل"));
  assert.ok(ui.includes("return_for_correction"));
  assert.ok(ui.includes("تعديل السند وإعادة الإرسال"));
  assert.ok(ui.includes("can('documents.approve')&&record.status==='submitted'"));
});
test("approved custody documents can have approval revoked and be safely returned for correction", () => {
  assert.ok(store.includes('command==="revoke_approval_for_correction"'));
  assert.ok(store.includes('this.require(actor,perms,"documents.cancel")'));
  assert.ok(store.includes('if(before.status!=="approved") fail("يمكن إلغاء الاعتماد للسندات المعتمدة فقط.",409)'));
  assert.ok(store.includes("const balancesAfter=this.balances(id),affectedKeys=new Set()"));
  assert.ok(store.includes('affectedKeys.add(String(before.toEmployeeId)+"|"+itemId)'));
  assert.ok(store.includes("quantity < -0.000001"));
  assert.ok(store.includes("status='returned'"));
  assert.ok(store.includes("approval_revoked_for_correction"));
  assert.ok(store.includes("approvalRevocationReason:reason"));
  assert.ok(ui.includes("إلغاء الاعتماد وإعادة للتعديل"));
  assert.ok(ui.includes("api({command:'revoke_approval_for_correction',id:record.id,reason:reason})"));
  assert.ok(ui.includes("returnApprovedDocumentToCorrection(r,this)"));
  assert.ok(ui.includes("returnApprovedDocumentToCorrection(record,this"));
  assert.ok(ui.includes("approvalRevokedByName"));
  assert.ok(ui.includes('event.action==="approval_revoked_for_correction"'));
  assert.ok(ui.includes("'documents.cancel':'إلغاء الاعتماد أو السندات'"));
  assert.ok(ui.includes("existing.status==='returned'"));
  assert.ok(ui.includes("submitAfterUpdate:isReturned"));
  assert.ok(ui.includes("submitAfterUpdate"));
  assert.ok(store.includes("إعادة إرسال السند بعد التصحيح"));
  assert.ok(ui.includes("if(r.status==='approved'&&can('documents.cancel'))box.appendChild(button('إلغاء',"));
  assert.ok(css.includes(".custody-actions button.custody-revoke-approval"));
  assert.ok(css.includes("max-width:190px"));
});

test("custody detail and statement numbers use Western digits, grouping and two decimals", () => {
  assert.ok(ui.includes("new Intl.NumberFormat('en-US',{useGrouping:true,minimumFractionDigits:2,maximumFractionDigits:2})"));
  assert.ok(ui.includes("formatCustodyNumber(line.quantity)"));
  assert.ok(ui.includes("formatCustodyNumber(line.unitValue)"));
  assert.ok(ui.includes("return formatCustodyNumber(Number(value||0));"));
  assert.ok(ui.includes("return formatCustodyNumber(value)+"));
});

test("manager can approve all pending submitted documents or only checkbox-selected documents", () => {
  assert.ok(ui.includes("اعتماد المعروض ('+eligible.length+')"));
  assert.ok(ui.includes("اعتماد المحدد (0)"));
  assert.ok(ui.includes("تحديد كل السندات المنتظرة"));
  assert.ok(ui.includes("data-bulk-document"));
  assert.ok(ui.includes("eligible.map(function(r){return r.id})"));
  assert.ok(ui.includes("Array.from(selected)"));
  assert.ok(store.includes("ids.length>500"));
});


test("custody employee dropdown is constrained to its field and stays inside the dialog", () => {
  assert.ok(css.includes("width:100%!important"));
  assert.ok(css.includes("left:0!important"));
  assert.ok(css.includes("max-width:100%!important"));
  assert.ok(css.includes("max-height:176px!important"));
});
test("custody vouchers have the required external reference number", () => {
  assert.ok(store.includes("const referenceNo=cleanText(d.referenceNo,100)"));
  assert.ok(store.includes('if(!referenceNo) fail("رقم المرجع إلزامي.")'));
  assert.ok(store.includes("return {docType:type,date,referenceNo,employeeId"));
  assert.ok(ui.includes("field('رقم المرجع *',reference)"));
  assert.ok(ui.includes("referenceNo:reference.value.trim()"));
  assert.ok(ui.includes("m.referenceNo||'—'"));
  assert.ok(ui.includes("['التاريخ','رقم السند','رقم المرجع','نوع الحركة'"));
});
test("custody document types include disposal and updated operational labels", () => {
  assert.ok(store.includes('["issue","return","transfer","disposal"]'));
  assert.ok(store.includes('d.docType==="return" || d.docType==="disposal"'));
  assert.ok(store.includes('doc.docType!=="disposal"'));
  assert.ok(store.includes('movementType="إتلاف عهدة"'));
  assert.ok(ui.includes("['issue','صرف عهدة']"));
  assert.ok(ui.includes("['return','توريد عهدة']"));
  assert.ok(ui.includes("['transfer','نقل عهدة']"));
  assert.ok(ui.includes("['disposal','إتلاف عهدة']"));
});
test("single and bulk approvals are available only to authorized approvers", () => {
  assert.ok(store.includes('if(command==="approve")'));
  assert.ok(store.includes('if(command==="bulk_approve")'));
  assert.ok(store.includes('this.require(actor,perms,"documents.approve")'));
  assert.ok(ui.includes("api({command:'approve',id:record.id})"));
  assert.ok(ui.includes("api({command:'bulk_approve',ids:ids})"));
  assert.ok(ui.includes("اعتماد المعروض ('+eligible.length+')"));
  assert.ok(ui.includes("اعتماد المحدد (0)"));
  assert.ok(ui.includes("data-bulk-document"));
});


test("employee selection uses a separate dialog with search table and consistent controls", () => {
  assert.ok(ui.includes("custody-employee-picker-dialog"));
  assert.ok(ui.includes("custody-employee-picker-search"));
  assert.ok(ui.includes("custody-employee-picker-row"));
  assert.ok(ui.includes("اختيار الموظف"));
  assert.ok(css.includes("grid-template-columns:56px minmax(0,2fr)"));
  assert.ok(css.includes("height:48px;min-height:48px"));
});
test("custody narration is generated automatically with reference and transfer counterparty", () => {
  assert.ok(ui.includes("notes.readOnly=true"));
  assert.ok(ui.includes("عليكم مقابل صرف عهدة عينية"));
  assert.ok(ui.includes("لكم مقابل توريد عهدة عينية"));
  assert.ok(ui.includes("لكم مقابل نقل العهدة إلى "));
  assert.ok(ui.includes("لكم مقابل محضر إتلاف عهدة"));
  assert.ok(store.includes("narration:notes"));
  assert.ok(store.includes("عليكم مقابل نقل العهدة من "));
});
test("custody date defaults to local current date and item unit is auto-filled", () => {
  assert.ok(ui.includes("function localDateInputValue()"));
  assert.ok(ui.includes("date.value=existing?existing.date:localDateInputValue()"));
  assert.ok(ui.includes("unit.value=selectedItem&&selectedItem.unit?selectedItem.unit:''"));
  assert.ok(ui.includes("[['الكمية *',qty],['الوحدة',unit]"));
});
test("custody voucher print uses the shared isolated print host for draft, approved and edited vouchers", () => {
  assert.ok(ui.includes("function formatVoucherTimestamp(value)"));
  assert.ok(ui.includes("button('طباعة السند'"));
  assert.ok(ui.includes("مدخل السجل: "));
  assert.ok(ui.includes("تاريخ الإدخال: "));
  assert.ok(ui.includes("custody-voucher-print-table"));
  assert.ok(ui.includes("custody-voucher-print-copyright"));
  assert.ok(ui.includes("جميع الحقوق محفوظة © مدونة تطوير الذات وتنمية المهارات"));
  assert.ok(ui.includes("function showDocumentDetails(record,printOnly)"));
  assert.ok(ui.includes("if(printOnly){"));
  assert.ok(ui.includes("function printCustodyElement(source,kind,successMessage,options)"));
  assert.ok(ui.includes("printCustodyElement(printArea,'voucher'"));
  assert.ok(ui.includes("box.appendChild(button('طباعة',function(){showDocumentDetails(r,true)},'primary'))"));
  assert.ok(ui.includes("window.addEventListener('afterprint',cleanup,{once:true})"));
  assert.ok(ui.includes("تم تجهيز السند للطباعة."));
  assert.ok(!ui.includes("window.setTimeout(function(){window.print()},150)"));
  assert.ok(css.includes(".custody-voucher-print-copyright"));
  assert.ok(css.includes(".custody-print-session--voucher .custody-voucher-print"));
  assert.ok(css.includes("@page{size:A4 portrait"));
});
test("employee statement and analytical statement both use the isolated print session", () => {
  assert.ok(ui.includes("function renderStatementResult(result,container)"));
  assert.ok(ui.includes("renderAnalyticalStatements([statement],container,false)"));
  assert.ok(ui.includes("printCustodyElement(currentPages,'statement'"));
  assert.ok(ui.includes("custody-statement-pages"));
  assert.ok(css.includes("body>.custody-print-session--statement>.custody-statement-pages"));
  assert.ok(css.includes(".custody-print-session--statement .custody-statement-page"));
  assert.ok(css.includes("display:table-header-group!important"));
});
test("global aggregate print hiding does not hide voucher or statement print sessions", () => {
  assert.ok(css.includes("body>*:not(.custody-aggregate-print-area):not(.custody-print-session)"));
  assert.ok(css.includes("body>.custody-print-session,"));
  assert.ok(css.includes("body>.custody-print-session *{visibility:visible!important}"));
  assert.ok(css.includes(".custody-print-session{display:none}"));
  assert.ok(ui.includes("printHost.appendChild(source.cloneNode(true))"));
  assert.ok(ui.includes("D.body.appendChild(printHost)"));
});
test("employee statement omits the crowded narration column while retaining voucher metadata", () => {
  const rows = ui.slice(ui.indexOf("function analyticalRows("),ui.indexOf("function analyticalStatementRepeatHeader"));
  assert.ok(!rows.includes("movement.narration"));
  assert.ok(!rows.includes("البيان"));
  assert.ok(rows.includes("analyticalVoucherCell(m)"));
  assert.ok(rows.includes("analyticalMovementTypeCell(m)"));
  assert.ok(rows.includes("analyticalReportItemCell(m.itemCode,m.itemName)"));
  assert.ok(rows.includes("analyticalUnitCell(m)"));
});test("employee picker opens only once per click", () => {
  assert.ok(ui.includes("var choose=button('اختيار',openPicker,'primary')"));
  assert.ok(!ui.includes("choose.addEventListener('click'"));
});


test("custody item search modal filters return, transfer and disposal by employee account balance", () => {
  assert.ok(ui.includes("function makeItemLookup(onChange)"));
  assert.ok(ui.includes("custody-item-picker-dialog"));
  assert.ok(ui.includes("command:'available_items'"));
  assert.ok(ui.includes("sourceEmployeeId()"));
  assert.ok(ui.includes("availableQuantity"));
  assert.ok(ui.includes("لا توجد أصناف متاحة في عهدة هذا الموظف."));
});
test("backend rejects custody return, transfer and disposal when the employee lacks the item or quantity", () => {
  assert.ok(store.includes('command==="available_items"'));
  assert.ok(store.includes("checkBalance(payload)"));
  assert.ok(store.includes("checkBalance(submittedDoc)"));
  assert.ok(store.includes("checkBalance(doc)"));
  assert.ok(store.includes("غير موجود في عهدة الموظف"));
  assert.ok(store.includes("الكمية المطلوبة للصنف"));
  assert.ok(store.includes("availableQuantity:Number(balances.get(employeeId"));
});
test("custody balance validation aggregates duplicate item lines before comparing availability", () => {
  assert.ok(store.includes("for(const line of doc.items) requested.set(line.itemId,(requested.get(line.itemId)||0)+line.quantity)"));
  assert.ok(store.includes("quantity>available+0.000001"));
});
test("custody form shows a readable Arabic date and keeps a calendar icon", () => {
  assert.ok(ui.includes("date.value=existing?existing.date:localDateInputValue()"));
  assert.ok(ui.includes("function formatCustodyDocumentDate(value)"));
  assert.ok(ui.includes("dateDisplay.value=formatCustodyDocumentDate(date.value)"));
  assert.ok(ui.includes("button('📅'"));
  assert.ok(!ui.includes("button('تغيير التاريخ'"));
  assert.ok(css.includes(".custody-date-row"));
  assert.ok(css.includes(".custody-date-display"));
  assert.ok(css.includes(".custody-date-native"));
  assert.ok(css.includes("minmax(0,.72fr)"));
  assert.ok(css.includes("minmax(220px,2fr)"));
  assert.ok(page.includes("assets/custody.css?v=46"));
  assert.ok(page.includes("assets/custody.js?v=71"));
});
test("custody create and edit forms submit through explicit validation and prevent duplicate saves", () => {
  assert.ok(ui.includes("form.noValidate=true"));
  assert.ok(ui.includes("missing=fields.find"));
  assert.ok(ui.includes("save.dataset.saving==='1'"));
  assert.ok(ui.includes("جارٍ الحفظ..."));
  assert.ok(ui.includes("async function refreshAfterMutation"));
});
test("custody delete buttons call permission-gated soft delete with reason and confirmation", () => {
  assert.ok(ui.includes("async function deleteCustodyRecord(kind,record,trigger)"));
  assert.ok(ui.includes("command:'delete',entity:kind,id:record.id,reason:reason.trim()"));
  assert.ok(ui.includes("هل أنت متأكد من الحذف؟"));
  assert.ok(store.includes('if(command==="delete")'));
  assert.ok(ui.includes("deleteCustodyRecord(kind,r,this)"));
  assert.ok(ui.includes("deleteCustodyRecord('documents',r,this)"));
});


test("issue custody can be recorded without a prior employee balance", () => {
  assert.ok(ui.includes("var restricted=type.value!=='issue'"));
  assert.ok(ui.includes("if(docType!=='issue'){ // صرف العهدة مسموح دون رصيد سابق في هذا النظام المساعد."));
  assert.ok(store.includes('if(doc.docType==="issue") return;'));
});


test("Arabic custody date formatter renders day, month name, and year", () => {
  const start = ui.indexOf("function formatCustodyDocumentDate(value){");
  const end = ui.indexOf("function localDateInputValue()", start);
  assert.ok(start >= 0 && end > start);
  const formatter = new Function(ui.slice(start, end) + String.fromCharCode(10) + "return formatCustodyDocumentDate;")();
  assert.equal(formatter("2026-12-24"), "24 / ديسمبر / 2026");
  assert.equal(formatter("2024-02-29"), "29 / فبراير / 2024");
  assert.equal(formatter("2026-02-31"), "2026-02-31");
});


test("system administrator can edit, submit and delete draft custody vouchers created by other users", () => {
  assert.ok(ui.includes("function canManageDocument(record){return isAdmin()||documentOwner(record)}"));
  assert.ok(ui.includes("var canManage=canManageDocument(r)"));
  assert.ok(ui.includes("if(canManage&&can('documents.edit')"));
  assert.ok(ui.includes("if(canManage&&r.status==='draft'&&can('documents.add'))"));
  assert.ok(ui.includes("if(can('documents.delete')&&(isAdmin()||(owner&&r.status==='draft')))"));
  assert.ok(ui.includes("var canManage=canManageDocument(record)"));
  assert.ok(store.includes('if(!actor.isAdmin && before.createdBy!==actor.key) fail("لا يمكنك تعديل سند أنشأه مستخدم آخر.",403);'));
  assert.ok(store.includes('if(command==="delete")'));
  assert.ok(store.includes('if(command==="restore")'));
  assert.ok(store.includes('if(kind==="documents" && !actor.isAdmin)'));
  assert.ok(store.includes('before.status!=="draft"'));
  assert.ok(store.includes('deletionOrder:"newest_to_oldest"'));
});

test("voucher, draft, approval and edited-document printing uses one isolated top-level print host", () => {
  assert.ok(ui.includes("function showDocumentDetails(record,printOnly)"));
  assert.ok(ui.includes("if(printOnly){"));
  assert.ok(ui.includes("function printCustodyElement(source,kind,successMessage,options)"));
  assert.ok(ui.includes("printCustodyElement(printArea,'voucher'"));
  assert.ok(ui.includes("printHost.appendChild(source.cloneNode(true))"));
  assert.ok(ui.includes("D.body.appendChild(printHost)"));
  assert.ok(ui.includes("window.addEventListener('afterprint',cleanup,{once:true})"));
  assert.ok(ui.includes("showDocumentDetails(r,true)"));
  assert.ok(ui.includes("dialog.close();showDocumentDetails(record,true)"));
  assert.ok(!ui.includes("window.setTimeout(function(){window.print()},150)"));
  assert.ok(css.includes(".custody-print-session--voucher .custody-voucher-print"));
});

test("manager actions remain available for other users' employee and item records", () => {
  assert.ok(ui.includes("if((kind==='employees'||kind==='items')&&can(kind+'.edit'))"));
  assert.ok(ui.includes("if((kind==='employees'||kind==='items')&&can(kind+'.delete'))"));
  assert.ok(store.includes('this.require(actor,perms,kind+" .edit")')===false);
  assert.ok(store.includes('this.require(actor,perms,kind+".edit")'));
  assert.ok(store.includes('this.require(actor,perms,kind+".delete")'));
});


test("custody vouchers use a separate yearly serial that resets every calendar year", () => {
  assert.ok(store.includes("CREATE TABLE IF NOT EXISTS custody_sequences"));
  assert.ok(store.includes('const annualNumber=String(sequence.last_number).padStart(6,"0")'));
  assert.ok(store.includes('payload.systemSerial=annualNumber+" - "+String(year)'));
  assert.ok(store.includes('documentMatch=/^CUS-([0-9]{4})-([0-9]{6})$/'));
  assert.ok(store.includes('serialMatch=/^([0-9]{6}) - ([0-9]{4})$/'));
  assert.ok(ui.includes("التسلسل الآلي للنظام"));
  assert.ok(ui.includes("r.systemSerial||'—'"));
  assert.ok(ui.includes("record.systemSerial||'—'"));
});

test("system administrator can preview and cascade-delete related records newest to oldest", () => {
  assert.ok(store.includes('if(command==="delete_preview")'));
  assert.ok(store.includes("relatedDocuments(kind,id)"));
  assert.ok(store.includes("this.documentSharesMovement(current,candidate)"));
  assert.ok(store.includes("this.compareDocumentSequence(b,a)"));
  assert.ok(store.includes('deletionOrder:"newest_to_oldest"'));
  assert.ok(store.includes("[custody-cascade:"));
  assert.ok(store.includes("restoredDocuments:docs.length"));
  assert.ok(ui.includes("api({command:'delete_preview',entity:kind,id:record.id})"));
  assert.ok(ui.includes("من الأحدث إلى الأقدم"));
  assert.ok(ui.includes("isAdmin()?'حذف السند وتسلسله'"));
});

test("ordinary users can only delete their own draft vouchers and cannot cascade linked master records", () => {
  assert.ok(store.includes('this.require(actor,perms,kind+".delete")'));
  assert.ok(store.includes("before.createdBy!==actor.key"));
  assert.ok(store.includes("حذف المستخدم العادي متاح لمسوداته فقط"));
  assert.ok(store.includes("يرجى طلب الحذف من مدير النظام"));
});

test("custody action feedback is visible and names missing requirements", () => {
  assert.ok(ui.includes("notice.hidden=false;"));
  assert.ok(ui.includes("function setInlineNotice(target,message,kind)"));
  assert.ok(ui.includes("يرجى إدخال «'+missing.label+'» قبل الحفظ."));
  assert.ok(ui.includes("يرجى استكمال بيانات كل صنف"));
  assert.ok(ui.includes("يرجى تحديد تاريخ السند من التقويم."));
  assert.ok(ui.includes("يرجى إدخال رقم المرجع قبل الحفظ."));
  assert.ok(ui.includes("تم الحفظ بنجاح: تمت إضافة الموظف."));
  assert.ok(ui.includes("تم التعديل بنجاح: تم تحديث بيانات الموظف."));
  assert.ok(ui.includes("تم الحذف بنجاح: "));
  assert.ok(ui.includes("تم تجهيز السند للطباعة."));
});


test("administrator full reset previews and clears active, deleted, permission, and prior audit data", () => {
  assert.ok(store.includes('if(command==="purge_preview")'));
  assert.ok(store.includes('if(command==="purge_all")'));
  assert.ok(store.includes('if(!actor.isAdmin) fail("مسح بيانات وحدة العهد متاح لمدير النظام فقط.",403)'));
  assert.ok(store.includes('DELETE FROM custody_records'));
  assert.ok(store.includes('DELETE FROM custody_permissions'));
  assert.ok(store.includes('DELETE FROM custody_audit'));
  assert.ok(store.includes('DELETE FROM custody_sequences'));
  assert.ok(store.includes('UPDATE custody_system_sequence SET last_number=0'));
  assert.ok(store.includes('this.audit("SYSTEM_RESET","system","purged"'));
  assert.ok(ui.includes("api({command:'purge_preview'})"));
  assert.ok(ui.includes("command:'purge_all'"));
  assert.ok(ui.includes("مسح جميع بيانات العهد"));
  assert.ok(ui.includes("openCustodyPurgeDialog"));
});

test("missing and soft-deleted voucher updates explain how to recover the record", () => {
  assert.ok(store.includes("هذا السند موجود في السجلات المحذوفة"));
  assert.ok(store.includes("تعذّر تحديد رقم السند الداخلي"));
  assert.ok(store.includes("نافذة التعديل قديمة"));
  assert.ok(ui.includes("تعذّر تحديد رقم السند الداخلي"));
});

test("new yearly sequence is shown in edit form and voucher list", () => {
  assert.ok(ui.includes("يُنشأ تلقائياً بعد أول حفظ"));
  assert.ok(ui.includes("var row=[r.systemSerial||'—'"));
  assert.ok(ui.includes("التسلسل الآلي"));
});


test("new custody voucher button calls createDocument without passing the click event as an existing record", () => {
  assert.ok(ui.includes("button('إنشاء سند',function(){createDocument()},'primary')"));
  assert.ok(!ui.includes("button('إنشاء سند',createDocument,'primary')"));
  assert.ok(ui.includes("function createDocument(existing){"));
  assert.ok(ui.includes("if(existing&&!existing.id){"));
});


test("employee custody analytical statements use the approved automatic A4 portrait and landscape layouts", () => {
  assert.ok(ui.includes("custody-report-auto-status"));
  assert.ok(ui.includes("A4 أفقي"));
  assert.ok(ui.includes("A4 عمودي"));
  assert.ok(ui.includes("function custodyStatementNeedsLandscape(statements)"));
  assert.ok(ui.includes("data-orientation"));
  assert.ok(ui.includes("is-portrait"));
  assert.ok(ui.includes("is-landscape"));
  assert.ok(ui.includes("custody-analysis-detail-portrait"));
  assert.ok(ui.includes("custody-analysis-detail-landscape"));
  assert.ok(css.includes("@page custody-employee-statement-landscape"));
  assert.ok(css.includes("size:A4 landscape"));
  assert.ok(css.includes("body>.custody-print-session--statement.is-portrait"));
  assert.ok(css.includes("body>.custody-print-session--statement.is-landscape"));
  assert.ok(css.includes('custody-statement-pages[data-orientation="portrait"]'));
  assert.ok(css.includes('custody-statement-pages[data-orientation="landscape"]'));
  assert.ok(page.includes('custody.css?v=46'));
  assert.ok(page.includes('custody.js?v=71'));
});

test("detailed custody statement preserves voucher, reference, asset, quantities and running balance without narration", () => {
  const rows = ui.slice(ui.indexOf("function analyticalRows("),ui.indexOf("function analyticalStatementRepeatHeader"));
  assert.ok(ui.includes("analyticalVoucherCell(m)"));
  assert.ok(ui.includes("movement.referenceNo"));
  assert.ok(!rows.includes("movement.narration"));
  assert.ok(ui.includes("movement.balanceQuantity"));
  assert.ok(ui.includes("m.direction==='in'"));
  assert.ok(ui.includes("m.direction==='out'"));
  assert.ok(ui.includes("reportValueSource(movement.valueSource)"));
  assert.ok(ui.includes("قيمة الحركة"));
});test("employee custody report automatically chooses orientation from each currency page layout", () => {
  assert.ok(ui.includes("reportOrientation:'auto'"));
  assert.ok(ui.includes("custodyStatementNeedsLandscape(statements)"));
  assert.ok(ui.includes("movements.length>1"));
  assert.ok(ui.includes("maxAssetName>30"));
  assert.ok(ui.includes("maxReference>12||maxDocument>16"));
  assert.ok(ui.includes("orientation:'auto',statements:statements"));
  assert.ok(ui.includes("var printOrientation=custodyStatementNeedsLandscape(statements)?'landscape':'portrait'"));
  assert.ok(ui.includes("custodyStatementNeedsLandscape(options.statements)"));
  assert.ok(css.includes(".custody-report-auto-status"));
});test("custody statement print resolves the correct paper orientation at click time without manual selection", () => {
  assert.ok(ui.includes("orientation:'auto',statements:statements"));
  assert.ok(ui.includes("var printOrientation=custodyStatementNeedsLandscape(statements)?'landscape':'portrait'"));
  assert.ok(ui.includes("custodyStatementNeedsLandscape(options.statements)"));
  assert.ok(ui.includes("if(printOrientation!==orientation)renderAnalyticalStatements(statements,container)"));
  assert.ok(ui.includes("printCustodyElement(currentPages,'statement'"));
  assert.ok(!ui.includes("button('عمودي A4'"));
  assert.ok(!ui.includes("button('أفقي A4'"));
});

test("custody analytical report uses Steel World blue and red visual identity", () => {
  assert.ok(ui.includes("custody-report-masthead"));
  assert.ok(ui.includes("custody-report-employee-panel"));
  const report = ui.slice(ui.indexOf("function renderAnalyticalStatementPage"),ui.indexOf("function custodyStatementNeedsLandscape"));
  assert.ok(!report.includes("custody-report-summary-panel"));
  assert.ok(!report.includes("custody-report-grand-total"));
  assert.ok(ui.includes("assets/steel-world-logo.webp"));
  assert.ok(ui.includes("custody-report-signatures"));
  assert.ok(ui.includes("text:'كشف حركة'"));
  assert.ok(css.includes(".custody-report-titlebar"));
  assert.ok(css.includes("#214d96"));
  assert.ok(css.includes("#e3262e"));
  assert.ok(css.includes(".custody-report-detail-panel .custody-table thead th"));
  assert.ok(css.includes("@page custody-employee-statement-landscape"));
  assert.ok(page.includes("custody.css?v=46"));
  assert.ok(page.includes("custody.js?v=71"));
});


test("Steel World custody statement uses the official logo, a compact combined item column, and exact footer alignment", () => {
  const report = ui.slice(ui.indexOf("function renderAnalyticalStatementPage"),ui.indexOf("function custodyStatementNeedsLandscape"));
  const rows = ui.slice(ui.indexOf("function analyticalRows("),ui.indexOf("function analyticalStatementRepeatHeader"));
  assert.ok(report.includes("assets/steel-world-logo.webp"));
  assert.ok(report.includes("عالم الصلب للصناعات الحديدية"));
  assert.ok(report.includes("STEEL WORLD FOR STEEL INDUSTRIES"));
  assert.ok(!report.includes("custody-report-summary-panel"));
  assert.ok(report.includes("'رقم الصنف / اسم الصنف'"));
  assert.ok(report.includes("'الوحدة'"));
  assert.ok(report.includes("colspan:'4'"));
  assert.ok(report.includes("page.totals.incomingQuantity"));
  assert.ok(report.includes("page.totals.outgoingQuantity"));
  assert.ok(report.includes("page.closing.quantity"));
  assert.ok(report.includes("page.closing.totalValue"));
  assert.ok(rows.includes("analyticalReportItemCell(m.itemCode,m.itemName)"));
  assert.ok(rows.includes("analyticalUnitCell(m)"));
  assert.ok(ui.includes('return currency==="YER"?"YER":currency==="SAR"?"SAR":"—"'));
  assert.ok(css.includes("#214d96"));
  assert.ok(css.includes("#e3262e"));
  assert.ok(page.includes("custody.css?v=46"));
  assert.ok(page.includes("custody.js?v=71"));
});

 
test("the tools center displays Arabic dismissible dialogs for runtime and promise errors", () => {
  assert.ok(core.includes("function showError(error,meta)"));
  assert.ok(core.includes("role:'alertdialog'"));
  assert.ok(core.includes("unhandledrejection"));
  assert.ok(core.includes("tg-error-close"));
  assert.ok(core.includes("showError:showError"));
});

 
test("standard movement statement keeps voucher, movement type, stacked item code/name and amount columns aligned", () => {
  const rows = ui.slice(ui.indexOf("function analyticalRows("),ui.indexOf("function analyticalStatementRepeatHeader"));
  const report = ui.slice(ui.indexOf("function renderAnalyticalStatementPage"),ui.indexOf("function custodyStatementNeedsLandscape"));
  assert.ok(rows.includes("analyticalVoucherCell(m)"));
  assert.ok(rows.includes("analyticalReportItemCell(m.itemCode,m.itemName)"));
  assert.ok(ui.includes("code.setAttribute('dir','ltr')"));
  assert.ok(report.includes("'رقم الصنف / اسم الصنف'"));
  assert.ok(report.includes("'رقم السند / التاريخ / المرجع'"));
  assert.ok(ui.includes("reportTable.classList.add('custody-analysis-detail-table','custody-analysis-detail-standard')"));
  assert.ok(css.includes(".custody-analysis-detail-standard .custody-report-item-code"));
  assert.ok(css.includes("custody-analysis-detail-standard.custody-analysis-detail-landscape td:nth-child(3){width:20%!important}"));
  assert.ok(css.includes("custody-analysis-detail-standard.custody-analysis-detail-portrait td:nth-child(3){width:23%!important}"));
  assert.ok(page.includes("custody.css?v=46"));
  assert.ok(page.includes("custody.js?v=71"));
});

 
test("custody reports expose only movement and balance report types with no merge option", () => {
  assert.ok(ui.includes("button('كشف حركة العهد'"));
  assert.ok(ui.includes("button('كشف أرصدة العهد'"));
  assert.ok(!ui.includes("mergeRepeated"));
  assert.ok(!ui.includes("دمج الصنف المتكرر"));
  assert.ok(!ui.includes("mergeLine"));
  assert.ok(ui.includes("function renderBalanceStatements(statements,container)"));
  assert.ok(ui.includes("function renderBalanceStatementPage(page,statement)"));
  assert.ok(ui.includes("renderBalanceStatements(expandedStatements,detailHost)"));
  assert.ok(ui.includes("function analyticalRows(movements,currency)"));
  assert.ok(css.includes(".custody-report-sheet .custody-balance-table"));
  assert.ok(page.includes("custody.css?v=46"));
  assert.ok(page.includes("custody.js?v=71"));
});

 
test("employee custody balance report displays item-level opening, incoming, outgoing and current balances", () => {
  const balance = ui.slice(ui.indexOf("function renderBalanceStatementPage("),ui.indexOf("function renderBalanceStatements("));
  assert.ok(balance.includes("page.closing.items"));
  assert.ok(balance.includes("page.opening.items"));
  assert.ok(balance.includes("movement.direction==='in'"));
  assert.ok(balance.includes("movement.direction==='out'"));
  assert.ok(balance.includes("'رصيد أول المدة'"));
  assert.ok(balance.includes("'الرصيد الحالي'"));
  assert.ok(balance.includes("'قيمة الرصيد'"));
  assert.ok(css.includes(".custody-report-sheet .custody-balance-table"));
});

 
test("movement report provides a direct print action for balances of the selected employees", () => {
  assert.ok(ui.includes("طباعة كشف أرصدة العهد"));
  assert.ok(ui.includes("renderBalanceStatements(statements,balanceHost)"));
  assert.ok(ui.includes("printCustodyElement(balancePages,'statement'"));
});
 
test("movement screen can produce a financial-only all-employee custody summary with an optional zero-balance exclusion", () => {
  const financial = ui.slice(ui.indexOf("function renderFinancialAggregateReport("),ui.indexOf("function renderAggregateReport("));
  assert.ok(ui.includes("api({command:'employee_balance_summary'})"));
  assert.ok(ui.includes("تجاهل الموظفين ذوي الأرصدة الصفرية"));
  assert.ok(ui.includes("renderFinancialAggregateReport(financialOutput,ignoreZero.checked)"));
  assert.ok(financial.includes("financialBalanceIsZero(row)"));
  assert.ok(financial.includes("row.currencies&&row.currencies[currency]"));
  assert.ok(financial.includes("الرقم الوظيفي"));
  assert.ok(financial.includes("الريال اليمني (YER)"));
  assert.ok(financial.includes("الريال السعودي (SAR)"));
  assert.ok(financial.includes("عملة غير محددة"));
  assert.ok(!financial.includes("كود الصنف"));
  assert.ok(!financial.includes("الكمية"));
  assert.ok(css.includes(".custody-financial-aggregate-table"));
  assert.ok(css.includes(".custody-financial-zero-option"));
  assert.ok(page.includes("custody.css?v=46"));
  assert.ok(page.includes("custody.js?v=71"));
});

 
test("financial zero-balance exclusion is based on monetary values and retains unpriced balances", () => {
  const filter = ui.slice(ui.indexOf("function financialBalanceIsZero("),ui.indexOf("function financialAmountText("));
  assert.ok(filter.includes("balance.totalValue"));
  assert.ok(filter.includes("balance.unpricedQuantity"));
  assert.ok(filter.includes("valueIsZero&&valuationIsComplete"));
  assert.ok(ui.includes("تجاهل الموظفين ذوي الأرصدة الصفرية"));
});

 
test("custody lists use server-side cursor pagination, search and document status filters", () => {
  assert.ok(store.includes("listRecordsPage(kind,input,actor,permissions)"));
  assert.ok(store.includes("ORDER BY created_at DESC,record_id DESC LIMIT ?"));
  assert.ok(store.includes("nextCursor:hasMore&&last?{createdAt:last.created_at,id:last.record_id}:null"));
  assert.ok(store.includes("(record_id LIKE ? OR payload_json LIKE ?)"));
  assert.ok(store.includes('created_by = ?'));
  assert.ok(store.includes('!permissions.includes("documents.approve")'));
  assert.ok(store.includes("this.listRecordsPage(kind,input,actor,perms)"));
  assert.ok(ui.includes("loadCustodyList(kind,reset)"));
  assert.ok(ui.includes("addCustodyListSearch(section,'employees'"));
  assert.ok(ui.includes("addCustodyListSearch(section,'items'"));
  assert.ok(ui.includes("addCustodyListSearch(section,'documents'"));
  assert.ok(ui.includes("addCustodyListPagination(section,'employees')"));
  assert.ok(ui.includes("addCustodyListPagination(section,'items')"));
  assert.ok(ui.includes("addCustodyListPagination(section,'documents')"));
  assert.ok(ui.includes("تحميل المزيد"));
});
 
test("custody summary and reports count all active records beyond the first display page", () => {
  assert.ok(store.includes("recordSummary()"));
  assert.ok(store.includes("GROUP BY entity_type,status"));
  assert.ok(store.includes("listAllRecords(kind,includeDeleted=false)"));
  assert.ok(store.includes('this.listAllRecords("employees")'));
  assert.ok(store.includes('this.listAllRecords("items")'));
  assert.ok(store.includes("const counts=this.recordSummary()"));
  const reportHandler=store.slice(store.indexOf('if(command==="reports")'),store.indexOf('fail("الأمر غير معروف.'));
  assert.ok(reportHandler.includes("const counts=this.recordSummary()"));
  assert.ok(!reportHandler.includes("this.listRecords("));
});

 
test("voucher employee and item pickers search the full catalogs on the server", () => {
  assert.ok(ui.includes("api({command:'list',entity:'employees',limit:50,search:search.value.trim()})"));
  assert.ok(ui.includes("api({command:'list',entity:'items',limit:50,search:query})"));
  assert.ok(ui.includes("function cacheEmployeeRecord(employee)"));
  assert.ok(ui.includes("function cacheItemRecord(item)"));
  assert.ok(ui.includes("loadEmployeeById(id)"));
  assert.ok(ui.includes("loadItemById(id)"));
});
