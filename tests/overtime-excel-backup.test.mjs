import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile(new URL("../overtime.html", import.meta.url), "utf8");
const client = await readFile(new URL("../assets/overtime.js", import.meta.url), "utf8");
const assignments = await readFile(new URL("../assets/overtime-assignments.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../worker/index.js", import.meta.url), "utf8");
const store = await readFile(new URL("../worker/overtime-store.js", import.meta.url), "utf8");

test("Excel backup and restore browser code parses", () => {
  assert.doesNotThrow(() => new vm.Script(client));
  assert.doesNotThrow(() => new vm.Script(assignments));
});

test("full backup workbook includes readable business sheets and an integrity-checked restore payload", () => {
  for (const sheet of [
    "دليل النسخة", "بيانات الشركة", "الموظفون", "التكليفات الرئيسية",
    "تبويبات الإدارات", "سجلات الساعات", "السجلات المحذوفة", "سجل العمليات", "RESTORE_DATA"
  ]) assert.ok(client.includes('"' + sheet + '"'), "missing sheet " + sheet);

  assert.ok(client.includes("TG_OVERTIME_EXCEL_BACKUP"));
  assert.ok(client.includes("schemaVersion"));
  assert.ok(client.includes("sha256Hex(payload)"));
  assert.ok(client.includes("workbook.Workbook.Sheets"));
  assert.ok(client.includes("compression:true"));
  assert.ok(client.includes("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
});

test("Excel restore verifies chunks and checksum before showing a confirmation dialog", () => {
  assert.ok(client.includes("function readExcelBackup(file)"));
  assert.ok(client.includes("if(await sha256Hex(payload)!==checksum)"));
  assert.ok(html.includes('id="ot-excel-restore-dialog"'));
  assert.ok(html.includes('id="ot-excel-restore-summary"'));
  assert.ok(html.includes('id="ot-excel-restore-confirm"'));
  assert.ok(client.includes("function showExcelRestoreDialog"));
  assert.ok(client.includes("function confirmExcelRestore"));
});


test("operational exports for records, assignments and payroll are XLSX rather than CSV", () => {
  assert.ok(client.includes("function exportXlsxSheet("));
  assert.ok(client.includes("exportXlsx:exportXlsxRows"));
  assert.ok(assignments.includes("api.exportXlsx"));
  assert.doesNotMatch(assignments, /api\\.exportCsv/);
  assert.match(html, /id="ot-export-records"[^>]*>تصدير Excel/);
  assert.match(html, /id="ot-export-report"[^>]*>تصدير Excel/);
});

test("restore downloads the current database state before replacing a matching workspace", () => {
  assert.ok(client.includes("var preRestore=await createExcelBackup(existing)"));
  assert.ok(client.includes("نسخة-قبل-الاستعادة-"));
  assert.ok(client.includes("expectedRevision:expectedRevision"));
  assert.ok(client.includes("restore-from-excel"));
  assert.ok(client.includes('restore.textContent="استعادة نسخة قاعدة البيانات"'));
});

test("operational overtime data no longer use browser IndexedDB or JSON import/export", () => {
  assert.doesNotMatch(client, /indexedDB|listLocalSpaces|migrateLocalSpaces|showLocalMigrationFallback/);
  assert.ok(client.includes("نسخة احتياطية Excel"));
  assert.ok(client.includes("استعادة Excel"));
  assert.ok(client.includes('file.accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"'));
  assert.ok(html.includes('assets/overtime.js?v=27'));
});

test("restore endpoint requires workspace-management permission and records the database restoration", () => {
  assert.ok(worker.includes("/restore-from-excel"));
  assert.ok(worker.includes('requireOvertimePermission(context, "overtime_manage_workspaces")'));
  assert.ok(worker.includes('command: "restore-from-excel"'));
  assert.ok(store.includes('if (command === "restore-from-excel")'));
  assert.ok(store.includes('action: "restored_from_excel"'));
  assert.ok(worker.includes("const deletedEntries ="));
  assert.ok(worker.includes("const systemEvents ="));
});

test("backup chunk splitting never separates a UTF-16 surrogate pair", () => {
  const marker = "function splitBackupPayload(";
  const start = client.indexOf(marker);
  assert.notEqual(start, -1);
  const end = client.indexOf("\n}", start) + 2;
  const splitSource = client.slice(start, end);
  const split = new Function(splitSource + "\nreturn splitBackupPayload;")();
  const payload = "a".repeat(27999) + "😀" + "b".repeat(10);
  const chunks = split(payload);
  assert.equal(chunks.join(""), payload);
  assert.ok(chunks.every(part => part.length <= 28000));
  assert.equal(chunks[0].charCodeAt(chunks[0].length - 1), "a".charCodeAt(0));
  assert.equal(chunks[1].charCodeAt(0), 0xD83D);
});


test("employee database import accepts ordinary employee workbooks and previews safe merge changes", () => {
  assert.ok(html.includes('data-settings-target="database"'));
  assert.ok(html.includes('data-settings-pane="database"'));
  assert.ok(html.includes('id="ot-employee-import-file"'));
  assert.ok(client.includes('$("ot-employee-import-file").addEventListener("change"'));
  assert.ok(client.includes("function previewEmployeeImport(file)"));
  assert.ok(client.includes("function confirmEmployeeImport()"));
  assert.ok(client.includes('window.XLSX.read(buffer,{type:"array",cellDates:true})'));
  assert.ok(client.includes("function findEmployeeImportHeader(rows)"));
  assert.ok(client.includes('"الرقم الوظيفي"'));
  assert.ok(client.includes('"اسم الموظف"'));
  assert.ok(client.includes("function buildEmployeeImportPlan(records,map,workspace)"));
  assert.ok(client.includes("matchIndex=employees.findIndex"));
  assert.ok(html.includes('id="ot-employee-template"'));
  assert.ok(html.includes("الخلايا الفارغة لا تستبدل بيانات محفوظة"));
});
