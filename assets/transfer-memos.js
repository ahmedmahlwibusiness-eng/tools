(function(){
'use strict';
var TG=window.TG,root=document.getElementById('transfer-memos-app');
if(!TG||!root)return;
var base=String(TG.C['رابط خادم الذكاء الاصطناعي']||'').replace(/\/+$/,'');
var state={token:'',actor:null,permissions:null,memos:[],memo:null,detailPermissions:null,kind:'single',rows:[],form:null,signatureStage:'',signatureCanvas:null,signatureContext:null,drawing:false,hasInk:false,beneficiaryRow:0,searchTimer:null,previewMode:false,formDirty:false,formChangeSeq:0,autoSaveTimer:null,autoSaveInFlight:false,autoSaveAgain:false,autoSavePromise:null};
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
function normalizePhoneDigits(value){
 var text=String(value==null?'':value).replace(/[٠-٩]/g,function(d){return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))}).replace(/[۰-۹]/g,function(d){return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))});
 return text.replace(/\D/g,'');
}
function underThousandWords(value){
 var n=Math.max(0,Math.floor(Number(value)||0)),parts=[];
 var hundreds=Math.floor(n/100),rest=n%100;
 var h=['','مائة','مائتان','ثلاثمائة','أربعمائة','خمسمائة','ستمائة','سبعمائة','ثمانمائة','تسعمائة'];
 if(hundreds)parts.push(h[hundreds]);
 if(rest){
  var ones=['','واحد','اثنان','ثلاثة','أربعة','خمسة','ستة','سبعة','ثمانية','تسعة'];
  var teens=['عشرة','أحد عشر','اثنا عشر','ثلاثة عشر','أربعة عشر','خمسة عشر','ستة عشر','سبعة عشر','ثمانية عشر','تسعة عشر'];
  var tens=['','','عشرون','ثلاثون','أربعون','خمسون','ستون','سبعون','ثمانون','تسعون'];
  if(rest<10)parts.push(ones[rest]);
  else if(rest<20)parts.push(teens[rest-10]);
  else{var one=rest%10,ten=Math.floor(rest/10);parts.push(one?ones[one]+' و'+tens[ten]:tens[ten])}
 }
 return parts.join(' و');
}
function integerToArabicWords(value){
 var n=Math.floor(Number(value)||0);if(n===0)return 'صفر';
 var scales=[
  {singular:'ألف',dual:'ألفان',plural:'آلاف',accusative:'ألفاً'},
  {singular:'مليون',dual:'مليونان',plural:'ملايين',accusative:'مليوناً'},
  {singular:'مليار',dual:'ملياران',plural:'مليارات',accusative:'ملياراً'}
 ];
 var groups=[];while(n>0){groups.push(n%1000);n=Math.floor(n/1000)}
 var parts=[];
 for(var i=groups.length-1;i>=0;i--){
  var group=groups[i];if(!group)continue;var words;
  if(i===0)words=underThousandWords(group);
  else{var scale=scales[i-1];if(group===1)words=scale.singular;else if(group===2)words=scale.dual;else if(group<=10)words=underThousandWords(group)+' '+scale.plural;else words=underThousandWords(group)+' '+scale.accusative}
  parts.push(words);
 }
 return parts.join(' و');
}
function amountInArabicWords(amount,currency){
 var value=Number(amount);if(!Number.isFinite(value)||value<=0)return '';
 var cents=Math.round(value*100),whole=Math.floor(cents/100),fraction=cents%100;
 var result=integerToArabicWords(whole);
 if(fraction)result+=' و'+integerToArabicWords(fraction)+' جزءاً من مائة';
 var names={YER:'ريال يمني',SAR:'ريال سعودي',USD:'دولار أمريكي',AED:'درهم إماراتي',EUR:'يورو'};
 return 'فقط '+result+' '+(names[currency]||names.YER)+' لا غير';
}
function formatMemoAmount(value){var n=Number(value)||0;try{return new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(n)}catch(e){return String(n)}}
function memoTotalsByCurrency(rows){
 var totals=Object.create(null);
 (rows||[]).forEach(function(row){var amount=Number(row&&row.amount)||0,currency=String(row&&row.currency||'YER').toUpperCase();if(amount>0)totals[currency]=(totals[currency]||0)+amount});
 return Object.keys(totals).sort().map(function(currency){return {currency:currency,amount:totals[currency]}});
}
function memoTotalText(rows){return memoTotalsByCurrency(rows).map(function(item){return formatMemoAmount(item.amount)+' '+currencyLabel(item.currency)}).join(' | ')}
function memoSummaryMarkup(m){
 var rows=(m&&m.rows)||[],used=rows.filter(function(row){return String(row.name||'').trim()||String(row.phone||'').trim()||Number(row.amount)>0});
 return '<div class="memo-summary-bar memo-no-print" id="memo-live-summary"><span><small>عدد المستفيدين</small><strong>'+used.length+'</strong></span><span class="memo-summary-separator" aria-hidden="true"></span><span class="memo-summary-amount"><small>إجمالي التحويل</small><strong>'+(memoTotalText(rows)||'—')+'</strong></span><span class="memo-summary-separator" aria-hidden="true"></span><span><small>نوع المذكرة</small><strong>'+(m.kind==='multiple'?'تحويل متعدد':'تحويل مفرد')+'</strong></span></div>';
}
function validateMemoData(data,requireComplete){
 var rows=(data.rows||[]).filter(function(row){return String(row.name||'').trim()||String(row.phone||'').trim()||Number(row.amount)>0});
 if(requireComplete&&!rows.length)return {error:'أدخل بيانات مستفيد واحد على الأقل قبل إرسال المذكرة.'};
 for(var i=0;i<rows.length;i++){
  var row=rows[i],name=String(row.name||'').trim(),phone=normalizePhoneDigits(row.phone),amount=Number(row.amount);
  if(phone&&(phone.length<7||phone.length>15))return {error:'رقم الجوال للمستفيد رقم '+(i+1)+' غير صحيح. أدخل من 7 إلى 15 رقماً.'};
  if(requireComplete&&(!name||!phone||!Number.isFinite(amount)||amount<=0))return {error:'أكمل الاسم ورقم الجوال والمبلغ الصحيح للمستفيد رقم '+(i+1)+' قبل الإرسال.'};
  if(requireComplete&&amount>999999999999)return {error:'مبلغ المستفيد رقم '+(i+1)+' يتجاوز الحد المسموح.'};
 }
 var seen=Object.create(null),duplicates=[];
 rows.forEach(function(row,index){var phone=normalizePhoneDigits(row.phone);if(phone){if(seen[phone]!==undefined)duplicates.push({phone:phone,first:seen[phone]+1,again:index+1});else seen[phone]=index}});
 return {duplicates:duplicates};
}
function hasReadyRecipient(data){return (data.rows||[]).some(function(row){var phone=normalizePhoneDigits(row.phone);return String(row.name||'').trim()&&phone.length>=7&&phone.length<=15&&Number(row.amount)>0})}
function setMemoStatus(message,bad,toast){
 var status=$('#memo-status');if(status){status.hidden=false;status.textContent=message;status.className='memo-status'+(bad?' bad':' good')}
 if(toast!==false&&TG&&TG.toast)TG.toast(message);
}
function markFormDirty(){state.formDirty=true;state.formChangeSeq++;refreshLiveSummary();scheduleMemoAutoSave()}
function refreshLiveSummary(){
 var summary=$('#memo-live-summary'),data=readFormData(),merged=Object.assign({},state.memo||blankMemo(),data);
 if(summary)summary.outerHTML=memoSummaryMarkup(merged);
 var total=$('.memo-total-print .memo-pdf-text');if(total)total.textContent='إجمالي التحويل: '+(memoTotalText(data.rows)||'—');
}
function scheduleMemoAutoSave(){
 if(state.previewMode)return;if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);
 var data=readFormData();
 if(!state.memo.id&&!hasReadyRecipient(data)){setMemoStatus('التعديلات غير محفوظة بعد. يبدأ الحفظ التلقائي عند اكتمال أول مستفيد.',false,false);return}
 setMemoStatus('توجد تعديلات؛ جارٍ تجهيز الحفظ التلقائي…',false,false);
 state.autoSaveTimer=setTimeout(runMemoAutoSave,1400);
}
async function runMemoAutoSave(){
 state.autoSaveTimer=null;
 if(state.autoSaveInFlight){state.autoSaveAgain=true;return}
 state.autoSaveInFlight=true;state.autoSaveAgain=false;var sequence=state.formChangeSeq;
 state.autoSavePromise=saveDraft({silent:true,sequence:sequence});
 try{await state.autoSavePromise}finally{
  state.autoSaveInFlight=false;state.autoSavePromise=null;
  if(state.autoSaveAgain||state.formChangeSeq!==sequence){state.autoSaveAgain=false;if(state.memo&&state.memo.id)scheduleMemoAutoSave()}
 }
}
function appShell(){
 root.innerHTML=
 '<div class="memo-app">'+
  '<header class="memo-app-head">'+
   '<div class="memo-app-title"><h1>مذكرات التحويل</h1><p>إعداد المذكرات المفردة والمتعددة ومتابعة التوقيعات.</p></div>'+
   '<div class="memo-actions"><button class="memo-btn primary" type="button" id="memo-new-btn" '+(state.permissions&&state.permissions.canCreate?'':'hidden')+'>＋ مذكرة جديدة</button></div>'+
  '</header>'+
  '<div id="memo-status" class="memo-status" hidden role="status" aria-live="polite"></div>'+
  '<section id="memo-screen"></section>'+
 '</div>'+
 '<div class="memo-modal-backdrop" id="memo-sign-modal" hidden><div class="memo-modal" role="dialog" aria-modal="true" aria-labelledby="memo-sign-title">'+
  '<h3 id="memo-sign-title">التوقيع الإلكتروني</h3><p class="memo-muted">ارسم توقيعك داخل المربع باستخدام الماوس أو إصبعك أو القلم الإلكتروني.</p>'+
  '<canvas id="memo-sign-canvas" class="memo-sign-canvas" width="1200" height="360"></canvas>'+
  '<div class="memo-actions"><button class="memo-btn" type="button" id="memo-sign-clear">مسح التوقيع</button><button class="memo-btn" type="button" id="memo-sign-cancel">إلغاء</button><button class="memo-btn primary" type="button" id="memo-sign-save">اعتماد التوقيع</button></div>'+
 '</div></div>'+
 '<div class="memo-modal-backdrop" id="memo-copy-modal" hidden><div class="memo-modal" role="dialog" aria-modal="true" aria-labelledby="memo-copy-title">'+
  '<h3 id="memo-copy-title">نسخ بيانات مذكرة سابقة</h3><input id="memo-copy-search" type="search" placeholder="ابحث برقم المذكرة أو الموضوع أو المستفيد..." autocomplete="off">'+
  '<div id="memo-copy-results" class="memo-beneficiary-results"></div><div class="memo-actions"><button class="memo-btn" type="button" id="memo-copy-close">إغلاق</button></div></div></div>'+
 '<div class="memo-modal-backdrop" id="memo-beneficiary-modal" hidden><div class="memo-modal" role="dialog" aria-modal="true" aria-labelledby="memo-beneficiary-title">'+
  '<h3 id="memo-beneficiary-title">استرجاع بيانات مستفيد سابق</h3><input id="memo-beneficiary-search" type="search" placeholder="ابحث بالاسم أو رقم الجوال..." autocomplete="off">'+
  '<div id="memo-beneficiary-results" class="memo-beneficiary-results"></div>'+
  '<div class="memo-actions"><button class="memo-btn" type="button" id="memo-beneficiary-close">إغلاق</button></div>'+
 '</div></div>';
 $('#memo-new-btn').addEventListener('click',function(){openNew()});
 $('#memo-sign-cancel').addEventListener('click',closeSignModal);
 $('#memo-sign-clear').addEventListener('click',clearSignature);
 $('#memo-sign-save').addEventListener('click',saveSignature);
 $('#memo-beneficiary-close').addEventListener('click',function(){$('#memo-beneficiary-modal').hidden=true});
 $('#memo-copy-close').addEventListener('click',function(){$('#memo-copy-modal').hidden=true});
 $('#memo-copy-search').addEventListener('input',renderCopyPickerResults);
 $('#memo-beneficiary-search').addEventListener('input',searchBeneficiaries);
}
function renderList(){
 var app=$('.memo-app');if(app)app.classList.remove('is-editing');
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

var MEMO_PAGE_WIDTH=595.636,MEMO_PAGE_HEIGHT=842.073;
function memoPercent(value,total){return (Number(value)/total*100).toFixed(4)+'%'}
function memoBox(x,y,w,h,cls,html,extra){
 return '<div class="'+cls+'" style="left:'+memoPercent(x,MEMO_PAGE_WIDTH)+';top:'+memoPercent(y,MEMO_PAGE_HEIGHT)+';width:'+memoPercent(w,MEMO_PAGE_WIDTH)+';height:'+memoPercent(h,MEMO_PAGE_HEIGHT)+';'+(extra||'')+'">'+html+'</div>';
}
function memoInput(name,value,opts){
 opts=opts||{};
 return '<input class="memo-pdf-input '+(opts.className||'')+'" data-memo-field="'+esc(name)+'" type="'+esc(opts.type||'text')+'" value="'+esc(value==null?'':value)+'" '+(opts.step?'step="'+esc(opts.step)+'"':'')+' '+(opts.min!==undefined?'min="'+esc(opts.min)+'"':'')+' '+(opts.readOnly?'readonly':'')+' '+(opts.disabled?'disabled':'')+' '+(opts.placeholder?'placeholder="'+esc(opts.placeholder)+'"':'')+'>';
}
function memoSelect(name,value,opts){
 opts=opts||{};
 return '<select class="memo-pdf-input memo-currency-input '+(opts.className||'')+'" data-memo-field="'+esc(name)+'" '+(opts.disabled?'disabled':'')+'>'+currencyOptions(value||'YER')+'</select>';
}
function memoMultiInput(index,fieldName,value,opts){
 opts=opts||{};
 return '<input class="memo-pdf-input '+(opts.className||'')+'" data-memo-row="'+index+'" data-row-field="'+fieldName+'" type="'+esc(opts.type||'text')+'" value="'+esc(value==null?'':value)+'">';
}
function memoMultiSelect(index,value){
 return '<select class="memo-pdf-input memo-currency-input memo-f14 memo-red" data-memo-row="'+index+'" data-row-field="currency">'+currencyOptions(value||'YER')+'</select>';
}

function memoText(value,cls){return '<span class="'+(cls||'memo-pdf-text')+'">'+esc(value==null?'':value)+'</span>'}
function getHijriParts(dateValue){
 var date=new Date(String(dateValue||dateNow())+'T00:00:00');
 try{
  var parts=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{day:'2-digit',month:'long',year:'numeric'}).formatToParts(date),o={};
  parts.forEach(function(p){if(p.type!=='literal')o[p.type]=p.value});
  return {day:o.day||'',month:o.month||'',year:o.year||''};
 }catch(e){return {day:'',month:'',year:''}}
}
function getGregorianParts(dateValue){
 var date=new Date(String(dateValue||dateNow())+'T00:00:00');
 return {
  day:new Intl.DateTimeFormat('ar',{day:'2-digit'}).format(date),
  month:new Intl.DateTimeFormat('ar',{month:'long'}).format(date),
  year:new Intl.DateTimeFormat('en',{year:'numeric'}).format(date)
 };
}
function parseGregorianParts(rootNode,fallback){
 var day=$('[data-greg-part="day"]',rootNode),month=$('[data-greg-part="month"]',rootNode),year=$('[data-greg-part="year"]',rootNode);
 if(!day||!month||!year)return fallback||dateNow();
 var months=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
 var mi=months.indexOf(month.value.trim());
 if(mi<0){
  var date=new Date(String(fallback||dateNow())+'T00:00:00');
  mi=date.getMonth();
 }
 var y=Number(String(year.value).replace(/[^\d]/g,'')),d=Number(String(day.value).replace(/[^\d]/g,''));
 if(!y||y<1900||y>2200||!d||d<1||d>31)return fallback||dateNow();
 var candidate=new Date(y,mi,d);
 if(candidate.getFullYear()!==y||candidate.getMonth()!==mi||candidate.getDate()!==d)return fallback||dateNow();
 return y+'-'+String(mi+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
}
function memoHeader(m,editable,pageIndex){
 var hijri=getHijriParts(m.date),greg=getGregorianParts(m.date),number=m.number||'يحدد عند الحفظ';
 var html='';
 html+=memoBox(517.827,66.6,44.112,22.5,'memo-pdf-position memo-number-label',memoText('مذكرة رقم','memo-f14 memo-strong'));
 html+=memoBox(486.492,67.3,31.34,22.0,'memo-pdf-position memo-number-value',memoText(number,'memo-f18 memo-red memo-strong memo-center'));
 // The original template places Hijri on the first row and Gregorian on the second.
 html+=memoBox(121.235,84.7,25.951,15.5,'memo-pdf-position memo-date-caption',memoText('التاريخ','memo-f14 memo-strong'));
 html+=memoBox(96,85.1,22,15,'memo-pdf-position memo-date-part',editable?'<input data-hijri-part="day" class="memo-date-edit memo-f14" value="'+esc(hijri.day)+'" aria-label="اليوم الهجري">':memoText(hijri.day,'memo-f14 memo-center'));
 html+=memoBox(44,85.1,46,15,'memo-pdf-position memo-date-part',editable?'<input data-hijri-part="month" class="memo-date-edit memo-f14" value="'+esc(hijri.month)+'" aria-label="الشهر الهجري">':memoText(hijri.month,'memo-f14 memo-center'));
 html+=memoBox(14,85.1,26,15,'memo-pdf-position memo-date-part',editable?'<input data-hijri-part="year" class="memo-date-edit memo-f14" value="'+esc(hijri.year)+'" aria-label="السنة الهجرية">':memoText(hijri.year,'memo-f14 memo-center'));
 html+=memoBox(121.839,101.1,25.951,15.5,'memo-pdf-position memo-date-caption',memoText('الموافق','memo-f14 memo-strong'));
 html+=memoBox(96,101.1,22,16,'memo-pdf-position memo-date-part',editable?'<input data-greg-part="day" class="memo-date-edit memo-f14" value="'+esc(greg.day)+'" aria-label="اليوم الميلادي">':memoText(greg.day,'memo-f14 memo-center'));
 html+=memoBox(44,101.1,46,16,'memo-pdf-position memo-date-part',editable?'<input data-greg-part="month" class="memo-date-edit memo-f14" value="'+esc(greg.month)+'" aria-label="الشهر الميلادي">':memoText(greg.month,'memo-f14 memo-center'));
 html+=memoBox(14,101.1,26,16,'memo-pdf-position memo-date-part',editable?'<input data-greg-part="year" class="memo-date-edit memo-f14" value="'+esc(greg.year)+'" aria-label="السنة الميلادية">':memoText(greg.year,'memo-f14 memo-center'));
 // Original two yellow/red mode choices and radio circles.
 html+=memoBox(467.5,92.3,52.1,19.2,'memo-pdf-position memo-kind-caption',memoText('تحويل مفرد','memo-f14 memo-red memo-strong'));
 html+=memoBox(464.7,112.1,54.3,19.2,'memo-pdf-position memo-kind-caption',memoText('تحويل متعدد','memo-f14 memo-red memo-strong'));
 html+=memoBox(520.362,91.8,18,18,'memo-pdf-position memo-kind-radio',
   '<input type="radio" name="memo-kind" data-kind="single" aria-label="تحويل مفرد" '+(m.kind==='single'?'checked':'')+' '+(editable?'':'disabled')+'>');
 html+=memoBox(520.9,111,18,18,'memo-pdf-position memo-kind-radio',
   '<input type="radio" name="memo-kind" data-kind="multiple" aria-label="تحويل متعدد" '+(m.kind==='multiple'?'checked':'')+' '+(editable?'':'disabled')+'>');
 return html;
}
function memoSignatureMarkup(m,permissions,printMode){
 var signatures=m.signatures||{},current=permissions.currentStage||currentStageFromStatus(m.status);
 var positions={
  management:{x:11.746,y:663.4,w:120.207},
  finance:{x:162.392,y:663.4,w:120.207},
  audit:{x:313.037,y:663.4,w:120.207},
  accounts:{x:463.683,y:663.4,w:120.207}
 };
 var html='';
 STAGES.forEach(function(stage){
  var pos=positions[stage.id],sig=signatures[stage.id],canSign=!!(permissions.signStages&&permissions.signStages[stage.id]&&current===stage.id&&!sig);
  if(sig&&sig.data){
   html+=memoBox(pos.x,624,pos.w,37,'memo-pdf-position memo-signed-area',
    '<img class="memo-signed-image" src="'+esc(sig.data)+'" alt="توقيع '+esc(sig.displayName)+'"><span class="memo-sign-meta">'+esc(sig.displayName)+' · '+esc(formatDateTime(sig.signedAt))+'</span>');
  }else if(canSign&&!printMode){
   html+=memoBox(pos.x,624,pos.w,37,'memo-pdf-position memo-sign-area memo-no-print',
    '<button type="button" data-sign-stage="'+stage.id+'" class="memo-sign-spot">✍ توقيع واعتماد</button>');
  }
  html+=memoBox(pos.x,pos.y,pos.w,22.5,'memo-pdf-position memo-sign-label',memoText(stage.title,'memo-f18 memo-strong memo-center'));
 });
 return html;
}
function memoAuditMarkup(m){
 var created=actorName(m.createdBy||state.actor),updated=actorName(m.updatedBy||state.actor);
 var createdAt=m.createdAt?formatDateTime(m.createdAt):'—',updatedAt=m.updatedAt?formatDateTime(m.updatedAt):'—';
 var html='';
 html+=memoBox(14,696.1,286,12,'memo-pdf-position memo-savepath memo-no-print',memoText('حفظ مركزي - مركز الأدوات','memo-f7 memo-muted'));
 html+=memoBox(304,696.1,121,12,'memo-pdf-position memo-savepath memo-no-print',memoText('مسار الحفظ (لا يطبع):','memo-f7 memo-muted'));
 // Row 1: creator and creation time, using the exact source template positions.
 html+=memoBox(314,714.1,60,14,'memo-pdf-position memo-audit-label',memoText('المدخل','memo-f8'));
 html+=memoBox(196,714.1,118,14,'memo-pdf-position memo-audit-value',memoText(created,'memo-f8 memo-blue'));
 html+=memoBox(130,714.1,66,14,'memo-pdf-position memo-audit-label',memoText('تاريخ الإدخال','memo-f8'));
 html+=memoBox(20,714.1,110,14,'memo-pdf-position memo-audit-value',memoText(createdAt,'memo-f8 memo-blue'));
 // Row 2: modifier and last edit time.
 html+=memoBox(314,728.1,60,14,'memo-pdf-position memo-audit-label',memoText('المعدّل','memo-f8'));
 html+=memoBox(196,728.1,118,14,'memo-pdf-position memo-audit-value',memoText(updated,'memo-f8 memo-blue'));
 html+=memoBox(130,728.1,66,14,'memo-pdf-position memo-audit-label',memoText('تاريخ التعديل','memo-f8'));
 html+=memoBox(20,728.1,110,14,'memo-pdf-position memo-audit-value',memoText(updatedAt,'memo-f8 memo-blue'));
 return html;
}
function memoPageFields(m,editable,pageIndex,pageCount,pageRows,permissions,printMode){
 var html='',isFirst=pageIndex===0,isLast=pageIndex===pageCount-1;
 html+=memoHeader(m,editable,pageIndex);
 if(isFirst){
  html+=memoBox(519.861,133.8,39.494,22.5,'memo-pdf-position memo-to-caption',memoText('الإخوة/','memo-f18 memo-strong'));
  html+=memoBox(334.932,133.9,185.211,22.5,'memo-pdf-position memo-to-value',editable?memoInput('toDepartment',m.toDepartment,{className:'memo-f18 memo-blue'}):memoText(m.toDepartment,'memo-f18 memo-blue'));
  html+=memoBox(36.278,134.6,50.869,22.5,'memo-pdf-position memo-to-end',memoText('المحترمين','memo-f18 memo-strong'));
  html+=memoBox(402.125,161.4,120.207,22.5,'memo-pdf-position memo-greeting',memoText(m.greeting||'تحية طيبة وبعد ...','memo-f18 memo-strong'));
  html+=memoBox(209.275,190.4,177.086,22.5,'memo-pdf-position memo-subject',editable?memoInput('subject',m.subject,{className:'memo-f18 memo-black'}):memoText(m.subject||'الموضوع/طلب تحويل','memo-f18 memo-strong'));
  html+=memoBox(103.586,220.9,454.297,22.5,'memo-pdf-position memo-introduction',memoText(m.introduction||'للإشارة للموضوع أعلاه يرجى التحويل حسب البيانات التالية:','memo-f18 memo-strong'));
 }else{
  html+=memoBox(103.586,220.9,454.297,22.5,'memo-pdf-position memo-introduction',memoText('تكملة بيانات المستفيدين - الصفحة '+(pageIndex+1)+' من '+pageCount,'memo-f18 memo-strong'));
 }
 if(m.kind==='single'){
  var row=(pageRows&&pageRows[0])||m.rows[0]||blankRow();
  html+=memoBox(525.294,270.4,26.263,22.5,'memo-pdf-position memo-diamond',memoText('♦','memo-f14 memo-black'));
  html+=memoBox(489.504,270.8,35.198,22.5,'memo-pdf-position memo-field-label',memoText('الاسم:','memo-f18 memo-strong'));
  html+=memoBox(234.608,271.3,254.892,22.5,'memo-pdf-position memo-field-input',editable?memoInput('row-name',row.name,{className:'memo-f18 memo-blue'}):memoText(row.name,'memo-f18 memo-blue'));
  html+=memoBox(525.294,308.3,26.263,22.5,'memo-pdf-position memo-diamond',memoText('♦','memo-f14 memo-black'));
  html+=memoBox(461.794,308.3,61.974,22.5,'memo-pdf-position memo-field-label',memoText('رقم الجوال:','memo-f18 memo-strong'));
  html+=memoBox(398.176,308.3,64.431,22.5,'memo-pdf-position memo-field-input',editable?memoInput('row-phone',row.phone,{type:'tel',className:'memo-f18 memo-blue'}):memoText(row.phone,'memo-f18 memo-blue'));
  html+=memoBox(525.261,343.5,26.263,22.5,'memo-pdf-position memo-diamond',memoText('♦','memo-f14 memo-black'));
  html+=memoBox(492.8,343.5,30.9,22.5,'memo-pdf-position memo-field-label',memoText('المبلغ:','memo-f18 memo-strong'));
  html+=memoBox(405.501,343.5,87.03,22.5,'memo-pdf-position memo-field-input',editable?memoInput('row-amount',row.amount,{type:'number',step:'0.01',min:'0',className:'memo-f18 memo-blue memo-center'}):memoText(row.amount,'memo-f18 memo-blue memo-center'));
  html+=memoBox(361.629,345.2,43.62,20,'memo-pdf-position memo-currency',editable?memoSelect('row-currency',row.currency,{className:'memo-f18 memo-red'}):memoText(currencyLabel(row.currency),'memo-f14 memo-red memo-center'));
  html+=memoBox(525.494,388.3,26.264,22.5,'memo-pdf-position memo-diamond',memoText('♦','memo-f14 memo-black'));
  html+=memoBox(461.995,388.3,61.974,22.5,'memo-pdf-position memo-field-label',memoText('المبلغ كتابتاً:','memo-f18 memo-strong'));
  html+=memoBox(14.726,375.3,448.082,64,'memo-pdf-position memo-large-input',editable?'<textarea data-memo-field="row-amountWords" class="memo-pdf-textarea memo-f18 memo-blue">'+esc(row.amountWords||'')+'</textarea>':memoText(row.amountWords,'memo-f18 memo-blue'));
  html+=memoBox(526.061,457.7,26.264,22.5,'memo-pdf-position memo-diamond',memoText('♦','memo-f14 memo-black'));
  html+=memoBox(491.135,457.7,33.401,22.5,'memo-pdf-position memo-field-label',memoText('البيان:','memo-f18 memo-strong'));
  html+=memoBox(15.293,444.7,476.106,64,'memo-pdf-position memo-large-input',editable?'<textarea data-memo-field="row-statement" class="memo-pdf-textarea memo-f18 memo-blue">'+esc(row.statement||'')+'</textarea>':memoText(row.statement,'memo-f18 memo-blue'));
 }else{
  // The source PDF uses five recipient rows with fixed columns: name, phone, amount and currency.
  html+=memoBox(340.9,247.3,43.4,22.5,'memo-pdf-position memo-table-heading',memoText('الاسماء:','memo-f18 memo-strong memo-center'));
  html+=memoBox(169.6,247.1,62,22.5,'memo-pdf-position memo-table-heading',memoText('الارقام:','memo-f18 memo-strong memo-center'));
  html+=memoBox(107.2,247.1,33.7,22.5,'memo-pdf-position memo-table-heading',memoText('المبالغ:','memo-f18 memo-strong memo-center'));
  var rowYs=[271.4,298.2,325.0,351.8,378.7];
  for(var slot=0;slot<5;slot++){
   var idx=pageIndex*5+slot,rr=pageRows&&pageRows[slot]||blankRow(),y=rowYs[slot];
   html+=memoBox(235.134,y-0.4,254.892,22.5,'memo-pdf-position memo-multi-name',editable?memoMultiInput(idx,'name',rr.name,{className:'memo-f18 memo-blue'}):memoText(rr.name,'memo-f18 memo-blue'));
   html+=memoBox(168.3,y,64.5,22.5,'memo-pdf-position memo-multi-phone',editable?memoMultiInput(idx,'phone',rr.phone,{type:'tel',className:'memo-f18 memo-blue'}):memoText(rr.phone,'memo-f18 memo-blue memo-center'));
   html+=memoBox(80.5,y,87,22.5,'memo-pdf-position memo-multi-amount',editable?memoMultiInput(idx,'amount',rr.amount,{type:'number',className:'memo-f18 memo-blue memo-center'}):memoText(rr.amount,'memo-f18 memo-blue memo-center'));
   html+=memoBox(35.9,y+0.2,43.6,20,'memo-pdf-position memo-multi-currency',editable?memoMultiSelect(idx,rr.currency):memoText(currencyLabel(rr.currency),'memo-f14 memo-red memo-center'));
   html+=memoBox(492.4,y-0.6,26.2,22.5,'memo-pdf-position memo-multi-diamond',memoText('♦','memo-f14 memo-black'));
   if(editable){
    html+=memoBox(14, y+1, 11, 20,'memo-pdf-position memo-row-tools memo-no-print','<button type="button" data-recall-row="'+idx+'" title="استرجاع مستفيد سابق">↶</button>');
    html+=memoBox(25, y+1, 10, 20,'memo-pdf-position memo-row-tools memo-no-print','<button type="button" data-remove-row="'+idx+'" title="حذف المستفيد">×</button>');
   }
  }
  if(isLast)html+=memoBox(16,402.0,540,14,'memo-pdf-position memo-total-print',memoText('إجمالي التحويل: '+(memoTotalText(m.rows)||'—'),'memo-f8 memo-strong'));
  html+=memoBox(236.6,419.8,33.4,22.5,'memo-pdf-position memo-field-label',memoText('البيان:','memo-f18 memo-strong'));
  var sharedStatement=(m.rows&&m.rows[0]&&m.rows[0].statement)||'';
  if(isFirst&&editable){
   html+=memoBox(15.293,444.7,476.106,64,'memo-pdf-position memo-large-input', '<textarea data-memo-field="multi-statement" class="memo-pdf-textarea memo-f18 memo-blue">'+esc(sharedStatement)+'</textarea>');
  }else{
   html+=memoBox(15.293,444.7,476.106,64,'memo-pdf-position memo-large-input',memoText(sharedStatement,'memo-f18 memo-blue'));
  }
 }
 // Notes, thanks, audit details and approval captions remain in the same original positions.
 if(isLast){
  html+=memoBox(490.194,525.8,61.974,22.5,'memo-pdf-position memo-note-label',memoText('ملاحظة:','memo-f18 memo-red memo-strong'));
  html+=memoBox(16.549,512.8,474.458,64,'memo-pdf-position memo-large-input',editable?'<textarea data-memo-field="notes" class="memo-pdf-textarea memo-f18 memo-blue">'+esc(m.notes||'')+'</textarea>':memoText(m.notes,'memo-f18 memo-blue'));
  html+=memoBox(237.715,598.9,120.206,22.5,'memo-pdf-position memo-thanks',memoText('شاكرين تعاونكم.','memo-f18 memo-strong memo-center'));
  html+=memoAuditMarkup(m);
  html+=memoSignatureMarkup(m,permissions,printMode);
 }
 return '<article class="memo-sheet" data-memo-page="'+pageIndex+'"><img class="memo-background" src="assets/transfer-memo-background.webp" alt="">'+html+'</article>';
}
function renderEditor(){
 var app=$('.memo-app');if(app)app.classList.add('is-editing');
 var m=state.memo||blankMemo(),permissions=state.detailPermissions||{signStages:state.permissions&&state.permissions.signStages||{},isAdmin:false};
 var editable=!state.previewMode&&permissions.canEdit!==false&&['draft','returned'].includes(m.status);
 var screen=$('#memo-screen');
 var allRows=Array.isArray(m.rows)&&m.rows.length?m.rows:[blankRow()];
 var pageCount=m.kind==='multiple'?Math.max(1,Math.ceil(Math.max(5,allRows.length)/5)):1;
 var pages='';
 for(var pageIndex=0;pageIndex<pageCount;pageIndex++){
  var chunk=m.kind==='multiple'?allRows.slice(pageIndex*5,pageIndex*5+5):[allRows[0]||blankRow()];
  pages+=memoPageFields(m,editable,pageIndex,pageCount,chunk,permissions,false);
 }
 var statusHtml=m.id?statusBadge(m.status):'<span class="memo-state">مذكرة جديدة · لم تحفظ بعد</span>';
 if(state.previewMode)statusHtml='<span class="memo-state">معاينة قبل الطباعة</span>';
 var previewButton=state.previewMode?'<button class="memo-btn primary" id="memo-edit" type="button">العودة للتحرير</button>':'<button class="memo-btn" id="memo-preview" type="button">معاينة قبل الطباعة</button>';
 var tools='<div class="memo-screen-actions memo-no-print">'+
  '<div class="memo-toolbar-context"><button class="memo-btn" id="memo-back" type="button">العودة للسجل</button>'+statusHtml+'</div>'+
  '<div class="memo-toolbar-actions">'+previewButton+
   '<button class="memo-btn" id="memo-print" type="button">طباعة PDF</button>'+
   (editable?((m.kind==='single'?'<button class="memo-btn" id="memo-recall" type="button">استرجاع مستفيد</button>':'')+'<button class="memo-btn" id="memo-copy" type="button">نسخ مذكرة</button>'+(m.kind==='multiple'?'<button class="memo-btn" id="memo-add-row" type="button">إضافة صفحة</button>':'')+'<button class="memo-btn" id="memo-save" type="button">حفظ مسودة</button><button class="memo-btn primary" id="memo-submit" type="button">إرسال للاعتماد</button>'):'')+
   (m.status&&m.status.indexOf('pending_')===0&&permissions.currentStage&&permissions.signStages&&permissions.signStages[permissions.currentStage]?'<button class="memo-btn danger" id="memo-return" type="button">إرجاع للتعديل</button>':'')+
  '</div></div>';
 var history='<details class="memo-event-log memo-no-print"><summary>سجل المذكرة والتعديلات والاعتمادات</summary><div class="memo-event-list">'+(m.events||[]).slice().reverse().map(function(e){return '<div class="memo-event"><strong>'+esc(e.action)+'</strong><span>'+esc(e.actor)+' · '+esc(formatDateTime(e.at))+'</span><span>'+esc(e.details||'')+'</span></div>'}).join('')+'</div></details>';
 screen.innerHTML=tools+memoSummaryMarkup(m)+'<div class="memo-sheet-wrap">'+pages+'</div>'+history;
 var back=$('#memo-back');if(back)back.addEventListener('click',async function(){if(state.formDirty&&!window.confirm('توجد تعديلات غير محفوظة. هل تريد العودة إلى السجل؟'))return;if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);if(state.autoSavePromise)await state.autoSavePromise;loadList()});
 var preview=$('#memo-preview');if(preview)preview.addEventListener('click',enterMemoPreview);
 var edit=$('#memo-edit');if(edit)edit.addEventListener('click',leaveMemoPreview);
 var print=$('#memo-print');if(print)print.addEventListener('click',printMemo);
 var save=$('#memo-save');if(save)save.addEventListener('click',saveDraft);
 var submit=$('#memo-submit');if(submit)submit.addEventListener('click',submitMemo);
 var ret=$('#memo-return');if(ret)ret.addEventListener('click',returnMemo);
 var copy=$('#memo-copy');if(copy)copy.addEventListener('click',openCopyPicker);
 var recall=$('#memo-recall');if(recall)recall.addEventListener('click',function(){state.beneficiaryRow=0;openBeneficiaryPicker()});
 var kindButtons=$('[data-kind]');
 kindButtons.forEach(function(btn){btn.addEventListener('change',function(){if(!editable||!btn.checked)return;var data=readFormData();data.kind=btn.dataset.kind;if(data.kind==='single')data.rows=[data.rows[0]||blankRow()];else if(data.rows.length<1)data.rows=[blankRow()];state.memo=Object.assign({},m,data);state.formDirty=true;state.formChangeSeq++;scheduleMemoAutoSave();renderEditor()})});
 screen.addEventListener('input',handleMemoFormChange);
 screen.addEventListener('change',handleMemoFormChange);
 initializeAmountWords(screen,m);
 var add=$('#memo-add-row');if(add)add.addEventListener('click',function(){
  var data=readFormData(),used=data.rows.filter(function(r){return r.name||r.phone||Number(r.amount)>0}).length;
  if(used<5){notify('يوفر النموذج الأصلي خمسة صفوف في كل صفحة. أكمل الصفوف الظاهرة أولاً.');return}
  data.rows.push(blankRow());state.memo=Object.assign({},m,data);state.formDirty=true;state.formChangeSeq++;scheduleMemoAutoSave();renderEditor();
 });
 $$('[data-remove-row]').forEach(function(btn){btn.addEventListener('click',function(){
  var data=readFormData(),idx=Number(btn.dataset.removeRow);
  data.rows=data.rows.filter(function(row){return row._sourceIndex!==idx});
  data.rows.forEach(function(row){delete row._sourceIndex});
  if(!data.rows.length)data.rows=[blankRow()];
  state.memo=Object.assign({},m,data);state.formDirty=true;state.formChangeSeq++;scheduleMemoAutoSave();renderEditor();
 })});
 $$('[data-recall-row]').forEach(function(btn){btn.addEventListener('click',function(){state.beneficiaryRow=Number(btn.dataset.recallRow)||0;openBeneficiaryPicker()})});
 $$('[data-sign-stage]').forEach(function(btn){btn.addEventListener('click',function(){openSignModal(btn.dataset.signStage)})});
 $('[data-greg-part]').forEach(function(input){input.addEventListener('change',function(){
  var next=parseGregorianParts(screen,m.date),parts=getHijriParts(next);
  $('[data-hijri-part]').forEach(function(part){var key=part.dataset.hijriPart;if(parts[key])part.value=parts[key]});
 })});
}
function readFormData(){
 var m=state.memo||blankMemo();
 var screen=$('#memo-screen')||root;
 var date=parseGregorianParts(screen,m.date);
 var hijriDay=$('[data-hijri-part="day"]',screen),hijriMonth=$('[data-hijri-part="month"]',screen),hijriYear=$('[data-hijri-part="year"]',screen);
 var correspondingDate=(hijriDay&&hijriMonth&&hijriYear)?[hijriDay.value.trim(),hijriMonth.value.trim(),hijriYear.value.trim()].filter(Boolean).join(' '):hijriDate(date);
 var common={kind:m.kind||'single',date:date,correspondingDate:correspondingDate,
  toDepartment:( $('[data-memo-field="toDepartment"]',screen)||{}).value||m.toDepartment,
  subject:( $('[data-memo-field="subject"]',screen)||{}).value||m.subject,
  greeting:m.greeting,introduction:m.introduction,
  notes:( $('[data-memo-field="notes"]',screen)||{}).value||'',
  rows:[]};
 if(common.kind==='multiple'){
  var statement=($('[data-memo-field="multi-statement"]',screen)||{}).value||'';
  var rowsByIndex={};
  $$('[data-memo-row][data-row-field]',screen).forEach(function(input){
   var index=Number(input.dataset.memoRow),fieldName=input.dataset.rowField;
   if(!rowsByIndex[index])rowsByIndex[index]={id:'',name:'',phone:'',amount:'',currency:'YER',statement:statement,amountWords:'',_sourceIndex:index};
   rowsByIndex[index][fieldName]=input.value;
  });
  Object.keys(rowsByIndex).map(Number).sort(function(a,b){return a-b}).forEach(function(index){
   var row=rowsByIndex[index];row.statement=statement;
   common.rows.push(row);
  });
 }else{
  var getSingle=function(name){var el=$('[data-memo-field="'+name+'"]',screen);return el?el.value:''};
  common.rows=[{id:'',name:getSingle('row-name'),phone:getSingle('row-phone'),amount:getSingle('row-amount'),currency:getSingle('row-currency')||'YER',amountWords:getSingle('row-amountWords'),statement:getSingle('row-statement')}];
 }
 if(!common.rows.length)common.rows=[blankRow()];
 return common;
}

function initializeAmountWords(screen,m){
 if(!screen||!m||m.kind!=='single')return;
 var amount=$('[data-memo-field="row-amount"]',screen),currency=$('[data-memo-field="row-currency"]',screen),words=$('[data-memo-field="row-amountWords"]',screen);
 if(!amount||!words)return;
 var generated=amountInArabicWords(amount.value,currency&&currency.value||'YER');
 words.dataset.manual=words.value&&words.value.trim()!==generated?'true':'false';
 if(!words.value&&generated){words.value=generated;words.dataset.manual='false'}
}
function handleMemoFormChange(event){
 var target=event&&event.target;if(!target)return;
 var isMemoField=target.hasAttribute('data-memo-field')||target.hasAttribute('data-row-field')||target.hasAttribute('data-greg-part')||target.hasAttribute('data-hijri-part');
 if(!isMemoField)return;
 if(target.getAttribute('data-memo-field')==='row-amountWords')target.dataset.manual=target.value.trim()?'true':'false';
 var screen=$('#memo-screen'),amount=$('[data-memo-field="row-amount"]',screen),currency=$('[data-memo-field="row-currency"]',screen),words=$('[data-memo-field="row-amountWords"]',screen);
 if(amount&&words&&target!==words&&(target===amount||target===currency)&&words.dataset.manual!=='true'){
  words.value=amountInArabicWords(amount.value,currency&&currency.value||'YER');words.dataset.manual='false';
 }
 markFormDirty();
}
async function enterMemoPreview(){
 if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);
 if(state.autoSavePromise)await state.autoSavePromise;
 if(state.memo&&state.memo.id&&state.formDirty){var saved=await saveDraft({silent:true});if(!saved)return}
 state.memo=Object.assign({},state.memo||blankMemo(),readFormData());state.previewMode=true;renderEditor();
}
function leaveMemoPreview(){state.previewMode=false;renderEditor()}
function formatDateTime(value){
 if(!value)return '—';var d=new Date(value);if(Number.isNaN(d.getTime()))return String(value);
 try{return new Intl.DateTimeFormat('ar',{dateStyle:'short',timeStyle:'short'}).format(d)}catch(e){return d.toLocaleString()}
}
function currentStageFromStatus(status){var map={pending_accounts:'accounts',pending_audit:'audit',pending_finance:'finance',pending_management:'management'};return map[status]||''}
async function printMemo(){
 if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);
 if(state.autoSavePromise)await state.autoSavePromise;
 if(state.memo&&state.memo.id&&state.formDirty){var saved=await saveDraft({silent:true});if(!saved)return}
 var m=Object.assign({},state.memo||blankMemo(),readFormData());
 m.number=(state.memo&&state.memo.number)||'يحدد عند الحفظ';
 m.signatures=(state.memo&&state.memo.signatures)||{};
 m.createdBy=(state.memo&&state.memo.createdBy)||state.actor;
 m.updatedBy=(state.memo&&state.memo.updatedBy)||state.actor;
 m.createdAt=(state.memo&&state.memo.createdAt)||'';
 m.updatedAt=(state.memo&&state.memo.updatedAt)||'';
 var rows=Array.isArray(m.rows)&&m.rows.length?m.rows:[blankRow()];
 var pages=m.kind==='multiple'?Math.max(1,Math.ceil(Math.max(5,rows.length)/5)):1;
 var printRoot=document.createElement('div');
 printRoot.className='memo-print-root';printRoot.id='memo-print-root';
 var permissions={signStages:{},currentStage:'',isAdmin:false};
 for(var i=0;i<pages;i++){
  var chunk=m.kind==='multiple'?rows.slice(i*5,i*5+5):[rows[0]];
  printRoot.insertAdjacentHTML('beforeend',memoPageFields(m,false,i,pages,chunk,permissions,true));
 }
 document.body.appendChild(printRoot);
 var cleanup=function(){
  if(printRoot&&printRoot.parentNode)printRoot.remove();
  window.removeEventListener('afterprint',cleanup);
 };
 window.addEventListener('afterprint',cleanup);
 window.setTimeout(function(){window.print();window.setTimeout(cleanup,60000)},150);
}

function currencyLabel(code){return ({YER:'ريال يمني',SAR:'ريال سعودي',USD:'دولار أمريكي',AED:'درهم إماراتي',EUR:'يورو'})[code]||code}
async function saveDraft(options){
 options=options||{};
 if(!options.silent){if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);if(state.autoSavePromise)await state.autoSavePromise}
 try{
  var data=readFormData(),result,validation=validateMemoData(data,false);
  if(validation.error)throw new Error(validation.error);
  var savedSequence=options.sequence===undefined?state.formChangeSeq:options.sequence;
  if(data.kind==='multiple'){
   data.rows=data.rows.filter(function(row){return row.name||row.phone||Number(row.amount)>0})
    .map(function(row){var clean={};Object.keys(row).forEach(function(key){if(key!=='_sourceIndex')clean[key]=row[key]});return clean});
   if(!data.rows.length)data.rows=[blankRow()];
  }
  if(!state.memo.id)result=await request('/api/transfer-memos','POST',data);
  else result=await request('/api/transfer-memos/'+encodeURIComponent(state.memo.id),'PUT',data);
  state.memo=result.memo;
  state.detailPermissions={canEdit:true,canSubmit:true,signStages:state.permissions.signStages,isAdmin:state.permissions.isAdmin};
  state.formDirty=state.formChangeSeq!==savedSequence;
  if(options.silent){var numberNode=$('.memo-number-value .memo-pdf-text');if(numberNode)numberNode.textContent=state.memo.number;setMemoStatus(state.formDirty?'حُفظت النسخة السابقة؛ توجد تعديلات أحدث قيد الحفظ.':'تم الحفظ تلقائياً · مذكرة رقم '+state.memo.number,false,false);return true}
  notify('تم حفظ المذكرة رقم '+state.memo.number+' بنجاح.');
  if(state.formDirty){scheduleMemoAutoSave();return true}
  renderEditor();return true;
 }catch(error){if(options.silent)setMemoStatus('تعذر الحفظ التلقائي: '+error.message,true,false);else notify(error.message,true);return false}
}
async function submitMemo(){
 try{
  if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);
  if(state.autoSavePromise)await state.autoSavePromise;
  var draftData=readFormData(),validation=validateMemoData(draftData,true);
  if(validation.error){notify(validation.error,true);return}
  if(validation.duplicates&&validation.duplicates.length){
   var duplicateLines=validation.duplicates.map(function(item){return 'المستفيد '+item.again+' يكرر رقم '+item.phone+' المستخدم للمستفيد '+item.first}).join('\n');
   if(!window.confirm('تنبيه: توجد أرقام جوال مكررة في المذكرة.\n'+duplicateLines+'\nهل تريد المتابعة؟'))return;
  }
  if(state.formDirty||!state.memo.id){var preSaved=await saveDraft({silent:true});if(!preSaved)return}
  if(['draft','returned'].includes(state.memo.status)){
   if(!state.memo.id||!state.memo.number)return;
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
 if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);state.previewMode=false;state.formDirty=false;state.formChangeSeq=0;
 state.memo=blankMemo();state.detailPermissions={canEdit:true,canSubmit:true,signStages:state.permissions&&state.permissions.signStages||{},isAdmin:state.permissions&&state.permissions.isAdmin};
 renderEditor();
}
async function openMemo(id){
 try{
  if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);state.previewMode=false;state.formDirty=false;state.formChangeSeq=0;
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

async function openCopyPicker(){
 try{
  var data=await request('/api/transfer-memos','GET');
  state.memos=data.memos||state.memos||[];
  $('#memo-copy-modal').hidden=false;
  $('#memo-copy-search').value='';
  renderCopyPickerResults();
 }catch(error){notify(error.message,true)}
}
function renderCopyPickerResults(){
 var q=($('#memo-copy-search').value||'').trim().toLocaleLowerCase('ar');
 var box=$('#memo-copy-results');if(!box)return;
 var items=(state.memos||[]).filter(function(m){
  var text=[m.number,m.subject].concat((m.rows||[]).map(function(r){return r.name})).join(' ').toLocaleLowerCase('ar');
  return !q||text.includes(q);
 }).slice(0,40);
 if(!items.length){box.innerHTML='<div class="memo-muted">لا توجد مذكرات مطابقة.</div>';return}
 box.innerHTML=items.map(function(m,i){
  return '<button class="memo-beneficiary-item" type="button" data-copy-index="'+i+'"><span><strong>مذكرة رقم '+esc(m.number)+'</strong><br><small>'+esc(m.subject||'')+' · '+esc((m.rows||[]).slice(0,2).map(function(r){return r.name}).join('، '))+'</small></span><span>نسخ</span></button>';
 }).join('');
 $('[data-copy-index]',box).forEach(function(btn){btn.addEventListener('click',async function(){
  var memo=items[Number(btn.dataset.copyIndex)];if(!memo)return;
  try{
   var full=await request('/api/transfer-memos/'+encodeURIComponent(memo.id),'GET');
   var source=full.memo;
   state.memo=Object.assign(blankMemo(),{
    kind:source.kind||'single',date:dateNow(),correspondingDate:hijriDate(dateNow()),
    toDepartment:source.toDepartment||'الإدارة العامة',subject:source.subject||'طلب تحويل',
    greeting:source.greeting||'تحية طيبة وبعد ...',introduction:source.introduction||'بالإشارة للموضوع أعلاه يرجى التحويل حسب البيانات التالية:',
    notes:source.notes||'',rows:(source.rows||[]).map(function(r){return {id:'',name:r.name||'',phone:r.phone||'',amount:'',currency:r.currency||'YER',amountWords:'',statement:r.statement||''}}),
    id:'',number:'',status:'draft',revision:1,signatures:{accounts:null,audit:null,finance:null,management:null},events:[],versions:[],
    createdBy:state.actor,updatedBy:state.actor,createdAt:'',updatedAt:''
   });
   state.detailPermissions={canEdit:true,canSubmit:true,signStages:state.permissions&&state.permissions.signStages||{},isAdmin:state.permissions&&state.permissions.isAdmin};
   $('#memo-copy-modal').hidden=true;
   notify('تم نسخ بيانات المذكرة السابقة. سيُخصص رقم جديد عند الحفظ.');
   renderEditor();
  }catch(error){notify(error.message,true)}
 })});
}
function startEditFromForm(){}

function applyBeneficiary(item){
 if(!item)return;
 var data=readFormData();
 var rowIndex=data.rows.findIndex(function(r){return r._sourceIndex===state.beneficiaryRow});
 if(rowIndex<0)rowIndex=data.rows.length?0: -1;
 var row=rowIndex>=0?data.rows[rowIndex]:blankRow();
 row.name=item.name||row.name;row.phone=item.phone||row.phone;
 row.currency=item.currency||row.currency;row.amount=item.amount||row.amount;
 row.amountWords=item.amountWords||row.amountWords;row.statement=item.statement||row.statement;
 if(rowIndex>=0)data.rows[rowIndex]=row;else data.rows.push(row);
 data.rows.forEach(function(r){delete r._sourceIndex});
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