import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const html=await readFile(new URL("../overtime-v2.html",import.meta.url),"utf8");
const js=await readFile(new URL("../assets/overtime-v2.js",import.meta.url),"utf8");
const css=await readFile(new URL("../assets/overtime-v2.css",import.meta.url),"utf8");
test("v2 page retains the existing authenticated site bootstrap",()=>{assert.match(html,/assets\/config\.js/);assert.match(html,/assets\/core\.js/);assert.match(html,/TG\.init\(\)/);assert.match(html,/assets\/overtime-v2\.js/);});
test("v2 JavaScript parses without syntax errors",()=>{assert.doesNotThrow(()=>new Function(js));});
test("v2 workflow has employee, assignment, daily entry and review stages",()=>{for(const id of ["employee-form","assignment-form","daily-group","daily-tab","daily-employees","save-day","review-tabs","entries"])assert.ok(html.includes('id="'+id+'"'),"missing "+id);});
test("v2 uses existing authenticated APIs and does not create browser persistence",()=>{assert.match(js,/TG\.getIdToken\(\)/);assert.match(js,/\/api\/permissions/);assert.match(js,/\/api\/overtime\/workspaces\/summary/);assert.match(js,/entries\/batch/);assert.doesNotMatch(js,/localStorage|sessionStorage|indexedDB/i);});
test("v2 handles overnight shifts and provides backup/export",()=>{assert.match(js,/if\(diff<=0\)diff\+=1440/);assert.match(js,/overtime-workspace-backup-v1/);assert.match(js,/text\/csv/);});
test("v2 includes responsive Arabic RTL styling and visible operation progress",()=>{assert.match(html,/dir="rtl"/);assert.match(css,/@media/);assert.match(css,/animation:spin/);});

test("v2 page uses unique DOM ids for employee rows and assignment cards",()=>{const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,"duplicate DOM id detected");assert.match(html,/id="employee-rows"/);assert.match(html,/id="assignment-cards"/);});
test("v2 prevents invalid resubmission of returned assignments and checks reviewer permission",()=>{assert.match(js,/t\.workflowStatus==="draft"\?\(can\("overtime_record"\)\?/);assert.match(js,/أعيد للتعديل/);assert.match(js,/!can\("overtime_approve_hours"\)/);});
test("v2 protects both backup and report export with overtime_export permission",()=>{assert.equal((js.match(/!can\("overtime_export"\)/g)||[]).length,2);});
test("v2 shows returned assignments as needing correction instead of resubmitting the whole tab",()=>{assert.ok(js.includes('t.workflowStatus==="draft"?(can("overtime_record")?'));assert.ok(js.includes('t.workflowStatus==="needs_changes"?'));});

const enhancements=await readFile(new URL("../assets/overtime-v2-enhancements.js",import.meta.url),"utf8");
test("v2 enhancement module parses and is loaded after the core workflow",()=>{
  assert.doesNotThrow(()=>new Function(enhancements));
  assert.match(html,/overtime-v2-enhancements\.js/);
  assert.match(html,/xlsx@0\.18\.5/);
});
test("v2 employee management supports edit, deactivate, safe delete and Excel import",()=>{
  for(const token of ["data-employee-edit","data-employee-toggle","data-employee-delete","employee-import-file","employee-template","overtime_manage_workspaces"])assert.ok(enhancements.includes(token),"missing "+token);
  assert.match(enhancements,/لا يمكن حذف موظف مرتبط بسجلات أو مراجعات سابقة/);
});
test("v2 returned employee records can be corrected and resubmitted through the existing API",()=>{
  assert.match(enhancements,/rejected_hours/);
  assert.match(enhancements,/\/resubmit/);
  assert.match(enhancements,/assignmentDayChangeRequested/);
  assert.match(enhancements,/expectedRevision|revision/);
});
test("v2 backup restore validates workspace identity and downloads a safety backup first",()=>{
  assert.match(enhancements,/overtime-workspace-backup-v1/);
  assert.match(enhancements,/safety-before-restore/);
  assert.match(enhancements,/restore-from-excel/);
});
test("v2 includes A4 print support and protects printing with export permission",()=>{
  assert.match(enhancements,/size:A4 landscape/);
  assert.match(enhancements,/overtime_export/);
});

test("v2 exposes policy controls and payroll approval/rejection using existing permission gates",()=>{
  for(const token of ["overtime_manage_policy","overtime_approve_payroll","/payroll/","dailyHours","monthDivisor","dailyLimit","factors"])assert.ok(enhancements.includes(token),"missing "+token);
  assert.match(enhancements,/size:A4 landscape/);
});

test("v2 exports detailed and summarized Excel reports and supports final payroll approval",()=>{
  assert.match(enhancements,/exportExcelReport/);
  assert.match(enhancements,/تفاصيل الساعات/);
  assert.match(enhancements,/ملخص الموظفين/);
  assert.match(enhancements,/ملخص الإدارات/);
  assert.match(enhancements,/overtime_approve_payroll/);
});
test("v2 requires all returned days for one employee to be corrected before resubmission",()=>{
  assert.match(enhancements,/const records=\(workspace\.entries\|\|\[\]\)\.filter/);
  assert.match(enhancements,/تصحيح جميع الأيام/);
});

test("v2 supports permission-gated assignment edit, department addition and safe deletion",()=>{
  for(const token of ["data-group-edit","data-group-add-dept","data-group-delete","overtime_edit","overtime_delete","overtime_record"])assert.ok(enhancements.includes(token),"missing "+token);
  assert.match(enhancements,/لا يمكن حذف تكليف بدأ التسجيل أو المراجعة/);
});
test("v2 supports permission-gated editing and deletion of draft hour entries",()=>{
  assert.match(enhancements,/data-entry-edit/);
  assert.match(enhancements,/data-entry-delete/);
  assert.match(enhancements,/يمكن تعديل السجلات المسودة فقط/);
});

test("v2 supports daily-wage employees and employee-specific regular hours",()=>{
  assert.match(html,/id="emp-kind"/);
  assert.match(html,/id="emp-daily-wage"/);
  assert.match(js,/kind==="daily"\?dailyWage/);
  assert.match(js,/e\.dailyHours\|\|S\.w\.policy\.dailyHours/);
});
test("v2 daily entries support named special days and require a label",()=>{
  assert.match(html,/id="daily-special-day"/);
  assert.match(html,/id="daily-special-label"/);
  assert.match(js,/specialDay:\$\("daily-special-day"\)\.checked/);
  assert.match(js,/اسم اليوم المميز أو العطلة الرسمية/);
});

test("v2 Excel import maps daily workers, daily wages, phone and employee hours",()=>{
  for(const token of ["dailyWage","dailyHours","phone","employee type","daily wage"])assert.ok(enhancements.includes(token),"missing "+token);
});
