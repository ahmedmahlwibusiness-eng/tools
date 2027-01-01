import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const modelSource = await readFile(new URL('../assets/account-tree-model.js', import.meta.url), 'utf8');
const page = await readFile(new URL('../account-tree.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../assets/account-tree.css', import.meta.url), 'utf8');
const app = await readFile(new URL('../assets/account-tree.js', import.meta.url), 'utf8');
const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const admin = await readFile(new URL('../assets/admin.js', import.meta.url), 'utf8');

const sandbox = { window: {}, Date, Math };
vm.runInNewContext(modelSource, sandbox, { filename: 'account-tree-model.js' });
const Model = sandbox.window.AccountTreeModel;

test('account tree exports the same five columns shown in the Excel reference', () => {
  const accounts = [
    { id: 'root', code: '2', name: 'نشاط صناعي' },
    { id: 'finance', code: '22', name: 'الإدارة المالية', parentId: 'root', accountType: 'رئيسي' },
    { id: 'accounting', code: '221', name: 'قسم الحسابات', parentId: 'finance', accountType: 'رئيسي' },
    { id: 'ledger', code: '2211', name: 'الحسابات المالية', parentId: 'accounting', accountType: 'فرعي' }
  ];
  assert.deepEqual(Array.from(Model.exportRows(accounts), row => Array.from(row)), [
    ['2', 'نشاط صناعي', 1, 'رئيسي', '0'],
    ['22', 'الإدارة المالية', 2, 'رئيسي', '2'],
    ['221', 'قسم الحسابات', 3, 'رئيسي', '22'],
    ['2211', 'الحسابات المالية', 4, 'فرعي', '221']
  ]);
});

test('a main account can be nested under another main account and keep its configured type', () => {
  const accounts = [
    { id: 'root', code: '1', name: 'الأصول', accountType: 'رئيسي' },
    { id: 'group', code: '11', name: 'الأصول المتداولة', parentId: 'root', accountType: 'رئيسي' },
    { id: 'cash', code: '111', name: 'النقدية', parentId: 'group', accountType: 'فرعي' },
    { id: 'bank', code: '112', name: 'البنوك', parentId: 'group', accountType: 'رئيسي' },
    { id: 'bank-local', code: '1121', name: 'بنك محلي', parentId: 'bank', accountType: 'فرعي' }
  ];
  assert.equal(Model.validate(accounts).valid, true);
  const rows = Array.from(Model.exportRows(accounts), row => Array.from(row));
  assert.deepEqual(rows.map(row => row.slice(0, 4)), [
    ['1', 'الأصول', 1, 'رئيسي'],
    ['11', 'الأصول المتداولة', 2, 'رئيسي'],
    ['111', 'النقدية', 3, 'فرعي'],
    ['112', 'البنوك', 3, 'رئيسي'],
    ['1121', 'بنك محلي', 4, 'فرعي']
  ]);
});

test('account validation rejects duplicate codes, missing parents and circular links', () => {
  assert.equal(Model.validate([
    { id: 'a', code: '1', name: 'الأصول' },
    { id: 'b', code: '1', name: 'الأصول الأخرى' }
  ]).valid, false);
  assert.equal(Model.validate([
    { id: 'a', code: '1', name: 'الأصول', parentId: 'missing' }
  ]).valid, false);
  assert.equal(Model.validate([
    { id: 'a', code: '1', name: 'الأصول', parentId: 'b' },
    { id: 'b', code: '11', name: 'الأصول المتداولة', parentId: 'a' }
  ]).valid, false);
});

test('account level and child hierarchy are calculated from parent links', () => {
  const accounts = [
    { id: 'a', code: '2', name: 'النشاط الصناعي' },
    { id: 'b', code: '22', name: 'الإدارة المالية', parentId: 'a' },
    { id: 'c', code: '221', name: 'الحسابات', parentId: 'b' }
  ];
  const index = Model.indexById(accounts);
  assert.equal(Model.levelOf(index.get('c'), index), 3);
  assert.deepEqual(Array.from(Model.descendants(accounts, 'a'), a => a.id).sort(), ['b', 'c']);
});

test('account builder stays local and exposes Excel plus JSON backup and restore', () => {
  assert.match(page, /TG\.gate/);
  assert.match(page, /account_tree/);
  assert.match(page,/assets\/core\.js\?v=\d+/);
  assert.match(page, /يمكن وضع العنصر تحت أي مستوى من الشجرة/);
  assert.match(page, /الحساب الأعلى \/ الأب/);
  assert.match(app, /tg:account-tree:v1/);
  assert.match(app, /localStorage\.setItem/);
  assert.match(app, /exportWorkbook/);
  assert.match(app, /backupJson/);
  assert.match(app, /restoreJson/);
  assert.match(app, /importExcel/);
  assert.match(app, /account.accountType/);
  assert.match(app, /accountType === "رئيسي"/);
  assert.match(app, /function collabRequest/);
  assert.match(app, /\/api\/account-trees\/share/);
  assert.match(app, /tg:account-tree-collab:/);
});

test('account directory uses a compact Onyx-style one-screen desktop layout', () => {
  assert.match(css, /min-height: 650px/);
  assert.match(css, /overflow:hidden/);
  assert.match(css, /grid-template-columns:repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(css, /background-color:#fff8df/);
  assert.ok(page.includes('assets/account-tree.css?v=10'));
  assert.ok(page.includes('assets/account-tree.js?v=12'));
});

test('tree actions are moved to the workspace toolbar and leave the tree panel clear', () => {
  const treePanel = page.slice(page.indexOf('<aside class="at-tree-panel"'), page.indexOf('</aside>'));
  const workspace = page.slice(page.indexOf('<section class="at-workspace"'), page.indexOf('</section>', page.indexOf('<section class="at-workspace"')));
  assert.doesNotMatch(treePanel, /at-tree-actions|at-tree-subactions|at-add-root|at-expand-all/);
  assert.match(workspace, /at-tree-commandbar/);
  for (const id of ['at-add-root','at-add-child','at-add-sibling','at-expand-all','at-collapse-all','at-read-image']) {
    assert.match(workspace, new RegExp('id="' + id + '"'));
  }
  assert.match(css, /grid-template-columns:minmax\(310px, 330px\)/);
  assert.match(css, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /\.at-check-stack\s*\{[\s\S]*?flex-direction:row/);
});

test('the page exposes three independent tree builders with separate local data stores', () => {
  for (const mode of ['accounts','cost_centers','org_structure']) {
    assert.match(page, new RegExp('data-tree-mode="' + mode + '"'));
  }
  assert.match(app, /tg:cost-center-tree:v1/);
  assert.match(app, /tg:org-structure-tree:v1/);
  assert.match(app, /function switchTreeMode/);
  assert.match(app, /localStorage\.setItem\(currentStorageKey\(\)/);
  assert.match(app, /detailRowsForMode/);
});

test('Excel exports show every main field from the selected tree in the first worksheet', () => {
  for (const header of ['تصنيف الحساب','مجموعة الحسابات','نوع الحساب التحليلي','استخدام مراكز التكلفة',
    'نوع مركز التكلفة','أساس التوزيع','نوع الوحدة التنظيمية','الرقم الوظيفي','شاغل الوظيفة / المسؤول',
    'مدخل السجل','معدل السجل']) {
    assert.ok(app.includes(header), 'Missing Excel main field: ' + header);
  }
  assert.match(app, /function detailRowsForMode/);
  assert.match(app, /XLSX\.utils\.aoa_to_sheet\(\[primaryHeaders\]\.concat\(primaryRows\)\)/);
  assert.match(app, /XLSX\.utils\.book_append_sheet\(workbook, primary, cfg\.sheetName\)/);
  assert.match(app, /function excelSheetOptions/);
  assert.match(app, /RTL: true/);
  assert.match(app, /DisplayRightToLeft/);
  assert.match(app, /function exportExcelXml/);
});

test('a matching RTL Excel template can be downloaded for every active tree type', () => {
  assert.match(page, /id="at-download-template"/);
  assert.match(app, /function downloadExcelTemplate/);
  assert.match(app, /templateInstructions\(cfg\)/);
  assert.match(app, /XLSX\.utils\.aoa_to_sheet\(\[headers\]\)/);
  assert.match(app, /XLSX\.utils\.book_append_sheet\(workbook, template, cfg\.sheetName\)/);
  assert.match(app, /تعليمات استخدام النموذج/);
  assert.match(app, /تنزيل نموذج Excel/);
  assert.match(app, /addEventListener\("click", downloadExcelTemplate\)/);
  assert.match(app, /preferredSheet = currentMode\(\)\.sheetName/);
});

test('Excel import round-trips main account, cost-center and organization fields', () => {
  for (const field of ['nameEn','classification','analyticType','cashFlowType','nature','reportType',
    'lastReconciliation','generalAccount','useCostCenters','useProjects','contractType',
    'modeType','responsible','modeExtra','branch','notes','createdBy','updatedBy']) {
    assert.match(app, new RegExp(field));
  }
  assert.match(app, /function dateCell/);
  assert.match(app, /function boolCell/);
  assert.match(app, /missingParents/);
  assert.match(app, /normalizeHeader/);
  assert.match(app, /لم أجد الرمز الأعلى/);
});

test('organization tree visual layout positions every unit by hierarchy and connects parent branches', () => {
  const units = [
    { id: 'root', code: '1', name: 'الإدارة العامة', modeType: 'إدارة عامة' },
    { id: 'finance', code: '11', name: 'الإدارة المالية', parentId: 'root', modeType: 'إدارة' },
    { id: 'operations', code: '12', name: 'إدارة التشغيل', parentId: 'root', modeType: 'إدارة' },
    { id: 'accounts', code: '111', name: 'قسم الحسابات', parentId: 'finance', modeType: 'قسم' },
    { id: 'costs', code: '1111', name: 'التكاليف', parentId: 'accounts', modeType: 'وظيفة' },
    { id: 'hr', code: '2', name: 'الموارد البشرية', modeType: 'إدارة' }
  ];
  const layout = Model.organizationLayout(units);
  const byId = new Map(layout.nodes.map(node => [node.id, node]));
  assert.equal(layout.nodes.length, units.length);
  assert.equal(layout.edges.length, 4);
  assert.ok(byId.get('root').y < byId.get('finance').y);
  assert.ok(byId.get('finance').y < byId.get('accounts').y);
  assert.ok(byId.get('accounts').y < byId.get('costs').y);
  assert.ok(byId.get('finance').x < byId.get('operations').x);
  assert.ok(byId.get('hr').x > byId.get('root').x);
  assert.ok(layout.width > 0 && layout.height > 0);
  assert.equal(layout.nodes.find(node => node.id === 'accounts').modeType, 'قسم');
});

test('organization canvas is available only in the organizational tree mode and offers board navigation', () => {
  for (const id of ['at-tab-chart','at-org-chart-view','at-org-chart-svg','at-org-chart-fit',
    'at-org-chart-zoom-in','at-org-chart-zoom-out','at-org-chart-fullscreen',
    'at-org-chart-selection','at-org-chart-open-card']) {
    assert.match(page, new RegExp('id="' + id + '"'));
  }
  assert.match(app, /function renderOrgChart/);
  assert.match(app, /function orgChartFit/);
  assert.match(app, /function orgChartZoom/);
  assert.match(app, /function orgChartPointerMove/);
  assert.match(app, /Model\.organizationLayout\(accounts\)/);
  assert.match(app, /treeMode !== "org_structure"/);
  assert.match(css, /\.at-org-chart-canvas/);
  assert.match(css, /\.at-org-card/);
  assert.match(css, /:fullscreen/);
});

test('image reader uses local Arabic OCR and provides editable review before importing', () => {
  assert.match(page, /id="at-read-image"/);
  assert.ok(page.includes('accept="image/*"'));
  assert.match(page, /id="at-image-dialog"/);
  assert.match(app, /Tesseract\.createWorker\("ara\+eng"/);
  assert.match(app, /function extractImageRecords/);
  assert.match(app, /function applyImageImport/);
  assert.match(app, /data-image-parent/);
  assert.match(app, /data-image-type/);
  assert.match(app, /candidateRecord.code/);
  assert.match(app, /parent.value = suggestedParent/);
  assert.match(app, /parentCode: row.parentCode/);
  assert.match(app, /Tesseract.createWorker/);
});

test('unneeded KPI row and lower account status checkboxes are removed', () => {
  assert.doesNotMatch(page, /class="at-summary"/);
  assert.doesNotMatch(page, /at-locked|at-production-linked|at-stopped/);
  assert.match(page, /at-mode-switcher/);
});

test('shared tree page supports guest entry, view/edit roles, link management and cursor indicators', () => {
  for (const id of ['at-share-open','at-share-dialog','at-share-role','at-share-create','at-share-links',
    'at-share-end','at-guest-dialog','at-guest-name','at-guest-enter','at-collab-layer','at-collab-count']) {
    assert.match(page, new RegExp('id="' + id + '"'));
  }
  assert.match(page, /if \(sharedTreeToken\)/);
  assert.match(app, /function collabJoinShared/);
  assert.match(app, /function collabCreateShare/);
  assert.match(app, /function collabRevokeLink/);
  assert.match(app, /function collabEndSession/);
  assert.match(app, /function collabSendCursor/);
  assert.match(app, /function collabRenderCursors/);
  assert.match(app, /function collabIsReadOnly/);
  assert.match(app, /expectedVersion:collab.version/);
});

test('shared tree permissions are enforced by UI and conflicting edits cannot silently overwrite', () => {
  assert.match(app, /هذا الرابط للعرض فقط/);
  assert.match(app, /collab.conflicted = true/);
  assert.match(app, /function collabReloadLatest/);
  assert.match(css, /\.at-remote-cursor/);
  assert.match(css, /\.at-share-dialog/);
  assert.match(css, /\.at-guest-dialog/);
});

test('account tree is listed on the tools-center home page in its accounting group', () => {
  assert.ok(core.includes("id:'account_tree',t:'صانع شجرة دليل الحسابات',u:'account-tree.html'"));
  assert.ok(core.includes("id:'core_accounting',title:'الأساسيات اليومية — المحاسبة والعمليات'"));
  assert.ok(core.includes("'account_tree'"));
  assert.ok(core.includes("account_tree:'list-collapse'"));
});
test('account tree permission is enforced by Worker and denied by default', () => {
  assert.match(worker, /"account_tree"/);
  assert.match(worker, /account_tree: false/);
  assert.match(worker, /\["account_tree", "budget", "whiteboard"/);
});

test('admin can grant account tree to registered and internal users', () => {
  assert.match(admin, /account_tree:'صانع شجرة دليل الحسابات'/);
  assert.match(admin, /internalToolLabels\.account_tree='صانع شجرة دليل الحسابات'/);
  assert.match(admin, /account_tree:false/);
});
