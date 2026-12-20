import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { TransferMemoStore } from '../worker/index.js';
const workerSource = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const memoUiSource = await readFile(new URL('../assets/transfer-memos.js', import.meta.url), 'utf8');
const cssSource = await readFile(new URL('../assets/transfer-memos.css', import.meta.url), 'utf8');
const memoPrintClarityCssSource = await readFile(new URL('../assets/transfer-memos-print-clarity.css', import.meta.url), 'utf8');
const transferMemosPageSource = await readFile(new URL('../transfer-memos.html', import.meta.url), 'utf8');

class MemoryStorage {
  constructor(){this.values=new Map();this.tail=Promise.resolve()}
  async get(key){return this.values.has(key)?structuredClone(this.values.get(key)):undefined}
  async put(key,value){this.values.set(key,structuredClone(value))}
  async delete(key){return this.values.delete(key)}
  async list({prefix='',limit=1000}={}){return new Map([...this.values.entries()].filter(([k])=>k.startsWith(prefix)).slice(0,limit).map(([k,v])=>[k,structuredClone(v)]))}
  async transaction(callback){
    const previous=this.tail;let release;
    this.tail=new Promise(resolve=>{release=resolve});
    await previous;
    try{return await callback()}finally{release()}
  }
}
function makeStore(){
  const storage=new MemoryStorage();
  const store=new TransferMemoStore({storage},{});
  return {storage,store};
}
async function call(store,body){
  const response=await store.fetch(new Request('https://memo.test/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
  return {status:response.status,body:await response.json()};
}
const actor={key:'i:employee',username:'employee',displayName:'موظف الاختبار',isAdmin:false};
const memoData={kind:'multiple',date:'2026-12-14',toDepartment:'الإدارة العامة',subject:'طلب تحويل',rows:[
  {name:'مستفيد أول',phone:'770000001',amount:100,currency:'YER',statement:'دفعة أولى'},
  {name:'مستفيد ثان',phone:'770000002',amount:250,currency:'YER',statement:'دفعة ثانية',beneficiaryKey:'b'.repeat(64)}
]};
const signature='data:image/png;base64,aGVsbG8=';

test('memo letterhead and signature previews validate raster data URLs and use DOM nodes',()=>{
  assert.match(memoUiSource,/function safeRasterDataUrl\(value\)/);
  assert.match(memoUiSource,/data:image\\\\\/(?:png\|jpeg\|webp);base64/);
  assert.match(memoUiSource,/preview\.replaceChildren\(\)/);
  assert.doesNotMatch(memoUiSource,/preview\.innerHTML=.*src=/);
});

test('memo numbers are allocated atomically within the current calendar year',async()=>{
  const {store}=makeStore();
  const created=await Promise.all(Array.from({length:12},()=>call(store,{command:'create',data:memoData,actor})));
  assert.ok(created.every(x=>x.status===200));
  const year=new Date().getUTCFullYear();
  const numbers=created.map(x=>x.body.memo.number).sort();
  assert.deepEqual(numbers,Array.from({length:12},(_,i)=>year+'/'+String(i+1).padStart(4,'0')).sort());
  assert.ok(created.every(x=>x.body.memo.id.startsWith('memo-'+year+'-')));
  assert.equal(new Set(numbers).size,12);
});

test('memo annual sequence resets automatically when the calendar year changes',async()=>{
  const {store}=makeStore();
  const RealDate=globalThis.Date;
  let mockTime=RealDate.parse('2026-12-31T23:59:59.000Z');
  class MemoClock extends RealDate{
    constructor(...args){if(args.length)super(...args);else super(mockTime)}
    static now(){return mockTime}
  }
  globalThis.Date=MemoClock;
  try{
    const before=await call(store,{command:'create',data:memoData,actor});
    assert.equal(before.body.memo.number,'2026/0001');
    mockTime=RealDate.parse('2027-01-01T00:00:01.000Z');
    const after=await call(store,{command:'create',data:memoData,actor});
    assert.equal(after.body.memo.number,'2027/0001');
    assert.equal(after.body.memo.numberYear,2027);
  }finally{globalThis.Date=RealDate}
});

test('multiple transfer records preserve each beneficiary and save reusable beneficiary data',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  assert.equal(created.body.memo.kind,'multiple');
  assert.equal(created.body.memo.rows.length,2);
  const found=await call(store,{command:'beneficiaries',query:'770000002'});
  assert.equal(found.body.beneficiaries.length,1);
  assert.equal(found.body.beneficiaries[0].name,'مستفيد ثان');
});

test('approval stages can only be signed in the approved order and store signer details',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  const submitted=await call(store,{command:'submit',id,actor});
  assert.equal(submitted.body.memo.status,'pending_accounts');
  const wrong=await call(store,{command:'sign',id,stage:'finance',signatureData:signature,actor});
  assert.equal(wrong.status,409);
  const accounts=await call(store,{command:'sign',id,stage:'accounts',signatureData:signature,actor});
  assert.equal(accounts.body.memo.status,'pending_audit');
  assert.equal(accounts.body.memo.signatures.accounts.displayName,actor.displayName);
  const audit=await call(store,{command:'sign',id,stage:'audit',signatureData:signature,actor});
  assert.equal(audit.body.memo.status,'pending_finance');
  const finance=await call(store,{command:'sign',id,stage:'finance',signatureData:signature,actor});
  assert.equal(finance.body.memo.status,'pending_management');
  const management=await call(store,{command:'sign',id,stage:'management',signatureData:signature,actor});
  assert.equal(management.body.memo.status,'approved');
});

test('returned memo updates keep history and clear old approvals before resubmission',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  await call(store,{command:'submit',id,actor});
  await call(store,{command:'sign',id,stage:'accounts',signatureData:signature,actor});
  const returned=await call(store,{command:'return',id,stage:'audit',reason:'راجع بيانات المستفيد',actor:{...actor,canReturn:true}});
  assert.equal(returned.body.memo.status,'returned');
  const revised={...memoData,rows:[...memoData.rows,{name:'مستفيد ثالث',phone:'770000003',amount:30,currency:'YER'}]};
  const updated=await call(store,{command:'update',id,data:revised,actor});
  assert.equal(updated.body.memo.status,'draft');
  assert.equal(updated.body.memo.rows.length,3);
  assert.equal(updated.body.memo.signatures.accounts,null);
  assert.equal(updated.body.memo.versions.length,1);
  assert.ok(updated.body.memo.events.some(e=>e.action==='updated'));
});

test('submission refuses incomplete beneficiary rows and invalid signature images',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:{...memoData,rows:[{name:'',amount:0,currency:'YER'}]},actor});
  const invalidSubmit=await call(store,{command:'submit',id:created.body.memo.id,actor});
  assert.equal(invalidSubmit.status,400);
  const invalidSignature=await call(store,{command:'sign',id:created.body.memo.id,stage:'accounts',signatureData:'not-an-image',actor});
  assert.equal(invalidSignature.status,400);
});


test('each transfer requires a non-empty statement before electronic or paper approval',async()=>{
  const {store}=makeStore();
  const incompleteData={
    ...memoData,
    rows:memoData.rows.map(row=>({...row,statement:'   '}))
  };
  const created=await call(store,{command:'create',data:incompleteData,actor});
  assert.equal(created.status,200);
  const submit=await call(store,{command:'submit',id:created.body.memo.id,actor});
  assert.equal(submit.status,400);
  assert.match(submit.body.error,/بيان كل حوالة إلزامي/);

  const second=await call(store,{command:'create',data:incompleteData,actor});
  const paper=await call(store,{command:'paperApprove',id:second.body.memo.id,actor});
  assert.equal(paper.status,400);
  assert.match(paper.body.error,/بيان كل حوالة إلزامي/);
});

test('transfer statement fields are visibly required in the beneficiary editor',()=>{
  assert.ok(memoUiSource.includes('البيان *'));
  assert.ok(memoUiSource.includes('placeholder="سبب أو بيان الحوالة (إجباري)" aria-required="true"'));
  assert.ok(memoUiSource.includes("if(requireComplete&&!String(transfers[j].statement||'').trim())"));
  assert.ok(memoUiSource.includes("request('/api/transfer-memos/sequence-repair','POST',{})"));
});

test('memo UI uses the multi-element selector for every collection event binding',()=>{
  assert.ok(memoUiSource.includes("$('[data-sign-stage]',preview).forEach"));
  assert.ok(memoUiSource.includes("$('[data-memo-user-action=\"postApprovalEdit\"]'"));
  assert.ok(!/(^|[^$])\$\('\[data-sign-stage\]',preview\)\.forEach/.test(memoUiSource));
  assert.ok(!/(^|[^$])\$\('\[data-memo-user-action=/.test(memoUiSource));
});
test('transfer memo keeps single and multiple DOM selectors separate',()=>{
  assert.ok(memoUiSource.includes("function $(s,scope){return (scope||root).querySelector(s)}"));
  assert.ok(memoUiSource.includes("function $$(s,scope){return Array.prototype.slice.call((scope||root).querySelectorAll(s))}"));
  assert.ok(!memoUiSource.includes("function $(s,scope){return Array.prototype.slice.call((scope||root).querySelectorAll(s))}"));
});
test('transfer memo editor uses the official letterhead palette and compact three-step navigation',()=>{
  assert.ok(memoUiSource.includes("title:'معاينة ومراجعة مباشرة'"));
  assert.ok(memoUiSource.includes("<strong>معاينة ومراجعة مباشرة</strong>"));
  assert.ok(cssSource.includes('Official-letterhead UI palette: steel blue, deep navy and burgundy.'));
  assert.ok(cssSource.includes('--c1:#173e56'));
  assert.ok(cssSource.includes('--c2:#8f202a'));
  assert.ok(cssSource.includes('width:max-content!important'));
  assert.ok(cssSource.includes('flex:0 1 auto!important'));
  assert.ok(cssSource.includes('.memo-page .memo-editor-step.is-active'));
  assert.ok(cssSource.includes('background:#173e56!important'));
  assert.ok(cssSource.includes('.memo-page .memo-transfer-edit-table th'));
});

test('transfer memo renders a responsive A4 document with a blank default sheet and optional personal letterhead',async()=>{
  const [page,script,styles,core,admin]=await Promise.all([
    readFile(new URL('../transfer-memos.html',import.meta.url),'utf8'),
    readFile(new URL('../assets/transfer-memos.js',import.meta.url),'utf8'),
    readFile(new URL('../assets/transfer-memos.css',import.meta.url),'utf8'),
    readFile(new URL('../assets/core.js',import.meta.url),'utf8'),
    readFile(new URL('../assets/admin.js',import.meta.url),'utf8')
  ]);
  assert.ok(page.includes('transfer-memos.js?v=63'));
  assert.ok(page.includes('assets/transfer-memos.css?v=47'));

  assert.ok(styles.includes('Refined official metadata card'));
  assert.ok(styles.includes('.memo-paper .memo-doc-meta::before'));
  assert.ok(styles.includes('.memo-paper .memo-doc-meta>span:first-child strong'));
  assert.ok(styles.includes('.memo-print-root .memo-doc-meta>span:first-child strong'));
  assert.ok(styles.includes('min-width:26%;padding:1.08cqw'));
  assert.ok(styles.includes('justify-content:flex-start!important'));
  assert.ok(styles.includes('.memo-paper .memo-doc-date-gregorian>bdi'));
  assert.ok(script.includes('memoGregorianDateMarkup(m.date)'));
  assert.ok(script.includes('memo-doc-date-row-hijri'));
  assert.ok(script.includes('memo-doc-date-row-gregorian'));
  assert.ok(script.includes('memo-doc-date-label">التاريخ :</small>'));
  assert.ok(script.includes('memo-doc-date-gregorian-label">الموافق :</small>'));
  assert.ok(styles.includes('.memo-paper .memo-doc-date-row{'));
  assert.ok(styles.includes('.memo-print-root .memo-doc-date-row{'));
  assert.ok(styles.includes('width:max-content!important;min-width:0!important;max-width:46%'));
  assert.ok(styles.includes('background:transparent!important'));
  assert.ok(styles.includes('font-size:1.16cqw!important;line-height:1.45!important;'));
  assert.ok(styles.includes('.memo-print-root .memo-doc-date-gregorian{'));
  assert.ok(script.includes('function memoPageFields'));
  assert.ok(script.includes('memo-doc-identity-card'));
  assert.ok(script.includes('memo-doc-title-block'));
  assert.ok(script.includes('memo-doc-number-row'));
  const identityStart=script.indexOf('<div class="memo-doc-identity-card">');
  const identityEnd=script.indexOf('</div></div></header>',identityStart);
  const identityMarkup=script.slice(identityStart,identityEnd);
  assert.ok(identityMarkup.indexOf('memo-doc-number-row')<identityMarkup.indexOf('memo-doc-title-block'));
  assert.ok(identityMarkup.indexOf('memo-doc-title-block')<identityMarkup.indexOf('memo-doc-date'));
  assert.ok(styles.includes('grid-template-areas:"number title dates"'));
  assert.ok(styles.includes('.memo-paper .memo-doc-number-row{'));
  assert.ok(styles.includes('.memo-paper .memo-doc-title-block{'));
  assert.ok(styles.includes('.memo-paper .memo-doc-date{'));
  assert.ok(styles.includes('grid-template-areas:"dates title number"!important'));
  assert.ok(styles.includes('grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)!important'));
  assert.ok(styles.includes('.memo-paper .memo-doc-number-row{'));
  assert.ok(styles.includes('.memo-print-root .memo-doc-number-row{'));
  assert.ok(styles.includes('.memo-print-root .memo-doc-date{'));
  assert.ok(styles.includes('.memo-paper .memo-paper-inner .memo-doc-head .memo-doc-identity-card{'));
  assert.ok(styles.includes('position:absolute!important;left:50%!important;top:50%!important;'));
  assert.ok(styles.includes('.memo-print-root .memo-paper .memo-paper-inner .memo-doc-head .memo-doc-identity-card>.memo-doc-number-row'));
  assert.ok(styles.includes('.memo-print-root .memo-paper .memo-paper-inner>.memo-doc-greeting'));
  assert.ok(styles.includes('margin-bottom:-2.5mm!important;line-height:1.45!important'));
  assert.ok(styles.includes('.memo-paper .memo-doc-identity-card{'));
  assert.ok(styles.includes('.memo-paper .memo-doc-number-row strong{'));
  assert.ok(styles.includes('.memo-paper .memo-doc-meta>.memo-doc-number-row{'));
  assert.ok(script.includes('memo-doc-transfer-group'));
  assert.ok(script.includes('</section>')); 
  assert.ok(script.includes('aria-label="صفحة '));
  assert.ok(styles.includes('.memo-paper .memo-doc-transfer-group{'));
  assert.ok(styles.includes('.memo-paper .memo-doc-head{'));
  assert.ok(styles.includes('grid-template-columns:minmax(0,.72fr) minmax(0,2.28fr)!important'));
  assert.ok(styles.includes('.memo-paper .memo-doc-page-number{'));
  assert.ok(styles.includes('background:#fff!important'));
  assert.ok(styles.includes('.memo-paper .memo-doc-approval-heading{display:none!important}'));
  assert.ok(script.includes('function letterheadForMemo'));
  assert.ok(script.includes("state.settings&&state.settings.letterheadData||''"));
  assert.ok(script.includes("head?'has-letterhead':'no-letterhead'"));
  assert.ok(!script.includes('assets/transfer-memo-letterhead.svg'));
  assert.ok(script.includes('memo-letterhead-image'));
  assert.ok(script.includes('صفحة A4 بيضاء'));
  assert.ok(script.includes('memo-doc-table'));
  assert.ok(script.includes('memo-approval-grid'));
  assert.ok(script.includes("$('[data-beneficiary-index][data-beneficiary-field]',screen).forEach"));
  assert.ok(script.includes('function memoEditorReviewMarkup'));
  assert.ok(script.includes('function navigateMemoEditorStep'));
  assert.ok(script.includes('data-memo-step-panel="1"'));
  assert.ok(script.includes('data-memo-step-panel="2"'));
  assert.ok(script.includes('data-memo-step-panel="3"'));
  assert.ok(script.includes('data-memo-step-target="2"'));
  assert.ok(script.includes("$('[data-memo-step]',screen).forEach"));
  assert.ok(script.includes("$('[data-memo-step-target]',screen).forEach"));
  assert.ok(!script.split('\\n').some(line=>line.trim().startsWith("$('[data-memo-step]'")));
  assert.ok(!script.split('\\n').some(line=>line.trim().startsWith("$('[data-memo-step-target]'")));
  assert.ok(styles.includes('.memo-workspace-grid[data-editor-step="1"]>.memo-editor-panel'));
  assert.ok(styles.includes('grid-column:1/-1!important'));
  assert.ok(script.includes('data-toggle-beneficiary'));
  assert.ok(script.includes('beneficiaries.unshift(blankBeneficiary())'));
  assert.ok(script.includes('firstName.focus()'));
  assert.ok(styles.includes('.memo-editor-stepper'));
  assert.ok(styles.includes('.memo-step-panel[hidden]'));
  assert.ok(styles.includes('.memo-review-panel'));
  assert.ok(styles.includes('.memo-beneficiary-card-body[hidden]'));
  assert.ok(styles.includes('.memo-workspace-grid:not([data-editor-step="3"]):not(.preview-mode) .memo-preview-panel'));
  assert.ok(script.includes('function memoBeneficiaryCardMarkup'));
  assert.ok(script.includes('function memoFlattenRows'));
  assert.ok(script.includes('memo-transfer-amount-words'));
  assert.ok(styles.includes('.memo-beneficiary-card'));
  assert.ok(styles.includes('.memo-doc-transfer-table th:nth-child(6)'));
  assert.ok(script.includes('function memoTotalsByCurrency'));
  assert.ok(script.includes('function memoMultiInput(index,fieldName,value,opts)'));
  assert.ok(script.includes('function memoMultiSelect(index,value)'));
  assert.ok(script.includes('function memoApprovalMarkup'));
  assert.ok(script.includes("id:'accounts',title:'الحسابات المالية'"));
  assert.ok(script.includes("id:'audit',title:'المراجعة والتدقيق'"));
  assert.ok(script.includes("id:'finance',title:'الإدارة المالية'"));
  assert.ok(script.includes("id:'management',title:'الإدارة'"));
  assert.ok(styles.includes('aspect-ratio:210/297'));
  assert.ok(styles.includes('@page{size:A4 portrait;margin:0}'));
  assert.ok(styles.includes('.memo-paper{'));
  assert.ok(styles.includes('.memo-letterhead-image{'));
  assert.ok(styles.includes('.memo-paper.no-letterhead .memo-paper-inner'));
  assert.ok(styles.includes('.memo-letterhead-blank'));
  assert.ok(styles.includes('width:210mm!important;height:297mm!important'));
  assert.ok(styles.includes('grid-template-columns:repeat(4,minmax(0,1fr))'));
  assert.ok(script.includes('/api/transfer-memos/beneficiaries'));
  assert.ok(script.includes('data-sign-stage'));
  assert.ok(script.includes('تحويل متعدد'));
  assert.ok(core.includes("id:'transfer_memos'"));
  assert.ok(admin.includes("memo_sign_management:'توقيع: الإدارة (الاعتماد النهائي)'"));
  const memberLabels = admin.match(/var labels=\{([\s\S]*?)\n\};/)?.[1] || '';
  assert.ok(memberLabels.includes("transfer_memos:'مذكرات التحويل'"));
  assert.ok(!memberLabels.includes('memo_sign_accounts:'));
  assert.ok(admin.includes("var internalToolLabels={transfer_memos:'مذكرات التحويل',overtime:'نظام الأجر الإضافي',employee_academy:'أكاديمية تطوير الموظفين'}"));
  assert.ok(admin.includes('Object.keys(labels).concat(Object.keys(internalToolLabels),memoSignIds)'));
});
test('new memo button reaches the sole PDF-aligned editor and current form reader', () => {
  const declarations = name => (memoUiSource.match(new RegExp('^\\s*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'gm')) || []).length;
  assert.equal(declarations('renderEditor'), 1, 'only the PDF-aligned renderer may exist');
  assert.equal(declarations('readFormData'), 1, 'only the PDF-positioned form reader may exist');
  assert.ok(memoUiSource.includes("memoListen($('#memo-new-btn'),'click',function(){openNew()})"));
  assert.ok(memoUiSource.includes('function openNew()'));
  assert.ok(memoUiSource.includes('state.memo=blankMemo();'));
  assert.ok(memoUiSource.includes('function memoPageFields'));
  assert.ok(!memoUiSource.includes('renderSignatureBoxes('), 'removed stale renderer must not call the missing legacy signature helper');
});

test('transfer memo editor contains one streamlined toolbar and a dedicated edit/preview workspace', async () => {
  const styles = await readFile(new URL('../assets/transfer-memos.css', import.meta.url), 'utf8');
  const declarations = name => (memoUiSource.match(new RegExp('^\\s*(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'gm')) || []).length;
  assert.equal(declarations('renderEditor'),1);
  assert.equal(declarations('readFormData'),1);
  assert.ok(!memoUiSource.includes('function memoControl('));
  assert.ok(!memoUiSource.includes('memo-new-sequence'));
  assert.ok(!memoUiSource.includes('memo-hide-meta'));
  assert.ok(memoUiSource.includes('memo-toolbar-context'));
  assert.ok(memoUiSource.includes('memo-toolbar-actions'));
  assert.ok(memoUiSource.includes("var copy=$('#memo-copy');if(copy)copy.addEventListener('click',openCopyPicker)"));
  assert.ok(memoUiSource.includes("app.classList.add('is-editing')"));
  assert.ok(memoUiSource.includes("app.classList.remove('is-editing')"));
  assert.ok(memoUiSource.includes('memo-workspace-grid'));
  assert.ok(memoUiSource.includes('memo-preview-pages'));
  assert.ok(styles.includes('.memo-app.is-editing>.memo-app-head{display:none}'));
  assert.ok(styles.includes('.memo-workspace-grid.preview-mode .memo-editor-panel{display:none}'));
  assert.ok(styles.includes('.memo-toolbar-context,.memo-toolbar-actions{width:100%}'));
});
test('autosave preserves empty top beneficiary placeholders without shifting existing beneficiary identities',()=>{
  assert.ok(memoUiSource.includes('var uiBeneficiaries=data.beneficiaries.slice()'));
  assert.ok(memoUiSource.includes('state.memo=Object.assign({},result.memo,{beneficiaries:visiblePeople,rows:memoFlattenRows(visiblePeople)})'));
  assert.ok(memoUiSource.includes('var hasData=String(person.name||\'\').trim()||String(person.phone||\'\').trim()||(person.transfers||[]).some(memoHasTransferEntry)'));
});

test('memo form actions preserve the latest auto-saved memo identity', () => {
  const start = memoUiSource.indexOf('function mergeMemoFormData(');
  const end = memoUiSource.indexOf('\nfunction syncMemoActionButtons', start);
  assert.ok(start >= 0 && end > start, 'the current-state merge helper is present');
  const context = {
    state: { memo: { id: 'memo-2026-0007', number: '2026/0007', status: 'draft', serverValue: true } },
    blankMemo: () => ({ id: '', number: '', status: 'draft' })
  };
  runInNewContext(memoUiSource.slice(start, end) + '\nglobalThis.mergeMemoFormData = mergeMemoFormData;', context);
  const merged = context.mergeMemoFormData({ kind: 'multiple', rows: [] }, { id: '', number: '' });
  assert.equal(merged.id, 'memo-2026-0007');
  assert.equal(merged.number, '2026/0007');
  assert.equal(merged.serverValue, true);
  assert.equal((memoUiSource.match(/mergeMemoFormData\(data,m\)/g) || []).length, 4);
  assert.ok(memoUiSource.includes('mergeMemoFormData(data,state.memo||m)'),
    'the add-to-top action merges the new beneficiary against the latest saved memo');
});

test('unsaved memo exposes safe cancel and clear actions while permanent deletion waits for save', () => {
  assert.ok(memoUiSource.includes('id="memo-clear-draft"'));
  assert.ok(memoUiSource.includes("(hasSavedMemo?'إلغاء المذكرة':'إلغاء الإنشاء')"));
  assert.ok(memoUiSource.includes('var canDelete=hasSavedMemo'));
  assert.ok(memoUiSource.includes('var canClearDraft=!hasSavedMemo'));
  assert.ok(memoUiSource.includes('async function clearMemoDraft()'));
  assert.ok(memoUiSource.includes("if(!targetId){"));
  assert.ok(memoUiSource.includes('syncMemoActionButtons();'));
});

test('employees with a signing-stage permission can access the memo workspace without a duplicate tool grant', () => {
  assert.ok(workerSource.includes('permissions.signAccounts === true ||'));
  assert.ok(workerSource.includes('permissions.signManagement === true;'));
  assert.ok(workerSource.includes('async function canCreateTransferMemos(identity, env)'));
  assert.ok(workerSource.includes('actionPermissions.create !== true'));
  assert.ok(workerSource.includes('actionPermissions.manageRecipients !== true'));
  assert.ok(memoUiSource.includes("id=\"memo-new-btn\" '+(state.permissions&&state.permissions.canCreate&&memoActionAllowed('create')?'':'hidden')"));
  assert.ok(workerSource.includes('return own.transfer_memos === true;'));
  assert.ok(workerSource.includes('permissions.signAccounts === true ||'));
  assert.ok(workerSource.includes('permissions.signAudit === true'));
  assert.ok(workerSource.includes('TRANSFER_MEMO_STAGE_CONFIG'));
  assert.ok(workerSource.includes('await notifyTransferMemoStage(env, result.memo, "accounts", actor)'));
});

test('transfer memo requires a valid mobile number before submission',async()=>{
  const {store}=makeStore();
  const missing=await call(store,{command:'create',data:{...memoData,rows:[{name:'بدون جوال',phone:'',amount:100,currency:'YER'}]},actor});
  const missingSubmit=await call(store,{command:'submit',id:missing.body.memo.id,actor});
  assert.equal(missingSubmit.status,400);
  assert.match(missingSubmit.body.error,/رقم جوال صحيح/);
  const invalid=await call(store,{command:'create',data:{...memoData,rows:[{name:'جوال قصير',phone:'12345',amount:100,currency:'YER'}]},actor});
  const invalidSubmit=await call(store,{command:'submit',id:invalid.body.memo.id,actor});
  assert.equal(invalidSubmit.status,400);
});
test('memo amount input groups thousands, keeps two decimals, and writes amounts using the selected currency',()=>{
  const start=memoUiSource.indexOf('function underThousandWords');
  const end=memoUiSource.indexOf('function memoTotalsByCurrency',start);
  assert.ok(start>=0&&end>start,'amount conversion helpers are present');
  const context={};
  runInNewContext(memoUiSource.slice(start,end)+String.fromCharCode(10)+'globalThis.amountHelpers={normalizeAmountValue,formatMemoInputAmount,formatMemoAmount,amountInArabicWords};',context);
  const helpers=context.amountHelpers;
  assert.equal(helpers.normalizeAmountValue('١٢٣٬٤٥٦٫٧٥'),'123456.75');
  assert.equal(helpers.formatMemoInputAmount('123456.7'),'123,456.70');
  assert.equal(helpers.formatMemoAmount('123456.7'),'123,456.70');
  assert.match(helpers.amountInArabicWords('125.50','USD'),/دولار/);
  assert.match(helpers.amountInArabicWords('1000000','YER'),/مليون ريال يمني/);
  assert.doesNotMatch(helpers.amountInArabicWords('1000000','YER'),/ريالاً يمنياً/);
  assert.match(helpers.amountInArabicWords('125.50','USD'),/سنت/);
  assert.match(helpers.amountInArabicWords('10.25','SAR'),/هللة/);
  assert.match(helpers.amountInArabicWords('10.25','YER'),/فلس/);
  assert.ok(memoUiSource.includes('data-amount-input="true"'));
  assert.ok(memoUiSource.includes('memo-transfer-amount-words'),'amount in words remains available in the editing form');
  assert.ok(memoUiSource.includes('function amountInArabicWords'),'amount in words continues to be calculated and saved');
});

test('admin can renumber a memo in any status while preserving its ID and old number history',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id,oldNumber=created.body.memo.number;
  const denied=await call(store,{command:'renumber',id,actor});
  assert.equal(denied.status,403);
  await call(store,{command:'submit',id,actor});
  const admin={key:'i:system-admin',username:'admin',displayName:'مدير النظام',isAdmin:true};
  const renumbered=await call(store,{command:'renumber',id,actor:admin});
  assert.equal(renumbered.status,200);
  assert.equal(renumbered.body.memo.id,id);
  assert.notEqual(renumbered.body.memo.number,oldNumber);
  assert.match(renumbered.body.memo.number,/^\d{4}\/\d{4}$/);
  assert.equal(renumbered.body.memo.status,'pending_accounts');
  assert.equal(renumbered.body.memo.numberHistory.at(-1).previousNumber,oldNumber);
  assert.equal(renumbered.body.memo.numberHistory.at(-1).newNumber,renumbered.body.memo.number);
  assert.ok(renumbered.body.memo.events.some(event=>event.action==='renumbered'));
  const next=await call(store,{command:'create',data:memoData,actor});
  assert.equal(Number(next.body.memo.number.split('/')[1]),Number(renumbered.body.memo.number.split('/')[1])+1);
});

test('memo cancellation requires a reason, is restricted to its creator or admin, and is final',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  const missing=await call(store,{command:'cancel',id,actor,reason:'   '});
  assert.equal(missing.status,400);
  assert.match(missing.body.error,/سبب إلغاء المذكرة إلزامي/);
  const outsider=await call(store,{command:'cancel',id,actor:{key:'i:outsider',username:'outsider',displayName:'مستخدم آخر',isAdmin:false},reason:'طلب الإلغاء'});
  assert.equal(outsider.status,403);
  const submitted=await call(store,{command:'submit',id,actor});
  assert.equal(submitted.status,200);
  const cancelled=await call(store,{command:'cancel',id,actor,reason:'طلب المنشئ إيقاف التحويل'});
  assert.equal(cancelled.status,200);
  assert.equal(cancelled.body.memo.status,'cancelled');
  assert.equal(cancelled.body.memo.cancelReason,'طلب المنشئ إيقاف التحويل');
  assert.equal(cancelled.body.memo.cancelledBy.key,actor.key);
  assert.equal(cancelled.body.memo.cancelledFromStatus,'pending_accounts');
  assert.ok(cancelled.body.memo.cancelledAt);
  assert.ok(cancelled.body.memo.events.some(event=>event.action==='cancelled'&&event.details==='طلب المنشئ إيقاف التحويل'));
  const repeated=await call(store,{command:'cancel',id,actor,reason:'إلغاء مرة أخرى'});
  assert.equal(repeated.status,409);
  const update=await call(store,{command:'update',id,data:memoData,actor});
  assert.equal(update.status,409);
  const resubmit=await call(store,{command:'submit',id,actor});
  assert.equal(resubmit.status,409);
  const sign=await call(store,{command:'sign',id,stage:'accounts',signatureData:signature,actor});
  assert.equal(sign.status,409);
});

test('permanent memo deletion is admin-only, requires exact number confirmation, and removes the record',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id,number=created.body.memo.number;
  const adminActor={key:'i:owner',username:'owner',displayName:'مدير النظام',isAdmin:true};
  const denied=await call(store,{command:'delete',id,confirmationNumber:number,adminAuthorized:false,actor});
  assert.equal(denied.status,403);
  const wrong=await call(store,{command:'delete',id,confirmationNumber:'999999',adminAuthorized:true,actor:adminActor});
  assert.equal(wrong.status,409);
  const deleted=await call(store,{command:'delete',id,confirmationNumber:number,adminAuthorized:true,actor:adminActor});
  assert.equal(deleted.status,200);
  assert.equal(deleted.body.deleted.id,id);
  assert.equal(deleted.body.deleted.number,number);
  const get=await call(store,{command:'get',id});
  assert.equal(get.status,404);
  const again=await call(store,{command:'delete',id,confirmationNumber:number,adminAuthorized:true,actor:adminActor});
  assert.equal(again.status,404);
});


test('stale annual counters are ignored when all previous memo records have been deleted',async()=>{
  const {store,storage}=makeStore();
  const year=new Date().toISOString().slice(0,4);
  await storage.put('memo:counter:year:'+year,5);
  await storage.put('memo:counter:global',5);
  const created=await call(store,{command:'create',data:memoData,actor});
  assert.equal(created.status,200);
  assert.equal(created.body.memo.number,year+'/0001');
  assert.equal(await storage.get('memo:counter:year:'+year),1);
});

test('admin sequence repair compacts surviving annual memos and preserves their number history and status',async()=>{
  const {store,storage}=makeStore();
  const year=new Date().toISOString().slice(0,4);
  const id='memo-'+year+'-5';
  const record={
    id,number:year+'/0005',numberYear:Number(year),numberSequence:5,
    date:year+'-12-16',createdAt:year+'-12-16T08:00:00.000Z',
    updatedAt:year+'-12-16T08:00:00.000Z',status:'paper_approval',
    subject:'مذكرة اختبار',createdBy:actor,updatedBy:actor,
    numberHistory:[],events:[],rows:[]
  };
  await storage.put('memo:record:'+id,record);
  await storage.put('memo:counter:year:'+year,5);
  await storage.put('memo:counter:global',5);
  const adminActor={key:'i:sequence-owner',username:'sequence-owner',displayName:'مدير النظام',isAdmin:true};
  const repaired=await call(store,{command:'repairSequence',actor:adminActor});
  assert.equal(repaired.status,200);
  assert.equal(repaired.body.year,Number(year));
  assert.equal(repaired.body.total,1);
  assert.equal(repaired.body.changed,1);
  assert.equal(repaired.body.nextNumber,year+'/0002');
  const updated=(await call(store,{command:'get',id})).body.memo;
  assert.equal(updated.number,year+'/0001');
  assert.equal(updated.numberSequence,1);
  assert.equal(updated.status,'paper_approval');
  assert.equal(updated.numberHistory.length,1);
  assert.equal(updated.numberHistory[0].previousNumber,year+'/0005');
  assert.equal(updated.numberHistory[0].newNumber,year+'/0001');
  assert.ok(updated.events.some(event=>event.action==='sequence_repaired'));
  assert.equal(await storage.get('memo:counter:year:'+year),1);
  const next=await call(store,{command:'create',data:memoData,actor});
  assert.equal(next.body.memo.number,year+'/0002');
});

test('sequence repair is restricted to the system administrator',async()=>{
  const {store}=makeStore();
  const denied=await call(store,{command:'repairSequence',actor});
  assert.equal(denied.status,403);
});

test('deletion ignores a stale counter and rebuilds the annual counter from surviving records',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const year=created.body.memo.numberYear;
  await store.ctx.storage.put('memo:counter:year:'+year,5);
  const adminActor={key:'i:sequence-owner',username:'sequence-owner',displayName:'مدير النظام',isAdmin:true};
  const deleted=await call(store,{
    command:'delete',id:created.body.memo.id,confirmationNumber:created.body.memo.number,
    adminAuthorized:true,actor:adminActor
  });
  assert.equal(deleted.status,200);
  assert.equal(await store.ctx.storage.get('memo:counter:year:'+year),0);
  const next=await call(store,{command:'create',data:memoData,actor});
  assert.equal(next.body.memo.number,year+'/0001');
});
test('permanent deletion refuses a memo with a later annual sequence',async()=>{
  const {store}=makeStore();
  const first=await call(store,{command:'create',data:memoData,actor});
  const second=await call(store,{command:'create',data:memoData,actor});
  const adminActor={key:'i:sequence-owner',username:'sequence-owner',displayName:'مدير النظام',isAdmin:true};
  const blocked=await call(store,{command:'delete',id:first.body.memo.id,confirmationNumber:first.body.memo.number,adminAuthorized:true,actor:adminActor});
  assert.equal(blocked.status,409);
  assert.match(blocked.body.error,/تسلسل لاحق/);
  const stillThere=await call(store,{command:'get',id:first.body.memo.id});
  assert.equal(stillThere.status,200);
  assert.equal((await call(store,{command:'get',id:second.body.memo.id})).status,200);
});

test('deleting the latest memo releases its annual sequence for the next memo',async()=>{
  const {store}=makeStore();
  const first=await call(store,{command:'create',data:memoData,actor});
  const latest=await call(store,{command:'create',data:memoData,actor});
  const year=latest.body.memo.numberYear;
  const adminActor={key:'i:sequence-owner',username:'sequence-owner',displayName:'مدير النظام',isAdmin:true};
  const deleted=await call(store,{command:'delete',id:latest.body.memo.id,confirmationNumber:latest.body.memo.number,adminAuthorized:true,actor:adminActor});
  assert.equal(deleted.status,200);
  assert.equal(deleted.body.deleted.sequenceReleased,true);
  assert.equal(deleted.body.deleted.numberSequence,2);
  assert.equal(await store.ctx.storage.get('memo:counter:year:'+year),1);
  const next=await call(store,{command:'create',data:memoData,actor});
  assert.equal(next.status,200);
  assert.equal(next.body.memo.number,latest.body.memo.number);
  assert.equal(next.body.memo.id,latest.body.memo.id);
  const list=await call(store,{command:'list'});
  assert.equal(list.body.memos.length,2);
  assert.ok(list.body.memos.some(memo=>memo.id===first.body.memo.id));
});

test('memo cancellation and permanent deletion are gated by individually assigned action permissions',()=>{
  assert.ok(memoUiSource.includes("var canCancelMemo=hasSavedMemo&&m.status!=='cancelled'&&permissions.canCancel===true&&memoActionAllowed('cancel',permissions)"));
  assert.ok(memoUiSource.includes('id="memo-cancel"'));
  assert.ok(memoUiSource.includes('id="memo-delete-final"'));
  assert.ok(memoUiSource.includes('data-delete-memo'));
  assert.ok(memoUiSource.includes('async function deleteMemoPermanently'));
  assert.ok(workerSource.includes('if (!admin && actionPermissions.delete !== true)'));
  assert.ok(workerSource.includes('canDelete: admin || actionPermissions.delete === true'));
  assert.ok(workerSource.includes('adminAuthorized: true'));
  assert.ok(workerSource.includes('confirmationNumber: body.confirmationNumber'));
  assert.ok(workerSource.includes('transfer_memo_permanently_deleted'));
});

test('annual memo numbering and admin renumber controls are available in list and detail views',()=>{
  assert.ok(workerSource.includes('memo:counter:year:'));
  assert.ok(workerSource.includes('numberYear: year, numberSequence: sequence'));
  assert.ok(workerSource.includes('if (command === "renumber")'));
  assert.ok(workerSource.includes('canRenumber: admin'));
  assert.ok(workerSource.includes('if (action === "renumber" && request.method === "POST")'));
  assert.ok(memoUiSource.includes('id="memo-renumber"'));
  assert.ok(memoUiSource.includes('data-renumber-memo'));
  assert.ok(memoUiSource.includes('async function renumberMemo'));
  assert.ok(memoUiSource.includes('لن تتغير حالة المذكرة أو اعتماداتها'));
});

test('approval records persist and clamp the signer-specific signature position and scale',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  await call(store,{command:'submit',id,actor});
  const signed=await call(store,{command:'sign',id,stage:'accounts',signatureData:signature,signatureLayout:{x:99,y:-90,scale:3},actor});
  assert.equal(signed.status,200);
  assert.deepEqual(signed.body.memo.signatures.accounts.layout,{x:35,y:-35,scale:1.6});
});

test('cancelled memo status, reason and creator/admin-only cancellation are exposed by the API and UI',()=>{
  assert.ok(workerSource.includes('(submit|paper-approve|revoke-approval|sign|return|cancel|delete|renumber)'));
  assert.ok(workerSource.includes('canCancel: record.status !== "cancelled"'));
  assert.ok(workerSource.includes('TRANSFER_MEMO_PENDING_STATUS[item.id] === record.cancelledFromStatus'));
  assert.ok(memoUiSource.includes('توقفت المرحلة بسبب إلغاء المذكرة'));
  assert.ok(memoUiSource.includes('توقفت دورة الاعتماد بسبب الإلغاء'));
  assert.ok(workerSource.includes('transfer_memo_cancelled'));
  assert.ok(memoUiSource.includes("cancelled:'ملغية'"));
  assert.ok(memoUiSource.includes('async function cancelMemo(id)'));
  assert.ok(memoUiSource.includes('سبب إلغاء المذكرة (إجباري)'));
  assert.ok(memoUiSource.includes('memo-doc-cancelled-banner'));
  assert.ok(memoUiSource.includes("m.status==='cancelled'"));
  assert.ok(cssSource.includes('Cancelled transfer memo state'));
});

test('approval controls are independent of the A4 page and signature image can be moved, scaled and background-cleaned',()=>{
  assert.ok(memoUiSource.includes('function reprocessSavedSignature'));
  assert.ok(memoUiSource.includes('dataUrlToBlob'));
  assert.ok(memoUiSource.includes('complete image perimeter'));
  assert.ok(memoUiSource.includes('var cutoff=85-sensitivity'));
  assert.ok(memoUiSource.includes("img.style.height='80%'"));
  assert.ok(memoUiSource.includes('screen.innerHTML=tools+memoSummaryMarkup(m)+memoApprovalControlMarkup(m,permissions)+\'<div class="memo-workspace-grid'));
  assert.ok(cssSource.includes('Signature rendering correction'));

  assert.ok(memoUiSource.includes('function memoApprovalControlMarkup'));
  assert.ok(memoUiSource.includes('memo-approval-management-grid'));
  assert.ok(memoUiSource.includes("var kindButtons=$$('[data-kind]',screen)"));
  assert.ok(memoUiSource.includes("$$('[data-copy-index]',box)"));
  assert.ok(memoUiSource.includes('function beginSignatureDrag'));
  assert.ok(memoUiSource.includes('function moveSignatureDrag'));
  assert.ok(memoUiSource.includes('function handleSignatureLayoutChange'));
  assert.ok(memoUiSource.includes('function handleSignatureToleranceChange'));
  assert.ok(memoUiSource.includes('sourceContext.putImageData(imageData,0,0)'));
  assert.ok(memoUiSource.includes('backgroundTolerance:state.pendingSignatureTolerance'));
  assert.ok(memoUiSource.includes('layout:layout'));
  assert.ok(workerSource.includes('signatureLayout, actor'));
  assert.ok(workerSource.includes('layout: signatureLayout'));
});

test('official signatures are private to each account and approval uses the authenticated user saved signature',()=>{
  assert.ok(workerSource.includes('TRANSFER_MEMO_SIGNATURE_PREFIX = "transfer-memo-signature-v1:"'));
  assert.ok(workerSource.includes('/api/transfer-memo-signature-settings'));
  assert.ok(workerSource.includes('const settingsKey = TRANSFER_MEMO_SIGNATURE_PREFIX + await sha256Hex(actor.key)'));
  const signStart=workerSource.indexOf('if (action === "sign" && request.method === "POST")');
  const signEnd=workerSource.indexOf('if (action === "return" && request.method === "POST")',signStart);
  assert.ok(signStart>=0&&signEnd>signStart,'approval route exists');
  const signRoute=workerSource.slice(signStart,signEnd);
  assert.ok(signRoute.includes('savedSignature.signatureData'));
  assert.ok(!signRoute.includes('body.signatureData'),'approval cannot inject a client-supplied signature');
  assert.ok(memoUiSource.includes('async function processSignatureImage'));
  assert.ok(memoUiSource.includes('sourceContext.getImageData'));
  assert.ok(memoUiSource.includes('/api/transfer-memo-signature-settings'));
  assert.ok(memoUiSource.includes('اعتماد بتوقيعي الرسمي'));
  assert.ok(!memoUiSource.includes('memo-sign-canvas'),'freehand signing modal has been replaced by the saved account signature');
});

test('transfer memo UI provides preview, automatic amount words, live totals, and autosaved drafts',()=>{
  for(const snippet of ['function amountInArabicWords','function memoTotalsByCurrency','function enterMemoPreview','function scheduleMemoAutoSave','id="memo-preview"','id="memo-edit"','memo-doc-total','validateMemoData']) {
    assert.ok(memoUiSource.includes(snippet),'missing implementation: '+snippet);
  }
  assert.ok(memoUiSource.includes('function refreshLiveSummary'));
  assert.ok(memoUiSource.includes("state.formDirty=true;state.formChangeSeq++;scheduleMemoAutoSave()"));
});
test('A4 letterheads default to white and are saved privately for each memo creator account',()=>{
  assert.ok(memoUiSource.includes('memo-letterhead-btn'));
  assert.ok(memoUiSource.includes('state.settings&&state.settings.canEditOwn'));
  assert.ok(memoUiSource.includes('إزالة ترويستي والعودة للصفحة البيضاء'));
  assert.ok(memoUiSource.includes('letterheadForMemo'));
  assert.ok(memoUiSource.includes('210/297'));
  assert.ok(memoUiSource.includes('2480;canvas.height=3508'));
  assert.ok(memoUiSource.includes("blobFromCanvas(canvas,'image/webp'"));
  assert.ok(memoUiSource.includes('/api/transfer-memo-settings'));
  assert.ok(workerSource.includes('TRANSFER_MEMO_SETTINGS_PREFIX = "transfer-memo-settings-v2:"'));
  assert.ok(workerSource.includes('const settingsKey = TRANSFER_MEMO_SETTINGS_PREFIX + await sha256Hex(actor.key)'));
  assert.ok(workerSource.includes('actionPermissions.letterheadSettings === true'));
  assert.ok(workerSource.includes('ACCESS_KV.put(settingsKey, JSON.stringify(settings))'));
  assert.ok(workerSource.includes('attachTransferMemoLetterhead(result.memo, env)'));
  assert.ok(workerSource.includes('await env.ACCESS_KV.get(settingsKey, "json")'));
  assert.ok(workerSource.includes('base64,[A-Za-z0-9+/]+={0,2}'));
  assert.ok(!workerSource.includes('ACCESS_KV.put(TRANSFER_MEMO_SETTINGS_KEY'));
});

test('multiple transfers use available A4 space and paginate only when row count or text requires it',()=>{
  const start=memoUiSource.indexOf('function memoTextLineCount');
  const end=memoUiSource.indexOf('function memoSingleDetailsMarkup',start);
  assert.ok(start>=0&&end>start,'adaptive memo pagination helpers exist');
  const context={};
  runInNewContext(memoUiSource.slice(start,end)+'\nglobalThis.memoLayoutHelpers={memoTextLineCount,memoRowPageUnits,memoSingleRowPageUnits,memoPageChunks};',context);
  const helpers=context.memoLayoutHelpers;
  const shortRows=Array.from({length:20},(_,i)=>({name:'مستفيد '+i,phone:'770000000',amount:100,currency:'YER',statement:'دفعة شهرية',amountWords:'مائة ريال'}));
  const longRows=Array.from({length:20},(_,i)=>({name:'اسم مستفيد طويل '.repeat(5)+i,phone:'770000000',amount:100,currency:'YER',amountWords:'مبلغ مكتوب '.repeat(8),statement:'تفاصيل تحويل طويلة ومعلومات توضيحية '.repeat(5)}));
  const shortPages=helpers.memoPageChunks({kind:'multiple'},shortRows);
  const longPages=helpers.memoPageChunks({kind:'multiple'},longRows);
  const singlePages=helpers.memoPageChunks({kind:'single'},shortRows.slice(0,3));
  const manyCurrencyPages=helpers.memoPageChunks({kind:'single'},shortRows);
  assert.equal(singlePages.length,1,'a normal single beneficiary with a few currencies stays on one A4 sheet');
  assert.ok(manyCurrencyPages.length>1,'a long list of currencies can continue onto another A4 sheet');
  for(const page of manyCurrencyPages.slice(0,-1)){
    assert.equal(page.rows.length%2,0,'two-column cards should not split a side-by-side pair across pages');
  }
  assert.equal(helpers.memoRowPageUnits(shortRows[0]),.68,'a one-line multiple-transfer row uses the compact base height');
  assert.ok(helpers.memoRowPageUnits(longRows[0])>helpers.memoRowPageUnits(shortRows[0]),'long names and statements increase row height');
  assert.ok(longPages.length>shortPages.length,'long text reserves extra A4 pages instead of being clipped');
  const sampleStatement='تجربة لقث ل ثلقث ابيل يبلبيليب ايب ئب ا ا ب ابا اا ا لقيلقث لقث لقث لقث اقف اث سئفلث';
  const sampleRows=Array.from({length:15},(_,i)=>({...shortRows[i],statement:sampleStatement}));
  assert.equal(helpers.memoTextLineCount(sampleStatement,48),2,'the supplied Arabic statement wraps to its actual two printed lines');
  assert.equal(helpers.memoPageChunks({kind:'multiple'},sampleRows).length,1,'fifteen transfers matching the uploaded PDF use one A4 page');
  const fifteenPages=helpers.memoPageChunks({kind:'multiple'},shortRows.slice(0,15));
  assert.equal(fifteenPages.length,1,'fifteen normal transfers fit on one A4 page when their actual text height permits');
  assert.equal(fifteenPages[0].rows.length,15);
  const twoLineRows=shortRows.slice(0,15).map(row=>({...row,statement:'تفاصيل حوالة طويلة ومعلومات توضيحية'.repeat(2)}));
  const twoLinePages=helpers.memoPageChunks({kind:'multiple'},twoLineRows);
  assert.equal(twoLinePages.length,1,'fifteen two-line transfer statements still fit on one A4 page');
  const threeLineRows=shortRows.slice(0,15).map(row=>({...row,statement:'تفاصيل حوالة طويلة ومعلومات توضيحية'.repeat(4)}));
  const threeLinePages=helpers.memoPageChunks({kind:'multiple'},threeLineRows);
  assert.ok(threeLinePages.length>1,'very long statements use additional pages rather than clipping');
  assert.ok(shortPages[0].rows.length>shortPages[1].rows.length,'the first page is filled before the remaining rows continue');
  for(const pages of [shortPages,longPages]){
    assert.equal(pages.reduce((sum,page)=>sum+page.rows.length,0),20);
    let expectedStart=0;
    for(const page of pages){assert.equal(page.start,expectedStart);expectedStart+=page.rows.length}
  }
  assert.equal(fifteenPages.reduce((sum,page)=>sum+page.rows.length,0),15);
  assert.ok(memoUiSource.includes("m&&m.kind==='single'?'memo-paper--single':'memo-paper--multiple'"));
  assert.ok(memoUiSource.includes('transferMarkers[(firstRowIndex+index)%transferMarkers.length]'));
  const pageStart=memoUiSource.indexOf('function memoPageFields');
  const pageEnd=memoUiSource.indexOf('function memoBeneficiaryCardMarkup',pageStart);
  const pageRenderer=memoUiSource.slice(pageStart,pageEnd);
  assert.ok(pageRenderer.includes('<th>#</th><th>اسم المستفيد</th><th>رقم الجوال</th><th>المبلغ</th><th>العملة</th><th>البيان</th>'));
  assert.ok(!pageRenderer.includes('<th>المبلغ كتابةً</th>'));
  assert.ok(!pageRenderer.includes('memo-doc-amount-words-cell'));
  assert.ok(pageRenderer.includes('colspan="6"'));
  assert.ok(pageRenderer.includes('title="'+"'+esc(row.statement||'—')+'"+''));
  assert.ok(cssSource.includes('.memo-paper--single .memo-paper-inner'));
  assert.ok(cssSource.includes('.memo-print-root .memo-paper--single.has-letterhead .memo-paper-inner{'));
  assert.ok(cssSource.includes('.memo-print-root .memo-paper--single .memo-doc-notes p{'));
  assert.ok(cssSource.includes('.memo-print-root .memo-paper--single .memo-doc-audit{'));
  const longSingleRows=shortRows.slice(0,3).map(row=>({...row,amountWords:'مبلغ مكتوب بالتفصيل '.repeat(4),statement:'شرح تحويل طويل '.repeat(4)}));
  assert.equal(helpers.memoPageChunks({kind:'single'},longSingleRows).length,1,'a typical single beneficiary with three detailed currencies remains on one A4 page');
  assert.ok(memoUiSource.includes('function memoSingleDetailsMarkup'));
  assert.ok(memoUiSource.includes('memo-approval-paper-note'),'single paper approvals show one shared manual-signature note');
  assert.ok(cssSource.includes('grid-template-columns:minmax(0,1fr)!important'),'single recipient identity fields stack vertically in the A4 layout');
  assert.ok(memoUiSource.includes('memoSingleDetailsMarkup(m,rows,firstRowIndex,isFirst)'));
  assert.ok(cssSource.includes('.memo-single-transfer-card'));
  assert.ok(cssSource.includes('.memo-single-info-row strong[dir="ltr"],.memo-single-transfer-field strong[dir="ltr"]{direction:ltr;text-align:right!important;unicode-bidi:embed}'));
  assert.ok(cssSource.includes('.memo-print-root .memo-single-info-row strong[dir="ltr"],.memo-print-root .memo-single-transfer-field strong[dir="ltr"]{direction:ltr!important;text-align:right!important;unicode-bidi:embed}'));
  assert.ok(cssSource.includes('.memo-single-transfer-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))'));
  assert.ok(cssSource.includes('.memo-single-info-row'));
  assert.ok(cssSource.includes('.memo-single-recipient-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))'));
  assert.ok(cssSource.includes('.memo-single-transfer-field:nth-child(n+3){grid-column:1/-1}'));
  assert.ok(cssSource.includes('.memo-print-root .memo-single-transfer-list{grid-template-columns:repeat(2,minmax(0,1fr))!important'));
  assert.ok(memoUiSource.includes("html+=memoApprovalMarkup(m,permissions,printMode)"));
  assert.ok(cssSource.includes('.memo-paper--multiple .memo-doc-table tbody tr{break-inside:avoid;page-break-inside:avoid}'));
  assert.ok(memoUiSource.includes('memoPageChunks(merged,rows)'));
  assert.ok(memoUiSource.includes('memoPageChunks(m,rows)'));
});
test('empty default subject is retained as empty rather than stored as طلب تحويل',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:{kind:'single',beneficiaries:[
    {name:'مستفيد اختبار',phone:'770123456',transfers:[{amount:10,currency:'YER'}]}
  ]},actor});
  assert.equal(created.status,200);
  assert.equal(created.body.memo.subject,'');
});

test('single-transfer document stacks beneficiary and currency details vertically',()=>{
  const start=memoUiSource.indexOf('function memoSingleDetailsMarkup');
  const end=memoUiSource.indexOf('function memoSubjectMarkup',start);
  assert.ok(start>=0&&end>start);
  const context={
    memoBeneficiariesForMemo:m=>m.beneficiaries,
    memoFlattenRows:people=>people.flatMap(person=>person.transfers||[]),
    blankBeneficiary:()=>({name:'',phone:''}),
    esc:value=>String(value==null?'':value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),
    currencyLabel:code=>({YER:'ريال يمني',USD:'دولار أمريكي'}[code]||code),
    formatMemoAmount:value=>Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}),
    amountInArabicWords:()=> ''
  };
  runInNewContext(memoUiSource.slice(start,end)+'\nglobalThis.renderSingle=memoSingleDetailsMarkup;',context);
  const html=context.renderSingle({
    kind:'single',beneficiaries:[{name:'أحمد حسن',phone:'777123456',transfers:[]}]
  },[
    {amount:1000,currency:'YER',amountWords:'ألف ريال يمني',statement:'دفعة أولى'},
    {amount:250,currency:'USD',amountWords:'مائتان وخمسون دولاراً',statement:'دفعة ثانية'}
  ],0,true);
  assert.equal((html.match(/بيانات المستفيد/g)||[]).length,1);
  assert.ok(html.includes('أحمد حسن')&&html.includes('777123456'));
  for(const label of ['المبلغ','العملة','المبلغ كتابةً','البيان'])assert.ok(html.includes(label));
  assert.ok(html.indexOf('اسم المستفيد')<html.indexOf('رقم الجوال'));
  assert.ok(html.indexOf('المبلغ')<html.indexOf('العملة'));
  assert.ok(html.includes('memo-single-transfer-card'));
  assert.ok(!html.includes('<table'));
});

test('default subject طلب تحويل is omitted from the document while meaningful custom subjects remain',()=>{
  const start=memoUiSource.indexOf('function memoSubjectMarkup');
  const end=memoUiSource.indexOf('function memoIntroductionText',start);
  assert.ok(start>=0&&end>start);
  const context={esc:value=>String(value==null?'':value).replace(/</g,'&lt;')};
  runInNewContext(memoUiSource.slice(start,end)+'\nglobalThis.renderSubject=memoSubjectMarkup;',context);
  assert.equal(context.renderSubject(''), '');
  assert.equal(context.renderSubject('طلب تحويل'), '');
  assert.match(context.renderSubject('صرف مستحقات شهر ديسمبر'),/صرف مستحقات شهر ديسمبر/);
  assert.ok(memoUiSource.includes('موضوع إضافي (اختياري)'));
  assert.ok(memoUiSource.includes("subject:get('subject'),"));
  assert.ok(workerSource.includes('subject: String(data.subject || "").trim().slice(0, 180)'));
});

test('one beneficiary can receive multiple currencies without duplicating identity fields',async()=>{
  const {store}=makeStore();
  const data={kind:'single',date:'2026-12-15',toDepartment:'الإدارة العامة',subject:'حوالة متعددة العملات',
    beneficiaries:[{name:'أحمد محمد',phone:'770123456',transfers:[
      {amount:500000,currency:'YER',statement:'مستحقات بالريال اليمني'},
      {amount:250.5,currency:'USD',statement:'مستحقات بالدولار'},
      {amount:1000,currency:'SAR',statement:'مستحقات بالريال السعودي'}
    ]}]};
  const created=await call(store,{command:'create',data,actor});
  assert.equal(created.status,200);
  assert.equal(created.body.memo.beneficiaries.length,1);
  assert.equal(created.body.memo.beneficiaries[0].name,'أحمد محمد');
  assert.equal(created.body.memo.beneficiaries[0].transfers.length,3);
  assert.equal(created.body.memo.rows.length,3);
  assert.ok(created.body.memo.rows.every(row=>row.name==='أحمد محمد'&&row.phone==='770123456'));
  const submitted=await call(store,{command:'submit',id:created.body.memo.id,actor});
  assert.equal(submitted.status,200);
  assert.equal(submitted.body.memo.status,'pending_accounts');
});

test('multiple beneficiaries each keep independent currency transfer lists',async()=>{
  const {store}=makeStore();
  const data={...memoData,beneficiaries:[
    {name:'مستفيد أول',phone:'770000001',transfers:[
      {amount:100,currency:'YER',statement:'دفعة يمنية'},
      {amount:10,currency:'USD',statement:'دفعة دولارية'}
    ]},
    {name:'مستفيد ثان',phone:'770000002',transfers:[
      {amount:250,currency:'YER',statement:'دفعة يمنية'},
      {amount:20,currency:'SAR',statement:'دفعة سعودية'}
    ]}
  ]};
  const created=await call(store,{command:'create',data,actor});
  assert.equal(created.status,200);
  assert.equal(created.body.memo.beneficiaries.length,2);
  assert.deepEqual(created.body.memo.beneficiaries.map(person=>person.transfers.length),[2,2]);
  assert.equal(created.body.memo.rows.length,4);
  assert.equal(created.body.memo.rows.filter(row=>row.name==='مستفيد أول').length,2);
  assert.equal(created.body.memo.rows.filter(row=>row.name==='مستفيد ثان').length,2);
});

test('legacy single memo rows with the same beneficiary are grouped into currency transfers',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:{...memoData,kind:'single',rows:[
    {name:'مستفيد واحد',phone:'770987654',amount:300,currency:'YER'},
    {name:'مستفيد واحد',phone:'770987654',amount:50,currency:'USD'}
  ]},actor});
  assert.equal(created.status,200);
  assert.equal(created.body.memo.beneficiaries.length,1);
  assert.equal(created.body.memo.beneficiaries[0].transfers.length,2);
  assert.equal(created.body.memo.rows.length,2);
});

test('single memo rejects more than one beneficiary, not more than one currency',async()=>{
  const {store}=makeStore();
  const invalid=await call(store,{command:'create',data:{kind:'single',beneficiaries:[
    {name:'أول',phone:'770000001',transfers:[{amount:5,currency:'YER'}]},
    {name:'ثان',phone:'770000002',transfers:[{amount:6,currency:'USD'}]}
  ]},actor});
  assert.equal(invalid.status,400);
});

test('amount words initialize across every transfer input without using a single-element selector',()=>{
  const start=memoUiSource.indexOf('function initializeAmountWords');
  const end=memoUiSource.indexOf('function updateTransferAmountWords',start);
  assert.ok(start>=0&&end>start,'amount initialization helper exists');
  const helper=memoUiSource.slice(start,end);
  assert.ok(helper.includes("$('[data-beneficiary-index][data-transfer-field=\"amount\"]',screen).forEach"));
  assert.doesNotMatch(helper, /(?<!\$)\$\('\[data-beneficiary-index\]\[data-transfer-field="amount"\]',screen\)\.forEach/);
});

test('memo card and record-list controls iterate over every matching element and saved-only actions are guarded',()=>{
  for(const selector of [
    "[data-add-transfer]","[data-remove-transfer]","[data-remove-beneficiary]","[data-recall-beneficiary]",
    "[data-beneficiary-index][data-beneficiary-field]","[data-beneficiary-index][data-transfer-index][data-transfer-field]",
    "[data-cancel-memo]","[data-delete-memo]","[data-renumber-memo]"
  ]){
    assert.ok(memoUiSource.includes("$$('"+selector+"',screen).forEach"),'query all should be used for '+selector);
  }
  assert.ok(!memoUiSource.includes("$($'"),'malformed query-all selector must never return');
  assert.ok(memoUiSource.includes('var hasSavedMemo=!!(m.id&&m.number)'));
  assert.ok(memoUiSource.includes('canCancelMemo=hasSavedMemo&&'));
  assert.ok(memoUiSource.includes("var canRenumber=hasSavedMemo&&(permissions.canRenumber===true||memoActionAllowed('renumber',permissions))"));
  assert.ok(memoUiSource.includes('var saved=!!(m.id&&m.number)'));
  assert.ok(memoUiSource.includes('data-cancel-memo="')&&memoUiSource.includes('cancelMemo(btn.dataset.cancelMemo)'));
  assert.ok(memoUiSource.includes('async function cancelMemo(id)'));
});

test('multiple memo saves omit untouched beneficiary cards and empty default currency rows',async()=>{
  const {store}=makeStore();
  const data={kind:'multiple',date:'2026-12-15',toDepartment:'الإدارة العامة',subject:'اختبار الحقول الفارغة',
    beneficiaries:[
      {name:'مستفيد مكتمل',phone:'770111222',transfers:[
        {amount:100,currency:'YER',statement:'حوالة فعلية'},
        {amount:'',currency:'YER',statement:''}
      ]},
      {name:'',phone:'',transfers:[{amount:'',currency:'YER',statement:''}]}
    ]};
  const created=await call(store,{command:'create',data,actor});
  assert.equal(created.status,200);
  assert.equal(created.body.memo.beneficiaries.length,1);
  assert.equal(created.body.memo.rows.length,1);
  const submitted=await call(store,{command:'submit',id:created.body.memo.id,actor});
  assert.equal(submitted.status,200);
  assert.equal(submitted.body.memo.status,'pending_accounts');
});

test('single-beneficiary memo rejects duplicate currency entries at the data-store boundary',async()=>{
  const {store}=makeStore();
  const invalid=await call(store,{command:'create',data:{kind:'single',date:'2026-12-15',
    beneficiaries:[{name:'مستفيد واحد',phone:'770123456',transfers:[
      {amount:100,currency:'YER',statement:'دفعة أولى'},
      {amount:50,currency:'YER',statement:'دفعة مكررة'}
    ]}]},actor});
  assert.equal(invalid.status,400);
});

test('single memo currency picker excludes currencies already used by another line',()=>{
  assert.ok(memoUiSource.includes('function currencyOptions(value,usedCurrencies)'));
  assert.ok(memoUiSource.includes("currencyOptions(item.currency||'YER',multiple?null:usedCurrencies)"));
  assert.ok(memoUiSource.includes("var nextCurrency=['YER','SAR','USD','AED','EUR'].find(function(code){return !used[code]})"));
  assert.ok(memoUiSource.includes('seenCurrencies[currency]'));
});

test('printed memo omits the outer frame while retaining readable internal divisions',()=>{
  assert.ok(!cssSource.includes('outline:2px solid #17394f!important'));
  assert.ok(cssSource.includes('.memo-print-root .memo-paper-inner{outline:none!important'));
  assert.ok(cssSource.includes('.memo-print-root .memo-paper--single .memo-doc-table{font-size:10pt!important}'));
  assert.ok(cssSource.includes('.memo-print-root .memo-paper--multiple .memo-doc-table{font-size:8.5pt!important}'));
  assert.ok(cssSource.includes('border:1.5px solid #526a80!important'));
});

test('single memo recipient and labels are aligned beside their values',()=>{
  assert.ok(memoUiSource.includes('<div class="memo-doc-address"><strong>'));
  assert.ok(memoUiSource.includes('<strong class="memo-doc-honorific">المحترمين</strong>'));
  assert.ok(!memoUiSource.includes('<small>إلى</small>'));
  for(const label of ['اسم المستفيد :','رقم الجوال :','المبلغ :','العملة :','المبلغ كتابةً :','البيان :']){
    assert.ok(memoUiSource.includes(label),'missing inline label '+label);
  }
  assert.ok(cssSource.includes('.memo-doc-routing>.memo-doc-address{'));
  assert.ok(cssSource.includes('grid-template-columns:max-content minmax(0,1fr)'));
});

test('add-currency action is attached to every beneficiary card',()=>{
  assert.ok(memoUiSource.includes("$$('[data-add-transfer]',screen).forEach"));
});

test('printed currency summary is shown for multiple transfers in both memo modes',()=>{
  const start=memoUiSource.indexOf('function memoPageFields');
  const end=memoUiSource.indexOf('function memoBeneficiaryCardMarkup',start);
  assert.ok(start>=0&&end>start,'memo page renderer exists');
  const renderer=memoUiSource.slice(start,end);
  assert.ok(renderer.includes('if(isLast&&allTransferRows.length>1)html+=memoDocCurrencySummaryMarkup(allTransferRows,recipientCount)'));
  assert.ok(renderer.includes('memoDocCurrencySummaryMarkup(allTransferRows,recipientCount)'));
  assert.ok(renderer.includes('memo-doc-section-title'));
  assert.ok(!renderer.includes('<small>صفحة '));
});test('printed currency summary groups totals by currency with explicit counts',()=>{
  const start=memoUiSource.indexOf('function memoDocCurrencySummaryMarkup');
  const end=memoUiSource.indexOf('function memoPageFields',start);
  assert.ok(start>=0&&end>start,'currency summary renderer exists');
  const context={
    memoTotalsByCurrency:()=>[{currency:'SAR',amount:1000},{currency:'YER',amount:100000}],
    formatMemoAmount:value=>Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}),
    currencyLabel:code=>code==='SAR'?'ريال سعودي':'ريال يمني',
    esc:value=>String(value==null?'':value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  };
  runInNewContext(memoUiSource.slice(start,end)+"\nglobalThis.renderSummary=memoDocCurrencySummaryMarkup;",context);
  const output=context.renderSummary([{amount:1000,currency:'SAR'},{amount:100000,currency:'YER'}],1);
  assert.ok(output.includes('ملخص الحوالات'));
  assert.ok(output.includes('عدد المستفيدين: 1'));
  assert.ok(output.includes('عدد الحوالات: 2'));
  assert.ok(output.includes('1,000.00')&&output.includes('100,000.00'));
  assert.ok(output.includes('ريال سعودي')&&output.includes('ريال يمني'));
  assert.equal((output.match(/memo-currency-total-card/g)||[]).length,2);
});

test('memo notes label stays beside the note and long text wraps below itself',()=>{
  assert.ok(cssSource.includes('.memo-doc-notes{grid-template-columns:max-content minmax(0,1fr);align-items:start;column-gap:1cqw}'));
  assert.ok(cssSource.includes('.memo-doc-notes p{min-width:0;overflow-wrap:anywhere}'));
  assert.ok(cssSource.includes('grid-template-columns:max-content minmax(0,1fr)!important'));
  assert.ok(cssSource.includes('.memo-print-root .memo-doc-notes p{'));
  assert.ok(cssSource.includes('min-width:0!important;overflow-wrap:anywhere!important'));
  assert.ok(cssSource.includes('text-align:justify!important;text-align-last:right!important;text-justify:inter-word!important'));
});

test('paper approval creates a separate paper workflow without electronic signatures',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  const paper=await call(store,{command:'paperApprove',id,actor});
  assert.equal(paper.status,200);
  assert.equal(paper.body.memo.status,'paper_approval');
  assert.equal(paper.body.memo.approvalMode,'paper');
  assert.equal(paper.body.memo.paperApprovalBy.key,actor.key);
  assert.ok(paper.body.memo.paperApprovalAt);
  assert.deepEqual(paper.body.memo.signatures,{accounts:null,audit:null,finance:null,management:null});
  assert.ok(paper.body.memo.events.some(event=>event.action==='paper_approval_selected'));
  const electronicSubmit=await call(store,{command:'submit',id,actor});
  assert.equal(electronicSubmit.status,409,'paper approval must not enter the electronic approval stages');
});

test('paper approval remains restricted to the memo creator or administrator',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const denied=await call(store,{command:'paperApprove',id:created.body.memo.id,actor:{...actor,key:'i:another-user'}});
  assert.equal(denied.status,403);
});

test('electronic submission does not require the optional subject field',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:{...memoData,subject:''},actor});
  assert.equal(created.status,200);
  const submitted=await call(store,{command:'submit',id:created.body.memo.id,actor});
  assert.equal(submitted.status,200);
  assert.equal(submitted.body.memo.status,'pending_accounts');
  assert.equal(submitted.body.memo.approvalMode,'electronic');
});

test('paper approval option is wired through UI and authenticated Worker route',()=>{
  assert.ok(memoUiSource.includes('id="memo-paper-approve"'));
  assert.ok(memoUiSource.includes("async function paperApproveMemo()"));
  assert.ok(memoUiSource.includes("'/paper-approve'"));
  assert.ok(memoUiSource.includes("paper_approval:'بانتظار الاعتماد الورقي'"));
  assert.ok(memoUiSource.includes("يُستكمل التوقيع يدوياً على النسخة المطبوعة"));
  assert.ok(workerSource.includes('submit|paper-approve|revoke-approval|sign'));
  assert.ok(workerSource.includes('action === "paper-approve"'));
  assert.ok(workerSource.includes('command === "paperApprove"'));
  assert.ok(workerSource.includes('this.validateApprovalData(record)'));
});
 
test('creator can revoke an in-progress electronic approval and edit the memo while preserving approval history',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  const submitted=await call(store,{command:'submit',id,actor});
  assert.equal(submitted.body.memo.status,'pending_accounts');
  const signed=await call(store,{command:'sign',id,stage:'accounts',signatureData:signature,actor});
  assert.equal(signed.body.memo.status,'pending_audit');
  const revoked=await call(store,{command:'revokeApproval',id,reason:'تعديل مبلغ الحوالة',actor});
  assert.equal(revoked.status,200);
  assert.equal(revoked.body.memo.status,'draft');
  assert.equal(revoked.body.memo.approvalMode,'');
  assert.equal(revoked.body.memo.signatures.accounts,null);
  assert.equal(revoked.body.memo.versions.length,1);
  assert.equal(revoked.body.memo.versions[0].approvalSnapshot.status,'pending_audit');
  assert.equal(revoked.body.memo.versions[0].approvalSnapshot.signatures.accounts.data,signature);
  assert.equal(revoked.body.memo.versions[0].revocation.reason,'تعديل مبلغ الحوالة');
  assert.ok(revoked.body.memo.events.some(event=>event.action==='approval_revoked_for_editing'&&event.details.includes('تعديل مبلغ الحوالة')));
  const revised={...memoData,rows:[{...memoData.rows[0],amount:125},memoData.rows[1]]};
  const updated=await call(store,{command:'update',id,data:revised,actor});
  assert.equal(updated.status,200);
  assert.equal(updated.body.memo.status,'draft');
  assert.equal(updated.body.memo.rows[0].amount,125);
});

test('creator can revoke paper approval and its paper selection remains in the version history',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  const paper=await call(store,{command:'paperApprove',id,actor});
  assert.equal(paper.body.memo.status,'paper_approval');
  const revoked=await call(store,{command:'revokeApproval',id,reason:'تصحيح اسم المستفيد',actor});
  assert.equal(revoked.status,200);
  assert.equal(revoked.body.memo.status,'draft');
  assert.equal(revoked.body.memo.paperApprovalAt,null);
  assert.equal(revoked.body.memo.versions[0].approvalSnapshot.status,'paper_approval');
  assert.equal(revoked.body.memo.versions[0].approvalSnapshot.approvalMode,'paper');
  assert.equal(revoked.body.memo.versions[0].approvalSnapshot.paperApprovalBy.key,actor.key);
});

test('approval revocation requires a reason and is limited to the creator or admin',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  await call(store,{command:'submit',id,actor});
  const noReason=await call(store,{command:'revokeApproval',id,reason:'  ',actor});
  assert.equal(noReason.status,400);
  const denied=await call(store,{command:'revokeApproval',id,reason:'تعديل',actor:{...actor,key:'i:another-user'}});
  assert.equal(denied.status,403);
  const stillPending=await call(store,{command:'get',id});
  assert.equal(stillPending.body.memo.status,'pending_accounts');
});

test('revoke approval control is exposed only for creator or admin on revocable statuses',()=>{
  assert.ok(workerSource.includes('canRevokeApproval:'));
  assert.ok(workerSource.includes('action === "revoke-approval"'));
  assert.ok(workerSource.includes('command === "revokeApproval"'));
  assert.ok(memoUiSource.includes('id="memo-revoke-approval"'));
  assert.ok(memoUiSource.includes("permissions.canRevokeApproval===true"));
  assert.ok(memoUiSource.includes("async function revokeApprovalForEditing()"));
  assert.ok(memoUiSource.includes("'/revoke-approval'"));
  assert.ok(workerSource.includes('approvalSnapshot'));
});

test('long memo notes justify each completed line and wrap naturally in the remaining width',()=>{
  assert.ok(cssSource.includes('.memo-field textarea[data-memo-field="notes"]{'));
  assert.ok(cssSource.includes('direction:rtl;text-align:justify;text-align-last:right;text-justify:inter-word;'));
  assert.ok(cssSource.includes('.memo-doc-notes p{text-align:justify;text-align-last:right;text-justify:inter-word}'));
  assert.ok(cssSource.includes('text-align:justify!important;text-align-last:right!important;text-justify:inter-word!important'));
});

test('single currency uses a plain transfer-details heading and multiple currencies use distinct markers',()=>{
  const start=memoUiSource.indexOf('function memoSingleDetailsMarkup');
  const end=memoUiSource.indexOf('function memoSubjectMarkup',start);
  assert.ok(start>=0&&end>start);
  const context={
    memoBeneficiariesForMemo:m=>m.beneficiaries,
    memoFlattenRows:people=>people.flatMap(person=>person.transfers||[]),
    blankBeneficiary:()=>({name:'',phone:''}),
    esc:value=>String(value==null?'':value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),
    currencyLabel:code=>({YER:'ريال يمني',USD:'دولار أمريكي',SAR:'ريال سعودي'}[code]||code),
    formatMemoAmount:value=>Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}),
    amountInArabicWords:()=> ''
  };
  runInNewContext(memoUiSource.slice(start,end)+'\nglobalThis.renderSingle=memoSingleDetailsMarkup;',context);
  const oneMemo={kind:'single',beneficiaries:[{name:'أحمد حسن',phone:'777123456',transfers:[
    {amount:1000,currency:'YER',statement:'تحويل واحد'}
  ]}]};
  const oneHtml=context.renderSingle(oneMemo,oneMemo.beneficiaries[0].transfers,0,true);
  assert.ok(oneHtml.includes('<strong>بيانات الحوالة</strong>'));
  assert.ok(!oneHtml.includes('الحوالة رقم'));
  assert.ok(!oneHtml.includes('memo-single-transfer-marker'));
  const manyMemo={kind:'single',beneficiaries:[{name:'أحمد حسن',phone:'777123456',transfers:[
    {amount:1000,currency:'YER',statement:'تحويل أول'},
    {amount:250,currency:'USD',statement:'تحويل ثان'},
    {amount:500,currency:'SAR',statement:'تحويل ثالث'}
  ]}]};
  const manyHtml=context.renderSingle(manyMemo,manyMemo.beneficiaries[0].transfers,0,true);
  assert.equal((manyHtml.match(/memo-single-transfer-marker/g)||[]).length,3);
  assert.ok(manyHtml.includes('◆')&&manyHtml.includes('✦')&&manyHtml.includes('◈'));
  assert.ok((manyHtml.match(/بيانات الحوالة/g)||[]).length===3);
  assert.ok(!manyHtml.includes('الحوالة رقم'));
});

test('printed approval boxes omit the unnecessary heading and retain numbered stages and states',()=>{
  const start=memoUiSource.indexOf('function memoApprovalMarkup');
  const end=memoUiSource.indexOf('function memoApprovalControlMarkup',start);
  assert.ok(start>=0&&end>start);
  const renderer=memoUiSource.slice(start,end);
  assert.ok(renderer.includes('aria-label="الاعتمادات الإدارية"'));
  assert.ok(!renderer.includes('memo-doc-approval-heading'));
  assert.ok(!renderer.includes('مسار الاعتماد والتوقيع'));
  assert.ok(renderer.includes('memo-approval-step'));
  assert.ok(renderer.includes('is-signed'));
  assert.ok(renderer.includes('بانتظار المرحلة السابقة'));
  assert.ok(renderer.includes('بانتظار الاعتماد'));
  assert.ok(renderer.includes('<div class="memo-approval-grid">'));
});test('faint memo text is darker and larger for printing',()=>{
  for(const selector of [
    '.memo-print-root .memo-doc-meta small',
    '.memo-print-root .memo-doc-routing small',
    '.memo-print-root .memo-doc-section-title small',
    '.memo-print-root .memo-approval-body>small',
    '.memo-print-root .memo-doc-audit',
    '.memo-print-root .memo-doc-page-number'
  ])assert.ok(cssSource.includes(selector));
  assert.ok(cssSource.includes('color:#263d4b!important;font-weight:600!important'));
  assert.ok(cssSource.includes('.memo-print-root .memo-approval-body>small{font-size:7.5pt!important;line-height:1.4!important}'));
  assert.ok(cssSource.includes('.memo-print-root .memo-doc-page-number{font-size:7pt!important}'));
});

test('memo date shows Umm al-Qura Arabic date above Gregorian date with Arabic month name',()=>{
  const start=memoUiSource.indexOf('function getHijriParts');
  const end=memoUiSource.indexOf('function parseGregorianParts',start);
  assert.ok(start>=0&&end>start,'dual-calendar date helpers exist');
  const context={};
  runInNewContext(memoUiSource.slice(start,end)+
    "\nglobalThis.dateOutput={umm:formatUmmAlQuraDate('2026-12-15'),gregorian:formatGregorianEnglishDate('2026-12-15')};",context);
  const output=context.dateOutput;
  const parts=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn',{
    day:'2-digit',month:'long',year:'numeric',numberingSystem:'latn'
  }).formatToParts(new Date('2026-12-15T00:00:00'));
  const expected={};
  parts.forEach(part=>{if(part.type!=='literal')expected[part.type]=part.value});
  assert.equal(output.umm,[expected.day,expected.month,expected.year].join(' / '));
  assert.equal(output.gregorian,'15 / ديسمبر / 2026');
  const markupContext={};
  runInNewContext(memoUiSource.slice(start,end)+
    "\nglobalThis.dateMarkup=memoGregorianDateMarkup('2026-12-15');",markupContext);
  assert.equal(markupContext.dateMarkup,
    '<bdi class="memo-gregorian-year" dir="ltr">2026</bdi><span class="memo-gregorian-separator" aria-hidden="true">/</span><bdi class="memo-gregorian-month" dir="rtl">ديسمبر</bdi><span class="memo-gregorian-separator" aria-hidden="true">/</span><bdi class="memo-gregorian-day" dir="ltr">15</bdi>',
    'Gregorian visual order is isolated with bidi-safe segments');
  assert.ok(output.umm.includes(expected.month),'Arabic line uses the Umm al-Qura month name');
  assert.match(output.umm,/^[0-9]{2} \/ .+ \/ [0-9]{4}$/,'Arabic Umm al-Qura date uses Western digits');
  assert.doesNotMatch(output.umm,/[٠-٩]/,'Arabic-Indic digits are not used');
  assert.match(output.gregorian,/^[0-9]{2} \/ [\u0600-\u06FF]+ \/ [0-9]{4}$/,'Gregorian line uses Western digits and Arabic month name');
  assert.doesNotMatch(output.gregorian,/[٠-٩]/,'Gregorian date uses Western digits');
  const pageStart=memoUiSource.indexOf('function memoPageFields');
  const dateMarkup=memoUiSource.slice(pageStart,pageStart+1800);
  assert.ok(dateMarkup.indexOf('memo-doc-date-hijri')<dateMarkup.indexOf('memo-doc-date-gregorian'));
  assert.ok(cssSource.includes('.memo-doc-date-hijri{'));
  assert.ok(cssSource.includes('.memo-doc-date-gregorian{'));
  assert.ok(cssSource.includes('.memo-print-root .memo-doc-date-hijri{font-size:9.2pt!important'));
});


test('preview editor width is reduced and A4 document scales to fill the available preview panel',()=>{
  assert.ok(transferMemosPageSource.includes('assets/transfer-memos.js?v=63'));
  assert.ok(memoUiSource.includes('var scale=Math.max(.1,Math.min(1,available/nativeWidth))'));
  assert.ok(memoUiSource.includes('var available=Math.max(0,pages.clientWidth-horizontalPadding-12)'));
  assert.ok(memoUiSource.includes('var zoom=String(Number(scale.toFixed(4)))'));
  assert.ok(memoUiSource.includes("var papers=$$('.memo-paper',pages)"));
  assert.ok(memoUiSource.includes('paper.dataset.previewNativeWidth'));
  assert.ok(memoUiSource.includes('window.removeEventListener(\'resize\',state.memoPreviewResizeHandler)'));
  assert.ok(memoUiSource.includes('new ResizeObserver(function(){fitMemoPreviewToAvailableWidth()})'));
  assert.ok(memoPrintClarityCssSource.includes('grid-template-columns:minmax(340px,.78fr) minmax(0,1.22fr)!important'));
  assert.ok(memoPrintClarityCssSource.includes('grid-template-columns:minmax(0,1fr)!important'));
  assert.ok(memoPrintClarityCssSource.includes('overflow-x:hidden!important'));
  assert.ok(memoPrintClarityCssSource.includes('overflow-y:auto!important'));
  assert.ok(memoPrintClarityCssSource.includes('scrollbar-gutter:stable!important'));
});
test('live preview uses the same physical A4 size and print layout for single and multiple transfers',()=>{
  assert.ok(transferMemosPageSource.includes('transfer-memos-print-clarity.css?v=17'));
  assert.ok(memoPrintClarityCssSource.includes('/* Exact A4 preview parity: reuse the same physical measurements and all print-mode document rules. */'));
  assert.ok(memoPrintClarityCssSource.includes('width:210mm!important;height:297mm!important'));
  assert.ok(memoPrintClarityCssSource.includes('min-width:210mm!important;max-width:none!important'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper.memo-paper--single .memo-paper-inner'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper.memo-paper--multiple.has-letterhead .memo-paper-inner'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper.memo-paper--single .memo-doc-audit'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper.memo-paper--multiple .memo-doc-audit'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper.memo-paper--multiple .memo-doc-transfer-table'));
  assert.ok(memoPrintClarityCssSource.includes('font-size:7.1pt!important'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper .memo-doc-identity-card'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper .memo-approval-grid'));
});
test('multiple transfer keeps duplicate beneficiaries separate and warns without merging saved entries',()=>{
  const start=memoUiSource.indexOf('function blankRow');
  const end=memoUiSource.indexOf('function memoHasTransferEntry',start);
  assert.ok(start>=0&&end>start,'recipient identity helpers are available');
  const context={normalizePhoneDigits:value=>String(value||'').replace(/\D/g,'')};
  runInNewContext(memoUiSource.slice(start,end)+'\nglobalThis.recipientHelpers={memoDocumentBeneficiariesForMemo,memoFlattenRows,addBlankBeneficiaryToTop};',context);
  const memo={kind:'multiple',beneficiaries:[
    {name:'أحمد حسن محلوي',phone:'777256104',transfers:[{amount:100,currency:'YER',statement:'حوالة أولى'}]},
    {name:' أحمد حسن محلوي ',phone:'777256104',transfers:[{amount:200,currency:'USD',statement:'حوالة ثانية'}]},
    {name:'أحمد حسن محلوي',phone:'777111222',transfers:[{amount:300,currency:'YER',statement:'مستفيد آخر'}]}
  ]};
  const helpers=context.recipientHelpers;
  const displayed=helpers.memoDocumentBeneficiariesForMemo(memo);
  assert.equal(displayed.length,3,'the repeated name and mobile are displayed as separate recipient entries');
  assert.equal(displayed[0].transfers.length,1);
  assert.equal(displayed[1].transfers.length,1);
  assert.equal(memo.beneficiaries.length,3,'saved beneficiary records remain unchanged');
  const rows=helpers.memoFlattenRows(displayed);
  assert.equal(rows.length,3);
  assert.equal(rows[0].beneficiaryIndex,0);
  assert.equal(rows[1].beneficiaryIndex,1);
  assert.equal(rows[2].beneficiaryIndex,2);
  assert.equal(rows[0].phone,rows[1].phone,'repeated phone values remain visible on each line');
  const prepended=helpers.addBlankBeneficiaryToTop(memo);
  assert.equal(prepended.beneficiaries.length,4);
  assert.equal(prepended.beneficiaries[0].name,'','the newly added beneficiary is first');
  assert.equal(prepended.beneficiaries[1].name,memo.beneficiaries[0].name,'the old first recipient moves down without being merged');
  assert.equal(prepended.beneficiaries[2].name,memo.beneficiaries[1].name,'the old repeated recipient remains a separate next entry');
  assert.equal(prepended.beneficiaries[3].name,memo.beneficiaries[2].name,'the remaining recipient order is preserved');
});
test('duplicate mobile numbers are allowed after warning and do not fail transfer validation',()=>{
  const start=memoUiSource.indexOf('function validateMemoData');
  const end=memoUiSource.indexOf('function hasReadyRecipient',start);
  assert.ok(start>=0&&end>start,'duplicate recipient validation is available');
  const context={
    memoBeneficiariesForMemo:m=>m.beneficiaries,
    memoHasTransferEntry:item=>!!(item&&Number(item.amount)>0),
    normalizePhoneDigits:value=>String(value||'').replace(/\D/g,'')
  };
  runInNewContext(memoUiSource.slice(start,end)+'\nglobalThis.validateMemoData=validateMemoData;',context);
  const data={kind:'multiple',beneficiaries:[
    {name:'أحمد حسن محلوي',phone:'777256104',transfers:[{amount:100,currency:'YER',statement:'دفعة اختبار أولى'}]},
    {name:'أحمد حسن محلوي',phone:'777256104',transfers:[{amount:200,currency:'YER',statement:'دفعة اختبار ثانية'}]}
  ]};
  const result=context.validateMemoData(data,true);
  assert.equal(result.error,undefined,'duplicate identity is a warning, not a validation error');
  assert.equal(result.duplicates.length,1);
  assert.equal(result.duplicates[0].first,1);
  assert.equal(result.duplicates[0].again,2);
  assert.ok(memoUiSource.includes("window.confirm('تنبيه: توجد أرقام جوال مكررة في المذكرة."));
  assert.ok(memoUiSource.includes('هل تريد المتابعة؟'),'the user can choose to continue after the warning');
});
test('multiple transfer table wraps complete statements and balances rows across A4 pages',()=>{
  const start=memoUiSource.indexOf('function memoPageFields');
  const end=memoUiSource.indexOf('function memoBeneficiaryCardMarkup',start);
  const renderer=memoUiSource.slice(start,end);
  assert.ok(renderer.includes('<th>#</th><th>اسم المستفيد</th><th>رقم الجوال</th><th>المبلغ</th><th>العملة</th><th>البيان</th>'));
  assert.ok(!renderer.includes('المبلغ كتابةً'));
  assert.ok(!renderer.includes('memo-doc-amount-words-cell'));
  assert.ok(renderer.includes('colspan="6"'));
  assert.ok(renderer.includes('title="'+"'+esc(row.name||'—')+'"+''));
  assert.ok(renderer.includes('memo-doc-name-cell'));
  assert.ok(renderer.includes('class="memo-doc-statement-cell"'));
  assert.ok(renderer.includes('title="'+"'+esc(row.statement||'—')+'"+''));
  assert.ok(memoPrintClarityCssSource.includes('.memo-paper.memo-paper--multiple .memo-doc-transfer-table .memo-doc-statement-cell'));
  assert.ok(memoPrintClarityCssSource.includes('white-space:normal!important'));
  assert.ok(memoPrintClarityCssSource.includes('width:32%!important'));
  assert.ok(memoPrintClarityCssSource.includes('balanced page fills'));
  assert.ok(memoUiSource.includes("m.status==='paper_approval'?'<p class=\"memo-approval-paper-note\""));
  assert.ok(memoUiSource.includes("else if(m.status==='paper_approval')content='<div class=\"memo-doc-signature-area\""));
  assert.ok(memoPrintClarityCssSource.includes('inset:27mm 10mm 43mm!important'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper--multiple.has-letterhead .memo-paper-inner{'));
  assert.ok(memoPrintClarityCssSource.includes('inset:9.09% 4.76% 14.48%!important'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-print-root .memo-paper--multiple .memo-doc-audit{'));
  assert.ok(memoPrintClarityCssSource.includes('min-height:9mm!important'));
});
test('transfer memo print clarity keeps the recipient label compact and important values highlighted',()=>{
  assert.ok(transferMemosPageSource.includes('transfer-memos-print-clarity.css?v=17'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-paper .memo-doc-routing>.memo-doc-address{'));
  assert.ok(memoPrintClarityCssSource.includes('width:max-content!important'));
  assert.ok(memoPrintClarityCssSource.includes('/* One shared box for both pieces of the addressee line. */'));
  assert.ok(memoPrintClarityCssSource.includes('border-right:1.1mm solid #173e56!important'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-print-root .memo-paper .memo-doc-routing>.memo-doc-address .memo-doc-honorific{'));
  assert.ok(memoPrintClarityCssSource.includes('background:transparent!important'));
  assert.ok(memoPrintClarityCssSource.includes('inset:27mm 10mm 43mm!important'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-print-root .memo-paper.memo-paper--single .memo-doc-audit{'));
  assert.ok(memoPrintClarityCssSource.includes('min-height:9mm!important'));
  assert.ok(memoPrintClarityCssSource.includes('font-size:7.4pt!important'));
  assert.ok(memoPrintClarityCssSource.includes('font-size:8pt!important'));
  assert.ok(memoPrintClarityCssSource.includes('/* Live preview uses A4-relative units equivalent to the physical print measurements. */'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper--single.has-letterhead .memo-paper-inner{'));
  assert.ok(memoPrintClarityCssSource.includes('inset:9.09% 4.76% 14.48%!important'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper--single .memo-doc-audit{'));
  assert.ok(memoPrintClarityCssSource.includes('font-size:1.34cqw!important'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-preview-pages .memo-paper--multiple .memo-doc-table{font-size:1.51cqw!important}'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-print-root .memo-doc-address>strong:first-child{'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-print-root .memo-paper--single .memo-single-info-row{'));
  assert.ok(memoPrintClarityCssSource.includes('background:#eef4f8!important'));
  assert.ok(memoPrintClarityCssSource.includes('font-size:9.2pt!important'));
  assert.ok(memoPrintClarityCssSource.includes('max-width:42%!important'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-print-root .memo-paper--single .memo-paper-inner>.memo-doc-greeting{'));
  assert.ok(memoPrintClarityCssSource.includes('font-size:10.6pt!important'));
  assert.ok(memoPrintClarityCssSource.includes('min-height:31mm!important'));
  assert.ok(memoPrintClarityCssSource.includes('background:#e8f2f8!important'));
  assert.ok(memoPrintClarityCssSource.includes('background:#faf7ed!important'));
  assert.ok(memoPrintClarityCssSource.includes('.memo-print-root .memo-paper--multiple .memo-doc-table{font-size:9pt!important}'));
  assert.ok(memoPrintClarityCssSource.includes('Print contrast enhancement: stronger existing navy, burgundy, blue-grey and warm-gold palette.'));
  assert.ok(memoPrintClarityCssSource.includes('print-color-adjust:exact!important'));
  assert.ok(memoPrintClarityCssSource.includes('background:#12384f!important'));
  assert.ok(memoPrintClarityCssSource.includes('background:#d7e3eb!important'));
  assert.ok(memoPrintClarityCssSource.includes('background:#d6e3eb!important'));
  assert.ok(memoPrintClarityCssSource.includes('background:#d8eadf!important'));
  assert.ok(memoPrintClarityCssSource.includes('Strong field contrast: richer amber for amount-in-words and deeper green for the statement.'));
  assert.ok(memoPrintClarityCssSource.includes('background:#f0dfaa!important'));
  assert.ok(memoPrintClarityCssSource.includes('background:#cfe5d0!important'));
  assert.ok(memoPrintClarityCssSource.includes('border-right:1.6mm solid #99701e!important'));
  assert.ok(memoPrintClarityCssSource.includes('border-right:1.6mm solid #397847!important'));
  assert.ok(memoPrintClarityCssSource.includes('Final printed-paper palette: unify all memo accents with the official navy, burgundy and steel-blue letterhead.'));
  assert.ok(memoPrintClarityCssSource.includes('background:#dce7ee!important'));
  assert.ok(memoPrintClarityCssSource.includes('background:#eaf1f5!important'));
  assert.ok(memoPrintClarityCssSource.includes('border-right:1.6mm solid #8f202a!important'));
  assert.ok(memoPrintClarityCssSource.includes('border-right:1.6mm solid #173e56!important'));
  assert.ok(memoPrintClarityCssSource.includes('memo-print-root .memo-paper .memo-approval-card.is-current .memo-approval-step'));
  assert.ok(memoPrintClarityCssSource.includes('background:#8f202a!important;color:#fff!important'));



});

test('unauthorized users cannot edit an electronically approved transfer memo',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  await call(store,{command:'submit',id,actor});
  for(const stage of ['accounts','audit','finance','management']){
    const signed=await call(store,{command:'sign',id,stage,signatureData:signature,actor});
    assert.equal(signed.status,200);
  }
  const approved=(await call(store,{command:'get',id})).body.memo;
  assert.equal(approved.status,'approved');
  const unauthorized={key:'i:unassigned',username:'unassigned',displayName:'مستخدم غير مخول',isAdmin:false};
  const denied=await call(store,{command:'update',id,data:memoData,editReason:'محاولة تعديل',actor:unauthorized});
  assert.equal(denied.status,409);
  const missingReason=await call(store,{command:'update',id,data:memoData,editReason:'',actor:{...unauthorized,canEditApproved:true}});
  assert.equal(missingReason.status,400);
});

test('authorized post-approval editing preserves the electronic approval snapshot and starts a new revision',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  await call(store,{command:'submit',id,actor});
  for(const stage of ['accounts','audit','finance','management']){
    const signed=await call(store,{command:'sign',id,stage,signatureData:signature,actor});
    assert.equal(signed.status,200);
  }
  const editor={key:'i:memo.editor',username:'memo.editor',displayName:'محرر المذكرات',isAdmin:false,canEditApproved:true};
  const revisedData={...memoData,rows:[{...memoData.rows[0],amount:125},{...memoData.rows[1],amount:250}]};
  const revised=await call(store,{
    command:'update',id,data:revisedData,editReason:'تصحيح مبلغ الحوالة الأولى بعد الاعتماد.',actor:editor
  });
  assert.equal(revised.status,200);
  const memo=revised.body.memo;
  assert.equal(memo.status,'draft');
  assert.equal(memo.revision,2);
  assert.equal(memo.postApprovalEditBy.key,editor.key);
  assert.equal(memo.postApprovalEditReason,'تصحيح مبلغ الحوالة الأولى بعد الاعتماد.');
  assert.equal(memo.versions.length,1);
  assert.equal(memo.versions[0].approvalSnapshot.status,'approved');
  assert.equal(memo.versions[0].approvalSnapshot.signatures.accounts.data,signature);
  assert.equal(memo.versions[0].approvalSnapshot.signatures.management.data,signature);
  assert.equal(memo.versions[0].revisionReason,'تصحيح مبلغ الحوالة الأولى بعد الاعتماد.');
  assert.equal(memo.signatures.accounts,null);
  assert.equal(memo.events.at(-1).action,'updated_after_approval');
  const continued=await call(store,{command:'update',id,data:memoData,actor:editor});
  assert.equal(continued.status,200);
  assert.equal(continued.body.memo.status,'draft');
  assert.equal(continued.body.memo.versions.length,2);
  assert.equal(continued.body.memo.versions[1].approvalSnapshot.status,'draft');
  assert.equal(continued.body.memo.events.at(-1).action,'continued_post_approval_edit');
});

test('authorized post-approval editing preserves the paper-approval selection snapshot',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  const paper=await call(store,{command:'paperApprove',id,actor});
  assert.equal(paper.body.memo.status,'paper_approval');
  const editor={key:'i:paper.editor',username:'paper.editor',displayName:'محرر الاعتماد الورقي',isAdmin:false,canEditApproved:true};
  const result=await call(store,{
    command:'update',id,data:memoData,editReason:'تحديث بيانات قبل إعادة إصدار النسخة الورقية.',actor:editor
  });
  assert.equal(result.status,200);
  assert.equal(result.body.memo.status,'draft');
  assert.equal(result.body.memo.versions[0].approvalSnapshot.status,'paper_approval');
  assert.equal(result.body.memo.versions[0].approvalSnapshot.paperApprovalBy.key,actor.key);
  assert.equal(result.body.memo.versions[0].revisionReason,'تحديث بيانات قبل إعادة إصدار النسخة الورقية.');
});

test('transfer memo admin options are protected and default to preserving current workflow',()=>{
  assert.ok(workerSource.includes('const TRANSFER_MEMO_ADMIN_SETTINGS_KEY = "transfer-memo-admin-settings-v1"'));
  assert.ok(workerSource.includes('function defaultTransferMemoAdminSettings()'));
  assert.ok(workerSource.includes('separationOfDuties: false'));
  assert.ok(workerSource.includes('allowPostApprovalEdit: false'));
  assert.ok(workerSource.includes('if (!isAdmin(auth.email, env, auth))'));
  assert.ok(workerSource.includes('إعدادات مذكرات التحويل مخصصة لمدير النظام فقط'));
  assert.ok(workerSource.includes('function isTransferMemoPostApprovalEditor(actor, settings)'));
  assert.ok(workerSource.includes('function transferMemoActionPermissionsForUser(username, internalPermissions, settings)'));
  assert.ok(workerSource.includes('permissions.postApprovalEdit === true'));
  assert.ok(memoUiSource.includes('id="memo-admin-settings-btn"'));
  assert.ok(memoUiSource.includes('id="memo-admin-settings-modal"'));
  assert.ok(memoUiSource.includes('data-memo-user-permission'));
  assert.ok(memoUiSource.includes('function beginPostApprovalMemoEdit()'));
  assert.ok(memoUiSource.includes('The memo API is the source of truth for access'));
  assert.ok(memoUiSource.includes('data.postApprovalEditReason=state.postApprovalEditReason'));
  assert.ok(memoUiSource.includes("state.postApprovalEditUnlocked=false;state.postApprovalEditReason='';\n state.memo=blankMemo();"));
  assert.ok(memoUiSource.includes('permissions.canEditAfterApproval===true'));
  assert.ok(cssSource.includes('/* System-administrator memo settings and approved-revision controls. */'));
});


test('transfer memo settings save iterates every control and persists individual user action grants',()=>{
  assert.ok(transferMemosPageSource.includes('assets/transfer-memos.js?v=63'));
  assert.ok(transferMemosPageSource.includes('assets/transfer-memos.css?v=47'));
  assert.ok(memoUiSource.includes("$$('[data-memo-admin-option]',host).forEach"));
  assert.ok(memoUiSource.includes("$$('[data-memo-admin-addon]',host).forEach"));
  assert.ok(memoUiSource.includes("$$('[data-memo-user-permission]',host).forEach"));
  assert.ok(memoUiSource.includes("request('/api/transfer-memo-admin-settings','PUT',{options:options,plannedAddons:plannedAddons,userPermissions:userPermissions})"));
  assert.ok(memoUiSource.includes('data-memo-user-action="\'+item[0]+\'"'));
  assert.ok(memoUiSource.includes("function memoActionAllowed(id,detailPermissions)"));
  assert.ok(workerSource.includes('const TRANSFER_MEMO_ACTION_PERMISSION_IDS = ['));
  assert.ok(workerSource.includes('function defaultTransferMemoActionPermissions()'));
  assert.ok(workerSource.includes('function cleanTransferMemoActionPermissions(input)'));
  assert.ok(workerSource.includes('const rawUserPermissions = body.userPermissions'));
  assert.ok(workerSource.includes('userPermissions,\n          updatedAt: new Date().toISOString()'));
  assert.ok(workerSource.includes('if (!isAdmin(auth.email, env, auth))'));
  assert.ok(workerSource.includes('"view", "create", "edit", "preview", "print", "copy"'));
  assert.ok(memoUiSource.includes("memoActionAllowed('print',permissions)"));
});

test('record-list cancel, delete and renumber buttons use the same individual action permissions',()=>{
  assert.ok(memoUiSource.includes("var canCancel=saved&&m.status!=='cancelled'&&memoActionAllowed('cancel')"));
  assert.ok(memoUiSource.includes("var canRenumber=saved&&memoActionAllowed('renumber')"));
  assert.ok(memoUiSource.includes("var canDelete=saved&&memoActionAllowed('delete')"));
  assert.ok(memoUiSource.includes("(canRenumber?'<button class=\"memo-btn memo-renumber\""));
  assert.ok(memoUiSource.includes("(canDelete?'<button class=\"memo-btn danger memo-delete-final\""));
  assert.ok(workerSource.includes('actionPermissions.cancel !== true'));
  assert.ok(workerSource.includes('actionPermissions.renumber !== true'));
  assert.ok(workerSource.includes('actionPermissions.delete !== true'));
});

test('printing is only exposed to a user with print permission after paper or electronic approval',()=>{
  assert.ok(memoUiSource.includes("var canPrint=hasSavedMemo&&isApprovedMemo&&memoActionAllowed('print',permissions)"));
  assert.ok(memoUiSource.includes("(canPrint?'<button class=\"memo-btn\" id=\"memo-print\""));
  assert.ok(memoUiSource.includes("if(!state.memo||!['approved','paper_approval'].includes(state.memo.status)||!memoActionAllowed('print'))"));
  assert.ok(memoUiSource.includes("['approved','paper_approval'].includes(state.memo.status)"));
});

test('delegated submit and paper approval require explicit store authorization',async()=>{
  const {store}=makeStore();
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  const outsider={key:'i:delegated',username:'delegated',displayName:'موظف مفوض',isAdmin:false};
  const deniedSubmit=await call(store,{command:'submit',id,actor:outsider});
  assert.equal(deniedSubmit.status,403);
  const allowedSubmit=await call(store,{command:'submit',id,actor:{...outsider,canSubmit:true}});
  assert.equal(allowedSubmit.status,200);
  assert.equal(allowedSubmit.body.memo.status,'pending_accounts');

  const second=await call(store,{command:'create',data:memoData,actor});
  const deniedPaper=await call(store,{command:'paperApprove',id:second.body.memo.id,actor:outsider});
  assert.equal(deniedPaper.status,403);
  const allowedPaper=await call(store,{command:'paperApprove',id:second.body.memo.id,actor:{...outsider,canPaperApprove:true}});
  assert.equal(allowedPaper.status,200);
  assert.equal(allowedPaper.body.memo.status,'paper_approval');
});

test('delegated cancel, renumber and delete require distinct explicit grants',async()=>{
  const {store}=makeStore();
  const outsider={key:'i:delegated-admin-actions',username:'delegated-admin-actions',displayName:'موظف مفوض',isAdmin:false};
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id,number=created.body.memo.number;
  const deniedCancel=await call(store,{command:'cancel',id,actor:outsider,reason:'إلغاء بطلب الإدارة'});
  assert.equal(deniedCancel.status,403);
  const allowedCancel=await call(store,{command:'cancel',id,actor:{...outsider,canCancel:true},reason:'إلغاء بطلب الإدارة'});
  assert.equal(allowedCancel.status,200);
  assert.equal(allowedCancel.body.memo.status,'cancelled');

  const second=await call(store,{command:'create',data:memoData,actor});
  const deniedRenumber=await call(store,{command:'renumber',id:second.body.memo.id,actor:outsider});
  assert.equal(deniedRenumber.status,403);
  const allowedRenumber=await call(store,{command:'renumber',id:second.body.memo.id,actor:{...outsider,canRenumber:true}});
  assert.equal(allowedRenumber.status,200);
  assert.notEqual(allowedRenumber.body.memo.number,second.body.memo.number);

  const third=await call(store,{command:'create',data:memoData,actor});
  const deniedDelete=await call(store,{command:'delete',id:third.body.memo.id,confirmationNumber:third.body.memo.number,adminAuthorized:true,actor:outsider});
  assert.equal(deniedDelete.status,403);
  const allowedDelete=await call(store,{command:'delete',id:third.body.memo.id,confirmationNumber:third.body.memo.number,adminAuthorized:true,actor:{...outsider,canDelete:true}});
  assert.equal(allowedDelete.status,200);
  assert.equal(allowedDelete.body.deleted.number,third.body.memo.number);
});

test('delegated revoke and return require explicit action grants in the memo store',async()=>{
  const {store}=makeStore();
  const editor={key:'i:delegated-revoke',username:'delegated-revoke',displayName:'مراجع مفوض',isAdmin:false};
  const created=await call(store,{command:'create',data:memoData,actor});
  const id=created.body.memo.id;
  const submitted=await call(store,{command:'submit',id,actor});
  assert.equal(submitted.status,200);
  const deniedRevoke=await call(store,{command:'revokeApproval',id,reason:'تصحيح بيانات',actor:editor});
  assert.equal(deniedRevoke.status,403);
  const allowedRevoke=await call(store,{command:'revokeApproval',id,reason:'تصحيح بيانات',actor:{...editor,canRevokeApproval:true}});
  assert.equal(allowedRevoke.status,200);
  assert.equal(allowedRevoke.body.memo.status,'draft');

  const second=await call(store,{command:'create',data:memoData,actor});
  await call(store,{command:'submit',id:second.body.memo.id,actor});
  const deniedReturn=await call(store,{command:'return',id:second.body.memo.id,stage:'accounts',reason:'استكمال بيانات',actor:editor});
  assert.equal(deniedReturn.status,403);
  const allowedReturn=await call(store,{command:'return',id:second.body.memo.id,stage:'accounts',reason:'استكمال بيانات',actor:{...editor,canReturn:true}});
  assert.equal(allowedReturn.status,200);
  assert.equal(allowedReturn.body.memo.status,'returned');
});

