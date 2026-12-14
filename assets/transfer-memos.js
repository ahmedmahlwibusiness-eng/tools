(function(){
'use strict';
var TG=window.TG,root=document.getElementById('transfer-memos-app');
if(!TG||!root)return;
var base=String(TG.C['رابط خادم الذكاء الاصطناعي']||'').replace(/\/+$/,'');
var state={token:'',actor:null,permissions:null,memos:[],memo:null,detailPermissions:null,kind:'single',rows:[],form:null,signatureStage:'',signatureCanvas:null,signatureContext:null,drawing:false,hasInk:false,beneficiaryRow:0,searchTimer:null};
var STAGES=[
 {id:'accounts',title:'الحسابات المالية'},
 {id:'audit',title:'المراجعة والتدقيق'},
 {id:'finance',title:'الإدارة المالية'},
 {id:'management',title:'الإدارة'}
];
var STATUS={
 draft:'مسودة',returned:'معادة للتعديل',pending_accounts:'بانتظار الحسابات المالية',
 pending_audit:'بانتظار المراجعة والتدقيق',pending_finance:'بانتظار الإدارة المالية',
 pending_management:'بانتظار اعتماد الإدارة',approved:'معتمدة'
};
function $(s,scope){return (scope||root).querySelector(s)}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function dateNow(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function hijriDate(value){try{return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{day:'numeric',month:'long',year:'numeric'}).format(new Date(String(value||dateNow())+'T00:00:00'))}catch(e){return ''}}
function notify(message,bad){TG.toast(message);var status=$('#memo-status');if(status){status.hidden=false;status.textContent=message;status.className='memo-status'+(bad?' bad':' good')}}
async function request(path,method,data){
 if(!base)throw new Error('رابط خادم مركز الأدوات غير مضبوط.');
 var token=await TG.getIdToken();if(!token){TG.goLogin();throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً.')}
 var headers={'Authorization':'Bearer '+token,'Accept':'application/json'};
 var options={method:method||'GET',headers:headers,cache:'no-store'};
 if(data!==undefined){headers['Content-Type']='application/json';options.body=JSON.stringify(data)}
 var response=await fetch(base+path,options),payload=await response.json().catch(function(){return{}});
 if(!response.ok)throw new Error(payload.error&&payload.error.message||'تعذّر تنفيذ الطلب ('+response.status+').');
 return payload;
}
function blankRow(){return {id:'',name:'',phone:'',amount:'',currency:'YER',amountWords:'',statement:''}}
function blankMemo(){return {id:'',number:'',kind:'single',date:dateNow(),correspondingDate:hijriDate(dateNow()),toDepartment:'الإدارة العامة',subject:'طلب تحويل',greeting:'تحية طيبة وبعد ...',introduction:'بالإشارة للموضوع أعلاه يرجى التحويل حسب البيانات التالية:',notes:'',rows:[blankRow()],status:'draft',signatures:{},events:[],createdBy:null,createdAt:'',updatedBy:null,updatedAt:''}}
function actorName(actor){return actor&&actor.displayName||actor&&actor.username||actor&&actor.email||'—'}
function statusBadge(status){return '<span class="memo-state">'+esc(STATUS[status]||status||'—')+'</span>'}
function appShell(){
 root.innerHTML=
 '<div class="memo-app">'+
  '<header class="memo-app-head">'+
   '<div class="memo-app-title"><h1>مذكرات التحويل</h1><p>إعداد المذكرات المفردة والمتعددة ومتابعة التوقيعات.</p></div>'+
   '<div class="memo-actions"><button class="memo-btn" type="button" id="memo-list-btn">سجل المذكرات</button><button class="memo-btn primary" type="button" id="memo-new-btn" '+(state.permissions&&state.permissions.canCreate?'':'hidden')+'>＋ مذكرة جديدة</button></div>'+
  '</header>'+
  '<div id="memo-status" class="memo-status" hidden role="status" aria-live="polite"></div>'+
  '<section id="memo-screen"></section>'+
 '</div>'+
 '<div class="memo-modal-backdrop" id="memo-sign-modal" hidden><div class="memo-modal" role="dialog" aria-modal="true" aria-labelledby="memo-sign-title">'+
  '<h3 id="memo-sign-title">التوقيع الإلكتروني</h3><p class="memo-muted">ارسم توقيعك داخل المربع باستخدام الماوس أو إصبعك أو القلم الإلكتروني.</p>'+
  '<canvas id="memo-sign-canvas" class="memo-sign-canvas" width="1200" height="360"></canvas>'+
  '<div class="memo-actions"><button class="memo-btn" type="button" id="memo-sign-clear">مسح التوقيع</button><button class="memo-btn" type="button" id="memo-sign-cancel">إلغاء</button><button class="memo-btn primary" type="button" id="memo-sign-save">اعتماد التوقيع</button></div>'+
 '</div></div>'+
 '<div class="memo-modal-backdrop" id="memo-beneficiary-modal" hidden><div class="memo-modal" role="dialog" aria-modal="true" aria-labelledby="memo-beneficiary-title">'+
  '<h3 id="memo-beneficiary-title">استرجاع بيانات مستفيد سابق</h3><input id="memo-beneficiary-search" type="search" placeholder="ابحث بالاسم أو رقم الجوال..." autocomplete="off">'+
  '<div id="memo-beneficiary-results" class="memo-beneficiary-results"></div>'+
  '<div class="memo-actions"><button class="memo-btn" type="button" id="memo-beneficiary-close">إغلاق</button></div>'+
 '</div></div>';
 $('#memo-new-btn').addEventListener('click',function(){openNew()});
 $('#memo-list-btn').addEventListener('click',function(){loadList()});
 $('#memo-sign-cancel').addEventListener('click',closeSignModal);
 $('#memo-sign-clear').addEventListener('click',clearSignature);
 $('#memo-sign-save').addEventListener('click',saveSignature);
 $('#memo-beneficiary-close').addEventListener('click',function(){$('#memo-beneficiary-modal').hidden=true});
 $('#memo-beneficiary-search').addEventListener('input',searchBeneficiaries);
}
function renderList(){
 var screen=$('#memo-screen');
 var items=state.memos||[];
 var html='<div class="memo-list-tools memo-no-print"><input id="memo-filter" type="search" placeholder="ابحث برقم المذكرة أو اسم المستفيد أو المدخل..."><button class="memo-btn" id="memo-refresh" type="button">تحديث</button></div>';
 html+='<div class="memo-list" id="memo-list-items">';
 if(!items.length)html+='<div class="auth-card">لا توجد مذكرات محفوظة حتى الآن. ابدأ بإنشاء مذكرة جديدة.</div>';
 items.forEach(function(m){
  var names=(m.rows||[]).slice(0,2).map(function(r){return r.name}).filter(Boolean).join('، ');
  var extra=(m.rows||[]).length>2?' +' + ((m.rows||[]).length-2):'';
  html+='<article class="memo-list-row"><div class="memo-list-main"><strong>مذكرة رقم '+esc(m.number)+'</strong><small>'+esc(m.subject)+' · '+esc(names||'بدون اسم مستفيد')+esc(extra)+'</small></div><div class="memo-list-meta">'+esc(m.date||'')+' · '+esc(m.kind==='multiple'?'تحويل متعدد':'تحويل مفرد')+'</div>'+statusBadge(m.status)+'<button class="memo-btn" type="button" data-open-memo="'+esc(m.id)+'">فتح</button></article>';
 });
 html+='</div>';
 screen.innerHTML=html;
 $('#memo-refresh').addEventListener('click',loadList);
 $('#memo-filter').addEventListener('input',function(){
  var q=this.value.trim().toLocaleLowerCase('ar');
  $$('.memo-list-row',screen).forEach(function(row){row.hidden=!row.textContent.toLocaleLowerCase('ar').includes(q)});
 });
 $$('[data-open-memo]',screen).forEach(function(btn){btn.addEventListener('click',function(){openMemo(btn.getAttribute('data-open-memo'))})});
}
function $$(s,scope){return Array.prototype.slice.call((scope||root).querySelectorAll(s))}
async function loadList(){
 try{
  var data=await request('/api/transfer-memos','GET');
  state.memos=data.memos||[];state.permissions=data.permissions||state.permissions;state.actor=data.permissions&&data.permissions.actor||state.actor;
  renderList();var status=$('#memo-status');if(status)status.hidden=true;
 }catch(error){notify(error.message,true)}
}
function field(label,name,value,opts){
 opts=opts||{};
 return '<label class="memo-field '+(opts.wide?'wide':'')+'"><span>'+esc(label)+'</span>'+
  (opts.textarea?'<textarea data-memo-field="'+esc(name)+'" '+(opts.disabled?'disabled':'')+' placeholder="'+esc(opts.placeholder||'')+'">'+esc(value)+'</textarea>':
  '<input data-memo-field="'+esc(name)+'" type="'+esc(opts.type||'text')+'" value="'+esc(value)+'" '+(opts.disabled?'disabled':'')+' placeholder="'+esc(opts.placeholder||'')+'">')+
 '</label>';
}
function currencyOptions(value){
 return [['YER','ريال يمني'],['SAR','ريال سعودي'],['USD','دولار أمريكي'],['AED','درهم إماراتي'],['EUR','يورو']].map(function(pair){return '<option value="'+pair[0]+'" '+(value===pair[0]?'selected':'')+'>'+pair[1]+'</option>'}).join('');
}
function renderRows(m,editable){
 var rows=m.rows||[blankRow()];
 if(m.kind==='multiple'){
  var html='<div class="memo-toolbar memo-no-print"><strong class="memo-label">بيانات المستفيدين</strong><button class="memo-btn" id="memo-add-row" type="button" '+(editable?'':'disabled')+'>＋ إضافة مستفيد</button><button class="memo-btn" id="memo-recall" type="button" '+(editable?'':'disabled')+'>استرجاع بيانات سابقة</button></div>';
  html+='<table class="memo-multi-table"><thead><tr><th>#</th><th class="memo-col-name">الاسم</th><th class="memo-col-phone">رقم الجوال</th><th class="memo-col-amount">المبلغ</th><th class="memo-col-currency">العملة</th><th class="memo-col-statement">البيان</th><th class="memo-col-recall"></th><th class="memo-col-remove"></th></tr></thead><tbody>';
  rows.forEach(function(row,i){html+='<tr data-memo-row="'+i+'"><td>'+(i+1)+'</td>'+
   '<td><input data-row-field="name" value="'+esc(row.name)+'" placeholder="اسم المستفيد" '+(editable?'':'disabled')+'></td>'+
   '<td><input data-row-field="phone" value="'+esc(row.phone)+'" placeholder="الجوال" '+(editable?'':'disabled')+'></td>'+
   '<td><input data-row-field="amount" type="number" min="0" step="0.01" value="'+esc(row.amount)+'" placeholder="0" '+(editable?'':'disabled')+'></td>'+
   '<td><select data-row-field="currency" '+(editable?'':'disabled')+'>'+currencyOptions(row.currency||'YER')+'</select></td>'+
   '<td><input data-row-field="statement" value="'+esc(row.statement)+'" placeholder="البيان" '+(editable?'':'disabled')+'></td>'+
   '<td class="memo-no-print">'+(editable?'<button class="memo-row-recall" type="button" data-recall-row="'+i+'" aria-label="استرجاع بيانات سابقة">↶</button>':'')+'</td>'+
   '<td class="memo-no-print">'+(editable?'<button class="memo-row-remove" type="button" data-remove-row="'+i+'" aria-label="حذف المستفيد">×</button>':'')+'</td></tr>'});
  html+='</tbody></table>';
  html+='<div class="memo-total" id="memo-totals"></div>';
  return html;
 }
 var row=rows[0]||blankRow();
 return '<div class="memo-toolbar memo-no-print"><strong class="memo-label">بيانات التحويل</strong><button class="memo-btn" id="memo-recall" type="button" '+(editable?'':'disabled')+'>استرجاع بيانات سابقة</button></div>'+
  '<div class="memo-single-fields">'+
  field('الاسم','row-name',row.name,{disabled:!editable})+
  field('رقم الجوال','row-phone',row.phone,{disabled:!editable,type:'tel'})+
  field('المبلغ رقمًا','row-amount',row.amount,{disabled:!editable,type:'number'})+
  '<label class="memo-field"><span>العملة</span><select data-memo-field="row-currency" '+(editable?'':'disabled')+'>'+currencyOptions(row.currency||'YER')+'</select></label>'+
  field('المبلغ كتابةً','row-amountWords',row.amountWords,{disabled:!editable,wide:true})+
  field('البيان','row-statement',row.statement,{disabled:!editable,wide:true,textarea:true})+
  '</div>';
}
function renderSignatureBoxes(m,permissions){
 var current=permissions.currentStage||currentStageFromStatus(m.status);
 var signatures=m.signatures||{};
 var html='<div class="memo-signatures">';
 STAGES.forEach(function(stage){
  var sig=signatures[stage.id],canSign=!!(permissions.signStages&&permissions.signStages[stage.id]&&current===stage.id);
  html+='<div class="memo-signature-box"><div class="memo-signature-title">'+esc(stage.title)+'</div>';
  if(sig&&sig.data)html+='<img class="memo-signature-image" src="'+sig.data+'" alt="توقيع '+esc(sig.displayName)+'"><div class="memo-signature-name">'+esc(sig.displayName)+'</div><div class="memo-signature-date">'+esc(formatDateTime(sig.signedAt))+'</div>';
  else if(canSign)html+='<div class="memo-signature-placeholder">بانتظار التوقيع</div><button class="memo-sign-button memo-no-print" type="button" data-sign-stage="'+stage.id+'">✍ توقيع واعتماد</button>';
  else html+='<div class="memo-signature-placeholder">'+(current===stage.id?'بانتظار اعتماد المسؤول':'لم يتم الاعتماد بعد')+'</div>';
  html+='</div>';
 });
 html+='</div>';
 return html;
}
function formatDateTime(value){
 if(!value)return '—';var d=new Date(value);if(Number.isNaN(d.getTime()))return String(value);
 try{return new Intl.DateTimeFormat('ar',{dateStyle:'short',timeStyle:'short'}).format(d)}catch(e){return d.toLocaleString()}
}
function currentStageFromStatus(status){var map={pending_accounts:'accounts',pending_audit:'audit',pending_finance:'finance',pending_management:'management'};return map[status]||''}
function printMemo(){
 var m=Object.assign({},state.memo||blankMemo(),readFormData());
 m.number=(state.memo&&state.memo.number)||'يحدد عند الحفظ';
 m.signatures=(state.memo&&state.memo.signatures)||{};
 m.createdBy=(state.memo&&state.memo.createdBy)||state.actor;
 m.updatedBy=(state.memo&&state.memo.updatedBy)||state.actor;
 m.createdAt=(state.memo&&state.memo.createdAt)||'';
 m.updatedAt=(state.memo&&state.memo.updatedAt)||'';
 var rows=Array.isArray(m.rows)?m.rows:[];
 var chunks=[];
 if(m.kind==='multiple'){
  for(var i=0;i<rows.length;i+=8)chunks.push(rows.slice(i,i+8));
  if(!chunks.length)chunks=[[]];
 }else chunks=[rows.slice(0,1)];
 var totals={};
 rows.forEach(function(row){var key=row.currency||'YER';totals[key]=(totals[key]||0)+(Number(row.amount)||0)});
 var totalsHtml=Object.keys(totals).sort().map(function(key){
  return '<span>إجمالي '+esc(currencyLabel(key))+': '+totals[key].toLocaleString('en-US',{maximumFractionDigits:2})+'</span>';
 }).join('');
 var printRoot=document.createElement('div');
 printRoot.className='memo-print-root';printRoot.id='memo-print-root';
 chunks.forEach(function(pageRows,pageIndex){
  var first=pageIndex===0,last=pageIndex===chunks.length-1;
  var html='<article class="memo-sheet memo-print-sheet">'+
   '<img class="memo-letterhead" src="assets/transfer-memo-letterhead.webp" alt="">'+
   '<div class="memo-doc-title"><h2>مذكرة تحويل'+(first?'':' - تكملة')+'</h2><div class="memo-doc-number">مذكرة رقم: '+esc(m.number)+'</div></div>'+
   '<div class="memo-doc-meta"><div><strong>التاريخ:</strong> '+esc(m.date||'')+'</div>'+
   '<div><strong>الموافق:</strong> '+esc(m.correspondingDate||hijriDate(m.date))+'</div>'+
   '<div><strong>نوع التحويل:</strong> '+(m.kind==='multiple'?'تحويل متعدد':'تحويل مفرد')+'</div>'+
   '<div><strong>الصفحة:</strong> '+(pageIndex+1)+' / '+chunks.length+'</div></div>';
  if(first){
   html+='<div class="memo-doc-to"><strong>الإخوة/</strong><span>'+esc(m.toDepartment||'الإدارة العامة')+'</span><strong>المحترمين</strong></div>'+
    '<p class="memo-doc-paragraph">'+esc(m.greeting||'تحية طيبة وبعد ...')+'</p>'+
    '<div class="memo-doc-subject"><strong>الموضوع/</strong><span>'+esc(m.subject||'طلب تحويل')+'</span></div>'+
    '<p class="memo-doc-paragraph">'+esc(m.introduction||'بالإشارة للموضوع أعلاه يرجى التحويل حسب البيانات التالية:')+'</p>';
  }else{
   html+='<p class="memo-doc-paragraph">تكملة بيانات المستفيدين في مذكرة التحويل رقم '+esc(m.number)+'.</p>';
  }
  if(m.kind==='multiple'){
   html+='<table class="memo-multi-table"><thead><tr><th>#</th><th>الاسم</th><th>رقم الجوال</th><th>المبلغ</th><th>العملة</th><th>البيان</th></tr></thead><tbody>';
   pageRows.forEach(function(row,offset){
    html+='<tr><td>'+(pageIndex*8+offset+1)+'</td><td>'+esc(row.name)+'</td><td>'+esc(row.phone)+'</td>'+
     '<td>'+esc(Number(row.amount||0).toLocaleString('en-US',{maximumFractionDigits:2}))+'</td>'+
     '<td>'+esc(currencyLabel(row.currency))+'</td><td>'+esc(row.statement)+'</td></tr>';
   });
   html+='</tbody></table>';
  }else{
   var row=pageRows[0]||blankRow();
   html+='<div class="memo-single-fields memo-print-single">'+
    '<div><strong>الاسم:</strong> '+esc(row.name)+'</div><div><strong>رقم الجوال:</strong> '+esc(row.phone)+'</div>'+
    '<div><strong>المبلغ:</strong> '+esc(Number(row.amount||0).toLocaleString('en-US',{maximumFractionDigits:2}))+' '+esc(currencyLabel(row.currency))+'</div>'+
    '<div><strong>المبلغ كتابةً:</strong> '+esc(row.amountWords)+'</div>'+
    '<div class="wide"><strong>البيان:</strong> '+esc(row.statement)+'</div></div>';
  }
  if(last){
   if(m.kind==='multiple')html+='<div class="memo-total">'+totalsHtml+'</div>';
   if(m.notes)html+='<div class="memo-print-notes"><strong>ملاحظة / ملاحظات:</strong> '+esc(m.notes)+'</div>';
   html+='<p class="memo-doc-paragraph">شاكرين تعاونكم.</p>'+
    '<div class="memo-audit-line"><span>مدخل السجل: '+esc(actorName(m.createdBy))+'</span>'+
    '<span>تاريخ الإدخال: '+esc(m.createdAt?formatDateTime(m.createdAt):'—')+'</span>'+
    '<span>المعدّل: '+esc(actorName(m.updatedBy))+'</span>'+
    '<span>تاريخ التعديل: '+esc(m.updatedAt?formatDateTime(m.updatedAt):'—')+'</span></div>'+
    '<div class="memo-signatures">';
   STAGES.forEach(function(stage){
    var sig=m.signatures&&m.signatures[stage.id];
    html+='<div class="memo-signature-box"><div class="memo-signature-title">'+esc(stage.title)+'</div>'+
     (sig&&sig.data
      ? '<img class="memo-signature-image" src="'+sig.data+'" alt="توقيع '+esc(sig.displayName)+'"><div class="memo-signature-name">'+esc(sig.displayName)+'</div><div class="memo-signature-date">'+esc(formatDateTime(sig.signedAt))+'</div>'
      : '<div class="memo-signature-placeholder">بانتظار الاعتماد</div>')+
     '</div>';
   });
   html+='</div>';
  }
  html+='<div class="memo-sheet-bottom"><span>جميع الحقوق محفوظة · عالم الصلب للصناعات الحديدية</span>'+
   '<span>مذكرة رقم: '+esc(m.number)+'</span></div></article>';
  printRoot.insertAdjacentHTML('beforeend',html);
 });
 document.body.appendChild(printRoot);
 var cleanup=function(){
  if(printRoot&&printRoot.parentNode)printRoot.remove();
  window.removeEventListener('afterprint',cleanup);
 };
 window.addEventListener('afterprint',cleanup);
 window.setTimeout(function(){window.print();window.setTimeout(cleanup,60000)},150);
}

function updateTotals(){
 var area=$('#memo-totals');if(!area)return;
 var sums={};
 $$('[data-memo-row]').forEach(function(row){
  var amount=Number(row.querySelector('[data-row-field="amount"]').value)||0;
  var currency=row.querySelector('[data-row-field="currency"]').value||'YER';
  sums[currency]=(sums[currency]||0)+amount;
 });
 area.innerHTML=Object.keys(sums).sort().map(function(k){return '<span>الإجمالي '+currencyLabel(k)+': '+sums[k].toLocaleString('en-US',{maximumFractionDigits:2})+'</span>'}).join('');
}
function currencyLabel(code){return ({YER:'ريال يمني',SAR:'ريال سعودي',USD:'دولار أمريكي',AED:'درهم إماراتي',EUR:'يورو'})[code]||code}
function renderEditor(){
 var m=state.memo||blankMemo(),permissions=state.detailPermissions||{signStages:state.permissions&&state.permissions.signStages||{},isAdmin:false};
 var editable=permissions.canEdit!==false&&['draft','returned'].includes(m.status);
 var screen=$('#memo-screen');
 var statusHtml=m.id?statusBadge(m.status):'<span class="memo-state">مذكرة جديدة · لم تحفظ بعد</span>';
 var rowHtml=renderRows(m,editable);
 var meta='<div class="memo-audit-line">'+
  '<span>مدخل السجل: '+esc(actorName(m.createdBy||state.actor))+'</span>'+
  '<span>تاريخ الإدخال: '+esc(m.createdAt?formatDateTime(m.createdAt):'يحدد عند الحفظ')+'</span>'+
  '<span>المعدّل: '+esc(actorName(m.updatedBy||state.actor))+'</span>'+
  '<span>تاريخ التعديل: '+esc(m.updatedAt?formatDateTime(m.updatedAt):'—')+'</span></div>';
 var signatures=renderSignatureBoxes(m,permissions);
 var history='<details class="memo-event-log memo-no-print"><summary>سجل المذكرة والتعديلات والاعتمادات</summary><div class="memo-event-list">'+(m.events||[]).slice().reverse().map(function(e){return '<div class="memo-event"><strong>'+esc(e.action)+'</strong><span>'+esc(e.actor)+' · '+esc(formatDateTime(e.at))+'</span><span>'+esc(e.details||'')+'</span></div>'}).join('')+'</div></details>';
 screen.innerHTML=
 '<div class="memo-editor">'+
  '<div class="memo-editor-toolbar memo-no-print"><div class="memo-actions"><button class="memo-btn" id="memo-back" type="button">← سجل المذكرات</button>'+statusHtml+'</div>'+
   '<div class="memo-actions">'+
    (editable?'<button class="memo-btn" id="memo-save" type="button">حفظ المسودة</button><button class="memo-btn primary" id="memo-submit" type="button">إرسال للاعتمادات</button>':'')+
    '<button class="memo-btn" id="memo-print" type="button">طباعة / حفظ PDF</button>'+
    (m.status&&m.status.indexOf('pending_')===0&&permissions.currentStage&&permissions.signStages&&permissions.signStages[permissions.currentStage]?'<button class="memo-btn danger" id="memo-return" type="button">إرجاع للتعديل</button>':'')+
   '</div></div>'+
  '<div class="memo-sheet-wrap"><article class="memo-sheet" id="memo-sheet">'+
   '<img class="memo-letterhead" src="assets/transfer-memo-letterhead.webp" alt="" aria-hidden="true"><div class="memo-doc-title"><h2>مذكرة تحويل</h2><div class="memo-doc-number">مذكرة رقم: '+esc(m.number||'يحدد عند الحفظ')+'</div></div>'+
   '<div class="memo-doc-meta">'+
    '<label class="memo-field"><span>التاريخ</span><input data-memo-field="date" type="date" value="'+esc(m.date||dateNow())+'" '+(editable?'':'disabled')+'></label>'+
    '<div class="memo-field"><span>الموافق</span><strong id="memo-hijri-date" class="memo-hijri-date">'+esc(m.correspondingDate||hijriDate(m.date))+'</strong></div>'+
    '<div class="memo-field"><span>نوع التحويل</span><div class="memo-kind-switch memo-no-print"><button class="memo-kind-btn '+(m.kind==='single'?'active':'')+'" data-kind="single" type="button" '+(editable?'':'disabled')+'>تحويل مفرد</button><button class="memo-kind-btn '+(m.kind==='multiple'?'active':'')+'" data-kind="multiple" type="button" '+(editable?'':'disabled')+'>تحويل متعدد</button></div><div class="memo-only-print">'+(m.kind==='multiple'?'تحويل متعدد':'تحويل مفرد')+'</div></div>'+
   '</div>'+
   '<div class="memo-doc-to"><strong>الإخوة/</strong>'+field('الإدارة','toDepartment',m.toDepartment,{disabled:!editable})+'<strong>المحترمين</strong></div>'+
   '<p class="memo-doc-paragraph">'+esc(m.greeting||'تحية طيبة وبعد ...')+'</p>'+
   '<div class="memo-doc-subject"><strong>الموضوع/</strong>'+field('الموضوع','subject',m.subject,{disabled:!editable})+'</div>'+
   '<p class="memo-doc-paragraph">'+esc(m.introduction||'بالإشارة للموضوع أعلاه يرجى التحويل حسب البيانات التالية:')+'</p>'+
   '<div id="memo-row-area">'+rowHtml+'</div>'+
   '<div class="memo-field"><span>ملاحظة / ملاحظات</span><textarea data-memo-field="notes" '+(editable?'':'disabled')+'>'+esc(m.notes||'')+'</textarea></div>'+
   '<p class="memo-doc-paragraph">شاكرين تعاونكم.</p>'+
   meta+signatures+
   '<div class="memo-sheet-bottom"><span>جميع الحقوق محفوظة · عالم الصلب للصناعات الحديدية</span><span>رقم المذكرة: '+esc(m.number||'—')+'</span></div>'+
  '</article></div>'+history+
 '</div>';
 $('#memo-back').addEventListener('click',loadList);
 var print=$('#memo-print');print.addEventListener('click',printMemo);
 $$('[data-kind]').forEach(function(btn){btn.addEventListener('click',function(){if(!editable)return;var data=readFormData();data.kind=btn.dataset.kind;if(data.kind==='single')data.rows=[data.rows[0]||blankRow()];else if(data.rows.length<1)data.rows=[blankRow()];state.memo=Object.assign({},m,data);renderEditor()})});
 var add=$('#memo-add-row');if(add)add.addEventListener('click',function(){var data=readFormData();data.rows.push(blankRow());state.memo=Object.assign({},m,data);renderEditor()});
 $$('[data-remove-row]').forEach(function(btn){btn.addEventListener('click',function(){var data=readFormData();data.rows.splice(Number(btn.dataset.removeRow),1);if(!data.rows.length)data.rows.push(blankRow());state.memo=Object.assign({},m,data);renderEditor()})});
 $$('[data-row-field="amount"],[data-row-field="currency"]').forEach(function(input){input.addEventListener('input',updateTotals);input.addEventListener('change',updateTotals)});
 $('[data-recall-row]').forEach(function(button){button.addEventListener('click',function(){state.beneficiaryRow=Number(button.dataset.recallRow)||0;openBeneficiaryPicker()})});
 $('[data-recall-row]').forEach(function(button){button.addEventListener('click',function(){state.beneficiaryRow=Number(button.dataset.recallRow)||0;openBeneficiaryPicker()})});
 var recall=$('#memo-recall');if(recall)recall.addEventListener('click',function(){state.beneficiaryRow=0;openBeneficiaryPicker()});
 var dateInput=$('[data-memo-field="date"]');if(dateInput)dateInput.addEventListener('change',function(){var label=$('#memo-hijri-date');if(label)label.textContent=hijriDate(dateInput.value)});
 $$('[data-sign-stage]').forEach(function(btn){btn.addEventListener('click',function(){openSignModal(btn.dataset.signStage)})});
 var save=$('#memo-save');if(save)save.addEventListener('click',saveDraft);
 var submit=$('#memo-submit');if(submit)submit.addEventListener('click',submitMemo);
 var ret=$('#memo-return');if(ret)ret.addEventListener('click',returnMemo);
 updateTotals();
}
function readFormData(){
 var m=state.memo||blankMemo();
 function value(name){var el=$('[data-memo-field="'+name+'"]');return el?el.value:''}
 var currentDate=value('date')||m.date;
 var data={kind:m.kind||'single',date:currentDate,correspondingDate:hijriDate(currentDate),toDepartment:value('toDepartment')||m.toDepartment,subject:value('subject')||m.subject,greeting:m.greeting,introduction:m.introduction,notes:value('notes'),rows:[]};
 if(data.kind==='multiple'){
  $$('[data-memo-row]').forEach(function(row){var get=function(k){var el=row.querySelector('[data-row-field="'+k+'"]');return el?el.value:''};
   data.rows.push({id:'',name:get('name'),phone:get('phone'),amount:get('amount'),currency:get('currency'),statement:get('statement'),amountWords:''});
  });
 }else{
  data.rows=[{id:'',name:value('row-name'),phone:value('row-phone'),amount:value('row-amount'),currency:value('row-currency')||'YER',amountWords:value('row-amountWords'),statement:value('row-statement')}];
 }
 return data;
}
async function saveDraft(){
 try{
  var data=readFormData(),result;
  if(!state.memo.id)result=await request('/api/transfer-memos','POST',data);
  else result=await request('/api/transfer-memos/'+encodeURIComponent(state.memo.id),'PUT',data);
  state.memo=result.memo;
  state.detailPermissions={canEdit:true,canSubmit:true,signStages:state.permissions.signStages,isAdmin:state.permissions.isAdmin};
  notify('تم حفظ المذكرة رقم '+state.memo.number+' بنجاح.');
  renderEditor();return true;
 }catch(error){notify(error.message,true);return false}
}
async function submitMemo(){
 try{
  if(['draft','returned'].includes(state.memo.status)){
   var saved=await saveDraft();if(!saved)return;
  }else if(!state.memo.id)return;
  var result=await request('/api/transfer-memos/'+encodeURIComponent(state.memo.id)+'/submit','POST',{});
  state.memo=result.memo;state.detailPermissions=await loadMemoPermissions();
  notify('أُرسلت المذكرة إلى الحسابات المالية للمراجعة.');
  renderEditor();
 }catch(error){notify(error.message,true)}
}
async function loadMemoPermissions(){
 var data=await request('/api/transfer-memos','GET');
 state.permissions=data.permissions||state.permissions;
 return {signStages:state.permissions.signStages,isAdmin:state.permissions.isAdmin,canEdit:false,canSubmit:false};
}
async function openNew(){
 state.memo=blankMemo();state.detailPermissions={canEdit:true,canSubmit:true,signStages:state.permissions&&state.permissions.signStages||{},isAdmin:state.permissions&&state.permissions.isAdmin};
 renderEditor();
}
async function openMemo(id){
 try{
  var data=await request('/api/transfer-memos/'+encodeURIComponent(id),'GET');
  state.memo=data.memo;state.detailPermissions=data.permissions;renderEditor();
 }catch(error){notify(error.message,true)}
}
function openSignModal(stage){
 state.signatureStage=stage;state.hasInk=false;
 var modal=$('#memo-sign-modal'),canvas=$('#memo-sign-canvas');
 modal.hidden=false;canvas.width=1200;canvas.height=360;
 var ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);ctx.strokeStyle='#102c45';ctx.lineWidth=5;ctx.lineCap='round';ctx.lineJoin='round';
 state.signatureCanvas=canvas;state.signatureContext=ctx;
 var point=function(e){var r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height}};
 canvas.onpointerdown=function(e){state.drawing=true;state.hasInk=true;canvas.setPointerCapture(e.pointerId);var p=point(e);ctx.beginPath();ctx.moveTo(p.x,p.y)};
 canvas.onpointermove=function(e){if(!state.drawing)return;var p=point(e);ctx.lineTo(p.x,p.y);ctx.stroke()};
 canvas.onpointerup=canvas.onpointercancel=function(){state.drawing=false};
}
function closeSignModal(){$('#memo-sign-modal').hidden=true;state.signatureStage='';state.drawing=false}
function clearSignature(){if(!state.signatureContext)return;state.signatureContext.clearRect(0,0,state.signatureCanvas.width,state.signatureCanvas.height);state.hasInk=false}
async function saveSignature(){
 if(!state.hasInk){notify('ارسم التوقيع قبل الاعتماد.',true);return}
 var button=$('#memo-sign-save');button.disabled=true;
 try{
  var result=await request('/api/transfer-memos/'+encodeURIComponent(state.memo.id)+'/sign','POST',{signatureData:state.signatureCanvas.toDataURL('image/png')});
  state.memo=result.memo;state.detailPermissions=await loadMemoPermissions();closeSignModal();notify('تم حفظ التوقيع والانتقال إلى مرحلة الاعتماد التالية.');renderEditor();
 }catch(error){notify(error.message,true)}
 finally{button.disabled=false}
}
async function returnMemo(){
 var reason=window.prompt('اكتب سبب إعادة المذكرة للمنشئ:','يرجى مراجعة بيانات التحويل.');
 if(!reason)return;
 try{var result=await request('/api/transfer-memos/'+encodeURIComponent(state.memo.id)+'/return','POST',{reason:reason});state.memo=result.memo;if(state.detailPermissions)state.detailPermissions.currentStage='';notify('تم إرجاع المذكرة للمنشئ مع تسجيل السبب.');renderEditor()}
 catch(error){notify(error.message,true)}
}
function openBeneficiaryPicker(){
 var modal=$('#memo-beneficiary-modal');modal.hidden=false;$('#memo-beneficiary-search').value='';$('#memo-beneficiary-search').focus();$('#memo-beneficiary-results').innerHTML='<div class="memo-muted">اكتب اسم المستفيد أو رقم جواله للبحث في البيانات السابقة.</div>';
}
function searchBeneficiaries(){
 var input=$('#memo-beneficiary-search'),q=input.value.trim();
 clearTimeout(state.searchTimer);
 state.searchTimer=setTimeout(async function(){
  var box=$('#memo-beneficiary-results');
  if(q.length<2){box.innerHTML='<div class="memo-muted">اكتب حرفين على الأقل.</div>';return}
  box.innerHTML='<div class="memo-muted">جارٍ البحث…</div>';
  try{
   var result=await request('/api/transfer-memos/beneficiaries?q='+encodeURIComponent(q),'GET');
   var items=result.beneficiaries||[];
   if(!items.length){box.innerHTML='<div class="memo-muted">لا توجد بيانات سابقة مطابقة.</div>';return}
   box.innerHTML=items.map(function(item,i){return '<button class="memo-beneficiary-item" type="button" data-beneficiary-index="'+i+'"><span><strong>'+esc(item.name||'بدون اسم')+'</strong><br><small>'+esc(item.phone||'')+' · '+esc(currencyLabel(item.currency))+'</small></span><span>اختيار</span></button>'}).join('');
   $$('[data-beneficiary-index]',box).forEach(function(btn){btn.addEventListener('click',function(){var item=items[Number(btn.dataset.beneficiaryIndex)];applyBeneficiary(item);modalClose()})});
  }catch(error){box.textContent=error.message}
 },250);
}
function modalClose(){$('#memo-beneficiary-modal').hidden=true}
function applyBeneficiary(item){
 if(!item)return;
 var data=readFormData();
 var row=data.rows[state.beneficiaryRow]||data.rows[0]||blankRow();
 row.name=item.name||row.name;row.phone=item.phone||row.phone;
 row.currency=item.currency||row.currency;row.amount=item.amount||row.amount;
 row.amountWords=item.amountWords||row.amountWords;row.statement=item.statement||row.statement;
 data.rows[state.beneficiaryRow]=row;
 state.memo=Object.assign({},state.memo,data);
 renderEditor();
}
async function boot(){
 if(!base){root.innerHTML='<div class="auth-card">عنوان خادم مركز الأدوات غير مضبوط.</div>';return}
 try{
  var access=await request('/api/permissions','GET');
  if(!access.tools||access.tools.transfer_memos!==true){root.innerHTML='<div class="auth-card"><h2>مذكرات التحويل غير متاحة لحسابك</h2><p>اطلب من مدير النظام منحك صلاحية استخدام الأداة.</p><a class="memo-btn" href="./">العودة للأدوات</a></div>';return}
  var data=await request('/api/transfer-memos','GET');
  state.permissions=data.permissions||{signStages:{},isAdmin:false};state.actor=state.permissions.actor;state.memos=data.memos||[];
  appShell();
  var memoId=new URLSearchParams(window.location.search).get('memo');
  if(memoId)await openMemo(memoId);else renderList();
 }catch(error){root.innerHTML='<div class="auth-card"><h2>تعذّر فتح مذكرات التحويل</h2><p>'+esc(error.message)+'</p><a class="memo-btn" href="./">العودة للأدوات</a></div>'}
}
TG.gate(root,boot);
})();