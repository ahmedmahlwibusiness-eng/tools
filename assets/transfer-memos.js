(function(){
'use strict';
var TG=window.TG,root=document.getElementById('transfer-memos-app');
if(!TG||!root)return;
var base=String(TG.C['رابط خادم الذكاء الاصطناعي']||'').replace(/\/+$/,'');
var state={token:'',actor:null,permissions:null,memos:[],memo:null,detailPermissions:null,kind:'single',rows:[],form:null,signatureStage:'',signatureCanvas:null,signatureContext:null,drawing:false,hasInk:false,beneficiaryRow:0,searchTimer:null,previewMode:false,formDirty:false,formChangeSeq:0,autoSaveTimer:null,autoSaveInFlight:false,autoSaveAgain:false,autoSavePromise:null,settings:{letterheadData:'',fileName:'',canEditOwn:false},signatureSettings:{signatureData:'',fileName:'',canEditOwn:false,layout:{x:0,y:0,scale:1},backgroundTolerance:20},pendingLetterheadData:null,pendingLetterheadName:'',pendingSignatureData:null,pendingSignatureName:'',pendingSignatureFile:null,pendingSignatureLayout:{x:0,y:0,scale:1},pendingSignatureTolerance:20,signatureDrag:null,signatureProcessSeq:0,signatureProcessTimer:null,adminMemoSettings:{settings:null,users:[],loaded:false},postApprovalEditUnlocked:false,postApprovalEditReason:'',editorStep:1,collapsedBeneficiaries:Object.create(null)};
var STAGES=[
 {id:'accounts',title:'الحسابات المالية'},
 {id:'audit',title:'المراجعة والتدقيق'},
 {id:'finance',title:'الإدارة المالية'},
 {id:'management',title:'الإدارة'}
];
var STATUS={
 draft:'مسودة',returned:'معادة للتعديل',pending_accounts:'بانتظار الحسابات المالية',
 pending_audit:'بانتظار المراجعة والتدقيق',pending_finance:'بانتظار الإدارة المالية',
 pending_management:'بانتظار اعتماد الإدارة',paper_approval:'بانتظار الاعتماد الورقي',approved:'معتمدة إلكترونياً',cancelled:'ملغية'
};
function $(s,scope){return (scope||root).querySelector(s)}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function safeRasterDataUrl(value){var data=String(value||'');return data.length<=5000000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(data)?data:''}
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

function blankTransfer(){return {id:'',amount:'',currency:'YER',amountWords:'',statement:''}}
function blankBeneficiary(){return {id:'',beneficiaryKey:'',name:'',phone:'',transfers:[blankTransfer()]}}
function memoBeneficiariesForMemo(m){
 if(m&&Array.isArray(m.beneficiaries)&&m.beneficiaries.length){
  return m.beneficiaries.map(function(person){
   var transfers=Array.isArray(person.transfers)&&person.transfers.length?person.transfers:[blankTransfer()];
   return {id:person.id||'',beneficiaryKey:person.beneficiaryKey||'',name:person.name||'',phone:person.phone||'',transfers:transfers.map(function(item){return {id:item.id||'',amount:item.amount==null?'':item.amount,currency:String(item.currency||'YER').toUpperCase(),amountWords:item.amountWords||'',statement:item.statement||''}})};
  });
 }
 var source=Array.isArray(m&&m.rows)?m.rows:[];
 if(!source.length)return [blankBeneficiary()];
 var groups=[],indexes=Object.create(null);
 source.forEach(function(row,index){
  row=row||{};
  var phone=normalizePhoneDigits(row.phone),name=String(row.name||'').trim().normalize('NFKC').toLocaleLowerCase('ar');
  var key=row.beneficiaryKey|| (phone?'phone:'+phone:(name?'name:'+name:'row:'+index));
  var groupIndex=indexes[key];
  if(groupIndex===undefined){groupIndex=groups.length;indexes[key]=groupIndex;groups.push({id:row.beneficiaryId||'',beneficiaryKey:row.beneficiaryKey||'',name:row.name||'',phone:row.phone||'',transfers:[]})}
  groups[groupIndex].transfers.push({id:row.id||'',amount:row.amount==null?'':row.amount,currency:String(row.currency||'YER').toUpperCase(),amountWords:row.amountWords||'',statement:row.statement||''});
 });
 if(m&&m.kind==='single'&&groups.length>1){
  var first=groups[0];groups.slice(1).forEach(function(group){first.transfers=first.transfers.concat(group.transfers)});
  groups=[first];
 }
 return groups.length?groups:[blankBeneficiary()];
}
function memoFlattenRows(beneficiaries){
 var rows=[];
 (beneficiaries||[]).forEach(function(person,beneficiaryIndex){
  var transfers=Array.isArray(person.transfers)&&person.transfers.length?person.transfers:[blankTransfer()];
  transfers.forEach(function(transfer,transferIndex){
   rows.push({
    id:transfer.id||'',beneficiaryId:person.id||'',beneficiaryKey:person.beneficiaryKey||'',
    name:person.name||'',phone:person.phone||'',amount:transfer.amount==null?'':transfer.amount,
    currency:String(transfer.currency||'YER').toUpperCase(),amountWords:transfer.amountWords||'',
    statement:transfer.statement||'',beneficiaryIndex:beneficiaryIndex,transferIndex:transferIndex
   });
  });
 });
 return rows;
}
function addBlankBeneficiaryToTop(data){
 data=data||blankMemo();
 var beneficiaries=memoBeneficiariesForMemo(data);
 beneficiaries.unshift(blankBeneficiary());
 return Object.assign({},data,{beneficiaries:beneficiaries,rows:memoFlattenRows(beneficiaries)});
}
function memoDocumentBeneficiariesForMemo(m){
 // Preserve every entered beneficiary, even when the same name or phone appears more than once.
 return memoBeneficiariesForMemo(m);
}
function memoHasTransferEntry(item){
 if(!item)return false;
 var amount=item.amount;
 return (amount!==''&&amount!==null&&amount!==undefined&&String(amount).trim()!=='')||
  !!String(item.statement||'').trim()||String(item.currency||'YER').toUpperCase()!=='YER';
}
function memoRecipientCount(beneficiaries){
 return (beneficiaries||[]).filter(function(person){return String(person.name||'').trim()||normalizePhoneDigits(person.phone).length>0}).length;
}
function blankMemo(){return {id:'',number:'',kind:'single',date:dateNow(),correspondingDate:hijriDate(dateNow()),toDepartment:'الإدارة العامة',subject:'',greeting:'تحية طيبة وبعد ...',introduction:'يرجى تنفيذ التحويل وفق التفاصيل الموضحة أدناه:',notes:'',rows:[blankRow()],status:'draft',signatures:{},events:[],createdBy:null,createdAt:'',updatedBy:null,updatedAt:''}}
function actorName(actor){return actor&&actor.displayName||actor&&actor.username||actor&&actor.email||'—'}
function statusBadge(status){return '<span class="memo-state '+(status==='cancelled'?'memo-state-cancelled':'')+'">'+esc(STATUS[status]||status||'—')+'</span>'}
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
function normalizeAmountValue(value){
 var text=String(value==null?'':value)
  .replace(/[٠-٩]/g,function(d){return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))})
  .replace(/[۰-۹]/g,function(d){return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))})
  .replace(/[٬,\s]/g,'').replace(/٫/g,'.').replace(/[^0-9.]/g,'');
 var dot=text.indexOf('.');
 if(dot<0)return text;
 return text.slice(0,dot)+'.'+text.slice(dot+1).replace(/\./g,'').slice(0,2);
}
function formatAmountInput(value,fixed){
 var raw=normalizeAmountValue(value);if(!raw)return '';
 var hasDot=raw.indexOf('.')>=0,parts=raw.split('.'),whole=parts[0]||'0',fraction=(parts[1]||'').slice(0,2);
 whole=whole.replace(/^0+(?=\d)/,'');
 var grouped=whole.replace(/\B(?=(\d{3})+(?!\d))/g,',');
 if(fixed)fraction=(fraction+'00').slice(0,2);
 if(hasDot||fixed)return grouped+'.'+fraction;
 return grouped;
}
function formatMemoInputAmount(value){return formatAmountInput(value,true)}
function amountUnitText(count,unit){
 if(count===1)return unit.one;
 if(count===2)return unit.two;
 var words=integerToArabicWords(count);
 if(count>=3&&count<=10)return words+' '+unit.plural;
 // After hundreds and larger scale words, use the currency singular when the final pair is 0–2,
 // and the plural when it is 3–10. Eleven through ninety-nine retain the accusative singular.
 if(count>=100){
  var remainder=count%100;
  if(remainder<=2)return words+' '+unit.singular;
  if(remainder<=10)return words+' '+unit.plural;
 }
 return words+' '+unit.accusative;
}
function amountInArabicWords(amount,currency){
 var raw=normalizeAmountValue(amount),value=Number(raw);
 if(!raw||!Number.isFinite(value)||value<=0)return '';
 var cents=Math.round(value*100),whole=Math.floor(cents/100),fraction=cents%100;
 var units={
  YER:{one:'ريال يمني واحد',two:'ريالان يمنيان',singular:'ريال يمني',plural:'ريالات يمنية',accusative:'ريالاً يمنياً',
   sub:{one:'فلس واحد',two:'فلسان',singular:'فلس',plural:'فلوس',accusative:'فلساً'}},
  SAR:{one:'ريال سعودي واحد',two:'ريالان سعوديان',singular:'ريال سعودي',plural:'ريالات سعودية',accusative:'ريالاً سعودياً',
   sub:{one:'هللة واحدة',two:'هللتان',singular:'هللة',plural:'هللات',accusative:'هللة'}},
  USD:{one:'دولار أمريكي واحد',two:'دولاران أمريكيان',singular:'دولار أمريكي',plural:'دولارات أمريكية',accusative:'دولاراً أمريكياً',
   sub:{one:'سنت واحد',two:'سنتان',singular:'سنت',plural:'سنتات',accusative:'سنتاً'}},
  AED:{one:'درهم إماراتي واحد',two:'درهمان إماراتيان',singular:'درهم إماراتي',plural:'دراهم إماراتية',accusative:'درهماً إماراتياً',
   sub:{one:'فلس واحد',two:'فلسان',plural:'فلوس',accusative:'فلساً'}},
  EUR:{one:'يورو واحد',two:'يوروان',singular:'يورو',plural:'يوروهات',accusative:'يورواً',
   sub:{one:'سنت واحد',two:'سنتان',plural:'سنتات',accusative:'سنتاً'}}
 };
 var unit=units[String(currency||'YER').toUpperCase()]||units.YER,parts=[];
 if(whole)parts.push(amountUnitText(whole,unit));
 if(fraction)parts.push(amountUnitText(fraction,unit.sub));
 if(!parts.length)return '';
 return 'فقط '+parts.join(' و')+' لا غير';
}
function formatMemoAmount(value){
 var raw=normalizeAmountValue(value);if(!raw)return '';
 var n=Number(raw);if(!Number.isFinite(n))return '';
 try{return new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)}catch(e){return formatAmountInput(raw,true)}
}

function memoTotalsByCurrency(rows){
 var totals=Object.create(null);
 (rows||[]).forEach(function(row){var amount=Number(row&&row.amount)||0,currency=String(row&&row.currency||'YER').toUpperCase();if(amount>0)totals[currency]=(totals[currency]||0)+amount});
 return Object.keys(totals).sort().map(function(currency){return {currency:currency,amount:totals[currency]}});
}
function memoTotalText(rows){return memoTotalsByCurrency(rows).map(function(item){return formatMemoAmount(item.amount)+' '+currencyLabel(item.currency)}).join(' | ')}
function memoSummaryMarkup(m){
 var beneficiaries=memoDocumentBeneficiariesForMemo(m),rows=memoFlattenRows(beneficiaries);
 return '<div class="memo-summary-bar memo-no-print" id="memo-live-summary"><span><small>عدد المستفيدين</small><strong>'+memoRecipientCount(beneficiaries)+'</strong></span><span class="memo-summary-separator" aria-hidden="true"></span><span class="memo-summary-amount"><small>إجمالي التحويل حسب العملة</small><strong>'+(memoTotalText(rows)||'—')+'</strong></span><span class="memo-summary-separator" aria-hidden="true"></span><span><small>نوع التحويل</small><strong>'+(m.kind==='multiple'?'تحويل متعدد':'تحويل مفرد')+'</strong></span></div>';
}
function validateMemoData(data,requireComplete){
 var beneficiaries=memoBeneficiariesForMemo(data),active=beneficiaries.filter(function(person){
  return String(person.name||'').trim()||String(person.phone||'').trim()||(person.transfers||[]).some(memoHasTransferEntry);
 });
 if(data&&data.kind==='single'&&active.length>1)return {error:'التحويل المفرد يسمح بمستفيد واحد فقط، ويمكن إضافة أكثر من عملة للمستفيد نفسه.'};
 if(requireComplete&&!active.length)return {error:'أدخل بيانات مستفيد واحد على الأقل قبل إرسال المذكرة.'};
 var seen=Object.create(null),duplicates=[];
 for(var i=0;i<active.length;i++){
  var person=active[i],name=String(person.name||'').trim(),phone=normalizePhoneDigits(person.phone);
  var transfers=(Array.isArray(person.transfers)?person.transfers:[]).filter(memoHasTransferEntry);
  var seenCurrencies=Object.create(null);
  if(phone&&(phone.length<7||phone.length>15))return {error:'رقم الجوال للمستفيد رقم '+(i+1)+' غير صحيح. أدخل من 7 إلى 15 رقماً.'};
  if(requireComplete&&(!name||!phone))return {error:'أكمل اسم ورقم جوال المستفيد رقم '+(i+1)+' قبل الإرسال.'};
  if(requireComplete&&!transfers.some(function(item){return Number(item.amount)>0}))return {error:'أضف مبلغاً صحيحاً واحداً على الأقل للمستفيد رقم '+(i+1)+'، ويمكن إضافة عملات أخرى.'};
  for(var j=0;j<transfers.length;j++){
   var amount=Number(transfers[j].amount),currency=String(transfers[j].currency||'YER').toUpperCase();
   if(!['YER','SAR','USD','AED','EUR'].includes(currency))return {error:'العملة في الحوالة رقم '+(j+1)+' للمستفيد '+(i+1)+' غير صحيحة.'};
   if(data&&data.kind==='single'){
    if(seenCurrencies[currency])return {error:'لا يجوز تكرار العملة نفسها في التحويل المفرد. عدّل مبلغ العملة في السطر الموجود بدلاً من إضافة سطر مكرر.'};
    seenCurrencies[currency]=true;
   }
   if(transfers[j].amount!==''&&transfers[j].amount!=null&&(!Number.isFinite(amount)||amount<0||amount>999999999999))return {error:'قيمة المبلغ غير صحيحة في الحوالة رقم '+(j+1)+' للمستفيد '+(i+1)+'.'};
   if(requireComplete&&(!Number.isFinite(amount)||amount<=0))return {error:'أدخل مبلغاً أكبر من صفر لكل عملة مضافة للمستفيد رقم '+(i+1)+'.'};
   if(requireComplete&&!String(transfers[j].statement||'').trim())return {error:'بيان الحوالة رقم '+(j+1)+' للمستفيد رقم '+(i+1)+' إجباري. اكتب سبباً أو وصفاً واضحاً للحوالة.'};
  }
  if(phone){if(seen[phone]!==undefined)duplicates.push({phone:phone,first:seen[phone]+1,again:i+1});else seen[phone]=i}
 }
 return {duplicates:duplicates};
}
function hasReadyRecipient(data){
 return memoBeneficiariesForMemo(data).some(function(person){
  var phone=normalizePhoneDigits(person.phone);
  return String(person.name||'').trim()&&phone.length>=7&&phone.length<=15&&(person.transfers||[]).some(function(item){return Number(item.amount)>0});
 });
}
function setMemoStatus(message,bad,toast){
 var status=$('#memo-status');if(status){status.hidden=false;status.textContent=message;status.className='memo-status'+(bad?' bad':' good')}
 if(toast!==false&&TG&&TG.toast)TG.toast(message);
}
function markFormDirty(){state.formDirty=true;state.formChangeSeq++;refreshLiveSummary();scheduleMemoAutoSave()}
function refreshLiveSummary(){
 var summary=$('#memo-live-summary'),data=readFormData(),merged=Object.assign({},state.memo||blankMemo(),data);
 if(summary)summary.outerHTML=memoSummaryMarkup(merged);
 var preview=$('.memo-preview-pages');
 if(preview){
  var rows=memoFlattenRows(memoDocumentBeneficiariesForMemo(merged)),pageChunks=memoPageChunks(merged,rows),pages=pageChunks.length,html='';
  for(var i=0;i<pages;i++){var page=pageChunks[i];html+=memoPageFields(merged,true,i,pages,page.rows,state.detailPermissions||{signStages:state.permissions&&state.permissions.signStages||{}},false,page.start)}
  preview.innerHTML=html;
  fitMemoPreviewToAvailableWidth();
  $$('[data-sign-stage]',preview).forEach(function(btn){btn.addEventListener('click',function(){signWithSavedSignature(btn.dataset.signStage)})});
  var count=$('.memo-preview-heading small');if(count)count.textContent='A4 · '+pages+' صفحة';
 }
}
function fitMemoPreviewToAvailableWidth(){
 var pages=$('.memo-preview-pages');
 if(!pages)return;
 var papers=$$('.memo-paper',pages);
 if(!papers.length)return;
 var pageStyle=window.getComputedStyle(pages);
 var horizontalPadding=(parseFloat(pageStyle.paddingLeft)||0)+(parseFloat(pageStyle.paddingRight)||0);
 // clientWidth already excludes borders and a vertical scrollbar; retain a small safety gap.
 var available=Math.max(0,pages.clientWidth-horizontalPadding-12);
 if(!available)return;
 papers.forEach(function(paper){
  var nativeWidth=Number(paper.dataset.previewNativeWidth);
  if(!nativeWidth){
   paper.style.zoom='1';
   nativeWidth=paper.getBoundingClientRect().width||paper.offsetWidth;
   if(!nativeWidth)return;
   paper.dataset.previewNativeWidth=String(nativeWidth);
  }
  var scale=Math.max(.1,Math.min(1,available/nativeWidth));
  var zoom=String(Number(scale.toFixed(4)));
  if(paper.style.zoom!==zoom)paper.style.zoom=zoom;
 });
}
function observeMemoPreviewFit(){
 var workspace=$('.memo-workspace-grid');
 if(state.memoPreviewResizeObserver){
  state.memoPreviewResizeObserver.disconnect();
  state.memoPreviewResizeObserver=null;
 }
 if(state.memoPreviewResizeHandler){
  window.removeEventListener('resize',state.memoPreviewResizeHandler);
  state.memoPreviewResizeHandler=null;
 }
 fitMemoPreviewToAvailableWidth();
 state.memoPreviewResizeHandler=fitMemoPreviewToAvailableWidth;
 window.addEventListener('resize',state.memoPreviewResizeHandler,{passive:true});
 if(workspace&&typeof ResizeObserver!=='undefined'){
  state.memoPreviewResizeObserver=new ResizeObserver(function(){fitMemoPreviewToAvailableWidth()});
  state.memoPreviewResizeObserver.observe(workspace);
 }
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
function memoListen(target,eventName,handler){
 if(!target)return false;
 if(typeof target.addEventListener==='function'){
  target.addEventListener(eventName,handler);
  return true;
 }
 if(typeof target.length==='number'){
  var attached=0;
  Array.prototype.forEach.call(target,function(item){
   if(item&&typeof item.addEventListener==='function'){item.addEventListener(eventName,handler);attached++}
  });
  return attached>0;
 }
 return false;
}
function appShell(){
 root.innerHTML=
 '<div class="memo-app">'+
  '<header class="memo-app-head">'+
   '<div class="memo-app-title"><span class="memo-kicker">المستندات المالية</span><h1>مذكرات التحويل</h1><p>أنشئ مذكرة واضحة، راجع تفاصيلها، ثم أرسلها للاعتمادات بالتسلسل.</p></div>'+
   '<div class="memo-head-actions">'+
    '<button class="memo-btn" type="button" id="memo-letterhead-btn" '+(state.settings&&state.settings.canEditOwn&&memoActionAllowed('letterheadSettings')?'':'hidden')+'>▧ إعداد الترويسة الرسمية</button>'+
    '<button class="memo-btn" type="button" id="memo-signature-settings-btn" '+(state.signatureSettings&&state.signatureSettings.canEditOwn&&memoActionAllowed('signatureSettings')?'':'hidden')+'>✍ توقيعي الرسمي</button>'+
    '<button class="memo-btn" type="button" id="memo-admin-settings-btn" '+(state.permissions&&state.permissions.isAdmin?'':'hidden')+'>⚙ الإعدادات</button>'+
    '<button class="memo-btn primary" type="button" id="memo-new-btn" '+(state.permissions&&state.permissions.canCreate&&memoActionAllowed('create')?'':'hidden')+'>＋ مذكرة جديدة</button>'+
   '</div>'+
  '</header>'+
  '<div id="memo-status" class="memo-status" hidden role="status" aria-live="polite"></div>'+
  '<section id="memo-screen"></section>'+
 '</div>'+
 '<div class="memo-modal-backdrop" id="memo-copy-modal" hidden><div class="memo-modal" role="dialog" aria-modal="true" aria-labelledby="memo-copy-title">'+
  '<div class="memo-modal-head"><div><span class="memo-kicker">تسريع الإدخال</span><h3 id="memo-copy-title">نسخ بيانات مذكرة سابقة</h3></div><button class="memo-icon-btn" type="button" id="memo-copy-close" aria-label="إغلاق">×</button></div>'+
  '<input id="memo-copy-search" type="search" placeholder="ابحث برقم المذكرة أو الموضوع أو المستفيد..." autocomplete="off"><div id="memo-copy-results" class="memo-beneficiary-results"></div>'+
 '</div></div>'+
 '<div class="memo-modal-backdrop" id="memo-beneficiary-modal" hidden><div class="memo-modal" role="dialog" aria-modal="true" aria-labelledby="memo-beneficiary-title">'+
  '<div class="memo-modal-head"><div><span class="memo-kicker">قاعدة المستفيدين</span><h3 id="memo-beneficiary-title">استرجاع بيانات مستفيد سابق</h3></div><button class="memo-icon-btn" type="button" id="memo-beneficiary-close" aria-label="إغلاق">×</button></div>'+
  '<input id="memo-beneficiary-search" type="search" placeholder="ابحث بالاسم أو رقم الجوال..." autocomplete="off"><div id="memo-beneficiary-results" class="memo-beneficiary-results"></div>'+
 '</div></div>'+
 '<div class="memo-modal-backdrop" id="memo-letterhead-modal" hidden><div class="memo-modal memo-letterhead-modal" role="dialog" aria-modal="true" aria-labelledby="memo-letterhead-title">'+
  '<div class="memo-modal-head"><div><span class="memo-kicker">هوية المستند</span><h3 id="memo-letterhead-title">الترويسة الرسمية</h3></div><button class="memo-icon-btn" type="button" id="memo-letterhead-close" aria-label="إغلاق">×</button></div>'+
  '<p class="memo-muted">ارفع صورة A4 كاملة بالطول لتكون ترويستك الخاصة. تُحفظ على حسابك فقط وتظهر في مذكراتك، ولا تؤثر على ترويسات بقية المستخدمين.</p>'+
  '<div class="memo-letterhead-preview" id="memo-letterhead-preview"><div class="memo-letterhead-blank"><strong>صفحة A4 بيضاء</strong><small>لم يتم إعداد ترويسة لهذا الحساب بعد</small></div></div>'+
  '<div class="memo-letterhead-meta" id="memo-letterhead-meta">'+esc(state.settings&&state.settings.fileName||'لا توجد ترويسة محفوظة لهذا الحساب')+'</div>'+
  '<label class="memo-btn memo-file-label" for="memo-letterhead-file">اختيار صورة A4</label><input id="memo-letterhead-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>'+
  '<div class="memo-letterhead-help">المقاس المطلوب: A4 طولي بنسبة 210 × 297، دون قص أو هوامش إضافية. الصيغ المدعومة: PNG أو JPG أو WebP.</div>'+
  '<div class="memo-modal-actions"><button class="memo-btn" type="button" id="memo-letterhead-reset">إزالة ترويستي والعودة للصفحة البيضاء</button><button class="memo-btn primary" type="button" id="memo-letterhead-save" disabled>حفظ الترويسة</button></div>'+
 '</div></div>'+
 '<div class="memo-modal-backdrop" id="memo-signature-modal" hidden><div class="memo-modal memo-signature-modal" role="dialog" aria-modal="true" aria-labelledby="memo-signature-title">'+
  '<div class="memo-modal-head"><div><span class="memo-kicker">اعتماد باسم الحساب</span><h3 id="memo-signature-title">توقيعي الرسمي</h3></div><button class="memo-icon-btn" type="button" id="memo-signature-close" aria-label="إغلاق">×</button></div>'+
  '<p class="memo-muted">اسحب التوقيع داخل المعاينة لتحريكه، أو استخدم أشرطة التحريك والحجم. يمكنك ضبط حساسية إزالة الخلفية قبل الحفظ.</p>'+
  '<div class="memo-signature-stage" id="memo-signature-preview"><span>لا يوجد توقيع محفوظ</span></div>'+
  '<div class="memo-letterhead-meta" id="memo-signature-meta">'+esc(state.signatureSettings&&state.signatureSettings.fileName||'لا يوجد توقيع محفوظ لهذا الحساب')+'</div>'+
  '<div class="memo-signature-controls">'+
   '<label><span>قوة إزالة الخلفية <output id="memo-signature-tolerance-value">20</output></span><input id="memo-signature-tolerance" type="range" min="5" max="80" step="1" value="20"></label>'+
   '<label><span>تحريك أفقي <output id="memo-signature-x-value">0</output></span><input id="memo-signature-x" type="range" min="-35" max="35" step="1" value="0"></label>'+
   '<label><span>تحريك رأسي <output id="memo-signature-y-value">0</output></span><input id="memo-signature-y" type="range" min="-35" max="35" step="1" value="0"></label>'+
   '<label><span>حجم التوقيع <output id="memo-signature-scale-value">100%</output></span><input id="memo-signature-scale" type="range" min="50" max="160" step="5" value="100"></label>'+
   '<button class="memo-btn" type="button" id="memo-signature-layout-reset">إعادة ضبط الموضع والحجم</button>'+
  '</div>'+
  '<label class="memo-btn memo-file-label" for="memo-signature-file">اختيار صورة التوقيع</label><input id="memo-signature-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>'+
  '<button class="memo-btn" type="button" id="memo-signature-reprocess" hidden>إعادة معالجة التوقيع المحفوظ</button>'+
  '<div class="memo-letterhead-help">يفضل أن تكون الصورة واضحة والتوقيع بلون داكن على خلفية بيضاء أو فاتحة. تتم إزالة الخلفية وقص الفراغات الزائدة داخل المتصفح.</div>'+
  '<div class="memo-modal-actions"><button class="memo-btn" type="button" id="memo-signature-reset">إزالة توقيعي</button><button class="memo-btn primary" type="button" id="memo-signature-save" disabled>حفظ التوقيع الرسمي</button></div>'+
 '</div></div>'+
  '<div class="memo-modal-backdrop" id="memo-admin-settings-modal" hidden><div class="memo-modal memo-admin-settings-modal" role="dialog" aria-modal="true" aria-labelledby="memo-admin-settings-title">'+
   '<div class="memo-modal-head"><div><span class="memo-kicker">إدارة النظام</span><h3 id="memo-admin-settings-title">إعدادات مذكرات التحويل</h3></div><button class="memo-icon-btn" type="button" id="memo-admin-settings-close" aria-label="إغلاق">×</button></div>'+
   '<div id="memo-admin-settings-content" class="memo-admin-settings-content"><div class="memo-muted">جارٍ تحميل الإعدادات...</div></div>'+
   '<div class="memo-modal-actions"><button class="memo-btn" type="button" id="memo-admin-settings-cancel">إغلاق</button><button class="memo-btn primary" type="button" id="memo-admin-settings-save">حفظ خيارات النظام</button></div>'+
  '</div></div>';
 memoListen($('#memo-new-btn'),'click',function(){openNew()});
 memoListen($('#memo-letterhead-btn'),'click',openLetterheadSettings);
 memoListen($('#memo-signature-settings-btn'),'click',function(){state.signatureStage='';openSignatureSettings()});
 memoListen($('#memo-admin-settings-btn'),'click',openTransferMemoAdminSettings);
 memoListen($('#memo-admin-settings-close'),'click',closeTransferMemoAdminSettings);
 memoListen($('#memo-admin-settings-cancel'),'click',closeTransferMemoAdminSettings);
 memoListen($('#memo-admin-settings-save'),'click',saveTransferMemoAdminSettings);
 memoListen($('#memo-admin-settings-content'),'change',function(event){if(event.target&&event.target.getAttribute('data-memo-admin-option')==='allowPostApprovalEdit'){$$('[data-memo-user-action="postApprovalEdit"]',$('#memo-admin-settings-content')).forEach(function(input){input.disabled=!event.target.checked})}});
 memoListen($('#memo-signature-close'),'click',closeSignatureSettings);
 memoListen($('#memo-signature-file'),'change',handleSignatureFile);
 memoListen($('#memo-signature-reprocess'),'click',reprocessSavedSignature);
 memoListen($('#memo-signature-tolerance'),'input',handleSignatureToleranceChange);
 ['x','y','scale'].forEach(function(key){memoListen($('#memo-signature-'+key),'input',handleSignatureLayoutChange)});
 memoListen($('#memo-signature-layout-reset'),'click',resetSignatureLayout);
 memoListen($('#memo-signature-preview'),'pointerdown',beginSignatureDrag);
 memoListen($('#memo-signature-preview'),'pointermove',moveSignatureDrag);
 memoListen($('#memo-signature-preview'),'pointerup',endSignatureDrag);
 memoListen($('#memo-signature-preview'),'pointercancel',endSignatureDrag);
 memoListen($('#memo-signature-save'),'click',function(){saveSignatureSettings(false)});
 memoListen($('#memo-signature-reset'),'click',function(){saveSignatureSettings(true)});
 memoListen($('#memo-beneficiary-close'),'click',function(){$('#memo-beneficiary-modal').hidden=true});
 memoListen($('#memo-copy-close'),'click',function(){$('#memo-copy-modal').hidden=true});
 memoListen($('#memo-letterhead-close'),'click',function(){$('#memo-letterhead-modal').hidden=true});
 memoListen($('#memo-copy-search'),'input',renderCopyPickerResults);
 memoListen($('#memo-beneficiary-search'),'input',searchBeneficiaries);
 memoListen($('#memo-letterhead-file'),'change',handleLetterheadFile);
 memoListen($('#memo-letterhead-save'),'click',function(){saveLetterheadSettings(false)});
 memoListen($('#memo-letterhead-reset'),'click',function(){saveLetterheadSettings(true)});
}
function renderList(){
 var app=$('.memo-app');if(app)app.classList.remove('is-editing');
 var screen=$('#memo-screen'),items=state.memos||[];
 var html='<section class="memo-list-intro"><div><span class="memo-kicker">سجل المستندات</span><h2>متابعة مذكرات التحويل</h2><p>اعرض المسودات والمذكرات المرسلة للاعتماد، وافتح أي مذكرة لمراجعة تفاصيلها.</p></div><div class="memo-list-tools"><input id="memo-filter" type="search" placeholder="بحث برقم المذكرة أو المستفيد أو الموضوع"><button class="memo-btn" id="memo-refresh" type="button">تحديث السجل</button>'+(state.permissions&&state.permissions.isAdmin===true?'<button class="memo-btn memo-renumber" id="memo-sequence-repair" type="button">إصلاح التسلسل السنوي</button>':'')+'</div></section>';
 html+='<div class="memo-list" id="memo-list-items">';
 if(!items.length)html+='<div class="memo-empty"><div class="memo-empty-icon">▤</div><strong>لا توجد مذكرات بعد</strong><p>ابدأ بمذكرة جديدة، وسيظهر سجلها هنا بعد حفظها.</p></div>';
 items.forEach(function(m){
  var memoPeople=memoBeneficiariesForMemo(m);
  var names=memoPeople.slice(0,2).map(function(person){return person.name}).filter(Boolean).join('، ');
  var extra=memoPeople.length>2?' +'+(memoPeople.length-2):'';
  var saved=!!(m.id&&m.number);
  var canCancel=saved&&m.status!=='cancelled'&&memoActionAllowed('cancel');
  var canRenumber=saved&&memoActionAllowed('renumber');
  var canDelete=saved&&memoActionAllowed('delete');
  html+='<article class="memo-list-row"><div class="memo-list-number"><span>رقم المذكرة</span><strong>'+esc(m.number||'—')+'</strong></div>'+
   '<div class="memo-list-main"><strong>'+esc(m.subject||'طلب تحويل')+'</strong><small>'+esc(names||'لم يحدد مستفيد بعد')+esc(extra)+'</small></div>'+
   '<div class="memo-list-meta"><span>'+esc(m.date||'')+'</span><span>'+esc(m.kind==='multiple'?'تحويل متعدد':'تحويل مفرد')+'</span></div>'+
   '<div class="memo-list-status">'+statusBadge(m.status)+'</div>'+(m.status==='cancelled'?'<div class="memo-list-cancel-reason">سبب الإلغاء: '+esc(m.cancelReason||'—')+'</div>':'')+'<button class="memo-btn" type="button" data-open-memo="'+esc(m.id)+'">فتح المذكرة ←</button>'+
   (canCancel?'<button class="memo-btn danger" type="button" data-cancel-memo="'+esc(m.id)+'">إلغاء المذكرة</button>':'')+
   (canRenumber?'<button class="memo-btn memo-renumber" type="button" data-renumber-memo="'+esc(m.id)+'">إعادة الترقيم</button>':'')+
   (canDelete?'<button class="memo-btn danger memo-delete-final" type="button" data-delete-memo="'+esc(m.id)+'">حذف نهائي</button>':'')+'</article>';
 });
 html+='</div>';
 screen.innerHTML=html;
 $('#memo-refresh').addEventListener('click',loadList);
 var repairSequenceButton=$('#memo-sequence-repair');
 if(repairSequenceButton)repairSequenceButton.addEventListener('click',repairMemoSequence);
 $$('[data-cancel-memo]',screen).forEach(function(btn){btn.addEventListener('click',function(){cancelMemo(btn.dataset.cancelMemo)})});
 $$('[data-delete-memo]',screen).forEach(function(btn){btn.addEventListener('click',function(){var item=(state.memos||[]).find(function(m){return m.id===btn.dataset.deleteMemo});if(item)deleteMemoPermanently(item.id,item.number)})});
 $$('[data-renumber-memo]',screen).forEach(function(btn){btn.addEventListener('click',function(){var item=(state.memos||[]).find(function(m){return m.id===btn.dataset.renumberMemo});if(item)renumberMemo(item.id,item.number)})});
 $('#memo-filter').addEventListener('input',function(){
  var q=this.value.trim().toLocaleLowerCase('ar');
  $$('.memo-list-row',screen).forEach(function(row){row.hidden=!row.textContent.toLocaleLowerCase('ar').includes(q)});
 });
 $$('[data-open-memo]',screen).forEach(function(btn){btn.addEventListener('click',function(){openMemo(btn.getAttribute('data-open-memo'))})});
}
function $$(s,scope){return Array.prototype.slice.call((scope||root).querySelectorAll(s))}
async function repairMemoSequence(){
 if(!state.permissions||state.permissions.isAdmin!==true){notify('إصلاح التسلسل السنوي مخصص لمدير النظام فقط.',true);return}
 var year=new Date().getFullYear();
 var message='سيعيد النظام ترقيم جميع المذكرات المسجلة للسنة '+year+' بشكل متتابع بدءاً من 0001، مع حفظ كل رقم سابق في سجل التاريخ، ودون حذف المذكرات أو تغيير حالات اعتمادها.\n\nتنبيه: إذا كانت هناك نسخ مطبوعة بالأرقام القديمة، فيجب استبدالها بعد الإصلاح.\n\nهل تريد إصلاح التسلسل السنوي الآن؟';
 if(!window.confirm(message))return;
 var button=$('#memo-sequence-repair');if(button)button.disabled=true;
 try{
  var result=await request('/api/transfer-memos/sequence-repair','POST',{});
  notify('تم إصلاح تسلسل سنة '+result.year+'. عدد المذكرات: '+result.total+'، الأرقام التي تم تحديثها: '+result.changed+'. الرقم التالي: '+result.nextNumber+'.');
  await loadList();
 }catch(error){
  notify(error.message,true);
  if(button)button.disabled=false;
 }
}
function memoActionAllowed(id,detailPermissions){
 var detail=detailPermissions||state.detailPermissions||{};
 if(detail.isAdmin===true||state.permissions&&state.permissions.isAdmin===true)return true;
 var permissions=detail.actionPermissions||state.permissions&&state.permissions.actionPermissions||{};
 return permissions[id]===true;
}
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
  (opts.textarea?'<textarea data-memo-field="'+esc(name)+'" '+(opts.attrs||'')+' '+(opts.disabled?'disabled':'')+' placeholder="'+esc(opts.placeholder||'')+'">'+esc(value)+'</textarea>':
  '<input data-memo-field="'+esc(name)+'" '+(opts.attrs||'')+' type="'+esc(opts.type||'text')+'" value="'+esc(value)+'" '+(opts.disabled?'disabled':'')+(opts.amount?' data-amount-input="true" inputmode="decimal" dir="ltr"':'')+(opts.readonly?' readonly':'')+' placeholder="'+esc(opts.placeholder||'')+'">')+
 '</label>';
}
function currencyOptions(value,usedCurrencies){
 var options=[['YER','ريال يمني'],['SAR','ريال سعودي'],['USD','دولار أمريكي'],['AED','درهم إماراتي'],['EUR','يورو']];
 return options.filter(function(pair){return !usedCurrencies||!usedCurrencies[pair[0]]||value===pair[0]})
  .map(function(pair){return '<option value="'+pair[0]+'" '+(value===pair[0]?'selected':'')+'>'+pair[1]+'</option>'}).join('');
}
function renderRows(m,editable){
 var rows=m.rows||[blankRow()];
 if(m.kind==='multiple'){
  var html='<div class="memo-toolbar memo-no-print"><strong class="memo-label">بيانات المستفيدين</strong><button class="memo-btn" id="memo-add-row" type="button" '+(editable?'':'disabled')+'>＋ إضافة مستفيد</button><button class="memo-btn" id="memo-recall" type="button" '+(editable?'':'disabled')+'>استرجاع بيانات سابقة</button></div>';
  html+='<table class="memo-multi-table"><thead><tr><th>#</th><th class="memo-col-name">الاسم</th><th class="memo-col-phone">رقم الجوال</th><th class="memo-col-amount">المبلغ</th><th class="memo-col-currency">العملة</th><th class="memo-col-statement">البيان *</th><th class="memo-col-recall"></th><th class="memo-col-remove"></th></tr></thead><tbody>';
  rows.forEach(function(row,i){html+='<tr data-memo-row="'+i+'"><td>'+(i+1)+'</td>'+
   '<td><input data-row-field="name" value="'+esc(row.name)+'" placeholder="اسم المستفيد" '+(editable?'':'disabled')+'></td>'+
   '<td><input data-row-field="phone" value="'+esc(row.phone)+'" placeholder="الجوال" '+(editable?'':'disabled')+'></td>'+
   '<td><div class="memo-edit-amount"><input data-row-field="amount" data-amount-input="true" inputmode="decimal" dir="ltr" type="text" value="'+esc(formatMemoInputAmount(row.amount))+'" placeholder="0.00" '+(editable?'':'disabled')+'><small class="memo-amount-words-live">'+esc(amountInArabicWords(row.amount,row.currency||'YER'))+'</small></div></td>'+
   '<td><select data-row-field="currency" '+(editable?'':'disabled')+'>'+currencyOptions(row.currency||'YER')+'</select></td>'+
   '<td><input data-row-field="statement" value="'+esc(row.statement)+'" placeholder="البيان (إجباري)" aria-required="true" '+(editable?'required':'disabled')+'></td>'+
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
  field('المبلغ رقمًا','row-amount',formatMemoInputAmount(row.amount),{disabled:!editable,type:'text',amount:true,placeholder:'0.00'})+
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
  var parts=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn',{day:'2-digit',month:'long',year:'numeric',numberingSystem:'latn'}).formatToParts(date),o={};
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
function formatUmmAlQuraDate(dateValue){
 var parts=getHijriParts(dateValue);
 return [parts.day,parts.month,parts.year].filter(Boolean).join(' / ');
}
function formatGregorianEnglishDate(dateValue){
 var date=new Date(String(dateValue||dateNow())+'T00:00:00');
 try{
  var parts=new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn',{day:'2-digit',month:'long',year:'numeric',numberingSystem:'latn'}).formatToParts(date),o={};
  parts.forEach(function(part){if(part.type!=='literal')o[part.type]=part.value});
  return [o.day,o.month,o.year].filter(Boolean).join(' / ');
 }catch(e){
  return dateValue||'';
 }
}
function memoGregorianDateMarkup(dateValue){
 var date=new Date(String(dateValue||dateNow())+'T00:00:00');
 try{
  var parts=new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn',{day:'2-digit',month:'long',year:'numeric',numberingSystem:'latn'}).formatToParts(date),o={};
  parts.forEach(function(part){if(part.type!=='literal')o[part.type]=part.value});
  if(!o.day||!o.month||!o.year)throw new Error('Incomplete Gregorian date');
  return '<bdi class="memo-gregorian-year" dir="ltr">'+o.year+'</bdi>'+
   '<span class="memo-gregorian-separator" aria-hidden="true">/</span>'+
   '<bdi class="memo-gregorian-month" dir="rtl">'+o.month+'</bdi>'+
   '<span class="memo-gregorian-separator" aria-hidden="true">/</span>'+
   '<bdi class="memo-gregorian-day" dir="ltr">'+o.day+'</bdi>';
 }catch(e){return String(dateValue||'')}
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
function signatureLayoutValues(signature){
 var layout=signature&&signature.layout||{};
 return {
  x:Math.max(-35,Math.min(35,Number(layout.x)||0)),
  y:Math.max(-35,Math.min(35,Number(layout.y)||0)),
  scale:Math.max(.5,Math.min(1.6,Number(layout.scale)||1))
 };
}
function signatureImageStyle(signature){
 var layout=signatureLayoutValues(signature);
 return 'left:'+(50+layout.x)+'%;top:'+(50+layout.y)+'%;width:80%;height:80%;transform:translate(-50%,-50%) scale('+layout.scale+')';
}
function memoApprovalMarkup(m,permissions,printMode){
 var signatures=m.signatures||{},current=permissions.currentStage||currentStageFromStatus(m.status);
 return '<section class="memo-doc-approvals" aria-label="الاعتمادات الإدارية"><div class="memo-approval-grid">'+STAGES.map(function(stage,index){
  var sig=signatures[stage.id],signed=!!(sig&&sig.data),stateClass=signed?'is-signed':(m.status==='cancelled'?'is-cancelled':(current===stage.id?'is-current':'is-waiting')),content='';
  if(signed)content='<div class="memo-doc-signature-area"><img class="memo-doc-signature" style="'+signatureImageStyle(sig)+'" src="'+esc(sig.data)+'" alt="توقيع '+esc(sig.displayName||stage.title)+'"></div><strong>'+esc(sig.displayName||'معتمد')+'</strong><small class="memo-approval-state is-signed">معتمد · '+esc(formatDateTime(sig.signedAt))+'</small>';
  else if(m.status==='cancelled')content='<div class="memo-doc-signature-area"><div class="memo-doc-sign-line"></div></div><small class="memo-approval-state is-cancelled">توقفت المرحلة بسبب إلغاء المذكرة</small>';
  else if(m.status==='paper_approval')content='<div class="memo-doc-signature-area"><div class="memo-doc-sign-line"></div></div>';
  else content='<div class="memo-doc-signature-area"><div class="memo-doc-sign-line"></div></div><small class="memo-approval-state '+(current===stage.id?'is-current':'is-waiting')+'">'+(current===stage.id?'بانتظار الاعتماد':'بانتظار المرحلة السابقة')+'</small>';
  return '<article class="memo-approval-card '+stateClass+'"><strong class="memo-approval-title"><span class="memo-approval-step">'+(index+1)+'</span><span>'+esc(stage.title)+'</span></strong><div class="memo-approval-body">'+content+'</div></article>';
 }).join('')+'</div>'+(m.status==='paper_approval'?'<p class="memo-approval-paper-note">يُستكمل التوقيع يدوياً على النسخة المطبوعة</p>':'')+'</section>';
}
function memoApprovalControlMarkup(m,permissions){
 var signatures=m.signatures||{},current=permissions.currentStage||currentStageFromStatus(m.status);
 if(m.status==='paper_approval'){
  return '<section class="memo-approval-management memo-no-print"><div class="memo-approval-management-head"><div><span class="memo-kicker">مسار اعتماد غير إلكتروني</span><h3>اعتماد ورقي</h3><p>تم اختيار الاعتماد الورقي لهذه المذكرة. اطبع النسخة لاستكمال التوقيعات يدوياً في خانات الاعتماد.</p></div><span class="memo-state">بانتظار التوقيع الورقي</span></div></section>';
 }
 return '<section class="memo-approval-management memo-no-print"><div class="memo-approval-management-head"><div><span class="memo-kicker">مساحة مستقلة للاعتمادات</span><h3>اعتمادات المذكرة</h3><p>تظهر هنا توقيعات المعتمدين كلٌّ في خانته، ويمكن للمعتمد ضبط توقيعه قبل حفظه.</p></div><span class="memo-approval-count">'+STAGES.filter(function(stage){return !!(signatures[stage.id]&&signatures[stage.id].data)}).length+' / '+STAGES.length+' اعتمادات</span></div><div class="memo-approval-management-grid">'+STAGES.map(function(stage){
  var sig=signatures[stage.id],canSign=!!(permissions.signStages&&permissions.signStages[stage.id]&&current===stage.id&&!sig);
  var content='';
  if(sig&&sig.data)content='<div class="memo-approval-person-sign"><img style="'+signatureImageStyle(sig)+'" src="'+esc(sig.data)+'" alt="توقيع '+esc(sig.displayName||stage.title)+'"><span class="memo-signature-saved">تم الاعتماد</span></div><strong>'+esc(sig.displayName||'المعتمد')+'</strong><small>'+esc(formatDateTime(sig.signedAt))+'</small>';
  else if(m.status==='cancelled')content='<div class="memo-approval-awaiting">أُلغيت المذكرة</div><small>توقفت دورة الاعتماد بسبب الإلغاء</small>';
  else if(canSign)content='<div class="memo-approval-awaiting">دورك للاعتماد</div><button class="memo-btn primary" type="button" data-sign-stage="'+stage.id+'">'+(state.signatureSettings&&state.signatureSettings.signatureData?'اعتماد بتوقيعي الرسمي':'إعداد توقيعي ثم الاعتماد')+'</button><small>'+(state.signatureSettings&&state.signatureSettings.signatureData?'سيُدرج توقيعك المحفوظ تلقائياً':'ارفع توقيعك مرة واحدة قبل الاعتماد')+'</small>';
  else content='<div class="memo-approval-awaiting">'+(current===stage.id?'بانتظار المعتمد':'بانتظار المرحلة السابقة')+'</div><small>لم يتم الاعتماد بعد</small>';
  return '<article class="memo-approval-management-card '+(sig?'is-signed':(canSign?'is-current':''))+'"><div class="memo-approval-management-title"><strong>'+esc(stage.title)+'</strong><span>'+(sig?'معتمد':(canSign?'مطلوب منك':'قيد الانتظار'))+'</span></div><div class="memo-approval-management-content">'+content+'</div></article>';
 }).join('')+'</div></section>';
}
function letterheadForMemo(m){
 var creatorKey=m&&m.createdBy&&m.createdBy.key||'';
 var currentKey=state.actor&&state.actor.key||'';
 if(!creatorKey|| (currentKey&&creatorKey===currentKey))return state.settings&&state.settings.letterheadData||'';
 return typeof (m&&m.letterheadData)==='string'?m.letterheadData:'';
}
function memoTextLineCount(value,charactersPerLine){
 var text=String(value==null?'':value).trim();
 if(!text)return 1;
 return text.split(/\r?\n/).reduce(function(total,line){
  return total+Math.max(1,Math.ceil(Array.from(line).length/charactersPerLine));
 },0);
}
function memoRowPageUnits(row){
 row=row||{};
 // Estimate row height from the fields that can wrap in the multiple-transfer table.
 var statementLines=memoTextLineCount(row.statement,48);
 var nameLines=memoTextLineCount(row.name,26);
 return .68+Math.max(0,statementLines-1)*.23+Math.max(0,nameLines-1)*.13;
}
function memoSingleRowPageUnits(row){
 row=row||{};
 var words=row.amountWords||amountInArabicWords(row.amount,row.currency||'YER');
 var lines=Math.max(memoTextLineCount(words,40),memoTextLineCount(row.statement,42));
 return 1.8+Math.max(0,lines-1)*.28;
}
function memoPageChunks(m,rows){
 rows=Array.isArray(rows)&&rows.length?rows:[blankRow()];
 if(!m)return [{rows:[rows[0]],start:0}];
 var chunks=[],single=m.kind==='single';
 var finalPageCapacity=7.15;
 if(single){
  var cardUnits=rows.map(memoSingleRowPageUnits),pairUnits=[];
  for(var pairIndex=0;pairIndex<cardUnits.length;pairIndex+=2){
   pairUnits.push(Math.max(cardUnits[pairIndex],cardUnits[pairIndex+1]||0)+.18);
  }
  var pairStart=0,remainingPairs=pairUnits.reduce(function(sum,value){return sum+value},0);
  while(pairStart<pairUnits.length){
   if(remainingPairs<=finalPageCapacity||pairStart===pairUnits.length-1){
    var finalStart=pairStart*2;
    chunks.push({rows:rows.slice(finalStart),start:finalStart});
    break;
   }
   var pairCapacity=chunks.length===0?8.6:11.8,pairEnd=pairStart,pairUsed=0;
   while(pairEnd<pairUnits.length-1&&pairUsed+pairUnits[pairEnd]<=pairCapacity){
    pairUsed+=pairUnits[pairEnd];pairEnd++;
   }
   if(pairEnd===pairStart){pairUsed=pairUnits[pairStart];pairEnd=pairStart+1}
   var rowStart=pairStart*2,rowEnd=Math.min(pairEnd*2,rows.length);
   chunks.push({rows:rows.slice(rowStart,rowEnd),start:rowStart});
   for(var p=pairStart;p<pairEnd;p++)remainingPairs-=pairUnits[p];
   pairStart=pairEnd;
  }
  return chunks;
 }

 // Balance multiple-transfer rows across A4 pages while preserving each
 // beneficiary group on the same page whenever the available height permits.
 var units=rows.map(memoRowPageUnits);
 var totalUnits=units.reduce(function(sum,value){return sum+value},0);
 var firstPageCapacity=12,middlePageCapacity=14,multiFinalPageCapacity=9.8;
 // Fifteen normally sized transfers can share one A4 page. More rows, or
 // genuinely long statements, still paginate to protect the approval footer.
 var multiSinglePageCapacity=14;
 if(rows.length<=15&&totalUnits<=multiSinglePageCapacity){
  return [{rows:rows.slice(),start:0}];
 }
 var pageCount=2;
 function pageCapacityTotal(count){
  return firstPageCapacity+multiFinalPageCapacity+Math.max(0,count-2)*middlePageCapacity;
 }
 while(pageCount<rows.length&&totalUnits>pageCapacityTotal(pageCount))pageCount++;
 var capacities=[firstPageCapacity];
 for(var pageIndex=1;pageIndex<pageCount-1;pageIndex++)capacities.push(middlePageCapacity);
 capacities.push(multiFinalPageCapacity);

 // Pack each earlier sheet up to its real content capacity. Do not split the
 // rows evenly: that caused a large unused lower half on page one.
 var start=0,remainingUnits=totalUnits;
 for(var page=0;page<pageCount;page++){
  if(page===pageCount-1){
   chunks.push({rows:rows.slice(start),start:start});
   break;
  }
  var pagesRemaining=pageCount-page;
  var maxEnd=rows.length-(pagesRemaining-1);
  var used=0,end=start,lastGroupBoundary=start;
  while(end<maxEnd&&used+units[end]<=capacities[page]){
   used+=units[end];end++;
   if(end===rows.length||rows[end-1].beneficiaryIndex!==rows[end].beneficiaryIndex)lastGroupBoundary=end;
  }
  if(lastGroupBoundary>start){
   end=lastGroupBoundary;
   used=units.slice(start,end).reduce(function(sum,value){return sum+value},0);
  }else if(end===start){
   used=units[start];end=start+1;
  }
  // Prefer a beneficiary boundary within the available sheet height.
  chunks.push({rows:rows.slice(start,end),start:start});
  remainingUnits-=used;
  start=end;
 }
 return chunks;
}
function memoSingleDetailsMarkup(m,rows,firstRowIndex,isFirst){
 var people=memoBeneficiariesForMemo(m),person=people[0]||blankBeneficiary(),html='';
 var totalTransfers=memoFlattenRows(people).length;
 var transferMarkers=['◆','✦','◈','✧','●','⬟','◇','✺'];
 if(isFirst){
  html+='<section class="memo-single-recipient"><div class="memo-single-recipient-title">بيانات المستفيد</div><div class="memo-single-recipient-fields">'+
   '<div class="memo-single-info-row"><small>اسم المستفيد :</small><strong>'+esc(person.name||'—')+'</strong></div>'+
   '<div class="memo-single-info-row"><small>رقم الجوال :</small><strong dir="ltr">'+esc(person.phone||'—')+'</strong></div>'+
   '</div></section>';
 }
 html+='<div class="memo-single-transfer-list">';
 (rows||[]).forEach(function(row,index){
  var words=row.amountWords||amountInArabicWords(row.amount,row.currency||'YER');
  var marker=transferMarkers[(firstRowIndex+index)%transferMarkers.length];
  var title=totalTransfers===1?'بيانات الحوالة':'<span class="memo-single-transfer-marker" aria-hidden="true">'+marker+'</span> بيانات الحوالة';
  html+='<article class="memo-single-transfer-card"><header class="memo-single-transfer-head"><strong>'+title+'</strong></header>'+
   '<div class="memo-single-transfer-fields">'+
    '<div class="memo-single-transfer-field memo-single-transfer-field--amount"><small>المبلغ :</small><strong class="memo-doc-amount-number" dir="ltr">'+esc(formatMemoAmount(row.amount)||'—')+'</strong></div>'+
    '<div class="memo-single-transfer-field memo-single-transfer-field--currency"><small>العملة :</small><strong>'+esc(currencyLabel(row.currency||'YER'))+'</strong></div>'+
    '<div class="memo-single-transfer-field"><small>المبلغ كتابةً :</small><p>'+esc(words||'—')+'</p></div>'+
    '<div class="memo-single-transfer-field"><small>البيان :</small><p>'+esc(row.statement||'—')+'</p></div>'+
   '</div></article>';
 });
 html+='</div>';
 return html;
}
function memoSubjectMarkup(subject){
 var value=String(subject||'').trim();
 if(!value||value==='طلب تحويل')return '';
 return '<div class="memo-doc-subject"><small>الموضوع</small><strong>'+esc(value)+'</strong></div>';
}
function memoIntroductionText(value){
 var text=String(value||'').trim();
 if(!text||text==='بالإشارة للموضوع أعلاه يرجى التحويل حسب البيانات التالية:')return 'يرجى تنفيذ التحويل وفق التفاصيل الموضحة أدناه:';
 return text;
}
function memoDocCurrencySummaryMarkup(rows,recipientCount){
 var totals=memoTotalsByCurrency(rows),transferCount=(rows||[]).length;
 if(!totals.length)return '';
 var cards=totals.map(function(item){
  return '<article class="memo-currency-total-card"><small>إجمالي العملة</small><strong dir="ltr">'+esc(formatMemoAmount(item.amount))+'</strong><span>'+esc(currencyLabel(item.currency))+'</span></article>';
 }).join('');
 return '<section class="memo-doc-total memo-doc-currency-summary"><header class="memo-doc-summary-head"><strong>ملخص الحوالات</strong><span>عدد المستفيدين: '+Number(recipientCount||0)+' <i aria-hidden="true">·</i> عدد الحوالات: '+transferCount+'</span></header><div class="memo-currency-total-grid">'+cards+'</div></section>';
}
function memoPageFields(m,editable,pageIndex,pageCount,pageRows,permissions,printMode,rowStartIndex){
 var rows=pageRows||[],isFirst=pageIndex===0,isLast=pageIndex===pageCount-1,firstRowIndex=Number(rowStartIndex)||0;
 var head=letterheadForMemo(m),paperKind=m&&m.kind==='single'?'memo-paper--single':'memo-paper--multiple';
 var html='<article class="memo-paper '+paperKind+' '+(head?'has-letterhead':'no-letterhead')+'">'+
  (head?'<img class="memo-letterhead-image" src="'+esc(head)+'" alt="">':'')+
  '<div class="memo-paper-inner"><header class="memo-doc-head"><div class="memo-doc-identity-card"><div class="memo-doc-number-row"><small>رقم المذكرة</small><strong>'+esc(m.number||'يحدد عند الحفظ')+'</strong></div><div class="memo-doc-title-block"><span class="memo-doc-eyebrow">مستند مالي رسمي</span><h2>مذكرة تحويل</h2></div><div class="memo-doc-date"><span class="memo-doc-date-row memo-doc-date-row-hijri"><small class="memo-doc-date-label">التاريخ :</small><strong class="memo-doc-date-hijri" lang="ar" dir="rtl">'+esc(formatUmmAlQuraDate(m.date))+'</strong></span><span class="memo-doc-date-row memo-doc-date-row-gregorian"><small class="memo-doc-date-gregorian-label">الموافق :</small><small class="memo-doc-date-gregorian" lang="ar" dir="ltr">'+memoGregorianDateMarkup(m.date)+'</small></span></div></div></header>';
 if(isFirst && m.status==='cancelled'){
  html+='<section class="memo-doc-cancelled-banner"><strong>مذكرة ملغية</strong><p><b>سبب الإلغاء:</b> '+esc(m.cancelReason||'—')+'</p><small>ألغيت بواسطة: '+esc(actorName(m.cancelledBy||m.updatedBy))+' · '+esc(formatDateTime(m.cancelledAt||m.updatedAt))+'</small></section>';
 }
 if(isFirst){
  var subjectMarkup=memoSubjectMarkup(m.subject);
  var introduction=memoIntroductionText(m.introduction);
  html+='<section class="memo-doc-routing '+(subjectMarkup?'':'memo-doc-routing--single')+'"><div class="memo-doc-address"><strong>'+esc(m.toDepartment||'الإدارة العامة')+'</strong><strong class="memo-doc-honorific">المحترمين</strong></div>'+subjectMarkup+'</section>'+
   '<p class="memo-doc-greeting">'+esc(m.greeting||'تحية طيبة وبعد')+'</p><p class="memo-doc-introduction">'+esc(introduction)+'</p>';
 }else html+='<p class="memo-doc-continuation">تكملة المذكرة رقم '+esc(m.number||'')+'</p>';
 var memoBeneficiaries=memoDocumentBeneficiariesForMemo(m),allTransferRows=memoFlattenRows(memoBeneficiaries),recipientCount=memoRecipientCount(memoBeneficiaries);
 html+='<section class="memo-doc-transfer-group"><div class="memo-doc-section-title"><span>'+(m.kind==='single'?'بيانات المستفيد والحوالات':'تفاصيل المستفيدين والحوالات')+'</span></div>';
 if(m.kind==='single'){
  html+=memoSingleDetailsMarkup(m,rows,firstRowIndex,isFirst);
 }else{
  html+='<table class="memo-doc-table memo-doc-transfer-table"><thead><tr><th>#</th><th>اسم المستفيد</th><th>رقم الجوال</th><th>المبلغ</th><th>العملة</th><th>البيان</th></tr></thead><tbody>';
  if(!rows.length)html+='<tr><td colspan="6">لا توجد بيانات مستفيدين.</td></tr>';
  rows.forEach(function(row,index){
   var firstForPerson=index===0||rows[index-1].beneficiaryIndex!==row.beneficiaryIndex;
   var personSpan=1;
   if(firstForPerson){for(var spanIndex=index+1;spanIndex<rows.length&&rows[spanIndex].beneficiaryIndex===row.beneficiaryIndex;spanIndex++)personSpan++}
   var amountCell='<span class="memo-doc-amount-number">'+esc(formatMemoAmount(row.amount)||'—')+'</span>';
   html+='<tr><td>'+(firstRowIndex+index+1)+'</td>'+
    (firstForPerson?'<td class="memo-doc-recipient-cell memo-doc-name-cell" rowspan="'+personSpan+'" title="'+esc(row.name||'—')+'">'+esc(row.name||'—')+'</td><td class="memo-doc-phone-cell" rowspan="'+personSpan+'" dir="ltr" title="'+esc(row.phone||'—')+'">'+esc(row.phone||'—')+'</td>':'')+
    '<td dir="ltr" title="'+esc(formatMemoAmount(row.amount)||'—')+'">'+amountCell+'</td><td title="'+esc(currencyLabel(row.currency||'YER'))+'">'+esc(currencyLabel(row.currency||'YER'))+'</td><td class="memo-doc-statement-cell" title="'+esc(row.statement||'—')+'">'+esc(row.statement||'—')+'</td></tr>';
  });
  html+='</tbody></table>';
 }
 if(isLast&&allTransferRows.length>1)html+=memoDocCurrencySummaryMarkup(allTransferRows,recipientCount);
 html+='</section>';
 if(isLast){
  if(m.notes)html+='<section class="memo-doc-notes"><strong>ملاحظات</strong><p>'+esc(m.notes)+'</p></section>';
  html+='<p class="memo-doc-thanks">شاكرين تعاونكم.</p>';
  html+=memoApprovalMarkup(m,permissions,printMode);
  html+='<footer class="memo-doc-audit"><span><small>أُعدّت بواسطة</small><strong>'+esc(actorName(m.createdBy||state.actor))+'</strong></span><span><small>تاريخ الإدخال</small><strong>'+esc(formatDateTime(m.createdAt))+'</strong></span><span><small>آخر تعديل</small><strong>'+esc(formatDateTime(m.updatedAt))+'</strong></span></footer>';
 }
 html+='</div><div class="memo-doc-page-number" aria-label="صفحة '+(pageIndex+1)+' من '+pageCount+'">صفحة '+(pageIndex+1)+' / '+pageCount+'</div></article>';
 return html;
}

function memoBeneficiaryCardMarkup(person,index,editable,multiple,totalBeneficiaries){
 person=person||blankBeneficiary();
 var transfers=Array.isArray(person.transfers)&&person.transfers.length?person.transfers:[blankTransfer()];
 var availableCurrencies=['YER','SAR','USD','AED','EUR'];
 var allSingleCurrenciesUsed=!multiple&&availableCurrencies.every(function(code){
  return transfers.some(function(item){return String(item&&item.currency||'YER').toUpperCase()===code});
 });
 var collapsed=!!(state.collapsedBeneficiaries&&state.collapsedBeneficiaries[index]);
 var buttons='<div class="memo-beneficiary-card-actions">'+
  (memoActionAllowed('manageRecipients')?'<button class="memo-btn" type="button" data-recall-beneficiary="'+index+'" '+(editable?'':'disabled')+'>استرجاع بيانات سابقة</button>':'')+
  (multiple&&totalBeneficiaries>1&&editable&&memoActionAllowed('manageRecipients')?'<button class="memo-btn danger" type="button" data-remove-beneficiary="'+index+'">حذف المستفيد</button>':'')+
  '</div>';
 var html='<section class="memo-beneficiary-card '+(collapsed?'is-collapsed':'')+'" data-beneficiary-card="'+index+'">'+
  '<header class="memo-beneficiary-card-head">'+
   '<button class="memo-beneficiary-toggle" type="button" data-toggle-beneficiary="'+index+'" aria-expanded="'+(!collapsed)+'">'+
    '<span class="memo-beneficiary-toggle-copy"><span class="memo-kicker">'+(multiple?'المستفيد رقم '+(index+1):'بيانات المستفيد')+'</span><strong>'+(multiple?'بيانات المستفيد':'مستفيد التحويل')+'</strong></span>'+
    '<span class="memo-beneficiary-toggle-meta">'+transfers.length+' حوالة</span><span class="memo-beneficiary-chevron" aria-hidden="true">'+(collapsed?'⌄':'⌃')+'</span>'+
   '</button>'+buttons+
  '</header>'+
  '<div class="memo-beneficiary-card-body" data-beneficiary-body="'+index+'" '+(collapsed?'hidden':'')+'>'+
   '<div class="memo-beneficiary-identity">'+
    field('اسم المستفيد','beneficiary-name-'+index,person.name,{disabled:!editable,placeholder:'الاسم الكامل للمستفيد',attrs:'data-beneficiary-index="'+index+'" data-beneficiary-field="name"'})+
    field('رقم الجوال','beneficiary-phone-'+index,person.phone,{disabled:!editable,type:'tel',placeholder:'رقم التواصل',attrs:'data-beneficiary-index="'+index+'" data-beneficiary-field="phone"'})+
   '</div>'+
   '<div class="memo-transfer-head"><div><strong>حوالات المستفيد</strong><small>يمكن إضافة أكثر من عملة لهذا المستفيد.</small></div>'+
    '<button class="memo-btn primary" type="button" data-add-transfer="'+index+'" '+(editable&&!allSingleCurrenciesUsed?'':'disabled')+' title="'+(!multiple&&allSingleCurrenciesUsed?'تمت إضافة جميع العملات المتاحة لهذا المستفيد.':'إضافة عملة للحوالة')+'">＋ إضافة عملة</button></div>'+
   '<div class="memo-transfer-list"><table class="memo-transfer-edit-table"><thead><tr><th>#</th><th>المبلغ</th><th>العملة</th><th>المبلغ كتابةً</th><th>البيان *</th><th></th></tr></thead><tbody>';
 transfers.forEach(function(item,transferIndex){
  item=item||blankTransfer();
  var usedCurrencies=Object.create(null);
  if(!multiple)transfers.forEach(function(other,otherIndex){
   if(otherIndex!==transferIndex)usedCurrencies[String(other&&other.currency||'YER').toUpperCase()]=true;
  });
  html+='<tr><td>'+(transferIndex+1)+'</td>'+
   '<td><input data-beneficiary-index="'+index+'" data-transfer-index="'+transferIndex+'" data-transfer-field="amount" data-amount-input="true" inputmode="decimal" dir="ltr" type="text" value="'+esc(formatMemoInputAmount(item.amount))+'" placeholder="0.00" '+(editable?'':'disabled')+'></td>'+
   '<td><select data-beneficiary-index="'+index+'" data-transfer-index="'+transferIndex+'" data-transfer-field="currency" '+(editable?'':'disabled')+'>'+currencyOptions(item.currency||'YER',multiple?null:usedCurrencies)+'</select></td>'+
   '<td><small class="memo-transfer-amount-words" data-transfer-amount-words="'+index+'-'+transferIndex+'">'+esc(item.amountWords||amountInArabicWords(item.amount,item.currency||'YER')||'—')+'</small></td>'+
   '<td><input data-beneficiary-index="'+index+'" data-transfer-index="'+transferIndex+'" data-transfer-field="statement" value="'+esc(item.statement||'')+'" placeholder="سبب أو بيان الحوالة (إجباري)" aria-required="true" '+(editable?'required':'disabled')+'></td>'+
   '<td class="memo-row-actions">'+(editable?'<button type="button" data-remove-transfer="'+index+'" data-transfer-index="'+transferIndex+'" aria-label="حذف الحوالة">×</button>':'')+'</td></tr>';
 });
 html+='</tbody></table></div></div></section>';
 return html;
}
function memoEditorReviewMarkup(m,beneficiaries,rows){
 beneficiaries=beneficiaries||memoBeneficiariesForMemo(m);
 rows=rows||memoFlattenRows(beneficiaries);
 var seen=Object.create(null),duplicates=[];
 beneficiaries.forEach(function(person,index){
  var phone=normalizePhoneDigits(person.phone);
  if(!phone)return;
  if(seen[phone]!==undefined)duplicates.push({phone:phone,first:seen[phone]+1,again:index+1});
  else seen[phone]=index;
 });
 var enteredTransfers=rows.filter(memoHasTransferEntry).length;
 var validation=validateMemoData(m,true);
 var completeness=validation.error
  ?'<div class="memo-review-status is-warning"><strong>توجد بيانات تحتاج إلى استكمال</strong><span>'+esc(validation.error)+'</span></div>'
  :'<div class="memo-review-status is-success"><strong>البيانات الأساسية مكتملة</strong><span>يمكنك متابعة المعاينة ثم اختيار طريقة الاعتماد.</span></div>';
 var duplicateMarkup=duplicates.length
  ?'<div class="memo-review-status is-warning"><strong>تنبيه: توجد أرقام جوال مكررة</strong><ul>'+duplicates.map(function(item){return '<li>المستفيد رقم '+item.again+' يكرر الرقم '+esc(item.phone)+' للمستفيد رقم '+item.first+'.</li>'}).join('')+'</ul><small>التكرار مسموح؛ سيظهر كل مستفيد مستقلاً، ويطلب النظام تأكيدك فقط قبل الإرسال أو الاعتماد الورقي.</small></div>'
  :'<div class="memo-review-status is-success"><strong>لا توجد أرقام جوال مكررة</strong><span>لم يُكتشف تكرار في أرقام الجوال المدخلة.</span></div>';
 return '<section class="memo-review-panel"><div class="memo-review-heading"><div><span class="memo-kicker">مراجعة قبل الاعتماد</span><strong>ملخص المذكرة</strong></div><span class="memo-review-type">'+(m.kind==='multiple'?'تحويل متعدد':'تحويل مفرد')+'</span></div>'+
  '<div class="memo-review-stats"><div><small>عدد المستفيدين</small><strong>'+memoRecipientCount(beneficiaries)+'</strong></div><div><small>عدد الحوالات المدخلة</small><strong>'+enteredTransfers+'</strong></div><div class="memo-review-total"><small>إجمالي التحويل حسب العملة</small><strong>'+(memoTotalText(rows)||'—')+'</strong></div></div>'+
  completeness+duplicateMarkup+
  '<p class="memo-review-hint">راجع معاينة ورقة A4 بجوار هذه الخطوة. ويمكنك الرجوع إلى الخطوتين السابقتين لتعديل البيانات قبل الإرسال.</p></section>';
}
function navigateMemoEditorStep(step){
 var next=Math.max(1,Math.min(3,Number(step)||1));
 var data=readFormData();
 mergeMemoFormData(data,state.memo||blankMemo());
 state.editorStep=next;
 renderEditor();
}
function renderEditor(){
 var app=$('.memo-app');if(app)app.classList.add('is-editing');
 var m=state.memo||blankMemo(),permissions=state.detailPermissions||{signStages:state.permissions&&state.permissions.signStages||{},isAdmin:false};
 var isMemoAdmin=permissions.isAdmin===true||!!(state.permissions&&state.permissions.isAdmin===true);
 var hasSavedMemo=!!(m.id&&m.number);
 var isApprovedMemo=['approved','paper_approval'].includes(m.status);
 var canCancelMemo=hasSavedMemo&&m.status!=='cancelled'&&permissions.canCancel===true&&memoActionAllowed('cancel',permissions);
 var canCancelAction=canCancelMemo||(!hasSavedMemo&&memoActionAllowed('cancel',permissions));
 var canStartApprovedEdit=isApprovedMemo&&permissions.canEditAfterApproval===true&&memoActionAllowed('postApprovalEdit',permissions);
 var editable=!state.previewMode&&((['draft','returned'].includes(m.status)&&permissions.canEdit===true&&memoActionAllowed('edit',permissions))||(canStartApprovedEdit&&state.postApprovalEditUnlocked===true));
 var canPreview=memoActionAllowed('preview',permissions);
 var canPrint=hasSavedMemo&&isApprovedMemo&&memoActionAllowed('print',permissions);
 var screen=$('#memo-screen');
 var beneficiaries=memoBeneficiariesForMemo(m);
 var rows=memoFlattenRows(beneficiaries);
 var recipientFields='<div class="memo-recipients-head"><div><span class="memo-kicker">بيانات التحويل</span><h3>'+(m.kind==='multiple'?'المستفيدون والحوالات':'المستفيد وحوالاته')+'</h3><p>'+(m.kind==='multiple'?'أضف كل مستفيد مرة واحدة، ثم أضف تحته عملة أو أكثر.':'مستفيد واحد يمكن أن تكون له حوالة بعملة واحدة أو عدة عملات.')+'</p></div>'+
  (m.kind==='multiple'&&memoActionAllowed('manageRecipients',permissions)?'<button class="memo-btn primary" id="memo-add-beneficiary" type="button" '+(editable?'':'disabled')+'>＋ إضافة مستفيد</button>':'')+
  '</div><div class="memo-beneficiary-list">'+beneficiaries.map(function(person,index){return memoBeneficiaryCardMarkup(person,index,editable,m.kind==='multiple',beneficiaries.length)}).join('')+'</div>';
 var statusHtml=m.id?statusBadge(m.status):'<span class="memo-state">مذكرة جديدة · غير محفوظة</span>';
 var previewButton=state.previewMode?'<button class="memo-btn primary" id="memo-edit" type="button">العودة للمذكرة</button>':(canPreview?'<button class="memo-btn" id="memo-preview" type="button">معاينة المستند</button>':'');
 var startApprovedEditButton=canStartApprovedEdit&&!state.postApprovalEditUnlocked?'<button class="memo-btn primary" id="memo-start-approved-edit" type="button">بدء تعديل بعد الاعتماد</button>':'';
 var canDelete=hasSavedMemo&&(permissions.canDelete===true||memoActionAllowed('delete',permissions));
 var canRenumber=hasSavedMemo&&(permissions.canRenumber===true||memoActionAllowed('renumber',permissions));
 var canRevoke=hasSavedMemo&&permissions.canRevokeApproval===true&&memoActionAllowed('revokeApproval',permissions);
 var canSave=editable&&memoActionAllowed('edit',permissions);
 var canCopy=editable&&memoActionAllowed('copy',permissions)&&memoActionAllowed('create',permissions);
 var canSubmit=permissions.canSubmit===true&&memoActionAllowed('submit',permissions)&&['draft','returned'].includes(m.status||'draft');
 var canPaperApprove=memoActionAllowed('paperApprove',permissions)&&['draft','returned'].includes(m.status||'draft');
 var canReturn=!!(m.status&&m.status.indexOf('pending_')===0&&permissions.currentStage&&permissions.signStages&&permissions.signStages[permissions.currentStage]&&memoActionAllowed('return',permissions));
 var canClearDraft=!hasSavedMemo&&memoActionAllowed('edit',permissions);
 var tools='<div class="memo-screen-actions memo-no-print"><div class="memo-toolbar-context"><button class="memo-btn" id="memo-back" type="button">← السجل</button>'+statusHtml+'</div><div class="memo-toolbar-actions">'+startApprovedEditButton+previewButton+
  (canPrint?'<button class="memo-btn" id="memo-print" type="button">طباعة / PDF</button>':'')+
  (canRenumber?'<button class="memo-btn memo-renumber" id="memo-renumber" type="button">إعادة الترقيم</button>':'')+
  (canRevoke?'<button class="memo-btn danger" id="memo-revoke-approval" type="button">إلغاء التعميد للتعديل</button>':'')+
  (canCancelAction?'<button class="memo-btn danger" id="memo-cancel" type="button">'+(hasSavedMemo?'إلغاء المذكرة':'إلغاء الإنشاء')+'</button>':'')+
  (canDelete?'<button class="memo-btn danger memo-delete-final" id="memo-delete-final" type="button">حذف نهائي</button>':'')+
  (canClearDraft?'<button class="memo-btn" id="memo-clear-draft" type="button">مسح البيانات</button>':'')+
  (canCopy?'<button class="memo-btn" id="memo-copy" type="button">نسخ مذكرة سابقة</button>':'')+
  (canSave?'<button class="memo-btn" id="memo-save" type="button">'+(state.postApprovalEditUnlocked?'حفظ التعديل وإعادة دورة الاعتماد':'حفظ مسودة')+'</button>':'')+
  (canSubmit?'<button class="memo-btn primary" id="memo-submit" type="button">إرسال للاعتماد الإلكتروني</button>':'')+
  (canPaperApprove?'<button class="memo-btn" id="memo-paper-approve" type="button">اعتماد ورقي</button>':'')+
  (canReturn?'<button class="memo-btn danger" id="memo-return" type="button">إرجاع للتعديل</button>':'')+
  '</div></div>';
var dateValue=m.date||dateNow(),editorStep=Math.max(1,Math.min(3,Number(state.editorStep)||1));
 var stepper='<nav class="memo-editor-stepper" aria-label="خطوات إعداد مذكرة التحويل">'+
  [{id:1,title:'بيانات المذكرة',hint:'التاريخ والجهة والنص'},{id:2,title:'المستفيدون والحوالات',hint:'الأسماء والمبالغ والعملات'},{id:3,title:'معاينة ومراجعة مباشرة',hint:'ورقة A4 قبل الاعتماد'}].map(function(item){
   return '<button type="button" class="memo-editor-step '+(editorStep===item.id?'is-active':editorStep>item.id?'is-complete':'')+'" data-memo-step="'+item.id+'" '+(editorStep===item.id?'aria-current="step"':'')+'><span class="memo-editor-step-number">'+(editorStep>item.id?'✓':item.id)+'</span><span class="memo-editor-step-copy"><strong>'+item.title+'</strong><small>'+item.hint+'</small></span></button>';
  }).join('')+'</nav>';
 var stepOne='<section class="memo-step-panel" data-memo-step-panel="1" '+(editorStep===1?'':'hidden')+'>'+
  '<div class="memo-step-panel-heading"><strong>بيانات المذكرة</strong><p>أدخل المعلومات الرسمية التي ستظهر في ترويسة المستند ومقدمته.</p></div>'+
  '<div class="memo-form-grid">'+
   '<label class="memo-field"><span>تاريخ المذكرة</span><input data-memo-field="date" type="date" value="'+esc(dateValue)+'" '+(editable?'':'disabled')+'></label>'+
   field('الجهة الموجّه إليها','toDepartment',m.toDepartment,{disabled:!editable,placeholder:'الإدارة أو القسم المستلم'})+
   field('موضوع إضافي (اختياري)','subject',m.subject==='طلب تحويل'?'':m.subject,{disabled:!editable,wide:true,placeholder:'اتركه فارغاً إذا لم تكن هناك حاجة لموضوع إضافي'})+
   field('التحية','greeting',m.greeting,{disabled:!editable,wide:true})+
   field('نص الطلب','introduction',m.introduction,{disabled:!editable,wide:true,textarea:true})+
  '</div>'+
  '<div class="memo-kind-switch"><strong>نوع التحويل</strong><label><input type="radio" name="memo-kind" data-kind="single" '+(m.kind==='single'?'checked':'')+' '+(editable?'':'disabled')+'><span>تحويل مفرد</span></label><label><input type="radio" name="memo-kind" data-kind="multiple" '+(m.kind==='multiple'?'checked':'')+' '+(editable?'':'disabled')+'><span>تحويل متعدد</span></label></div>'+
  '<div class="memo-step-actions memo-step-actions-end"><button class="memo-btn primary" type="button" data-memo-step-target="2">التالي: المستفيدون والحوالات ←</button></div>'+
 '</section>';
 var stepTwo='<section class="memo-step-panel" data-memo-step-panel="2" '+(editorStep===2?'':'hidden')+'>'+
  recipientFields+
  '<div class="memo-step-actions"><button class="memo-btn" type="button" data-memo-step-target="1">→ السابق: بيانات المذكرة</button><button class="memo-btn primary" type="button" data-memo-step-target="3">التالي: المراجعة والمعاينة ←</button></div>'+
 '</section>';
 var stepThree='<section class="memo-step-panel" data-memo-step-panel="3" '+(editorStep===3?'':'hidden')+'>'+
  '<div class="memo-step-panel-heading"><strong>معاينة ومراجعة مباشرة</strong><p>راجع الأعداد والإجماليات والتنبيهات، وشاهد مستند A4 مباشرة قبل الاعتماد.</p></div>'+
  memoEditorReviewMarkup(m,beneficiaries,rows)+
  '<div class="memo-form-grid memo-notes-grid">'+field('ملاحظات إضافية (اختياري)','notes',m.notes,{disabled:!editable,wide:true,textarea:true,placeholder:'أي توضيحات أو تعليمات خاصة...'})+'</div>'+
  '<div class="memo-step-actions"><button class="memo-btn" type="button" data-memo-step-target="2">→ السابق: المستفيدون</button><span class="memo-step-final-hint">توجد أزرار الحفظ والإرسال والاعتماد أعلى الصفحة.</span></div>'+
 '</section>';
 var editor='<section class="memo-editor-panel">'+
  '<div class="memo-panel-heading"><span class="memo-kicker">إعداد المستند</span><h2>إنشاء مذكرة التحويل</h2><p>أكمل الخطوات الثلاث بالترتيب، ويمكنك الرجوع إلى أي خطوة لتعديل بياناتها.</p></div>'+
  (isApprovedMemo&&state.postApprovalEditUnlocked?'<div class="memo-post-approval-edit-banner"><strong>تعديل نسخة معتمدة</strong><p>سيتم حفظ الاعتماد السابق وتوقيعاته في سجل الإصدارات، ثم تعود النسخة المعدلة إلى المسودة لإعادة دورة الاعتماد.</p><small>سبب التعديل: '+esc(state.postApprovalEditReason||'—')+'</small></div>':'')+
  stepper+stepOne+stepTwo+stepThree+
  (editable?'<div class="memo-editor-footnote"><span class="memo-save-dot"></span> الحفظ التلقائي نشط — لا تغلق الصفحة أثناء ظهور حالة «جارٍ الحفظ».</div>':'')+
 '</section>';
 var allRows=memoFlattenRows(memoDocumentBeneficiariesForMemo(m)),pageChunks=memoPageChunks(m,allRows);
 var pageCount=pageChunks.length,preview='';
 for(var pageIndex=0;pageIndex<pageCount;pageIndex++){
  var page=pageChunks[pageIndex];
  preview+=memoPageFields(m,editable,pageIndex,pageCount,page.rows,permissions,false,page.start);
 }
 var previewPanel='<aside class="memo-preview-panel"><div class="memo-preview-heading"><div><span class="memo-kicker">معاينة مباشرة</span><strong>شكل المستند عند الطباعة</strong></div><small>A4 · '+pageCount+' صفحة</small></div><div class="memo-preview-pages">'+preview+'</div></aside>';
 var history='<details class="memo-event-log memo-no-print"><summary>سجل التعديلات والاعتمادات</summary><div class="memo-event-list">'+(m.events||[]).slice().reverse().map(function(e){return '<div class="memo-event"><strong>'+esc(e.action)+'</strong><span>'+esc(e.actor)+' · '+esc(formatDateTime(e.at))+'</span><span>'+esc(e.details||'')+'</span></div>'}).join('')+'</div></details>';
 screen.innerHTML=tools+memoSummaryMarkup(m)+memoApprovalControlMarkup(m,permissions)+'<div class="memo-workspace-grid '+(state.previewMode?'preview-mode':'')+'" data-editor-step="'+editorStep+'">'+editor+previewPanel+'</div>'+history;
 observeMemoPreviewFit();
 $$('[data-memo-step]',screen).forEach(function(btn){btn.addEventListener('click',function(){navigateMemoEditorStep(btn.dataset.memoStep)})});
 $$('[data-memo-step-target]',screen).forEach(function(btn){btn.addEventListener('click',function(){navigateMemoEditorStep(btn.dataset.memoStepTarget)})});
 $$('[data-toggle-beneficiary]',screen).forEach(function(btn){btn.addEventListener('click',function(){
  var index=Number(btn.dataset.toggleBeneficiary),card=$('[data-beneficiary-card="'+index+'"]',screen),body=card&&$('[data-beneficiary-body="'+index+'"]',card);
  if(!card||!body)return;
  var collapsed=!state.collapsedBeneficiaries[index];
  state.collapsedBeneficiaries[index]=collapsed;
  card.classList.toggle('is-collapsed',collapsed);
  body.hidden=collapsed;
  btn.setAttribute('aria-expanded',String(!collapsed));
  var chevron=$('.memo-beneficiary-chevron',btn);if(chevron)chevron.textContent=collapsed?'⌄':'⌃';
 })});
 var back=$('#memo-back');if(back)back.addEventListener('click',async function(){if(state.formDirty&&!window.confirm('توجد تعديلات غير محفوظة. هل تريد العودة إلى السجل؟'))return;if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);if(state.autoSavePromise)await state.autoSavePromise;loadList()});
 var previewBtn=$('#memo-preview');if(previewBtn)previewBtn.addEventListener('click',enterMemoPreview);
 var editBtn=$('#memo-edit');if(editBtn)editBtn.addEventListener('click',leaveMemoPreview);
 var print=$('#memo-print');if(print)print.addEventListener('click',printMemo);
 var startApprovedEdit=$('#memo-start-approved-edit');if(startApprovedEdit)startApprovedEdit.addEventListener('click',beginPostApprovalMemoEdit);
 var save=$('#memo-save');if(save)save.addEventListener('click',saveDraft);
 var submit=$('#memo-submit');if(submit)submit.addEventListener('click',submitMemo);
 var paperApprove=$('#memo-paper-approve');if(paperApprove)paperApprove.addEventListener('click',paperApproveMemo);
 var revokeApproval=$('#memo-revoke-approval');if(revokeApproval)revokeApproval.addEventListener('click',revokeApprovalForEditing);
 var ret=$('#memo-return');if(ret)ret.addEventListener('click',returnMemo);
 var cancel=$('#memo-cancel');if(cancel)cancel.addEventListener('click',cancelMemo);
 var clearDraft=$('#memo-clear-draft');if(clearDraft)clearDraft.addEventListener('click',clearMemoDraft);
 var deleteButton=$('#memo-delete-final');if(deleteButton)deleteButton.addEventListener('click',function(){deleteMemoPermanently(state.memo&&state.memo.id,state.memo&&state.memo.number)});
 var renumberButton=$('#memo-renumber');if(renumberButton)renumberButton.addEventListener('click',function(){renumberMemo(m.id,m.number)});
 var copy=$('#memo-copy');if(copy)copy.addEventListener('click',openCopyPicker);
 var recall=$('#memo-recall');if(recall)recall.addEventListener('click',function(){state.beneficiaryRow=0;openBeneficiaryPicker()});
 var kindButtons=$$('[data-kind]',screen);
 kindButtons.forEach(function(btn){btn.addEventListener('change',function(){if(!editable||!btn.checked)return;var data=readFormData();data.kind=btn.dataset.kind;if(data.kind==='single')data.beneficiaries=data.beneficiaries.slice(0,1);else if(!data.beneficiaries.length)data.beneficiaries=[blankBeneficiary()];mergeMemoFormData(data,m);state.formDirty=true;state.formChangeSeq++;renderEditor();scheduleMemoAutoSave()})});
 screen.addEventListener('input',handleMemoFormChange);
 screen.addEventListener('change',handleMemoFormChange);
 screen.addEventListener('focusout',function(event){if(event.target&&event.target.hasAttribute('data-amount-input'))formatAmountInputElement(event.target,true)});
 initializeAmountWords(screen,m);
 var addBeneficiary=$('#memo-add-beneficiary');if(addBeneficiary)addBeneficiary.addEventListener('click',async function(){
  if(state.autoSaveTimer){clearTimeout(state.autoSaveTimer);state.autoSaveTimer=null}
  if(state.autoSavePromise)await state.autoSavePromise;
  var current=readFormData();
  if(state.formDirty&&((state.memo&&state.memo.id)||hasReadyRecipient(current))){
   if(!(await saveDraft({silent:true})))return;
  }
  current=readFormData();
  var data=addBlankBeneficiaryToTop(current);
  mergeMemoFormData(data,state.memo||m);
  state.editorStep=2;
  state.collapsedBeneficiaries=Object.create(null);
  renderEditor();
  var firstName=$('[data-beneficiary-index="0"][data-beneficiary-field="name"]',screen);
  var firstCard=$('[data-beneficiary-card="0"]',screen);
  if(firstCard&&firstCard.scrollIntoView)firstCard.scrollIntoView({behavior:'smooth',block:'start'});
  if(firstName)firstName.focus();
 });
 $$('[data-add-transfer]',screen).forEach(function(btn){btn.addEventListener('click',function(){
  var data=readFormData(),index=Number(btn.dataset.addTransfer),person=data.beneficiaries[index];if(!person)return;
  var transfer=blankTransfer();
  if(data.kind==='single'){
   var used=Object.create(null);
   (person.transfers||[]).forEach(function(item){used[String(item&&item.currency||'YER').toUpperCase()]=true});
   var nextCurrency=['YER','SAR','USD','AED','EUR'].find(function(code){return !used[code]});
   if(!nextCurrency){notify('تمت إضافة جميع العملات المتاحة لهذا المستفيد. لا يمكن تكرار العملة نفسها.',true);return}
   transfer.currency=nextCurrency;
  }
  person.transfers.push(transfer);mergeMemoFormData(data,m);state.formDirty=true;state.formChangeSeq++;renderEditor();scheduleMemoAutoSave()
 })});
 $$('[data-remove-transfer]',screen).forEach(function(btn){btn.addEventListener('click',function(){var data=readFormData(),index=Number(btn.dataset.removeTransfer),transferIndex=Number(btn.dataset.transferIndex),person=data.beneficiaries[index];if(!person)return;person.transfers=person.transfers.filter(function(item,i){return i!==transferIndex});if(!person.transfers.length)person.transfers=[blankTransfer()];mergeMemoFormData(data,m);state.formDirty=true;state.formChangeSeq++;renderEditor();scheduleMemoAutoSave()})});
 $$('[data-remove-beneficiary]',screen).forEach(function(btn){btn.addEventListener('click',function(){var data=readFormData(),index=Number(btn.dataset.removeBeneficiary);data.beneficiaries=data.beneficiaries.filter(function(person,i){return i!==index});if(!data.beneficiaries.length)data.beneficiaries=[blankBeneficiary()];mergeMemoFormData(data,m);state.formDirty=true;state.formChangeSeq++;renderEditor();scheduleMemoAutoSave()})});
 $$('[data-recall-beneficiary]',screen).forEach(function(btn){btn.addEventListener('click',function(){state.beneficiaryRow=Number(btn.dataset.recallBeneficiary)||0;openBeneficiaryPicker()})});
 $$('[data-sign-stage]',screen).forEach(function(btn){btn.addEventListener('click',function(){signWithSavedSignature(btn.dataset.signStage)})});
}
function readFormData(){
 var m=state.memo||blankMemo(),screen=$('#memo-screen')||root;
 var get=function(name){var el=$('[data-memo-field="'+name+'"]',screen);return el?el.value:''};
 var date=get('date')||m.date||dateNow();
 var common={kind:m.kind||'single',date:date,correspondingDate:hijriDate(date),
  toDepartment:get('toDepartment')||m.toDepartment||'الإدارة العامة',
  subject:get('subject'),
  greeting:get('greeting')||m.greeting||'تحية طيبة وبعد',
  introduction:get('introduction')||m.introduction||'يرجى تنفيذ التحويل حسب البيانات الموضحة أدناه.',
  notes:get('notes'),beneficiaries:[]};
 var byIndex=Object.create(null),originalBeneficiaries=memoBeneficiariesForMemo(m);
 $$('[data-beneficiary-index][data-beneficiary-field]',screen).forEach(function(input){
  var index=Number(input.dataset.beneficiaryIndex);
  if(!byIndex[index]){
   var original=originalBeneficiaries[index]||{};
   byIndex[index]=Object.assign(blankBeneficiary(),{id:original.id||'',beneficiaryKey:original.beneficiaryKey||''});
  }
  byIndex[index][input.dataset.beneficiaryField]=input.value;
 });
 $$('[data-beneficiary-index][data-transfer-index][data-transfer-field]',screen).forEach(function(input){
  var index=Number(input.dataset.beneficiaryIndex),transferIndex=Number(input.dataset.transferIndex),fieldName=input.dataset.transferField;
  if(!byIndex[index]){
   var original=originalBeneficiaries[index]||{};
   byIndex[index]=Object.assign(blankBeneficiary(),{id:original.id||'',beneficiaryKey:original.beneficiaryKey||''});
  }
  if(!byIndex[index].transfers[transferIndex]){
   var originalTransfer=originalBeneficiaries[index]&&originalBeneficiaries[index].transfers&&originalBeneficiaries[index].transfers[transferIndex]||{};
   byIndex[index].transfers[transferIndex]=Object.assign(blankTransfer(),{id:originalTransfer.id||''});
  }
  byIndex[index].transfers[transferIndex][fieldName]=fieldName==='amount'?normalizeAmountValue(input.value):input.value;
 });
 Object.keys(byIndex).map(Number).sort(function(a,b){return a-b}).forEach(function(index){
  var person=byIndex[index];
  person.transfers=person.transfers.filter(Boolean);
  if(!person.transfers.length)person.transfers=[blankTransfer()];
  person.transfers.forEach(function(item){item.amountWords=amountInArabicWords(item.amount,item.currency||'YER')});
  common.beneficiaries.push(person);
 });
 if(!common.beneficiaries.length)common.beneficiaries=memoBeneficiariesForMemo(m);
 if(common.kind==='single')common.beneficiaries=common.beneficiaries.slice(0,1);
 common.rows=memoFlattenRows(common.beneficiaries);
 return common;
}
function mergeMemoFormData(data,fallback){
 state.memo=Object.assign({},state.memo||fallback||blankMemo(),data||{});
 return state.memo;
}
function syncMemoActionButtons(){
 var hasSavedMemo=!!(state.memo&&state.memo.id&&state.memo.number);
 var cancelButton=$('#memo-cancel');
 if(cancelButton)cancelButton.textContent=hasSavedMemo?'إلغاء المذكرة':'إلغاء الإنشاء';
 var deleteButton=$('#memo-delete-final');
 if(deleteButton)deleteButton.disabled=!hasSavedMemo;
 var clearButton=$('#memo-clear-draft');
 if(clearButton)clearButton.hidden=hasSavedMemo;
}
function initializeAmountWords(screen,m){
 if(!screen||!m)return;
 $$('[data-beneficiary-index][data-transfer-field="amount"]',screen).forEach(function(input){
  updateTransferAmountWords(screen,input.dataset.beneficiaryIndex,input.dataset.transferIndex);
 });
}
function updateTransferAmountWords(screen,beneficiaryIndex,transferIndex){
 var amount=$('[data-beneficiary-index="'+beneficiaryIndex+'"][data-transfer-index="'+transferIndex+'"][data-transfer-field="amount"]',screen);
 var currency=$('[data-beneficiary-index="'+beneficiaryIndex+'"][data-transfer-index="'+transferIndex+'"][data-transfer-field="currency"]',screen);
 var words=$('[data-transfer-amount-words="'+beneficiaryIndex+'-'+transferIndex+'"]',screen);
 if(words)words.textContent=amountInArabicWords(amount&&amount.value,currency&&currency.value||'YER')||'—';
}
function formatAmountInputElement(input,fixed){
 if(!input)return;
 var old=String(input.value||''),start=typeof input.selectionStart==='number'?input.selectionStart:old.length;
 var before=old.slice(0,start),decimalBefore=before.indexOf('.')>=0;
 var digitsBefore=before.replace(/\D/g,'').length,fractionBefore=decimalBefore?before.slice(before.indexOf('.')+1).replace(/\D/g,'').length:0;
 var formatted=formatAmountInput(old,!!fixed);
 input.value=formatted;
 if(typeof input.setSelectionRange==='function'){
  var pos=0,count=0;
  if(decimalBefore&&formatted.indexOf('.')>=0)pos=formatted.indexOf('.')+1+fractionBefore;
  else while(pos<formatted.length&&count<digitsBefore){if(/\d/.test(formatted.charAt(pos)))count++;pos++}
  try{input.setSelectionRange(Math.min(pos,formatted.length),Math.min(pos,formatted.length))}catch(e){}
 }
}
function handleMemoFormChange(event){
 var target=event&&event.target;if(!target)return;
 var isMemoField=target.hasAttribute('data-memo-field')||target.hasAttribute('data-beneficiary-field')||target.hasAttribute('data-transfer-field')||target.hasAttribute('data-greg-part')||target.hasAttribute('data-hijri-part');
 if(!isMemoField)return;
 if(target.hasAttribute('data-amount-input')&&event.type==='input')formatAmountInputElement(target,false);
 if(target.hasAttribute('data-transfer-field')&&(target.dataset.transferField==='amount'||target.dataset.transferField==='currency')){
  updateTransferAmountWords($('#memo-screen'),target.dataset.beneficiaryIndex,target.dataset.transferIndex);
 }
 markFormDirty();
}
async function enterMemoPreview(){
 if(!memoActionAllowed('preview')){notify('لا تملك صلاحية معاينة المستند.',true);return}
 if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);
 if(state.autoSavePromise)await state.autoSavePromise;
 var data=readFormData();
 if((state.memo&&state.memo.id&&state.formDirty)||(!state.memo.id&&hasReadyRecipient(data))){var saved=await saveDraft({silent:true});if(!saved)return}
 state.memo=Object.assign({},state.memo||blankMemo(),data);state.previewMode=true;renderEditor();
}
function leaveMemoPreview(){state.previewMode=false;renderEditor()}
function formatDateTime(value){
 if(!value)return '—';var d=new Date(value);if(Number.isNaN(d.getTime()))return String(value);
 try{return new Intl.DateTimeFormat('ar',{dateStyle:'short',timeStyle:'short'}).format(d)}catch(e){return d.toLocaleString()}
}
function currentStageFromStatus(status){var map={pending_accounts:'accounts',pending_audit:'audit',pending_finance:'finance',pending_management:'management'};return map[status]||''}
async function printMemo(){
 if(!state.memo||!['approved','paper_approval'].includes(state.memo.status)||!memoActionAllowed('print')){notify('الطباعة متاحة للمستخدمين المخولين بعد الاعتماد الورقي أو الإلكتروني فقط.',true);return}
 if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);
 if(state.autoSavePromise)await state.autoSavePromise;
 var data=readFormData(),validation=validateMemoData(data,true);
 if(validation.error){notify(validation.error,true);return}
 if((!state.memo.id||state.formDirty)&&!(await saveDraft({silent:true})))return;
 var m=Object.assign({},state.memo||blankMemo(),readFormData());
 m.number=(state.memo&&state.memo.number)||'يحدد عند الحفظ';
 m.signatures=(state.memo&&state.memo.signatures)||{};
 m.createdBy=(state.memo&&state.memo.createdBy)||state.actor;
 m.updatedBy=(state.memo&&state.memo.updatedBy)||state.actor;
 m.createdAt=(state.memo&&state.memo.createdAt)||'';
 m.updatedAt=(state.memo&&state.memo.updatedAt)||'';
 var rows=memoFlattenRows(memoDocumentBeneficiariesForMemo(m)),pageChunks=memoPageChunks(m,rows);
 var pages=pageChunks.length;
 var printRoot=document.createElement('div');printRoot.className='memo-print-root';printRoot.id='memo-print-root';
 var permissions=state.detailPermissions||{signStages:{},currentStage:'',isAdmin:false};
 for(var i=0;i<pages;i++){
  var page=pageChunks[i];
  printRoot.insertAdjacentHTML('beforeend',memoPageFields(m,false,i,pages,page.rows,permissions,true,page.start));
 }
 document.body.appendChild(printRoot);
 var cleanup=function(){if(printRoot&&printRoot.parentNode)printRoot.remove();window.removeEventListener('afterprint',cleanup)};
 window.addEventListener('afterprint',cleanup);
 window.setTimeout(function(){window.print();window.setTimeout(cleanup,60000)},180);
}

function currencyLabel(code){return ({YER:'ريال يمني',SAR:'ريال سعودي',USD:'دولار أمريكي',AED:'درهم إماراتي',EUR:'يورو'})[code]||code}
function beginPostApprovalMemoEdit(){
 if(!state.memo||!state.detailPermissions||state.detailPermissions.canEditAfterApproval!==true){
  notify('لا تملك صلاحية تعديل هذه المذكرة بعد الاعتماد.',true);return;
 }
 var reason=window.prompt('اكتب سبب تعديل المذكرة بعد اعتمادها (إجباري):','تصحيح أو استكمال بيانات المذكرة.');
 if(reason===null)return;
 reason=String(reason||'').trim();
 if(reason.length<3){notify('سبب التعديل إلزامي، اكتب سبباً واضحاً لا يقل عن 3 أحرف.',true);return}
 if(!window.confirm('سيُحفظ الاعتماد السابق وتوقيعاته كسجل إصدار، وستعود النسخة المعدلة إلى المسودة وتحتاج إلى الاعتمادات من جديد. هل تريد البدء؟'))return;
 state.postApprovalEditUnlocked=true;state.postApprovalEditReason=reason;state.editorStep=1;
 state.formDirty=false;state.formChangeSeq=0;renderEditor();
 notify('تم فتح التعديل المصرح به. ستبدأ دورة اعتماد جديدة عند حفظ التغيير.');
}
async function saveDraft(options){
 options=options||{};
 if(!memoActionAllowed('edit')&&!state.postApprovalEditUnlocked){if(!options.silent)notify('لا تملك صلاحية حفظ أو تعديل المذكرة.',true);return false}
 if(!options.silent){if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);if(state.autoSavePromise)await state.autoSavePromise}
 try{
  var data=readFormData(),result,validation=validateMemoData(data,false);
  if(validation.error)throw new Error(validation.error);
  var savedSequence=options.sequence===undefined?state.formChangeSeq:options.sequence;
  data.beneficiaries=(data.beneficiaries||[]).map(function(person){
   return {id:person.id||'',beneficiaryKey:person.beneficiaryKey||'',name:person.name||'',phone:person.phone||'',
    transfers:(person.transfers||[]).filter(memoHasTransferEntry)
     .map(function(item){return {id:item.id||'',amount:normalizeAmountValue(item.amount),currency:item.currency||'YER',amountWords:amountInArabicWords(item.amount,item.currency||'YER'),statement:item.statement||''}})};
  });
  data.beneficiaries.forEach(function(person){if(!person.transfers.length)person.transfers=[blankTransfer()]});
  // Keep a local copy of empty placeholders so autosave cannot shift beneficiary indexes
  // while the user is moving between wizard steps before completing a new top entry.
  var uiBeneficiaries=data.beneficiaries.slice();
  if(data.kind==='multiple'){
   var filledBeneficiaries=data.beneficiaries.filter(function(person){
    return String(person.name||'').trim()||String(person.phone||'').trim()||person.transfers.some(memoHasTransferEntry);
   });
   if(filledBeneficiaries.length)data.beneficiaries=filledBeneficiaries;
  }
  if(data.kind==='single')data.beneficiaries=data.beneficiaries.slice(0,1);
  if(!data.beneficiaries.length)data.beneficiaries=[blankBeneficiary()];
  data.rows=memoFlattenRows(data.beneficiaries);
  if(state.postApprovalEditUnlocked&&state.postApprovalEditReason)data.postApprovalEditReason=state.postApprovalEditReason;
  if(!state.memo.id)result=await request('/api/transfer-memos','POST',data);
  else result=await request('/api/transfer-memos/'+encodeURIComponent(state.memo.id),'PUT',data);
  state.memo=result.memo;
  if(data.kind==='multiple'&&uiBeneficiaries.length>(result.memo.beneficiaries||[]).length){
   var savedPeople=result.memo.beneficiaries||memoBeneficiariesForMemo(result.memo),savedIndex=0,visiblePeople=[];
   uiBeneficiaries.forEach(function(person){
    var hasData=String(person.name||'').trim()||String(person.phone||'').trim()||(person.transfers||[]).some(memoHasTransferEntry);
    visiblePeople.push(hasData?(savedPeople[savedIndex++]||person):person);
   });
   state.memo=Object.assign({},result.memo,{beneficiaries:visiblePeople,rows:memoFlattenRows(visiblePeople)});
  }
  state.detailPermissions={canEdit:true,canSubmit:true,canEditAfterApproval:false,signStages:state.permissions.signStages,isAdmin:state.permissions.isAdmin};
  state.postApprovalEditUnlocked=false;state.postApprovalEditReason='';
  syncMemoActionButtons();
  state.formDirty=state.formChangeSeq!==savedSequence;
  if(options.silent){var numberNode=$('.memo-number-value .memo-pdf-text');if(numberNode)numberNode.textContent=state.memo.number;setMemoStatus(state.formDirty?'حُفظت النسخة السابقة؛ توجد تعديلات أحدث قيد الحفظ.':'تم الحفظ تلقائياً · مذكرة رقم '+state.memo.number,false,false);return true}
  notify('تم حفظ المذكرة رقم '+state.memo.number+' بنجاح.');
  if(state.formDirty){scheduleMemoAutoSave();return true}
  renderEditor();return true;
 }catch(error){if(options.silent)setMemoStatus('تعذر الحفظ التلقائي: '+error.message,true,false);else notify(error.message,true);return false}
}
async function submitMemo(){
 if(!memoActionAllowed('submit')){notify('لا تملك صلاحية إرسال المذكرة للاعتماد.',true);return}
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
async function paperApproveMemo(){
 if(!memoActionAllowed('paperApprove')){notify('لا تملك صلاحية اختيار الاعتماد الورقي.',true);return}
 try{
  if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);
  if(state.autoSavePromise)await state.autoSavePromise;
  var draftData=readFormData(),validation=validateMemoData(draftData,true);
  if(validation.error){notify(validation.error,true);return}
  if(!String(draftData.toDepartment||'').trim()){
   notify('أدخل الجهة الموجّه إليها قبل اختيار الاعتماد الورقي.',true);return;
  }
  if(validation.duplicates&&validation.duplicates.length){
   var duplicateLines=validation.duplicates.map(function(item){return 'المستفيد '+item.again+' يكرر رقم '+item.phone+' المستخدم للمستفيد '+item.first}).join('\n');
   if(!window.confirm('تنبيه: توجد أرقام جوال مكررة في المذكرة.\n'+duplicateLines+'\nهل تريد المتابعة؟'))return;
  }
  if(!window.confirm('سيتم تحويل المذكرة إلى مسار الاعتماد الورقي دون إرسالها للمعتمدين إلكترونياً. ستبقى خانات التوقيع فارغة لتوقيعها على النسخة المطبوعة. هل تريد المتابعة؟'))return;
  if(state.formDirty||!state.memo.id){
   var saved=await saveDraft({silent:true});
   if(!saved)return;
  }
  if(!state.memo.id||!state.memo.number){notify('تعذّر حفظ المذكرة قبل اختيار الاعتماد الورقي.',true);return}
  var result=await request('/api/transfer-memos/'+encodeURIComponent(state.memo.id)+'/paper-approve','POST',{});
  state.memo=result.memo;
  state.memos=(state.memos||[]).map(function(item){return item.id===state.memo.id?state.memo:item});
  state.detailPermissions=await loadMemoPermissions();
  notify('تم تحويل المذكرة إلى مسار الاعتماد الورقي. اطبعها لاستكمال التوقيعات يدوياً.');
  renderEditor();
 }catch(error){notify(error.message,true)}
}
async function revokeApprovalForEditing(){
 if(!memoActionAllowed('revokeApproval')){notify('لا تملك صلاحية إلغاء التعميد.',true);return}
 if(!state.memo||!state.memo.id)return;
 var reason=window.prompt(
  'سبب إلغاء التعميد وإعادة المذكرة للتعديل (إجباري):',
  'الحاجة إلى تعديل بيانات السند.'
 );
 if(reason===null)return;
 reason=String(reason||'').trim();
 if(reason.length<3){notify('سبب إلغاء التعميد إلزامي. اكتب سبباً واضحاً لا يقل عن 3 أحرف.',true);return}
 if(!window.confirm(
  'سيُلغى مسار الاعتماد الحالي وتُعاد المذكرة إلى مسودة قابلة للتحرير. ستُحفظ التوقيعات والاعتمادات السابقة في سجل المراجعات ولن تُحذف. هل تريد المتابعة؟'
 ))return;
 var button=$('#memo-revoke-approval');
 if(button)button.disabled=true;
 try{
  if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);
  if(state.autoSavePromise)await state.autoSavePromise;
  var result=await request(
   '/api/transfer-memos/'+encodeURIComponent(state.memo.id)+'/revoke-approval',
   'POST',{reason:reason}
  );
  var detail=await request('/api/transfer-memos/'+encodeURIComponent(state.memo.id),'GET');
  state.memo=detail.memo||result.memo;
  state.detailPermissions=detail.permissions;
  state.memos=(state.memos||[]).map(function(item){return item.id===state.memo.id?state.memo:item});
  state.formDirty=false;
  state.formChangeSeq=0;
  state.previewMode=false;
  notify('أُلغي التعميد وأُعيدت المذكرة إلى المسودة للتعديل. حُفظ سجل التعميد السابق.');
  renderEditor();
 }catch(error){
  notify(error.message,true);
  if(button)button.disabled=false;
 }
}
async function loadMemoPermissions(){
 var data=await request('/api/transfer-memos','GET');
 state.permissions=data.permissions||state.permissions;
 return {signStages:state.permissions.signStages,isAdmin:state.permissions.isAdmin,canEdit:false,canSubmit:false};
}
async function openNew(){
 if(!memoActionAllowed('create')){notify('لا تملك صلاحية إنشاء مذكرة جديدة.',true);return}
 if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);state.previewMode=false;state.formDirty=false;state.formChangeSeq=0;
 state.postApprovalEditUnlocked=false;state.postApprovalEditReason='';
 state.memo=blankMemo();state.editorStep=1;state.collapsedBeneficiaries=Object.create(null);state.detailPermissions={canEdit:true,canSubmit:true,signStages:state.permissions&&state.permissions.signStages||{},isAdmin:state.permissions&&state.permissions.isAdmin};
 renderEditor();
}
async function clearMemoDraft(){
 if(!memoActionAllowed('edit')){notify('لا تملك صلاحية مسح أو تعديل مسودة المذكرة.',true);return}
 if(state.autoSaveTimer){clearTimeout(state.autoSaveTimer);state.autoSaveTimer=null}
 if(state.autoSavePromise)await state.autoSavePromise;
 if(state.memo&&state.memo.id&&state.memo.number){
  syncMemoActionButtons();
  notify('حُفظت المذكرة بالفعل؛ استخدم «إلغاء المذكرة» أو «حذف نهائي» حسب صلاحيتك.',true);
  return;
 }
 if(!window.confirm('سيتم مسح جميع البيانات المدخلة في النموذج الحالي. هل تريد المتابعة؟'))return;
 var kind=state.memo&&state.memo.kind||'single';
 state.postApprovalEditUnlocked=false;state.postApprovalEditReason='';
 state.memo=blankMemo();state.memo.kind=kind;state.editorStep=1;state.collapsedBeneficiaries=Object.create(null);
 state.detailPermissions={canEdit:true,canSubmit:true,signStages:state.permissions&&state.permissions.signStages||{},isAdmin:state.permissions&&state.permissions.isAdmin};
 state.formDirty=false;state.formChangeSeq=0;state.previewMode=false;
 renderEditor();
 notify('تم مسح بيانات النموذج. يمكنك البدء من جديد.');
}
async function openMemo(id){
 try{
  if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);state.previewMode=false;state.formDirty=false;state.formChangeSeq=0;
  state.postApprovalEditUnlocked=false;state.postApprovalEditReason='';state.editorStep=1;state.collapsedBeneficiaries=Object.create(null);
  var data=await request('/api/transfer-memos/'+encodeURIComponent(id),'GET');
  state.memo=data.memo;state.detailPermissions=data.permissions;renderEditor();
 }catch(error){notify(error.message,true)}
}
async function signWithSavedSignature(stage){
 if(!stage||!state.memo||!state.memo.id)return;
 if(!state.signatureSettings||!state.signatureSettings.signatureData){
  state.signatureStage=stage;
  openSignatureSettings();
  notify('ارفع توقيعك الرسمي واحفظه؛ سيُدرج تلقائياً في خانة الاعتماد التي اخترتها.');
  return;
 }
 var button=$('[data-sign-stage="'+stage+'"]');
 if(button)button.disabled=true;
 try{
  var result=await request('/api/transfer-memos/'+encodeURIComponent(state.memo.id)+'/sign','POST',{});
  state.memo=result.memo;
  state.detailPermissions=await loadMemoPermissions();
  state.memos=(state.memos||[]).map(function(item){return item.id===state.memo.id?state.memo:item});
  notify('تم إدراج توقيعك الرسمي واعتماد المرحلة بنجاح.');
  renderEditor();
 }catch(error){notify(error.message,true);if(button)button.disabled=false}
}
async function returnMemo(){
 if(!memoActionAllowed('return')){notify('لا تملك صلاحية إرجاع المذكرة.',true);return}
 var reason=window.prompt('اكتب سبب إعادة المذكرة للمنشئ:','يرجى مراجعة بيانات التحويل.');
 if(!reason)return;
 try{var result=await request('/api/transfer-memos/'+encodeURIComponent(state.memo.id)+'/return','POST',{reason:reason});state.memo=result.memo;if(state.detailPermissions)state.detailPermissions.currentStage='';notify('تم إرجاع المذكرة للمنشئ مع تسجيل السبب.');renderEditor()}
 catch(error){notify(error.message,true)}
}
async function cancelMemo(id){
 if(!memoActionAllowed('cancel')){notify('لا تملك صلاحية إلغاء المذكرة.',true);return}
 var targetId=id||(state.memo&&state.memo.id);
 if(!targetId){
  if(state.autoSaveTimer){clearTimeout(state.autoSaveTimer);state.autoSaveTimer=null}
  if(state.autoSavePromise)await state.autoSavePromise;
  if(state.memo&&state.memo.id&&state.memo.number)return cancelMemo(state.memo.id);
  if(!window.confirm('إلغاء إنشاء المذكرة الحالية؟ ستُفقد البيانات غير المحفوظة.'))return;
  state.memo=null;state.detailPermissions=null;state.formDirty=false;state.formChangeSeq=0;state.previewMode=false;
  notify('تم إلغاء إنشاء المذكرة غير المحفوظة.');
  renderList();
  return;
 }
 var targetMemo=(state.memo&&state.memo.id===targetId)?state.memo:(state.memos||[]).find(function(item){return item.id===targetId});
 if(!targetMemo||!targetMemo.number){notify('تعذر العثور على المذكرة المحفوظة.',true);return}
 var sameOpenMemo=!!(state.memo&&state.memo.id===targetId);
 var canCancel=sameOpenMemo&&state.detailPermissions&&state.detailPermissions.canCancel===true&&memoActionAllowed('cancel',state.detailPermissions);
 var isAdmin=(sameOpenMemo&&state.detailPermissions&&state.detailPermissions.isAdmin===true)||(state.permissions&&state.permissions.isAdmin===true);
 if(targetMemo.status==='cancelled'){notify('هذه المذكرة ملغية بالفعل.',true);return}
 if(!canCancel&&!memoActionAllowed('cancel',state.detailPermissions)){notify('لا تملك صلاحية إلغاء المذكرة.',true);return}
 var reason=window.prompt('سبب إلغاء المذكرة (إجباري):','');
 if(reason===null)return;
 reason=String(reason||'').trim();
 if(reason.length<3){notify('سبب الإلغاء إلزامي. اكتب سبباً واضحاً لا يقل عن 3 أحرف.',true);return}
 if(!window.confirm('سيتم تغيير حالة المذكرة إلى «ملغية» ولن يمكن تعديلها أو إعادة إرسالها. هل تؤكد الإلغاء؟'))return;
 try{
  if(sameOpenMemo){
   if(state.autoSaveTimer)clearTimeout(state.autoSaveTimer);
   if(state.autoSavePromise)await state.autoSavePromise;
  }
  var result=await request('/api/transfer-memos/'+encodeURIComponent(targetId)+'/cancel','POST',{reason:reason});
  state.memos=(state.memos||[]).map(function(item){return item.id===targetId?result.memo:item});
  notify('تم إلغاء المذكرة وتسجيل سبب الإلغاء.');
  if(sameOpenMemo){
   state.memo=result.memo;
   state.formDirty=false;
   state.detailPermissions=Object.assign({},state.detailPermissions,{canEdit:false,canSubmit:false,canCancel:false,canSign:false,currentStage:''});
   renderEditor();
  }else renderList();
 }catch(error){notify(error.message,true)}
}
async function renumberMemo(id,oldNumber){
 if(!memoActionAllowed('renumber')){notify('لا تملك صلاحية إعادة ترقيم المذكرات.',true);return}
 if(!id)return;
 if(!window.confirm('سيتم تخصيص الرقم السنوي التالي للمذكرة بدلاً من الرقم الحالي ('+String(oldNumber||'—')+'). لن تتغير حالة المذكرة أو اعتماداتها. هل تريد المتابعة؟'))return;
 try{
  var result=await request('/api/transfer-memos/'+encodeURIComponent(id)+'/renumber','POST',{});
  var memo=result.memo;
  state.memos=(state.memos||[]).map(function(item){return item.id===id?memo:item});
  if(state.memo&&state.memo.id===id)state.memo=memo;
  notify('تم تحديث رقم المذكرة من '+String(oldNumber||'—')+' إلى '+String(memo.number)+'.');
  if(state.memo&&state.memo.id===id)renderEditor();else await loadList();
 }catch(error){notify(error.message,true)}
}
async function deleteMemoPermanently(id,number){
 if(!memoActionAllowed('delete')){notify('لا تملك صلاحية الحذف النهائي.',true);return}
 if(!id||!number)return;
 if(!window.confirm('تحذير: الحذف نهائي وسيزيل المذكرة من السجل ولا يمكن التراجع عنه. هل تريد المتابعة؟'))return;
 var typed=window.prompt('لتأكيد الحذف النهائي، اكتب رقم المذكرة كما هو: '+number);
 if(typed===null)return;
 if(normalizePhoneDigits(typed)!==normalizePhoneDigits(number)){
  notify('رقم المذكرة غير مطابق؛ لم يتم الحذف.',true);return;
 }
 try{
  var result=await request('/api/transfer-memos/'+encodeURIComponent(id)+'/delete','POST',{confirmationNumber:String(number)});
  state.memos=(state.memos||[]).filter(function(item){return item.id!==id});
  if(state.memo&&state.memo.id===id){state.memo=null;state.detailPermissions=null;state.formDirty=false}
  notify('تم حذف مذكرة رقم '+(result.deleted&&result.deleted.number||number)+' نهائياً، وتحرير رقمها لإعادة استخدامه في التسلسل.');
  await loadList();
 }catch(error){notify(error.message,true)}
}
function openBeneficiaryPicker(){
 if(!memoActionAllowed('manageRecipients')){notify('لا تملك صلاحية استرجاع بيانات المستفيدين.',true);return}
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
 if(!memoActionAllowed('copy')){notify('لا تملك صلاحية نسخ المذكرات السابقة.',true);return}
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
  var people=memoBeneficiariesForMemo(m);
  var text=[m.number,m.subject].concat(people.map(function(person){return person.name})).join(' ').toLocaleLowerCase('ar');
  return !q||text.includes(q);
 }).slice(0,40);
 if(!items.length){box.innerHTML='<div class="memo-muted">لا توجد مذكرات مطابقة.</div>';return}
 box.innerHTML=items.map(function(m,i){
  var names=memoBeneficiariesForMemo(m).slice(0,2).map(function(person){return person.name}).filter(Boolean).join('، ');
  return '<button class="memo-beneficiary-item" type="button" data-copy-index="'+i+'"><span><strong>مذكرة رقم '+esc(m.number)+'</strong><br><small>'+esc(m.subject||'')+' · '+esc(names)+'</small></span><span>نسخ</span></button>';
 }).join('');
 $$('[data-copy-index]',box).forEach(function(btn){btn.addEventListener('click',async function(){
  var memo=items[Number(btn.dataset.copyIndex)];if(!memo)return;
  try{
   var full=await request('/api/transfer-memos/'+encodeURIComponent(memo.id),'GET');
   var source=full.memo;
   var copiedBeneficiaries=memoBeneficiariesForMemo(source).map(function(person){return {
    id:'',beneficiaryKey:'',name:person.name||'',phone:person.phone||'',
    transfers:(person.transfers||[]).map(function(item){return {id:'',amount:'',currency:item.currency||'YER',amountWords:'',statement:item.statement||''}})
   }});
   if(source.kind!=='multiple')copiedBeneficiaries=copiedBeneficiaries.slice(0,1);
   state.memo=Object.assign(blankMemo(),{
    kind:source.kind||'single',date:dateNow(),correspondingDate:hijriDate(dateNow()),
    toDepartment:source.toDepartment||'الإدارة العامة',subject:source.subject||'طلب تحويل',
    greeting:source.greeting||'تحية طيبة وبعد ...',introduction:source.introduction||'بالإشارة للموضوع أعلاه يرجى التحويل حسب البيانات التالية:',
    notes:source.notes||'',beneficiaries:copiedBeneficiaries,rows:memoFlattenRows(copiedBeneficiaries),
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
 var data=readFormData(),index=Math.max(0,Number(state.beneficiaryRow)||0);
 if(!data.beneficiaries[index])data.beneficiaries[index]=blankBeneficiary();
 var person=data.beneficiaries[index];
 person.name=item.name||person.name;person.phone=item.phone||person.phone;
 if(Array.isArray(item.transfers)&&item.transfers.length){
  person.transfers=item.transfers.map(function(transfer){return {
   id:'',amount:transfer.amount||'',currency:transfer.currency||'YER',
   amountWords:transfer.amountWords||amountInArabicWords(transfer.amount,transfer.currency||'YER'),
   statement:transfer.statement||''
  }});
 }else{
  var transfer=person.transfers[0]||blankTransfer();
  transfer.currency=item.currency||transfer.currency||'YER';
  transfer.amount=item.amount||transfer.amount||'';
  transfer.amountWords=item.amountWords||amountInArabicWords(transfer.amount,transfer.currency);
  transfer.statement=item.statement||transfer.statement||'';
  person.transfers=[transfer];
 }
 data.beneficiaries.forEach(function(recipient){recipient.transfers=(recipient.transfers||[]).filter(Boolean);if(!recipient.transfers.length)recipient.transfers=[blankTransfer()]});
 data.rows=memoFlattenRows(data.beneficiaries);
 state.memo=Object.assign({},state.memo,data);
 state.formDirty=true;state.formChangeSeq++;scheduleMemoAutoSave();
 renderEditor();
}
function renderLetterheadPreview(data,emptyMessage){
 var preview=$('#memo-letterhead-preview');if(!preview)return;
 preview.replaceChildren();
 var safeData=safeRasterDataUrl(data);
 if(safeData){var image=document.createElement('img');image.alt='معاينة الترويسة الخاصة';image.src=safeData;preview.appendChild(image);return}
 var blank=document.createElement('div');blank.className='memo-letterhead-blank';
 var heading=document.createElement('strong');heading.textContent='صفحة A4 بيضاء';
 var note=document.createElement('small');note.textContent=data?'بيانات صورة الترويسة غير صالحة أو نوعها غير مدعوم.':(emptyMessage||'لم يتم إعداد ترويسة لهذا الحساب بعد');
 blank.append(heading,note);preview.appendChild(blank);
}
async function openLetterheadSettings(){
 var modal=$('#memo-letterhead-modal'),meta=$('#memo-letterhead-meta');
 state.pendingLetterheadData=null;state.pendingLetterheadName='';
 renderLetterheadPreview(state.settings&&state.settings.letterheadData,'لم يتم إعداد ترويسة لهذا الحساب بعد');
 if(meta)meta.textContent=state.settings&&state.settings.fileName||'لا توجد ترويسة محفوظة لهذا الحساب';
 $('#memo-letterhead-save').disabled=true;$('#memo-letterhead-file').value='';
 modal.hidden=false;
}
function readFileAsDataUrl(blob){
 return new Promise(function(resolve,reject){var reader=new FileReader();reader.onload=function(){resolve(String(reader.result||''))};reader.onerror=function(){reject(new Error('تعذرت قراءة ملف الصورة.'))};reader.readAsDataURL(blob)});
}
function blobFromCanvas(canvas,type,quality){
 return new Promise(function(resolve,reject){canvas.toBlob(function(blob){if(blob)resolve(blob);else reject(new Error('تعذر تجهيز صورة الترويسة.'))},type,quality)});
}
async function handleLetterheadFile(event){
 var file=event.target.files&&event.target.files[0];if(!file)return;
 try{
  if(!/^image\/(png|jpeg|webp)$/i.test(file.type))throw new Error('اختر صورة بصيغة PNG أو JPG أو WebP.');
  if(file.size>15*1024*1024)throw new Error('حجم الصورة الأصلي أكبر من 15 ميجابايت.');
  var url=URL.createObjectURL(file),img=new Image();
  await new Promise(function(resolve,reject){img.onload=resolve;img.onerror=function(){reject(new Error('تعذر فتح الصورة المختارة.'))};img.src=url});
  var ratio=img.width/img.height,expected=210/297;
  if(Math.abs(ratio-expected)>0.025){URL.revokeObjectURL(url);throw new Error('الصورة ليست بمقاس A4 طولي. استخدم صورة بنسبة 210 × 297 دون قص.')};
  var canvas=document.createElement('canvas');canvas.width=2480;canvas.height=3508;
  var ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(url);
  var blob=await blobFromCanvas(canvas,'image/webp',0.9);
  if(blob.size>3.4*1024*1024)blob=await blobFromCanvas(canvas,'image/webp',0.82);
  if(blob.size>3.4*1024*1024)blob=await blobFromCanvas(canvas,'image/webp',0.72);
  if(blob.size>3.4*1024*1024)throw new Error('الصورة ما زالت كبيرة بعد ضغطها. قلل دقتها أو حجمها ثم أعد المحاولة.');
  state.pendingLetterheadData=await readFileAsDataUrl(blob);state.pendingLetterheadName=file.name||'letterhead.webp';
  renderLetterheadPreview(state.pendingLetterheadData);$('#memo-letterhead-meta').textContent=state.pendingLetterheadName+' · '+Math.round(blob.size/1024)+' KB · A4';
  $('#memo-letterhead-save').disabled=false;
 }catch(error){notify(error.message,true);event.target.value=''}
}
async function saveLetterheadSettings(reset){
 var button=$('#memo-letterhead-save'),resetButton=$('#memo-letterhead-reset');
 if(!state.settings||!state.settings.canEditOwn){notify('إعداد الترويسة متاح للحسابات التي تملك صلاحية إنشاء المذكرات فقط.',true);return}
 if(!reset&&!state.pendingLetterheadData){notify('اختر صورة A4 أولاً.',true);return}
 button.disabled=true;resetButton.disabled=true;
 try{
  var result=await request('/api/transfer-memo-settings','PUT',{
   letterheadData:reset?'':state.pendingLetterheadData,
   fileName:reset?'':state.pendingLetterheadName
  });
  state.settings=result.settings||{letterheadData:reset?'':state.pendingLetterheadData,fileName:reset?'':state.pendingLetterheadName};
  state.settings.canEditOwn=result.canEditOwn===true;state.pendingLetterheadData=null;state.pendingLetterheadName='';
  $('#memo-letterhead-modal').hidden=true;
  if(state.memo)renderEditor();
  notify(reset?'تمت إزالة ترويستك. أصبحت صفحة المذكرات بيضاء لهذا الحساب.':'تم حفظ ترويستك الخاصة، ولن تظهر إلا في مذكرات هذا الحساب.');
 }catch(error){notify(error.message,true)}
 finally{button.disabled=!state.pendingLetterheadData;resetButton.disabled=false}
}
function defaultTransferMemoAdminSettingsClient(){
 return {
  options:{separationOfDuties:false,allowPostApprovalEdit:false},
  plannedAddons:{executionTracking:false,bankDetails:false,attachments:false,immutableArchive:false,advancedReports:false,strictMoneyPrecision:false,beneficiaryPrivacy:false},
  postApprovalEditors:[],userPermissions:{}
 };
}
async function loadTransferMemoAdminSettings(){
 if(!state.permissions||state.permissions.isAdmin!==true)return;
 try{
  var result=await request('/api/transfer-memo-admin-settings','GET');
  state.adminMemoSettings={settings:Object.assign(defaultTransferMemoAdminSettingsClient(),result.settings||{}),users:Array.isArray(result.users)?result.users:[],loaded:true};
 }catch(error){
  state.adminMemoSettings={settings:defaultTransferMemoAdminSettingsClient(),users:[],loaded:false,error:error.message};
 }
}
var TRANSFER_MEMO_PERMISSION_GROUPS=[
 {title:'الوصول والإعداد',items:[
  ['view','عرض سجل المذكرات'],['create','إنشاء مذكرة جديدة'],['edit','تعديل وحفظ المسودات'],['preview','معاينة المستند'],['print','طباعة / PDF بعد الاعتماد'],['copy','نسخ مذكرة سابقة'],['manageRecipients','إضافة واسترجاع المستفيدين'],['letterheadSettings','إعداد الترويسة الخاصة بالحساب'],['signatureSettings','إعداد التوقيع الخاص بالحساب']
 ]},
 {title:'الإرسال والاعتماد',items:[
  ['submit','إرسال للاعتماد الإلكتروني'],['paperApprove','اختيار الاعتماد الورقي'],['signAccounts','اعتماد الحسابات المالية'],['signAudit','اعتماد المراجعة والتدقيق'],['signFinance','اعتماد الإدارة المالية'],['signManagement','اعتماد الإدارة'],['return','إرجاع المذكرة للتعديل']
 ]},
 {title:'إدارة المذكرة',items:[
  ['cancel','إلغاء المذكرة'],['revokeApproval','إلغاء التعميد وإعادة المذكرة للتعديل'],['delete','الحذف النهائي'],['renumber','إعادة ترقيم المذكرة'],['postApprovalEdit','التعديل بعد الاعتماد']
 ]}
];
function renderTransferMemoAdminSettings(){
 var host=$('#memo-admin-settings-content');if(!host)return;
 var bundle=state.adminMemoSettings||{},settings=bundle.settings||defaultTransferMemoAdminSettingsClient();
 var options=settings.options||{},planned=settings.plannedAddons||{},users=bundle.users||[];
 function option(key,title,description){
  var checked=options[key]===true?' checked':'';
  return '<label class="memo-admin-option"><input type="checkbox" data-memo-admin-option="'+key+'"'+checked+'><span><strong>'+title+'</strong><small>'+description+'</small></span></label>';
 }
 function addon(key,title,description){
  var checked=planned[key]===true?' checked':'';
  return '<label class="memo-admin-option memo-admin-addon"><input type="checkbox" data-memo-admin-addon="'+key+'"'+checked+'><span><strong>'+title+'</strong><small>'+description+'</small></span><em>إضافة اختيارية</em></label>';
 }
 var userMarkup=users.length?users.map(function(user){
  var permissions=user.permissions||settings.userPermissions&&settings.userPermissions[user.username]||{};
  var allowed=TRANSFER_MEMO_PERMISSION_GROUPS.reduce(function(count,group){
   return count+group.items.filter(function(item){return permissions[item[0]]===true}).length;
  },0);
  var groups=TRANSFER_MEMO_PERMISSION_GROUPS.map(function(group){
   return '<section class="memo-admin-permission-group"><h5>'+group.title+'</h5><div class="memo-admin-permission-grid">'+group.items.map(function(item){
    return '<label class="memo-admin-permission"><input type="checkbox" data-memo-user-permission="'+esc(user.username)+'" data-memo-user-action="'+item[0]+'"'+(permissions[item[0]]===true?' checked':'')+(item[0]==='postApprovalEdit'&&options.allowPostApprovalEdit!==true?' disabled':'')+'><span>'+item[1]+'</span></label>';
   }).join('')+'</div></section>';
  }).join('');
  return '<details class="memo-admin-user-card"><summary><span class="memo-admin-user-name"><strong>'+esc(user.displayName||user.username)+'</strong><small dir="ltr">@'+esc(user.username)+'</small></span><span class="memo-admin-user-count">'+allowed+' صلاحية مفعّلة</span></summary>'+groups+'</details>';
 }).join(''):'<div class="memo-admin-empty">لا توجد حسابات موظفين داخلية نشطة لمنحها الصلاحيات.</div>';
 host.innerHTML=
  '<section class="memo-admin-settings-section"><div class="memo-admin-section-head"><div><span class="memo-kicker">الرقابة والاعتمادات</span><h4>خيارات تشغيلية</h4></div><small>تُطبق فور الحفظ</small></div>'+
   option('separationOfDuties','منع المنشئ من اعتماد مذكرته','عند التفعيل، لا يستطيع منشئ المذكرة توقيع أي مرحلة اعتماد عليها.')+
   option('allowPostApprovalEdit','السماح بالتعديل بعد الاعتماد','يظهر خيار التعديل فقط للمستخدمين الذين تمنحهم صلاحية التعديل بعد الاعتماد أدناه. كل تعديل يحفظ الاعتماد السابق ويعيد النسخة الجديدة إلى دورة الاعتماد.')+
  '</section>'+
  '<section class="memo-admin-settings-section memo-admin-editor-section"><div class="memo-admin-section-head"><div><span class="memo-kicker">صلاحيات المستخدمين</span><h4>تحديد صلاحيات كل زر وإجراء</h4></div><small>'+users.length+' مستخدم</small></div>'+
   '<p class="memo-muted">افتح اسم المستخدم وحدد الأزرار المسموح له باستخدامها. يجب منح «عرض سجل المذكرات» للوصول إلى الشاشة. لإنشاء مذكرة وتعبئتها امنح: عرض + إنشاء + تعديل، ثم امنح الإرسال أو الاعتماد الورقي حسب الحاجة. وللطباعة امنح عرض + طباعة. الحسابات الجديدة لا تحصل تلقائياً على صلاحيات، والخادم يتحقق من كل إجراء.</p>'+
   '<div class="memo-admin-users">'+userMarkup+'</div>'+
  '</section>'+
  '<section class="memo-admin-settings-section"><div class="memo-admin-section-head"><div><span class="memo-kicker">إضافات مستقبلية اختيارية</span><h4>حدد الإضافات التي ترغب بتجهيزها</h4></div></div>'+
   '<p class="memo-admin-planned-note">اختيارات هذا القسم تحفظ تفضيل مدير النظام فقط، ولا تغير دورة العمل الحالية. يتم تشغيل كل إضافة بعد استكمال واجهتها وربطها واختبارها.</p>'+
   addon('executionTracking','متابعة التنفيذ الفعلي','تسجيل التنفيذ الكامل أو الجزئي ورقم مرجع البنك وإثبات التحويل.')+
   addon('bankDetails','بيانات البنك والاستلام','إظهار بيانات البنك أو الصرافة والحساب عند الحاجة.')+
   addon('attachments','المرفقات المؤيدة','إرفاق طلبات التحويل والموافقات وإشعارات التنفيذ.')+
   addon('immutableArchive','الأرشفة الرسمية','حفظ نسخة PDF وترويسة وتوقيعات كل إصدار مع سجل تحقق.')+
   addon('advancedReports','التقارير المتقدمة','لوحة متابعة وفلاتر وتصدير تقارير حسب الفترة والعملة والحالة.')+
   addon('strictMoneyPrecision','التحقق المالي المشدد','تدقيق المنازل العشرية ومطابقة المبلغ رقماً وكتابةً في الخادم.')+
   addon('beneficiaryPrivacy','خصوصية قاعدة المستفيدين','تحديد نطاق ظهور بيانات المستفيدين حسب الشركة أو القسم أو الصلاحية.')+
  '</section>'+
  '<div class="memo-admin-settings-meta">'+(settings.updatedAt?'آخر تحديث: '+esc(formatDateTime(settings.updatedAt))+' · '+esc(settings.updatedBy||'مدير النظام'):'لم تُحفظ إعدادات إضافية بعد')+'</div>';
}
async function openTransferMemoAdminSettings(){
 if(!state.permissions||state.permissions.isAdmin!==true){notify('إعدادات المذكرة مخصصة لمدير النظام فقط.',true);return}
 var modal=$('#memo-admin-settings-modal'),button=$('#memo-admin-settings-save');
 if(!modal)return;
 modal.hidden=false;if(button)button.disabled=true;
 await loadTransferMemoAdminSettings();
 renderTransferMemoAdminSettings();
 if(button)button.disabled=false;
}
function closeTransferMemoAdminSettings(){
 var modal=$('#memo-admin-settings-modal');if(modal)modal.hidden=true;
}
async function saveTransferMemoAdminSettings(){
 if(!state.permissions||state.permissions.isAdmin!==true){notify('لا تملك صلاحية تعديل إعدادات المذكرة.',true);return}
 var host=$('#memo-admin-settings-content'),button=$('#memo-admin-settings-save');
 if(!host)return;
 var options={},plannedAddons={},userPermissions={};
 $$('[data-memo-admin-option]',host).forEach(function(input){options[input.dataset.memoAdminOption]=input.checked});
 $$('[data-memo-admin-addon]',host).forEach(function(input){plannedAddons[input.dataset.memoAdminAddon]=input.checked});
 $$('[data-memo-user-permission]',host).forEach(function(input){
  var username=input.dataset.memoUserPermission,permission=input.dataset.memoUserAction;
  if(!userPermissions[username])userPermissions[username]={};
  if(input.checked)userPermissions[username][permission]=true;
 });
 if(options.allowPostApprovalEdit!==true){
  Object.keys(userPermissions).forEach(function(username){userPermissions[username].postApprovalEdit=false});
 }
 if(button)button.disabled=true;
 try{
  var result=await request('/api/transfer-memo-admin-settings','PUT',{options:options,plannedAddons:plannedAddons,userPermissions:userPermissions});
  state.adminMemoSettings.settings=result.settings||defaultTransferMemoAdminSettingsClient();
  state.adminMemoSettings.users=(state.adminMemoSettings.users||[]).map(function(user){
   return Object.assign({},user,{permissions:state.adminMemoSettings.settings.userPermissions&&state.adminMemoSettings.settings.userPermissions[user.username]||{}});
  });
  state.adminMemoSettings.loaded=true;
  renderTransferMemoAdminSettings();
  notify('تم حفظ إعدادات مذكرات التحويل وصلاحيات الأزرار لكل مستخدم.');
 }catch(error){notify(error.message,true)}
 finally{if(button)button.disabled=false}
}
async function loadLetterheadSettings(){
 try{
  var result=await request('/api/transfer-memo-settings','GET');
  state.settings=Object.assign({letterheadData:'',fileName:'',canEditOwn:false},result.settings||{});
  state.settings.canEditOwn=result.canEditOwn===true;
 }catch(error){state.settings={letterheadData:'',fileName:'',canEditOwn:false};}
}
function currentSignatureLayout(){
 var layout=state.pendingSignatureLayout||state.signatureSettings&&state.signatureSettings.layout||{};
 return {
  x:Math.max(-35,Math.min(35,Number(layout.x)||0)),
  y:Math.max(-35,Math.min(35,Number(layout.y)||0)),
  scale:Math.max(.5,Math.min(1.6,Number(layout.scale)||1))
 };
}
function syncSignatureControls(){
 var layout=currentSignatureLayout();
 var tolerance=Math.max(5,Math.min(80,Number(state.pendingSignatureTolerance)||20));
 [['x',layout.x],['y',layout.y],['scale',Math.round(layout.scale*100)],['tolerance',tolerance]].forEach(function(pair){
  var input=$('#memo-signature-'+pair[0]),output=$('#memo-signature-'+pair[0]+'-value');
  if(input)input.value=pair[1];
  if(output)output.textContent=pair[0]==='scale'?pair[1]+'%':String(pair[1]);
 });
}
function applySignaturePreviewLayout(){
 var preview=$('#memo-signature-preview'),img=preview&&$('img',preview);
 if(!img)return;
 var layout=currentSignatureLayout();
 img.style.left=(50+layout.x)+'%';
 img.style.top=(50+layout.y)+'%';
 img.style.width='80%';
 img.style.height='80%';
 img.style.transform='translate(-50%,-50%) scale('+layout.scale+')';
}
function renderSignaturePreview(data,emptyMessage){
 var preview=$('#memo-signature-preview');if(!preview)return;
 preview.replaceChildren();
 var safeData=safeRasterDataUrl(data);
 if(safeData){var image=document.createElement('img');image.alt='التوقيع الرسمي بخلفية شفافة';image.src=safeData;image.draggable=false;preview.appendChild(image)}
 else{var note=document.createElement('span');note.textContent=data?'بيانات صورة التوقيع غير صالحة أو نوعها غير مدعوم.':(emptyMessage||'لا يوجد توقيع محفوظ');preview.appendChild(note)}
 preview.classList.toggle('has-signature',!!safeData);
 applySignaturePreviewLayout();
 syncSignatureControls();
}
function handleSignatureLayoutChange(){
 state.pendingSignatureLayout={
  x:Math.max(-35,Math.min(35,Number($('#memo-signature-x').value)||0)),
  y:Math.max(-35,Math.min(35,Number($('#memo-signature-y').value)||0)),
  scale:Math.max(.5,Math.min(1.6,(Number($('#memo-signature-scale').value)||100)/100))
 };
 syncSignatureControls();applySignaturePreviewLayout();
}
function resetSignatureLayout(){
 state.pendingSignatureLayout={x:0,y:0,scale:1};
 syncSignatureControls();applySignaturePreviewLayout();
}
function beginSignatureDrag(event){
 var preview=$('#memo-signature-preview');
 if(!preview||!$('img',preview))return;
 event.preventDefault();
 var layout=currentSignatureLayout(),rect=preview.getBoundingClientRect();
 state.signatureDrag={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,baseX:layout.x,baseY:layout.y,width:Math.max(1,rect.width),height:Math.max(1,rect.height)};
 try{preview.setPointerCapture(event.pointerId)}catch(e){}
}
function moveSignatureDrag(event){
 var drag=state.signatureDrag;if(!drag||event.pointerId!==drag.pointerId)return;
 state.pendingSignatureLayout={
  x:Math.max(-35,Math.min(35,drag.baseX+(event.clientX-drag.startX)/drag.width*100)),
  y:Math.max(-35,Math.min(35,drag.baseY+(event.clientY-drag.startY)/drag.height*100)),
  scale:currentSignatureLayout().scale
 };
 syncSignatureControls();applySignaturePreviewLayout();
}
function endSignatureDrag(event){
 if(state.signatureDrag&&(!event||event.pointerId===state.signatureDrag.pointerId))state.signatureDrag=null;
}
function handleSignatureToleranceChange(){
 state.pendingSignatureTolerance=Math.max(5,Math.min(80,Number($('#memo-signature-tolerance').value)||20));
 syncSignatureControls();
 if(!state.pendingSignatureFile)return;
 var sequence=++state.signatureProcessSeq,file=state.pendingSignatureFile,tolerance=state.pendingSignatureTolerance;
 if(state.signatureProcessTimer)clearTimeout(state.signatureProcessTimer);
 $('#memo-signature-save').disabled=true;
 state.signatureProcessTimer=setTimeout(async function(){
  try{
   var data=await processSignatureImage(file,tolerance);
   if(sequence!==state.signatureProcessSeq)return;
   state.pendingSignatureData=data;renderSignaturePreview(data,'');
   $('#memo-signature-meta').textContent=state.pendingSignatureName+' · تمت معاينة إزالة الخلفية بدرجة '+tolerance;
   $('#memo-signature-save').disabled=false;
  }catch(error){if(sequence===state.signatureProcessSeq)notify(error.message,true)}
 },180);
}
function openSignatureSettings(){
 if(!state.signatureSettings||!state.signatureSettings.canEditOwn){notify('لا تتوفر صلاحية إعداد التوقيع لهذا الحساب.',true);return}
 if(state.signatureProcessTimer)clearTimeout(state.signatureProcessTimer);
 state.signatureProcessSeq++;
 state.pendingSignatureData=state.signatureSettings.signatureData||null;
 state.pendingSignatureName=state.signatureSettings.fileName||'';
 state.pendingSignatureFile=null;
 state.pendingSignatureLayout=Object.assign({x:0,y:0,scale:1},state.signatureSettings.layout||{});
 state.pendingSignatureTolerance=Number(state.signatureSettings.backgroundTolerance)||20;
 state.signatureDrag=null;
 renderSignaturePreview(state.pendingSignatureData,'ارفع صورة توقيعك الرسمي');
 var meta=$('#memo-signature-meta');
 if(meta)meta.textContent=state.signatureSettings.fileName||'لا يوجد توقيع محفوظ لهذا الحساب';
 $('#memo-signature-save').disabled=!state.pendingSignatureData;
 $('#memo-signature-file').value='';
 $('#memo-signature-reprocess').hidden=!state.pendingSignatureData;
 $('#memo-signature-modal').hidden=false;
}
function closeSignatureSettings(){
 var modal=$('#memo-signature-modal');if(modal)modal.hidden=true;
 state.signatureStage='';state.signatureDrag=null;
}
async function processSignatureImage(file,tolerance){
 var bitmap=null,url='',img=null;
 try{
  if(window.createImageBitmap)bitmap=await createImageBitmap(file);
  else{
   url=URL.createObjectURL(file);img=new Image();
   await new Promise(function(resolve,reject){img.onload=resolve;img.onerror=function(){reject(new Error('تعذر فتح صورة التوقيع.'))};img.src=url});
  }
  var width=bitmap?bitmap.width:img.width,height=bitmap?bitmap.height:img.height;
  if(!width||!height||width*height>30000000)throw new Error('أبعاد الصورة كبيرة أو غير صالحة.');
  var scale=Math.min(1,1800/width,1200/height);
  width=Math.max(1,Math.round(width*scale));height=Math.max(1,Math.round(height*scale));
  var source=document.createElement('canvas');source.width=width;source.height=height;
  var sourceContext=source.getContext('2d',{willReadFrequently:true});
  sourceContext.drawImage(bitmap||img,0,0,width,height);
  if(bitmap&&bitmap.close){bitmap.close();bitmap=null}
  if(url){URL.revokeObjectURL(url);url=''}
  var imageData=sourceContext.getImageData(0,0,width,height),pixels=imageData.data,samples=[];
  // Estimate paper/background color from the complete image perimeter, not four small corners.
  // This stays reliable even when a signature crosses one or two corners.
  var edgeStep=Math.max(1,Math.floor(Math.min(width,height)/220));
  function addBackgroundSample(x,y){
   var i=(y*width+x)*4;
   if(pixels[i+3]>150)samples.push([pixels[i],pixels[i+1],pixels[i+2]]);
  }
  for(var x=0;x<width;x+=edgeStep){addBackgroundSample(x,0);addBackgroundSample(x,height-1)}
  for(var y=0;y<height;y+=edgeStep){addBackgroundSample(0,y);addBackgroundSample(width-1,y)}
  function median(values){values.sort(function(a,b){return a-b});return values.length?values[Math.floor(values.length/2)]:255}
  var background=[
   median(samples.map(function(p){return p[0]})),
   median(samples.map(function(p){return p[1]})),
   median(samples.map(function(p){return p[2]}))
  ];
  var sensitivity=Math.max(5,Math.min(80,Number(tolerance)||20));
  // Higher sensitivity means more aggressive background removal, matching the slider label.
  var cutoff=85-sensitivity,feather=55;
  var minX=width,minY=height,maxX=-1,maxY=-1;
  for(var y=0;y<height;y++)for(var x=0;x<width;x++){
   var i=(y*width+x)*4,sourceAlpha=pixels[i+3];
   if(sourceAlpha===0)continue;
   var dr=background[0]-pixels[i],dg=background[1]-pixels[i+1],db=background[2]-pixels[i+2];
   var distance=Math.sqrt(dr*dr+dg*dg+db*db);
   if(distance<=cutoff){pixels[i+3]=0;continue}
   var opacity=Math.max(0,Math.min(1,(distance-cutoff)/feather));
   var alpha=Math.min(255,Math.round(opacity*sourceAlpha));
   if(alpha<2){pixels[i+3]=0;continue}
   var a=alpha/255;
   // Undo the original paper color in anti-aliased edge pixels to avoid a pale halo.
   if(a<.995){
    pixels[i]=Math.max(0,Math.min(255,Math.round((pixels[i]-(1-a)*background[0])/Math.max(a,.001))));
    pixels[i+1]=Math.max(0,Math.min(255,Math.round((pixels[i+1]-(1-a)*background[1])/Math.max(a,.001))));
    pixels[i+2]=Math.max(0,Math.min(255,Math.round((pixels[i+2]-(1-a)*background[2])/Math.max(a,.001))));
   }
   pixels[i+3]=alpha;
   if(alpha>10){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}
  }
  sourceContext.putImageData(imageData,0,0);
  if(maxX<minX||maxY<minY)throw new Error('لم أجد أثراً واضحاً للتوقيع. قلّل حساسية الإزالة أو اختر صورة يظهر فيها التوقيع بوضوح.');
  var pad=Math.max(10,Math.round(Math.min(maxX-minX+1,maxY-minY+1)*.06));
  var cropX=Math.max(0,minX-pad),cropY=Math.max(0,minY-pad),cropW=Math.min(width-cropX,maxX-minX+1+pad*2),cropH=Math.min(height-cropY,maxY-minY+1+pad*2);
  var cropped=sourceContext.getImageData(cropX,cropY,cropW,cropH);
  var maxWidth=1500,maxHeight=560,outScale=Math.min(1,maxWidth/cropW,maxHeight/cropH);
  var output=document.createElement('canvas');output.width=Math.max(1,Math.round(cropW*outScale));output.height=Math.max(1,Math.round(cropH*outScale));
  var outputContext=output.getContext('2d');
  if(outScale===1)outputContext.putImageData(cropped,0,0);
  else{
   var temp=document.createElement('canvas');temp.width=cropW;temp.height=cropH;temp.getContext('2d').putImageData(cropped,0,0);
   outputContext.drawImage(temp,0,0,output.width,output.height);
  }
  var data=output.toDataURL('image/png');
  if(data.length>700000)throw new Error('حجم التوقيع الناتج ما زال كبيراً. استخدم صورة أبسط أو أقل دقة.');
  return data;
 }finally{
  if(bitmap&&bitmap.close)try{bitmap.close()}catch(e){}
  if(url)URL.revokeObjectURL(url);
 }
}
function dataUrlToBlob(dataUrl){
 var match=/^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl||''));
 if(!match)throw new Error('التوقيع المحفوظ ليس بصيغة صورة قابلة للمعالجة.');
 var binary=atob(match[2]),bytes=new Uint8Array(binary.length);
 for(var i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return new Blob([bytes],{type:match[1]});
}
async function reprocessSavedSignature(){
 var data=state.pendingSignatureData||state.signatureSettings&&state.signatureSettings.signatureData;
 if(!data){notify('لا يوجد توقيع محفوظ لإعادة معالجته.',true);return}
 var button=$('#memo-signature-reprocess'),saveButton=$('#memo-signature-save');
 var sequence=++state.signatureProcessSeq;
 button.disabled=true;saveButton.disabled=true;
 try{
  var blob=dataUrlToBlob(data);
  var processed=await processSignatureImage(blob,state.pendingSignatureTolerance);
  if(sequence!==state.signatureProcessSeq)return;
  state.pendingSignatureData=processed;
  state.pendingSignatureFile=blob;
  state.pendingSignatureName=(state.signatureSettings&&state.signatureSettings.fileName||'official-signature.png').replace(/\\.[^.]+$/,'')+'-cleaned.png';
  renderSignaturePreview(processed,'');
  $('#memo-signature-meta').textContent=state.pendingSignatureName+' · تمت إعادة إزالة الخلفية من الصورة المحفوظة';
  saveButton.disabled=false;
  notify('تمت إعادة معالجة التوقيع. راجع المعاينة ثم احفظه.');
 }catch(error){notify(error.message,true)}
 finally{button.disabled=false}
}
async function handleSignatureFile(event){
 var file=event.target.files&&event.target.files[0];if(!file)return;
 try{
  if(!/^image\/(png|jpeg|webp)$/i.test(file.type))throw new Error('اختر صورة توقيع بصيغة PNG أو JPG أو WebP.');
  if(file.size>12*1024*1024)throw new Error('حجم الصورة الأصلية أكبر من 12 ميجابايت.');
  state.pendingSignatureFile=file;state.pendingSignatureName=(file.name||'signature').replace(/\.[^.]+$/,'')+'-transparent.png';
  var sequence=++state.signatureProcessSeq;
  var button=$('#memo-signature-save');button.disabled=true;
  var data=await processSignatureImage(file,state.pendingSignatureTolerance);
  if(sequence!==state.signatureProcessSeq)return;
  state.pendingSignatureData=data;renderSignaturePreview(data,'');
  $('#memo-signature-meta').textContent=state.pendingSignatureName+' · تمت إزالة الخلفية تلقائياً';
  button.disabled=false;
 }catch(error){notify(error.message,true);event.target.value='';$('#memo-signature-save').disabled=!state.signatureSettings.signatureData}
}
async function saveSignatureSettings(reset){
 var button=$('#memo-signature-save'),resetButton=$('#memo-signature-reset');
 if(!state.signatureSettings||!state.signatureSettings.canEditOwn){notify('لا تتوفر صلاحية حفظ التوقيع لهذا الحساب.',true);return}
 if(!reset&&!state.pendingSignatureData){notify('اختر صورة التوقيع أولاً.',true);return}
 button.disabled=true;resetButton.disabled=true;
 try{
  var layout=currentSignatureLayout();
  var result=await request('/api/transfer-memo-signature-settings','PUT',{
   signatureData:reset?'':state.pendingSignatureData,
   fileName:reset?'':state.pendingSignatureName,
   layout:layout,
   backgroundTolerance:state.pendingSignatureTolerance
  });
  state.signatureSettings=Object.assign({signatureData:'',fileName:'',canEditOwn:true,layout:layout,backgroundTolerance:state.pendingSignatureTolerance},result.settings||{});
  state.signatureSettings.canEditOwn=result.canEditOwn===true;
  state.pendingSignatureData=null;state.pendingSignatureName='';state.pendingSignatureFile=null;
  var stage=state.signatureStage;
  $('#memo-signature-modal').hidden=true;state.signatureStage='';
  if(state.memo)renderEditor();
  notify(reset?'تمت إزالة توقيعك الرسمي من حسابك.':'تم حفظ توقيعك الرسمي وإعدادات موضعه وحجمه.');
  if(stage&&!reset)await signWithSavedSignature(stage);
 }catch(error){notify(error.message,true)}
 finally{button.disabled=!state.pendingSignatureData;resetButton.disabled=false}
}
async function loadSignatureSettings(){
 try{
  var result=await request('/api/transfer-memo-signature-settings','GET');
  state.signatureSettings=Object.assign({signatureData:'',fileName:'',canEditOwn:false,layout:{x:0,y:0,scale:1},backgroundTolerance:20},result.settings||{});
  state.signatureSettings.layout=Object.assign({x:0,y:0,scale:1},state.signatureSettings.layout||{});
  state.signatureSettings.canEditOwn=result.canEditOwn===true;
 }catch(error){state.signatureSettings={signatureData:'',fileName:'',canEditOwn:false,layout:{x:0,y:0,scale:1},backgroundTolerance:20};}
}
async function boot(){
 if(!base){root.innerHTML='<div class="auth-card">عنوان خادم مركز الأدوات غير مضبوط.</div>';return}
 try{
  // The memo API is the source of truth for access: it also admits users explicitly assigned
  // to revise approved memos, even when they do not have create or signing-stage permissions.
  var data=await request('/api/transfer-memos','GET');
  state.permissions=data.permissions||{signStages:{},isAdmin:false};state.actor=state.permissions.actor;state.memos=data.memos||[];
  await loadLetterheadSettings();
  await loadSignatureSettings();
  await loadTransferMemoAdminSettings();
  appShell();
  var memoId=new URLSearchParams(window.location.search).get('memo');
  if(memoId)await openMemo(memoId);else renderList();
 }catch(error){root.innerHTML='<div class="auth-card"><h2>تعذّر فتح مذكرات التحويل</h2><p>'+esc(error.message)+'</p><a class="memo-btn" href="./">العودة للأدوات</a></div>'}
}
TG.gate(root,boot);
})();