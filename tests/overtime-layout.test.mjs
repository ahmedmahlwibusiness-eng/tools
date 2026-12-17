import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile(new URL("../overtime.html", import.meta.url), "utf8");
const client = await readFile(new URL("../assets/overtime.js", import.meta.url), "utf8");
const assignments = await readFile(new URL("../assets/overtime-assignments.js", import.meta.url), "utf8");
const css = await readFile(new URL("../assets/overtime.css", import.meta.url), "utf8");

test("overtime client scripts parse with native table rendering", () => {
  assert.doesNotThrow(() => new vm.Script(client));
  assert.doesNotThrow(() => new vm.Script(assignments));
});

test("records use real table headers, rows and cells rather than record cards", () => {
  assert.ok(css.includes(".ot-table,\n.ot-assignment-table,\n.ot-assignment-batch-table,\n.ot-assignment-matrix{\n display:table;"));
  assert.ok(css.includes("display:table-header-group!important"));
  assert.ok(css.includes("display:table-row-group!important"));
  assert.ok(css.includes("display:table-row!important"));
  assert.ok(css.includes("display:table-cell!important"));
  assert.ok(css.includes(".ot-table tbody td:before,.ot-import-preview table tbody td:before{content:none!important;display:none!important}"));
  assert.ok(css.lastIndexOf("display:table-row-group!important") > css.indexOf(".ot-table tbody{display:grid"));
});

test("employee database is nested under settings rather than a separate main tab", () => {
  const database = html.indexOf('data-settings-pane="database"');
  assert.notEqual(database, -1);
  assert.ok(html.includes('data-settings-target="database"'));
  assert.doesNotMatch(html, /data-tab="employees"/);
  assert.ok(html.indexOf('id="ot-employees-body"') > database);
  assert.ok(html.indexOf('id="ot-employees-body"') < html.indexOf('data-settings-pane="policy"'));
  assert.ok(client.includes('$("ot-employee-import-file").addEventListener("change"'));
});

test("employee, hours, assignment, review, correction and final report screens retain column headings", () => {
  for (const id of [
    "ot-employees-body", "ot-records-body", "ot-deleted-records-body",
    "ot-assignment-batch-body", "ot-assignment-matrix-body",
    "ot-assignment-centers-body", "ot-assignment-final-body", "ot-assignment-voided-body"
  ]) assert.ok(html.includes('id="' + id + '"'), "missing table body " + id);

  for (const heading of ["الرقم", "الموظف", "القسم", "التاريخ", "الساعات", "المستحق الإضافي", "حالة الاعتماد"]) {
    assert.ok(html.includes("<th>" + heading + "</th>"), "missing table heading " + heading);
  }

  assert.ok(assignments.includes("<th>اليوم</th><th>الفترة</th><th>الساعات</th>"));
  assert.ok(assignments.includes("data-review-day-approve"));
  assert.ok(assignments.includes("data-correction-edit"));
});

test("desktop tables remain aligned while narrow screens scroll inside the table wrapper", () => {
  assert.ok(css.includes(".ot-table-wrap{\n width:100%;"));
  assert.ok(css.includes("overflow-x:auto;"));
  assert.ok(css.includes("white-space:normal;"));
  assert.ok(css.includes(".ot-assignment-matrix{min-width:1050px;width:max-content;max-width:none}"));
  assert.ok(css.includes("@media(max-width:700px){"));
  assert.match(css, /\.ot-table-wrap,\.ot-assignment-matrix-wrap,\.ot-import-preview\{overflow-x:auto/);
  assert.doesNotMatch(css.slice(css.lastIndexOf("/* Native tabular layout")), /\.ot-table tbody tr\{display:grid/);
});

test("large employee and cumulative assignment lists keep their live search controls", () => {
  for (const id of ["ot-employee-list-search", "ot-assignment-matrix-search", "ot-employee-list-count"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(client, /\$\("ot-employee-list-search"\)\.addEventListener\("input",renderEmployees\)/);
  assert.match(assignments, /\$\("ot-assignment-matrix-search"\)\.addEventListener\("input"/);
});

test("historical duplicate assignments can still be repaired safely", () => {
  assert.match(html, /id="ot-assignment-merge-duplicates"/);
  assert.match(assignments, /function duplicateMasterSets\(/);
  assert.match(assignments, /assignment-groups\/merge-duplicates/);
});

test("table action buttons remain inside each corresponding record row", () => {
  assert.match(css, /\.ot-table td \.btn\{font-size/);
  assert.match(css, /\.ot-table tbody td:last-child\{/);
  assert.match(assignments, /data-review-day-approve/);
  assert.match(assignments, /data-correction-edit/);
});


test("overtime runs in one current company and reads the printed letterhead from saved settings", () => {
  assert.ok(html.includes('id="ot-current-company-name"'));
  assert.doesNotMatch(html, /id="ot-workspace-select"|id="ot-new-workspace"|id="ot-duplicate-workspace"/);
  assert.ok(client.includes("function choosePrimaryWorkspace(items)"));
  assert.ok(client.includes('label.textContent=space&&space.company&&space.company.name'));
  assert.ok(client.includes("function printHeader(title,period)"));
  assert.ok(client.includes("var s=active(),c=s.company,b=s.brand"));
  assert.ok(client.includes("esc(c.name)"));
  assert.ok(client.includes("b.logoData&&b.showLogo!==false"));
});

test("master assignment reserves its start date before departments are selected and adds one department per action", () => {
  assert.ok(html.includes('id="ot-assignment-department-choice"'));
  assert.ok(html.includes('id="ot-assignment-add-departments"'));
  assert.doesNotMatch(html, /id="ot-assignment-department-checks"|id="ot-assignment-add-department-checks"/);
  assert.ok(assignments.includes("function addSelectedDepartments()"));
  assert.ok(assignments.includes("departments:[],tabIds:[]"));
  assert.ok(assignments.includes("الخطوة 1: حجز تاريخ وإنشاء التكليف الرئيسي"));
  assert.ok(assignments.includes("else button.textContent=duplicate?"));
  assert.ok(assignments.includes('$("ot-assignment-add-departments").addEventListener("click",addSelectedDepartments)'));
  assert.ok(css.includes(".ot-assignment-department-linker"));
});


test("master task toolbar and save controls span the full form width", () => {
  assert.ok(html.includes('id="ot-assignment-guidance"'));
  assert.ok(html.includes('assets/overtime.css?v=23'));
  assert.ok(html.includes('assets/overtime-assignments.js?v=24'));
  assert.match(css, /\.ot-assignment-header \.ot-assignment-master-toolbar,[\s\S]*?grid-column:1\/-1/);
  assert.match(css, /\.ot-assignment-master-actions\{display:flex/);
});

test("assignment guidance changes with the selected task workflow", () => {
  assert.ok(assignments.includes("اختر إدارة واحدة من قائمة"));
  assert.ok(assignments.includes("اضغط «حفظ يوم العمل لجميع الموظفين»"));
  assert.ok(assignments.includes("فتح التقرير النهائي"));
  assert.ok(assignments.includes("فتح التعديلات المطلوبة"));
  assert.ok(assignments.includes("data-assignment-step="));
});


test("guidance remains available and functional on review, corrections and report screens", () => {
  assert.ok(html.indexOf('id="ot-assignment-guidance"') < html.indexOf('data-panel="dashboard"'));
  assert.ok(assignments.includes('$("ot-assignment-guidance").addEventListener("click"'));
  assert.ok(assignments.includes('data-guidance-step'));
  assert.ok(assignments.includes('data-guidance-assignment'));
  assert.ok(assignments.includes('panel==="assignment-review"){renderAssignmentSteps();renderReviewQueue();return;}'));
  assert.ok(assignments.includes('panel==="assignment-changes"){renderAssignmentSteps();renderChangesQueue();return;}'));
});


test("saved assignment picker exposes refresh and lists existing master tasks", () => {
  assert.ok(html.includes('id="ot-assignment-refresh-groups"'));
  assert.ok(html.includes('id="ot-assignment-master-list-status"'));
  assert.ok(assignments.includes('s.assignmentGroups.slice().sort'));
  assert.ok(assignments.includes('$("ot-assignment-refresh-groups").addEventListener("click"'));
  assert.ok(client.includes('refreshWorkspace:refreshWorkspace'));
});

test("choosing an already-reserved task date opens that saved task instead of trapping the user", () => {
  assert.ok(assignments.includes('activeGroupId=String(duplicate.id)'));
  assert.ok(assignments.includes("تم فتح التكليف تلقائياً"));
  assert.ok(assignments.includes("sameOpenedTask=!!current"));
  assert.ok(assignments.includes("لا تنشئ تكليفاً آخر؛ أضف الإدارات"));
});


test("assignment tab renders tolerate missing optional controls without aborting task deletion", () => {
  assert.ok(assignments.includes("function setDisabled(id,value)"));
  assert.ok(assignments.includes("if(!element){"));
  assert.ok(assignments.includes('setDisabled("ot-assignment-submit",true)'));
  assert.ok(assignments.includes('setDisabled("ot-assignment-print-current-tab",true)'));
});

test("master task deletion is persisted and preserves remaining task selection without reloading the page", () => {
  const deletion = assignments.slice(assignments.indexOf("function deleteMasterGroup()"), assignments.indexOf("function createAssignment("));
  assert.ok(deletion.includes("api.save().then(function(saved)"));
  assert.ok(deletion.includes("var fresh=data()"));
  assert.ok(deletion.includes("api.completeOperation("));
  assert.ok(deletion.includes('activeAssignmentId=nextTab?nextTab.id:""'));
  assert.ok(assignments.includes("function assignmentOperationContext()"));
  assert.ok(client.includes("function completeOperation(message,context)"));
  assert.ok(html.includes('assets/overtime-assignments.js?v=24'));
});


test("long data mutations show progress and update the interface without reloading the page", () => {
  assert.ok(html.includes('id="ot-operation-overlay"'));
  assert.ok(css.includes("@keyframes ot-operation-spin"));
  assert.ok(css.includes("@keyframes ot-operation-progress"));
  assert.ok(client.includes("function beginOperation(title,detail,button)"));
  assert.ok(client.includes("function completeOperation(message,context)"));
  assert.ok(client.includes("function failOperation(error,fallback)"));
  assert.ok(client.includes("function finishOperation(message)"));
  assert.ok(client.includes("تم تحديث البيانات دون إعادة تحميل الصفحة."));
  assert.doesNotMatch(client, /window\\.location\\.reload\\(\\)/);
});

test("creating and deleting assignment data triggers progress feedback and restores active task context", () => {
  assert.ok(assignments.includes('api.beginOperation("إنشاء التكليف الرئيسي"'));
  assert.ok(assignments.includes('api.beginOperation("حذف التكليف الرئيسي"'));
  assert.ok(assignments.includes('api.beginOperation("إضافة إدارة إلى التكليف"'));
  assert.ok(assignments.includes('api.beginOperation("حفظ يوم العمل"'));
  assert.ok(assignments.includes("function restoreAssignmentReloadContext(s)"));
  assert.ok(assignments.includes("assignmentOperationContext()"));
});

test("employee and standalone overtime record create/delete operations use the same feedback", () => {
  assert.ok(client.includes('beginOperation(isNewEmployee?"إضافة موظف جديد":"حفظ تعديل بيانات الموظف"'));
  assert.ok(client.includes('beginOperation("حذف ملف الموظف"'));
  assert.ok(client.includes('beginOperation("حذف سجل العمل الإضافي"'));
});


test("long Excel import, restore and reset operations use the animated operation controller", () => {
  assert.ok(client.includes('beginOperation("استيراد قاعدة الموظفين"'));
  assert.ok(client.includes('beginOperation("استعادة نسخة Excel"'));
  assert.ok(client.includes('beginOperation("تصفير بيانات العمل"'));
  assert.ok(client.includes('completeOperation(result.created?'));
  assert.ok(client.includes('failOperation(error,"تعذّر تصفير بيانات العمل.")'));
});
