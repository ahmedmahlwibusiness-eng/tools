(function(){
'use strict';
var TG=window.TG, D=document, $=function(s,c){return(c||D).querySelector(s)}, $$=function(s,c){return Array.prototype.slice.call((c||D).querySelectorAll(s))};
var panel=$('#custody-panel'),notice=$('#custody-notice'),app=$('#custody-app');
if(!TG||!panel||!notice||!app)return;
var base=String((TG.C||{})['رابط خادم الذكاء الاصطناعي']||'').replace(/\/+$/,'');
var state={tab:'dashboard',documentFilter:'',data:null,audit:[],directory:[],permissions:[],catalog:[],selectedUser:'',includeDeleted:false,printHeader:null,reportOrientation:'auto'};
var PERM_LABELS={
 'employees.view':'عرض الموظفين','employees.add':'إضافة الموظفين','employees.edit':'تعديل الموظفين','employees.delete':'حذف الموظفين','employees.import':'استيراد الموظفين من Excel',
 'items.view':'عرض الأصناف','items.add':'إضافة الأصناف','items.edit':'تعديل الأصناف','items.delete':'حذف الأصناف','items.import':'استيراد الأصناف من Excel',
 'documents.view':'عرض حركات العهد','documents.add':'إضافة سندات العهد','documents.edit':'تعديل المسودات',
 'documents.delete':'حذف مستندات (غير معتمد)','documents.approve':'اعتماد السندات','documents.cancel':'إلغاء الاعتماد أو السندات',
 'reports.view':'عرض التقارير','audit.view':'عرض سجل التدقيق','permissions.manage':'إدارة الصلاحيات'
};
function setNotice(message,kind){
 if(kind==='error'&&typeof TG.showError==='function'){
  notice.hidden=true;
  TG.showError(message,{source:'إدارة العهد'});
  return;
 }
 notice.hidden=false;
 notice.textContent=String(message||'');
 notice.className='custody-notice'+(kind?' '+kind:'');
 notice.setAttribute('role',kind==='error'?'alert':'status');
 notice.setAttribute('aria-live',kind==='error'?'assertive':'polite');
}
function normalizeCustodySearch(value){
 return String(value||'').trim().toLocaleLowerCase()
  .replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
  .replace(/[٠-٩]/g,function(d){return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))})
  .replace(/[۰-۹]/g,function(d){return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))}).replace(/\s+/g,' ');
}
function openConfirmDialog(opts){
 opts=opts||{};
 return new Promise(function(resolve){
  var settled=false;
  var finish=function(val){if(settled)return;settled=true;dialog.close();dialog.remove();resolve(val)};
  var dialog=el('dialog',{className:'custody-dialog custody-confirm-dialog'});
  var box=el('form',{className:'custody-card custody-modal-card'});
  box.noValidate=true;
  box.appendChild(el('h2',{text:opts.title||'تأكيد العملية'}));
  if(opts.message){
   var body=el('p',{className:'custody-modal-message',text:String(opts.message)});
   box.appendChild(body);
  }
  var actions=el('div',{className:'custody-actions custody-modal-actions'});
  var cancelBtn=button(opts.cancelText||'إلغاء',function(){finish(false)},'secondary');
  var okBtn=el('button',{type:'submit',className:opts.danger?'danger':'primary',text:opts.confirmText||'تأكيد'});
  actions.appendChild(okBtn);
  actions.appendChild(cancelBtn);
  box.appendChild(actions);
  box.addEventListener('submit',function(e){e.preventDefault();finish(true)});
  dialog.addEventListener('cancel',function(e){e.preventDefault();finish(false)});
  dialog.addEventListener('close',function(){if(!settled){settled=true;dialog.remove();resolve(false)}});
  dialog.appendChild(box);D.body.appendChild(dialog);dialog.showModal();
  okBtn.focus();
 });
}
function openPromptDialog(opts){
 opts=opts||{};
 var minLen=Number(opts.minLength||0);
 return new Promise(function(resolve){
  var settled=false;
  var finish=function(val){if(settled)return;settled=true;dialog.close();dialog.remove();resolve(val)};
  var dialog=el('dialog',{className:'custody-dialog custody-prompt-dialog'});
  var box=el('form',{className:'custody-card custody-modal-card'});
  box.noValidate=true;
  box.appendChild(el('h2',{text:opts.title||'إدخال السبب'}));
  if(opts.message){
   box.appendChild(el('p',{className:'custody-modal-message',text:String(opts.message)}));
  }
  var errBox=el('div',{className:'custody-notice custody-inline-notice error',role:'alert'});
  errBox.hidden=true;
  box.appendChild(errBox);
  var field=el('label',{className:'custody-field'});
  field.appendChild(el('span',{text:opts.label||'السبب *'}));
  var input=el('textarea',{rows:'3',maxlength:String(opts.maxLength||500),placeholder:opts.placeholder||'اكتب السبب بوضوح…'});
  input.value=String(opts.value||'');
  field.appendChild(input);
  box.appendChild(field);
  var actions=el('div',{className:'custody-actions custody-modal-actions'});
  var cancelBtn=button(opts.cancelText||'إلغاء',function(){finish(null)},'secondary');
  var okBtn=el('button',{type:'submit',className:opts.danger?'danger':'primary',text:opts.confirmText||'متابعة'});
  actions.appendChild(okBtn);
  actions.appendChild(cancelBtn);
  box.appendChild(actions);
  box.addEventListener('submit',function(e){
   e.preventDefault();
   var v=String(input.value||'').trim();
   if((opts.required!==false)&&v.length<(minLen||1)){
    errBox.hidden=false;
    errBox.textContent=minLen>1?'السبب إلزامي ('+minLen+' أحرف على الأقل).':'هذا الحقل إلزامي.';
    input.focus();
    return;
   }
   finish(v);
  });
  dialog.addEventListener('cancel',function(e){e.preventDefault();finish(null)});
  dialog.addEventListener('close',function(){if(!settled){settled=true;dialog.remove();resolve(null)}});
  dialog.appendChild(box);D.body.appendChild(dialog);dialog.showModal();
  input.focus();
 });
}
async function openEmployeeClearance(employee){
 if(!employee||!employee.id)return;
 var dialog=el('dialog',{className:'custody-dialog custody-clearance-dialog'});
 var shell=el('div',{className:'custody-card custody-clearance-card'});
 var statusBox=el('div',{className:'custody-notice',role:'status',text:'جارٍ فحص أرصدة العهد وإعداد شهادة إخلاء الطرف…'});
 shell.appendChild(statusBox);
 var closeTop=button('إغلاق',function(){dialog.close();dialog.remove()});
 shell.appendChild(closeTop);
 dialog.appendChild(shell);D.body.appendChild(dialog);
 dialog.addEventListener('close',function(){dialog.remove()});
 dialog.showModal();
 try{
  if(!state.printHeader){
   try{var hr=await api({command:'print_header_get'});state.printHeader=hr.printHeader||{}}catch(_){state.printHeader={}}
  }
  var summaryResult=await api({command:'employee_balance_summary'});
  var summaryRow=(summaryResult.employees||[]).find(function(r){return r.employee&&r.employee.id===employee.id})||null;
  var stmtResult=await api({command:'employee_statements',employeeIds:[employee.id]});
  var statement=(stmtResult.statements||[])[0]||null;
  var remainingItems=[];
  var currencyBalances=[];
  if(summaryRow&&summaryRow.currencies){
   ['YER','SAR','UNSPECIFIED'].forEach(function(cur){
    var b=summaryRow.currencies[cur]||{};
    var qty=Number(b.quantity||0),val=Number(b.totalValue||0),distinct=Number(b.distinctItems||0);
    if(Math.abs(qty)>0.000001||Math.abs(val)>0.000001||distinct>0){
     currencyBalances.push({currency:cur,quantity:qty,totalValue:val,unpricedQuantity:Number(b.unpricedQuantity||0)});
    }
   });
  }
  if(statement&&Array.isArray(statement.pages)){
   statement.pages.forEach(function(page){
    (page.items||[]).forEach(function(item){
     if(Math.abs(Number(item.quantity||0))>0.000001){
      remainingItems.push({
       itemCode:item.itemCode||'—',
       itemName:item.itemName||'—',
       unit:item.unit||'—',
       quantity:Number(item.quantity||0),
       value:Number(item.value||0),
       currency:page.currency||'UNSPECIFIED',
       notes:item.notes||''
      });
     }
    });
   });
  }
  var isCleared=remainingItems.length===0&&currencyBalances.length===0;

  shell.textContent='';
  var sheet=el('section',{className:'custody-clearance-sheet'+(isCleared?' is-cleared':' has-balance')});
  var letterhead=makeCustodyPrintHeader();
  if(letterhead)sheet.appendChild(letterhead);

  var titleWrap=el('div',{className:'custody-clearance-heading'});
  titleWrap.appendChild(el('h2',{text:'شهادة إخلاء طرف عهد موظف'}));
  titleWrap.appendChild(el('p',{className:'custody-muted',text:'تاريخ الإصدار: '+formatStatementDateTime(summaryResult.generatedAt||new Date().toISOString())}));
  sheet.appendChild(titleWrap);

  var empGrid=el('div',{className:'custody-clearance-identity'});
  [
   ['اسم الموظف',employee.employeeName||'—'],
   ['الرقم الوظيفي',employee.employeeNo||'—'],
   ['القسم / الإدارة',employee.department||'—'],
   ['المسمى الوظيفي',employee.jobTitle||'—'],
   ['الفرع',employee.branch||'—'],
   ['الحالة الوظيفية',employee.employmentStatus||'—']
  ].forEach(function(pair){
   var cell=el('div',{className:'custody-clearance-id-cell'});
   cell.appendChild(el('span',{text:pair[0]}));
   cell.appendChild(el('strong',{text:pair[1]}));
   empGrid.appendChild(cell);
  });
  sheet.appendChild(empGrid);

  var banner=el('div',{className:'custody-clearance-verdict '+(isCleared?'is-cleared':'has-balance')});
  banner.appendChild(el('strong',{text:isCleared?'خالي الطرف — لا توجد عهد قائمة':'توجد عهد قائمة لم تُسلَّم بعد'}));
  banner.appendChild(el('span',{text:isCleared
   ?'تشير سجلات العهد المعتمدة إلى عدم وجود أي أصناف أو أرصدة متبقية في ذمة الموظف حتى تاريخ إصدار هذه الشهادة.'
   :'لا يُعد الموظف خالي الطرف حتى يتم توريد أو نقل الأصناف التالية واعتماد سنداتها رسمياً.'}));
  sheet.appendChild(banner);

  if(!isCleared){
   if(remainingItems.length){
    var itemRows=remainingItems.map(function(x){
     return [x.itemCode,x.itemName,x.unit,reportNumber(x.quantity),reportMoney(x.value,x.currency),x.notes||'—'];
    });
    sheet.appendChild(el('h3',{className:'custody-clearance-subtitle',text:'الأصناف غير المسلّمة في عهدة الموظف ('+remainingItems.length+')'}));
    sheet.appendChild(table(['كود الصنف','اسم الصنف','الوحدة','الرصيد المتبقي','القيمة التقديرية','الحالة / ملاحظات'],itemRows));
   }else{
    var sumRows=currencyBalances.map(function(c){
     return [c.currency==='YER'?'ريال يمني YER':c.currency==='SAR'?'ريال سعودي SAR':'غير محددة',reportNumber(c.quantity),reportMoney(c.totalValue,c.currency),reportNumber(c.unpricedQuantity)];
    });
    sheet.appendChild(el('h3',{className:'custody-clearance-subtitle',text:'ملخص الأرصدة القائمة حسب العملة'}));
    sheet.appendChild(table(['العملة','إجمالي الكمية','إجمالي القيمة','كمية غير مسعّرة'],sumRows));
   }
  }

  var sigs=el('div',{className:'custody-clearance-signatures'});
  ['الموظف المستلم / المسلّم','أمين العهدة','الشؤون الإدارية','المراجعة والاعتماد'].forEach(function(role){
   var s=el('div',{className:'custody-clearance-sig'});
   s.appendChild(el('strong',{text:role}));
   s.appendChild(el('span',{text:'الاسم: __________________'}));
   s.appendChild(el('span',{text:'التوقيع: _________________'}));
   s.appendChild(el('span',{text:'التاريخ: ____ / ____ / 20'}));
   sigs.appendChild(s);
  });
  sheet.appendChild(sigs);

  shell.appendChild(sheet);
  var actions=el('div',{className:'custody-actions custody-noprint custody-clearance-actions'});
  actions.appendChild(button('طباعة شهادة إخلاء الطرف',function(){
   printCustodyElement(sheet,'statement','تم تجهيز شهادة إخلاء الطرف للطباعة.',{orientation:'portrait'});
  },'primary'));
  actions.appendChild(button('إغلاق',function(){dialog.close();dialog.remove()}));
  shell.appendChild(actions);
 }catch(error){
  shell.textContent='';
  shell.appendChild(el('div',{className:'custody-notice error',role:'alert',text:'تعذّر إعداد شهادة إخلاء الطرف: '+(error.message||'يرجى المحاولة لاحقاً.')}));
  shell.appendChild(button('إغلاق',function(){dialog.close();dialog.remove()}));
 }
}
function setInlineNotice(target,message,kind){
 if(!target){setNotice(message,kind);return}
 target.hidden=false;target.textContent=String(message||'');
 target.className='custody-notice custody-inline-notice'+(kind?' '+kind:'');
 target.setAttribute('role',kind==='error'?'alert':'status');
 target.setAttribute('aria-live',kind==='error'?'assertive':'polite');
}
function el(tag,attrs,children){var n=D.createElement(tag);Object.keys(attrs||{}).forEach(function(k){if(k==='text')n.textContent=attrs[k];else if(k==='className')n.className=attrs[k];else n.setAttribute(k,attrs[k])});(children||[]).forEach(function(x){n.appendChild(typeof x==='string'?D.createTextNode(x):x)});return n}
function safe(value){return value==null?'':String(value)}
function fmt(value){if(!value)return'—';try{return new Date(value).toLocaleString('ar-YE')}catch(e){return safe(value)}}
function formatStatementDateTime(value){
 if(!value)return '—';
 var date=new Date(value);if(!Number.isFinite(date.getTime()))return safe(value);
 var pad=function(n){return String(n).padStart(2,'0')};
 var hours=date.getHours(),period=hours>=12?'م':'ص',hour=hours%12||12;
 return pad(date.getDate())+'/'+pad(date.getMonth()+1)+'/'+date.getFullYear()+
  ' - '+pad(hour)+':'+pad(date.getMinutes())+' '+period;
}
function perms(){return state.data&&Array.isArray(state.data.permissions)?state.data.permissions:[]}
function can(key){return !!(state.data&&state.data.actor&&state.data.actor.isAdmin)||perms().includes(key)}
function isAdmin(){return !!(state.data&&state.data.actor&&state.data.actor.isAdmin)}
async function api(payload){
 var token=await TG.getIdToken();if(!token)throw new Error('انتهت جلسة الدخول. سجّل الدخول إلى مركز الأدوات مجدداً.');
 if(!base)throw new Error('رابط خادم مركز الأدوات غير مضبوط.');
 var r=await fetch(base+'/api/custody',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(payload||{}),cache:'no-store'});
 var j=await r.json().catch(function(){return{}});
 if(!r.ok)throw new Error((j.error&&j.error.message)||j.error||'تعذّر تنفيذ الطلب ('+r.status+').');
 return j;
}
function button(label,fn,cls){var b=el('button',{type:'button',className:cls||''},[label]);b.addEventListener('click',fn);return b}
function card(title,description){var n=el('section',{className:'custody-card'});var h=el('div',{className:'custody-card-head'});h.appendChild(el('div',{},[el('h2',{text:title}),description?el('p',{className:'custody-muted',text:description}):null].filter(Boolean)));n.appendChild(h);return n}
function metric(label,value){var n=el('div',{className:'custody-metric'});n.appendChild(el('span',{text:label}));n.appendChild(el('strong',{text:safe(value)}));return n}
function table(headers,rows){
 var wrap=el('div',{className:'custody-table-wrap'}),t=el('table',{className:'custody-table'}),thead=el('thead'),tr=el('tr');
 headers.forEach(function(h){tr.appendChild(el('th',{text:h}))});thead.appendChild(tr);t.appendChild(thead);
 var body=el('tbody');
 if(!rows.length){var empty=el('tr');empty.appendChild(el('td',{colspan:String(headers.length),text:'لا توجد سجلات حالياً.'}));body.appendChild(empty)}
 rows.forEach(function(row){var r=el('tr');row.forEach(function(cell){var td=el('td');if(cell instanceof Node)td.appendChild(cell);else td.textContent=safe(cell);r.appendChild(td)});body.appendChild(r)});
 t.appendChild(body);wrap.appendChild(t);return wrap;
}
function meta(record){
 var n=el('div',{className:'custody-meta'});
 n.appendChild(el('div',{text:'مدخل السجل: '+safe(record.createdByName||record.createdBy)}));
 n.appendChild(el('div',{text:'تاريخ الإدخال: '+fmt(record.createdAt)}));
 n.appendChild(el('div',{text:'معدل السجل: '+safe(record.updatedByName||record.updatedBy)}));
 n.appendChild(el('div',{text:'تاريخ التعديل: '+fmt(record.updatedAt)}));
 if(record.isDeleted){n.appendChild(el('div',{text:'حذف السجل بواسطة: '+safe(record.deletedByName||record.deletedBy)}));n.appendChild(el('div',{text:'تاريخ الحذف: '+fmt(record.deletedAt)}));n.appendChild(el('div',{text:'سبب الحذف: '+safe(record.deleteReason)}))}
 if(record.status==='returned'&&record.returnReason)n.appendChild(el('div',{className:'custody-return-reason',text:'سبب الإرجاع: '+safe(record.returnReason)}));
 if(record.approvalRevokedAt){
  n.appendChild(el('div',{text:'أُلغي الاعتماد بواسطة: '+safe(record.approvalRevokedByName||'—')}));
  n.appendChild(el('div',{text:'تاريخ إلغاء الاعتماد: '+fmt(record.approvalRevokedAt)}));
  n.appendChild(el('div',{className:'custody-return-reason',text:'سبب إلغاء الاعتماد: '+safe(record.approvalRevocationReason||record.returnReason||'—')}));
 }
 if(record.status==='submitted')n.appendChild(el('div',{text:'الحالة: بانتظار مراجعة مدير النظام'}));
 return n;
}
function statusPill(record){var label=record.isDeleted?'محذوف':record.status==='approved'?'معتمد':record.status==='cancelled'?'ملغى':record.status==='returned'?'معاد للتعديل':record.status==='submitted'?'بانتظار الاعتماد':record.status==='draft'?'مسودة':'نشط';var cls=record.isDeleted||record.status==='cancelled'?'cancelled':record.status==='returned'?'returned':record.status==='submitted'?'submitted':record.status==='draft'?'draft':'';return el('span',{className:'custody-pill '+cls},[label])}
async function refreshAfterMutation(successMessage){
 try{await refresh();setNotice(successMessage,'success')}
 catch(error){setNotice(successMessage+' تم تنفيذ العملية بنجاح، لكن تعذر تحديث القائمة. يرجى الضغط على «تحديث البيانات». '+(error.message||''),'warning')}
}
function showForm(title,fields,initial,onSave){
 var dialog=el('dialog',{className:'custody-dialog'}),form=el('form',{className:'custody-card'});form.noValidate=true;form.appendChild(el('h2',{text:title}));
 var formNotice=el('div',{className:'custody-notice custody-inline-notice',role:'alert'});formNotice.hidden=true;form.appendChild(formNotice);
 var controls={};var grid=el('div',{className:'custody-form'});
 fields.forEach(function(f){var wrap=el('label',{className:'custody-field'});wrap.appendChild(el('span',{text:f.label}));var input;
 if(f.options){input=el('select',{name:f.key});f.options.forEach(function(o){input.appendChild(el('option',{value:o.value,text:o.label}))})}
 else{input=el(f.multiline?'textarea':'input',{name:f.key,type:f.type||'text'});if(f.max)input.maxLength=f.max}
 input.value=safe(initial&&initial[f.key]!==undefined?initial[f.key]:f.value||'');if(f.required)input.required=true;wrap.appendChild(input);grid.appendChild(wrap);controls[f.key]=input});
 form.appendChild(grid);var actions=el('div',{className:'custody-actions'});var save=el('button',{type:'submit',className:'primary'},['حفظ']);var cancel=el('button',{type:'button'},['إلغاء']);cancel.addEventListener('click',function(){dialog.close();dialog.remove()});actions.appendChild(save);actions.appendChild(cancel);form.appendChild(actions);dialog.appendChild(form);D.body.appendChild(dialog);
 form.addEventListener('invalid',function(){setInlineNotice(formNotice,'يرجى استكمال الحقول الإلزامية الموضحة بعلامة (*).','error')},true);
 form.addEventListener('submit',async function(e){
  e.preventDefault();if(save.dataset.saving==='1')return;
  var missing=fields.find(function(f){return f.required&&!String(controls[f.key].value||'').trim()});
  if(missing){setInlineNotice(formNotice,'يرجى إدخال «'+missing.label+'» قبل الحفظ.','error');controls[missing.key].focus();return}
  var data={};Object.keys(controls).forEach(function(k){data[k]=controls[k].type==='checkbox'?controls[k].checked:controls[k].value});
  save.disabled=true;save.dataset.saving='1';save.textContent='جارٍ الحفظ...';
  try{await onSave(data);dialog.close();dialog.remove()}
  catch(err){
   var message=err.message||'تعذّر حفظ البيانات. يرجى مراجعة الحقول المطلوبة والمحاولة مجدداً.';
   setInlineNotice(formNotice,'تعذّر الحفظ: '+message,'error');setNotice('تعذّر الحفظ: '+message,'error');
   save.disabled=false;delete save.dataset.saving;save.textContent='حفظ';
  }
 });
 dialog.addEventListener('close',function(){dialog.remove()});dialog.showModal();
}
function custodyNavTitle(){
 if(state.tab==='documents'){
  return state.includeDeleted?'السجلات المحذوفة':({
   submitted:'بانتظار الاعتماد',returned:'معادة للتعديل',draft:'المسودات',approved:'السندات المعتمدة'
  }[state.documentFilter]||'جميع السندات');
 }
 return ({dashboard:'لوحة المعلومات',employees:'دليل الموظفين',items:'دليل الأصناف',reports:'التقارير وكشوف الحساب',audit:'سجل التدقيق',permissions:'الصلاحيات والإدارة',printSettings:'بيانات ترويسة الطباعة'})[state.tab]||'إدارة عهد الموظفين';
}
function syncCustodyNavigation(){
 $$('#custody-tabs button').forEach(function(b){
  var active=b.dataset.tab===state.tab&&(state.tab!=='documents'||(b.dataset.filter||'')===(state.documentFilter||''));
  b.classList.toggle('is-active',active);
  if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
 });
 var title=$('#custody-page-title');if(title)title.textContent=custodyNavTitle();
}
async function openCustodyTab(tab,filter){
 state.tab=tab;state.documentFilter=filter||'';state.includeDeleted=false;
 syncCustodyNavigation();
 var shell=$('#custody-shell');if(shell)shell.classList.remove('is-open');
 try{await renderTab()}catch(error){setNotice(error.message||'تعذّر فتح القسم المطلوب.','error')}
}
function dashboardMetric(label,value,glyph,kind){
 var node=el('div',{className:'custody-dashboard-metric '+(kind||'')});
 node.appendChild(el('span',{className:'custody-dashboard-metric-icon',text:glyph}));
 node.appendChild(el('div',{className:'custody-dashboard-metric-copy'},[
  el('span',{text:label}),el('strong',{text:safe(value)})
 ]));
 return node;
}
function dashboardShortcut(label,hint,glyph,fn){
 var node=el('button',{type:'button',className:'custody-shortcut'});
 node.appendChild(el('span',{className:'custody-shortcut-icon',text:glyph}));
 node.appendChild(el('span',{className:'custody-shortcut-copy'},[
  el('strong',{text:label}),el('small',{text:hint})
 ]));
 node.appendChild(el('span',{className:'custody-shortcut-arrow',text:'←','aria-hidden':'true'}));
 node.addEventListener('click',fn);return node;
}
async function renderDashboard(){
 var s=state.data.summary||{};
 var root=el('div',{className:'custody-dashboard'});
 var welcome=el('section',{className:'custody-dashboard-welcome'});
 welcome.appendChild(el('div',{className:'custody-dashboard-welcome-copy'},[
  el('span',{className:'custody-kicker',text:'OPERATIONS / ASSET MANAGEMENT'}),
  el('h2',{text:'مرحباً بك في إدارة عهد الموظفين'}),
  el('p',{text:'تابع أرصدة العهد، وأنشئ السندات، وراجع عمليات التسليم والتوريد والنقل من مكان واحد.'})
 ]));
 var welcomeActions=el('div',{className:'custody-dashboard-welcome-actions'});
 if(can('documents.add'))welcomeActions.appendChild(button('＋ إنشاء سند جديد',function(){createDocument()},'primary'));
 welcomeActions.appendChild(button('عرض جميع السندات',function(){openCustodyTab('documents','')}));
 welcome.appendChild(welcomeActions);root.appendChild(welcome);

 var metrics=el('div',{className:'custody-dashboard-metrics'});
 [
  ['الموظفون',s.employees||0,'♙','people'],
  ['الأصناف',s.items||0,'▤','items'],
  ['إجمالي السندات',s.documents||0,'⇄','documents'],
  ['بانتظار الاعتماد',s.submittedDocuments||0,'◷','pending'],
  ['معادة للتعديل',s.returnedDocuments||0,'↶','returned'],
  ['السندات المعتمدة',s.approvedDocuments||0,'✓','approved'],
  ['المستندات الملغاة',s.cancelledDocuments||0,'×','cancelled'],
  ['المسودات',s.draftDocuments||0,'✎','draft']
 ].forEach(function(item){metrics.appendChild(dashboardMetric(item[0],item[1],item[2],item[3]))});
 root.appendChild(metrics);

 var shortcuts=el('section',{className:'custody-dashboard-section'});
 shortcuts.appendChild(el('div',{className:'custody-dashboard-section-head'},[
  el('div',{},[el('h2',{text:'الوصول السريع'}),el('p',{text:'انتقل مباشرة إلى المهام والبيانات الأكثر استخداماً.'})])
 ]));
 var shortcutGrid=el('div',{className:'custody-shortcut-grid'});
 shortcutGrid.appendChild(dashboardShortcut('الموظفون','إدارة ملفات الموظفين','♙',function(){openCustodyTab('employees')}));
 shortcutGrid.appendChild(dashboardShortcut('الأصناف','دليل الأصناف ووحداتها','▤',function(){openCustodyTab('items')}));
 shortcutGrid.appendChild(dashboardShortcut('حركات العهد','عرض السندات والحركات','⇄',function(){openCustodyTab('documents','')}));
 shortcutGrid.appendChild(dashboardShortcut('التقارير','كشوف الحساب والتقارير','▥',function(){openCustodyTab('reports')}));
 shortcuts.appendChild(shortcutGrid);root.appendChild(shortcuts);

 var bottom=el('div',{className:'custody-dashboard-bottom'});
 var activity=card('أحدث حركات العهد','آخر السندات المسجلة والمتاحة وفق صلاحيات حسابك.');
 var review=card('متابعة الاعتمادات','السندات التي تحتاج إلى مراجعة واعتماد.');
 if(can('documents.view')){
  try{
   var listing=await api({command:'list',entity:'documents'});
   var recent=(listing.records||[]).filter(function(r){return !r.isDeleted;}).slice().sort(function(a,b){
    return String(b.createdAt||b.date||'').localeCompare(String(a.createdAt||a.date||''));
   });
   var recentRows=recent.slice(0,6).map(function(r){
    var kind={issue:'صرف',return:'توريد',transfer:'نقل',disposal:'إتلاف'}[r.docType]||'عهدة';
    return [r.systemSerial||'—',r.referenceNo||'—',kind,formatCustodyDocumentDate(r.date),statusPill(r)];
   });
   activity.appendChild(table(['التسلسل','رقم المرجع','الحركة','التاريخ','الحالة'],recentRows));
   var pending=recent.filter(function(r){return r.status==='submitted';});
   if(can('documents.approve')){
    var reviewRows=pending.slice(0,5).map(function(r){return [r.systemSerial||r.documentNo||'—',r.referenceNo||'—',formatCustodyDocumentDate(r.date),statusPill(r)]});
    review.appendChild(table(['رقم السند','المرجع','التاريخ','الحالة'],reviewRows));
    review.appendChild(button('فتح قائمة الاعتماد',function(){openCustodyTab('documents','submitted')}));
   }else{
    review.appendChild(el('div',{className:'custody-review-summary'},[
     el('strong',{text:String(s.submittedDocuments||0)}),
     el('span',{text:'سند بانتظار الاعتماد على مستوى الوحدة'})
    ]));
    review.appendChild(el('p',{className:'custody-muted',text:'تظهر تفاصيل الاعتماد للمستخدمين المخولين فقط.'}));
   }
  }catch(error){
   activity.appendChild(el('div',{className:'custody-empty',text:'تعذّر تحميل أحدث الحركات. استخدم زر تحديث البيانات للمحاولة مجدداً.'}));
   review.appendChild(el('div',{className:'custody-empty',text:'تعذّر تحميل قائمة الاعتمادات حالياً.'}));
  }
 }else{
  activity.appendChild(el('div',{className:'custody-empty',text:'لا تتوفر لك صلاحية عرض حركات العهد.'}));
  review.appendChild(el('div',{className:'custody-empty',text:'تظهر هذه القائمة للمستخدمين المخولين فقط.'}));
 }
 bottom.appendChild(activity);bottom.appendChild(review);root.appendChild(bottom);
 panel.appendChild(root);
}
function documentOwner(record){return !!(record&&state.data&&state.data.actor&&record.createdBy===state.data.actor.key)}
function canManageDocument(record){return isAdmin()||documentOwner(record)}
function statusText(status){return {draft:'مسودة',submitted:'بانتظار الاعتماد',returned:'معاد للتعديل',approved:'معتمد',cancelled:'ملغى'}[status]||status||'—'}
function formatCustodyNumber(value){
 var number=Number(value);
 if(value===null||value===undefined||value===""||!Number.isFinite(number))return "—";
 return new Intl.NumberFormat('en-US',{useGrouping:true,minimumFractionDigits:2,maximumFractionDigits:2}).format(number);
}
function formatVoucherTimestamp(value){
 if(!value)return "—";
 var date=new Date(value);if(isNaN(date.getTime()))return safe(value);
 return date.toLocaleString('en-GB',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
}
function printCustodyElement(source,kind,successMessage,options){
 if(!source){setNotice('تعذّر تجهيز محتوى الطباعة. أعد فتح المستند أو الكشف ثم حاول مجدداً.','error');return}
 var orientation='landscape';
 if(kind==='statement'){
  if(options&&options.orientation==='portrait')orientation='portrait';
  else if(options&&options.orientation==='landscape')orientation='landscape';
  else if(options&&options.orientation==='auto'&&Array.isArray(options.statements)){
   orientation=custodyStatementNeedsLandscape(options.statements)?'landscape':'portrait';
  }else{
   var sourceOrientation=source.getAttribute&&source.getAttribute('data-orientation');
   orientation=sourceOrientation==='portrait'?'portrait':(sourceOrientation==='landscape'?'landscape':'landscape');
  }
 }
 var printHost=el('div',{className:'custody-print-session custody-print-session-'+kind});
 if(kind==='statement')printHost.classList.add(orientation==='portrait'?'is-portrait':'is-landscape');
 printHost.appendChild(source.cloneNode(true));
 if(kind==='statement'){
  printHost.querySelectorAll('.custody-analysis-details,.custody-analysis-table-wrap,.custody-table-wrap').forEach(function(node){
   ['overflow','overflow-x','overflow-y'].forEach(function(property){node.style.setProperty(property,'visible','important')});
   node.style.setProperty('width','100%','important');
   node.style.setProperty('min-width','0','important');
   node.style.setProperty('max-width','100%','important');
   node.style.setProperty('max-height','none','important');
  });
  printHost.querySelectorAll('.custody-analysis-details .custody-table').forEach(function(tableNode){
   tableNode.style.setProperty('width','100%','important');
   tableNode.style.setProperty('min-width','0','important');
   tableNode.style.setProperty('max-width','100%','important');
   tableNode.style.setProperty('table-layout','fixed','important');
  });
 }
 D.body.appendChild(printHost);
 var cleaned=false,cleanupTimer=0;
 function cleanup(){
  if(cleaned)return;
  cleaned=true;
  if(cleanupTimer)window.clearTimeout(cleanupTimer);
  window.removeEventListener('afterprint',cleanup);
  printHost.remove();
 }
 window.addEventListener('afterprint',cleanup,{once:true});
 cleanupTimer=window.setTimeout(cleanup,300000);
 try{
  // Force style/layout calculation before opening the browser print dialog.
  void printHost.offsetHeight;
  window.print();
  setNotice(successMessage||'تم تجهيز المستند للطباعة. اختر الطابعة أو «حفظ بصيغة PDF».','success');
 }catch(error){
  cleanup();
  setNotice('تعذّرت الطباعة: '+(error.message||'يرجى إعادة المحاولة بعد تحديث الصفحة.'),'error');
 }
}
function showDocumentDetails(record,printOnly){
 var dialog=el('dialog',{className:'custody-dialog'}),content=el('section',{className:'custody-card'});
 var typeName={issue:'صرف عهدة',return:'توريد عهدة',transfer:'نقل عهدة',disposal:'إتلاف عهدة'}[record.docType]||'عهدة';
 content.appendChild(el('h2',{text:'تفاصيل سند '+typeName}));
 var info=el('div',{className:'custody-statement-identity'});
 [
  ['التسلسل الآلي للنظام',record.systemSerial||'—'],['رقم السند',record.documentNo||record.id],['رقم المرجع',record.referenceNo||'—'],
  ['تاريخ السند',formatCustodyDocumentDate(record.date)],['الحالة',statusText(record.status)],
  ['مدخل السجل',record.createdByName||'—'],['تاريخ الإدخال',formatVoucherTimestamp(record.createdAt)]
 ].forEach(function(pair){
  var cell=el('div',{className:'custody-statement-identity-item'});
  cell.appendChild(el('span',{text:pair[0]}));cell.appendChild(el('strong',{text:safe(pair[1])}));info.appendChild(cell);
 });
 content.appendChild(info);
 var findEmployee=function(id){
  var e=(state.data.employees||[]).find(function(x){return x.id===id});
  return e?e.employeeName+' — '+e.employeeNo:(id||'—');
 };
 if(record.docType==='transfer'){
  content.appendChild(el('p',{text:'من الموظف: '+findEmployee(record.fromEmployeeId)}));
  content.appendChild(el('p',{text:'إلى الموظف: '+findEmployee(record.toEmployeeId)}));
 }else content.appendChild(el('p',{text:'الموظف: '+findEmployee(record.employeeId)}));
 var totals={YER:0,SAR:0},rows=(record.items||[]).map(function(line){
  var amount=line.unitValue==null?null:Number(line.unitValue)*Number(line.quantity||0);
  var currency=line.currency||'—';
  if(amount!==null&&Number.isFinite(amount)&&Object.prototype.hasOwnProperty.call(totals,currency))totals[currency]+=amount;
  return [
   line.itemCode||line.itemId,line.itemName||'—',formatCustodyNumber(line.quantity),line.unit||'—',
   formatCustodyNumber(line.unitValue),currency,
   amount===null||!Number.isFinite(amount)?'غير مسعر':formatCustodyNumber(amount)+' '+currency,line.serialNo||'—'
  ];
 });
 var itemCard=card('أصناف السند','القيم المسجلة وقت إنشاء السند.');
 itemCard.appendChild(table(['الكود','الصنف','الكمية','الوحدة','قيمة الوحدة','العملة','قيمة السطر','التسلسل'],rows));
 content.appendChild(itemCard);
 var totalGrid=el('div',{className:'custody-metrics'});
 totalGrid.appendChild(metric('إجمالي السند بالريال اليمني',formatCustodyNumber(totals.YER)));
 totalGrid.appendChild(metric('إجمالي السند بالريال السعودي',formatCustodyNumber(totals.SAR)));
 content.appendChild(totalGrid);
 if(record.notes)content.appendChild(el('div',{className:'custody-voucher-narration',text:'البيان: '+record.notes}));
 if(record.returnReason)content.appendChild(el('p',{className:'custody-notice warning',text:'سبب الإرجاع من المدير: '+record.returnReason}));

 var printArea=el('article',{className:'custody-voucher-print'});
 printArea.appendChild(el('div',{className:'custody-voucher-print-brand',text:'مركز الأدوات — إدارة عهد الموظفين'}));
 printArea.appendChild(el('div',{className:'custody-voucher-print-copyright',text:'جميع الحقوق محفوظة © مدونة تطوير الذات وتنمية المهارات'}));
 printArea.appendChild(el('h1',{text:'سند '+typeName}));
 printArea.appendChild(el('div',{className:'custody-voucher-print-meta'},[
  el('div',{},[el('span',{text:'التسلسل الآلي للنظام'}),el('strong',{text:record.systemSerial||'—'})]),
  el('div',{},[el('span',{text:'رقم السند'}),el('strong',{text:record.documentNo||record.id})]),
  el('div',{},[el('span',{text:'رقم المرجع'}),el('strong',{text:record.referenceNo||'—'})]),
  el('div',{},[el('span',{text:'تاريخ السند'}),el('strong',{text:formatCustodyDocumentDate(record.date)})]),
  el('div',{},[el('span',{text:'الحالة'}),el('strong',{text:statusText(record.status)})])
 ]));
 var printEmployee=record.docType==='transfer'
  ?'من: '+findEmployee(record.fromEmployeeId)+'  —  إلى: '+findEmployee(record.toEmployeeId)
  :'الموظف: '+findEmployee(record.employeeId);
 printArea.appendChild(el('p',{className:'custody-voucher-print-employee',text:printEmployee}));
 var printRows=(record.items||[]).map(function(line){
  var amount=line.unitValue==null?null:Number(line.unitValue)*Number(line.quantity||0);
  return [line.itemCode||line.itemId,line.itemName||'—',formatCustodyNumber(line.quantity),line.unit||'—',
   formatCustodyNumber(line.unitValue),line.currency||'—',
   amount===null||!Number.isFinite(amount)?'غير مسعر':formatCustodyNumber(amount),line.serialNo||'—'];
 });
 var printTable=table(['الكود','الصنف','الكمية','الوحدة','قيمة الوحدة','العملة','إجمالي السطر','الرقم التسلسلي'],printRows);
 printTable.classList.add('custody-voucher-print-table');printArea.appendChild(printTable);
 printArea.appendChild(el('div',{className:'custody-voucher-print-totals'},[
  el('strong',{text:'إجمالي الريال اليمني: '+formatCustodyNumber(totals.YER)+' YER'}),
  el('strong',{text:'إجمالي الريال السعودي: '+formatCustodyNumber(totals.SAR)+' SAR'})
 ]));
 printArea.appendChild(el('div',{className:'custody-voucher-print-narration'},[
  el('strong',{text:'البيان'}),
  el('p',{text:record.notes||record.narration||'—'})
 ]));
 printArea.appendChild(el('div',{className:'custody-voucher-print-audit'},[
  el('div',{text:'اسم المدخل: '+safe(record.createdByName||record.createdBy||'—')}),
  el('div',{text:'تاريخ الإدخال: '+formatVoucherTimestamp(record.createdAt)})
 ]));
 printArea.appendChild(el('div',{className:'custody-voucher-print-signatures'},[
  el('div',{text:'معدّ السند'}),el('div',{text:'مستلم العهدة'}),el('div',{text:'اعتماد مدير النظام'})
 ]));
 if(printOnly){
  printCustodyElement(printArea,'voucher','تم تجهيز السند للطباعة. اختر الطابعة أو «حفظ بصيغة PDF».');
  return;
 }
 var actions=el('div',{className:'custody-actions custody-detail-actions'});
 actions.appendChild(button('طباعة السند',function(){dialog.close();showDocumentDetails(record,true)},'primary'));
 if(can('documents.approve')&&record.status==='submitted'){
  actions.appendChild(button('اعتماد السند',async function(){
   var approveButton=actions.querySelectorAll('button')[1];approveButton.disabled=true;
   try{await api({command:'approve',id:record.id});dialog.close();dialog.remove();printArea.remove();await refreshAfterMutation('تم اعتماد السند وتحديث رصيد العهد.')}
   catch(error){setNotice(error.message,'error');approveButton.disabled=false}
  },'primary'));
  actions.appendChild(button('رفض الاعتماد وإرجاع للتعديل',async function(){
   var reason=await openPromptDialog({title:'رفض الاعتماد وإرجاع للتعديل',message:'سيتم إعادة السند إلى منشئه للتعديل مع حفظ السبب في سجل التدقيق.',label:'سبب رفض الاعتماد *',placeholder:'اكتب سبب الرفض (3 أحرف على الأقل)…',required:true,minLength:3,confirmText:'رفض وإرجاع',danger:true});
   if(reason===null)return;
   var rejectButton=actions.querySelectorAll('button')[2];rejectButton.disabled=true;
   try{await api({command:'return_for_correction',id:record.id,reason:reason});dialog.close();dialog.remove();printArea.remove();await refreshAfterMutation('تم رفض الاعتماد وإرجاع السند إلى منشئه مع السبب.')}
   catch(error){setNotice(error.message,'error');rejectButton.disabled=false}
  },'danger'));
 }
 if(record.status==='approved'&&can('documents.cancel')){
  actions.appendChild(button('إلغاء الاعتماد وإعادة للتعديل',function(){
   returnApprovedDocumentToCorrection(record,this,function(){dialog.close();dialog.remove();printArea.remove()});
  },'danger custody-revoke-approval'));
 }
 var canManage=canManageDocument(record);
 if(canManage&&can('documents.edit')&&(record.status==='draft'||record.status==='returned')){
  actions.appendChild(button(record.status==='returned'?'تعديل السند وإعادة الإرسال':'تعديل المسودة',function(){dialog.close();dialog.remove();printArea.remove();createDocument(record)},'primary'));
 }
 if(can('documents.delete')&&(isAdmin()||(documentOwner(record)&&record.status==='draft'))){
  actions.appendChild(button(isAdmin()?'حذف السند وتسلسله':'حذف المسودة',function(){dialog.close();dialog.remove();printArea.remove();deleteCustodyRecord('documents',record,this)},'danger'));
 }
 actions.appendChild(button('إغلاق',function(){dialog.close();dialog.remove();printArea.remove()}));
 content.appendChild(actions);
 dialog.appendChild(content);D.body.appendChild(dialog);D.body.appendChild(printArea);
 dialog.addEventListener('close',function(){dialog.remove();printArea.remove()});dialog.showModal();
}
async function deleteCustodyRecord(kind,record,trigger){
 var title=kind==='employees'?'الموظف':kind==='items'?'الصنف':'السند';
 var original=trigger.textContent;trigger.disabled=true;trigger.textContent='جارٍ الفحص...';
 try{
  var preview=await api({command:'delete_preview',entity:kind,id:record.id});
  if(preview.requiresAdmin)throw new Error('يرجى طلب الحذف من مدير النظام؛ هذا السجل مرتبط بـ '+preview.linkedCount+' سند عهدة.');
  var reason=await openPromptDialog({title:'حذف '+title,message:'أدخل سبب الحذف المنطقي (يُحفظ في سجل التدقيق).',label:'سبب الحذف *',placeholder:'اكتب سبب الحذف (3 أحرف على الأقل)…',required:true,minLength:3,confirmText:'متابعة',danger:true});
  if(reason===null){setNotice('تم إلغاء عملية الحذف.','warning');return}
  var detail='';
  if(isAdmin()&&preview.documentCount>0){
   if(kind==='documents'){
    detail='\\n\\nسيتم حذف تسلسل يضم '+preview.documentCount+' سنداً من الأحدث إلى الأقدم.';
   }else{
    detail='\\n\\nسيتم حذف '+preview.documentCount+' سنداً مرتبطاً من الأحدث إلى الأقدم، ثم حذف '+title+'.';
   }
   if(preview.documentNumbers&&preview.documentNumbers.length)detail+='\\nتسلسل السندات: '+preview.documentNumbers.join(' ← ');
  }
  if(!(await openConfirmDialog({title:'تأكيد الحذف',message:'هل أنت متأكد من الحذف؟ '+title+' — '+(record.employeeName||record.itemName||record.documentNo||record.id)+detail.replace(/\\n/g,'\n')+'\n\nسيتم الاحتفاظ بسجل التدقيق، ويمكن لمدير النظام استعادة مجموعة الحذف.',confirmText:'نعم، احذف',danger:true}))){
   setNotice('تم إلغاء الحذف بناءً على اختيارك.','warning');return;
  }
  trigger.textContent='جارٍ الحذف...';
  var result=await api({command:'delete',entity:kind,id:record.id,reason:reason.trim()});
  var message='تم الحذف بنجاح: '+title+'.';
  if(result.deletedDocuments)message+=' تم حذف '+result.deletedDocuments+' سند ضمن التسلسل من الأحدث إلى الأقدم.';
  await refreshAfterMutation(message);
 }catch(error){
  setNotice('تعذّر الحذف: '+(error.message||'يرجى مراجعة المتطلبات والمحاولة مجدداً.'),'error');
 }finally{
  if(trigger.isConnected){trigger.disabled=false;trigger.textContent=original}
 }
}
async function returnApprovedDocumentToCorrection(record,trigger,onSuccess){
 var reason=await openPromptDialog({title:'إلغاء الاعتماد وإعادة للتعديل',message:'سيُعكس أثر السند على رصيد العهد ويُعاد لمنشئه للتعديل.',label:'سبب إلغاء الاعتماد *',placeholder:'اكتب السبب (3 أحرف على الأقل)…',required:true,minLength:3,confirmText:'متابعة',danger:true});
 if(reason===null)return;
 var number=record.documentNo||record.id;
 if(!(await openConfirmDialog({title:'تأكيد إلغاء الاعتماد',message:'سيتم إلغاء اعتماد السند '+number+' وإعادته إلى منشئه للتعديل. سيُعكس أثره على رصيد العهد.\n\nإذا استُخدمت كمياته في حركات لاحقة، سيرفض النظام العملية لحماية الأرصدة.\n\nهل تريد المتابعة؟',confirmText:'إلغاء الاعتماد',danger:true})))return;
 var original=trigger?trigger.textContent:'';
 if(trigger){trigger.disabled=true;trigger.textContent='جارٍ إلغاء الاعتماد…'}
 try{
  await api({command:'revoke_approval_for_correction',id:record.id,reason:reason});
  if(typeof onSuccess==='function')onSuccess();
  await refreshAfterMutation('تم إلغاء اعتماد السند وإعادته للتعديل. عُكس أثره على رصيد العهد، ويمكن لمنشئه تعديله وإعادة إرساله للاعتماد.');
 }catch(error){
  setNotice(error.message||'تعذّر إلغاء الاعتماد وإعادة السند للتعديل.','error');
 }finally{
  if(trigger&&trigger.isConnected){trigger.disabled=false;trigger.textContent=original}
 }
}
function recordActions(kind,r){
 var box=el('div',{className:'custody-actions'});
 if(r.isDeleted){
  if(isAdmin())box.appendChild(button('استعادة',async function(){
   var trigger=this;if(!(await openConfirmDialog({title:'تأكيد الاستعادة',message:'استعادة هذا السجل إلى القوائم النشطة؟',confirmText:'استعادة'})))return;
   trigger.disabled=true;try{var restored=await api({command:'restore',entity:kind,id:r.id});await refresh();setNotice('تمت الاستعادة بنجاح. تمت استعادة '+(restored.restoredDocuments||0)+' سند ضمن التسلسل المرتبط.','success')}
   catch(error){setNotice(error.message,'error');trigger.disabled=false}
  },'primary'));
  return box;
 }
 if(kind==='employees'&&can('reports.view'))box.appendChild(button('إخلاء طرف',function(){openEmployeeClearance(r)},'custody-clearance-btn'));
 if((kind==='employees'||kind==='items')&&can(kind+'.edit'))box.appendChild(button('تعديل',function(){editRecord(kind,r)}));
 if((kind==='employees'||kind==='items')&&can(kind+'.delete'))box.appendChild(button('حذف',function(){deleteCustodyRecord(kind,r,this)},'danger'));
 if(kind==='documents'){
  box.appendChild(button('عرض التفاصيل',function(){showDocumentDetails(r)}));
  box.appendChild(button('طباعة',function(){showDocumentDetails(r,true)},'primary'));
  var canManage=canManageDocument(r);
  if(canManage&&can('documents.edit')&&(r.status==='draft'||r.status==='returned'))box.appendChild(button(r.status==='returned'?'تعديل وإعادة الإرسال':'تعديل المسودة',function(){createDocument(r)},'primary'));
  if(canManage&&r.status==='draft'&&can('documents.add'))box.appendChild(button('إرسال للاعتماد',async function(){
   var trigger=this;if(!(await openConfirmDialog({title:'تأكيد الإرسال للاعتماد',message:'إرسال السند إلى مدير النظام للمراجعة؟',confirmText:'إرسال للاعتماد'})))return;
   trigger.disabled=true;
   try{await api({command:'submit',id:r.id});await refreshAfterMutation('تم إرسال السند للاعتماد.')}
   catch(error){setNotice(error.message,'error');trigger.disabled=false}
  },'primary'));
  if(r.status==='submitted'&&can('documents.approve')){
   box.appendChild(button('اعتماد',async function(){
    var trigger=this;trigger.disabled=true;
    try{await api({command:'approve',id:r.id});await refreshAfterMutation('تم اعتماد السند.')}
    catch(error){setNotice(error.message,'error');trigger.disabled=false}
   },'primary'));
   box.appendChild(button('إرجاع للتعديل',async function(){
    var reason=await openPromptDialog({title:'إرجاع السند للتعديل',message:'سيُعاد السند إلى منشئه مع إرفاق السبب.',label:'سبب الإرجاع *',placeholder:'اكتب سبب الإرجاع (3 أحرف على الأقل)…',required:true,minLength:3,confirmText:'إرجاع للتعديل',danger:true});if(reason===null)return;
    var trigger=this;trigger.disabled=true;
    try{await api({command:'return_for_correction',id:r.id,reason:reason.trim()});await refreshAfterMutation('أُعيد السند إلى منشئه.')}
    catch(error){setNotice(error.message,'error');trigger.disabled=false}
   },'danger'));
  }
  if(can('documents.delete')&&(isAdmin()||(owner&&r.status==='draft')))box.appendChild(button(isAdmin()?'حذف السند وتسلسله':'حذف المسودة',function(){deleteCustodyRecord('documents',r,this)},'danger'));
  if(r.status==='approved'&&can('documents.cancel'))box.appendChild(button('إلغاء الاعتماد وإعادة للتعديل',function(){
   returnApprovedDocumentToCorrection(r,this);
  },'danger custody-revoke-approval'));
  if(r.status==='approved'&&can('documents.cancel'))box.appendChild(button('إلغاء',async function(){
   var reason=await openPromptDialog({title:'إلغاء السند المعتمد',message:'سيتم إلغاء السند وتحديث رصيد العهد وحفظ السبب في سجل التدقيق.',label:'سبب الإلغاء *',placeholder:'اكتب سبب الإلغاء (3 أحرف على الأقل)…',required:true,minLength:3,confirmText:'تأكيد الإلغاء',danger:true});if(reason===null)return;
   var trigger=this;trigger.disabled=true;
   try{await api({command:'cancel',id:r.id,reason:reason.trim()});await refreshAfterMutation('تم إلغاء السند.')}
   catch(error){setNotice(error.message,'error');trigger.disabled=false}
  },'danger'));
 }
 return box;
}

function editRecord(kind,r){
 if(kind==='employees')showForm('تعديل بيانات الموظف',[
  {key:'employeeNo',label:'رقم الموظف',required:true},{key:'employeeName',label:'اسم الموظف',required:true},
  {key:'department',label:'القسم'},{key:'jobTitle',label:'المسمى الوظيفي'},{key:'branch',label:'الفرع'},
  {key:'employmentStatus',label:'الحالة الوظيفية',options:['على رأس العمل','منقول','منتهي الخدمة','موقوف'].map(x=>({label:x,value:x}))},
  {key:'hireDate',label:'تاريخ التعيين',type:'date'},{key:'phone',label:'الهاتف'},{key:'notes',label:'ملاحظات',multiline:true}
 ],r,async function(data){await api({command:'update',entity:kind,id:r.id,data:data});await refreshAfterMutation('تم التعديل بنجاح: تم تحديث بيانات الموظف.')});
 else if(kind==='items')showForm('تعديل بيانات الصنف',[
  {key:'itemCode',label:'كود الصنف',required:true},{key:'itemName',label:'اسم الصنف',required:true},
  {key:'category',label:'التصنيف'},{key:'unit',label:'وحدة القياس',required:true},{key:'referenceValue',label:'سعر الوحدة المرجعي',type:'number'},
  {key:'currency',label:'العملة',options:[{label:'اختياري — اختر العملة عند الحاجة',value:''},{label:'ريال يمني YER',value:'YER'},{label:'ريال سعودي SAR',value:'SAR'}]},
  {key:'description',label:'الوصف',multiline:true},{key:'notes',label:'ملاحظات',multiline:true}
 ],r,async function(data){await api({command:'update',entity:kind,id:r.id,data:data});await refreshAfterMutation('تم التعديل بنجاح: تم تحديث بيانات الصنف.')});
}

var custodyXlsxPromise=null;
function loadCustodyXlsx(){
 if(window.XLSX)return Promise.resolve(window.XLSX);
 if(custodyXlsxPromise)return custodyXlsxPromise;
 custodyXlsxPromise=new Promise(function(resolve,reject){
  var sources=['https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js','https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'];
  function attempt(index){
   if(index>=sources.length){custodyXlsxPromise=null;reject(new Error('تعذّر تحميل مكتبة Excel من مصادر التنزيل. تحقق من الاتصال ثم أعد المحاولة.'));return}
   var script=D.createElement('script');script.src=sources[index];script.async=true;
   script.onload=function(){window.XLSX?resolve(window.XLSX):attempt(index+1)};
   script.onerror=function(){script.remove();attempt(index+1)};D.head.appendChild(script);
  }
  attempt(0);
 });
 return custodyXlsxPromise;
}
function downloadAggregateCustodyExcel(employees,totals,reportInfo){
 return loadCustodyXlsx().then(function(X){
  var wb=X.utils.book_new(),rows=[],merges=[];
  wb.Workbook=wb.Workbook||{};wb.Workbook.Views=[{RTL:true}];
  var branding=state.printHeader||{},actor=state.data&&state.data.actor||{};
  function addMergedLine(value){
   var rowIndex=rows.length;rows.push([value||""]);
   merges.push({s:{r:rowIndex,c:0},e:{r:rowIndex,c:4}});
  }
  if(branding.companyName)addMergedLine(branding.companyName);
  if(branding.subtitle)addMergedLine(branding.subtitle);
  var contacts=[];
  if(branding.address)contacts.push("العنوان: "+branding.address);
  if(branding.phone)contacts.push("هاتف: "+branding.phone);
  if(branding.email)contacts.push("البريد: "+branding.email);
  if(branding.registration)contacts.push("السجل: "+branding.registration);
  if(contacts.length)addMergedLine(contacts.join(" | "));
  addMergedLine("كشف إجمالي العهد لدى الموظفين");
  var reportDate=fmt(reportInfo.generatedAt||new Date().toISOString());
  rows.push(["تاريخ التقرير",reportDate,"عدد الموظفين",employees.length,""]);
  rows.push(["طُبع بواسطة",actor.name||"مستخدم مركز الأدوات","تاريخ ووقت التنزيل",fmt(reportInfo.exportedAt),""]);
  rows.push(["","","","",""]);
  var headerRow=rows.length;
  rows.push(["م","الرقم الوظيفي","اسم الموظف","إجمالي YER","إجمالي SAR"]);
  var dataStart=rows.length;
  employees.forEach(function(row,index){
   var currencies=row.currencies||{},yer=currencies.YER||{},sar=currencies.SAR||{};
   rows.push([
    index+1,
    String(row.employee.employeeNo||"—"),
    String(row.employee.employeeName||"—"),
    Number(yer.totalValue||0),
    Number(sar.totalValue||0)
   ]);
  });
  var totalRow=rows.length;
  rows.push(["","","الإجمالي العام",Number(totals.YER||0),Number(totals.SAR||0)]);
  rows.push(["","","","",""]);
  addMergedLine("جميع حقوق الحفظ والنشر محفوظة © مركز الأدوات — تطوير الذات وتنمية المهارات");
  var ws=X.utils.aoa_to_sheet(rows);
  ws["!cols"]=[{wch:7},{wch:18},{wch:38},{wch:20},{wch:20}];
  ws["!merges"]=merges;
  if(employees.length)ws["!autofilter"]={ref:"A"+(headerRow+1)+":E"+(headerRow+employees.length+1)};
  ["D","E"].forEach(function(col){
   for(var row=dataStart;row<=totalRow;row++){
    var cell=ws[col+(row+1)];
    if(cell&&typeof cell.v==="number")cell.z="#,##0.00";
   }
  });
  ["A","B","C","D","E"].forEach(function(col){
   var header=ws[col+(headerRow+1)];if(header)header.s={font:{bold:true},alignment:{horizontal:"center",vertical:"center"}};
  });
  X.utils.book_append_sheet(wb,ws,"الكشف الإجمالي");
  var info=X.utils.aoa_to_sheet([
   ["بيانات التقرير","القيمة"],
   ["اسم الشركة",branding.companyName||""],
   ["السطر التعريفي",branding.subtitle||""],
   ["العنوان",branding.address||""],
   ["الهاتف",branding.phone||""],
   ["البريد الإلكتروني",branding.email||""],
   ["رقم السجل",branding.registration||""],
   ["تاريخ التقرير",reportDate],
   ["عدد الموظفين",employees.length],
   ["طُبع بواسطة",actor.name||"مستخدم مركز الأدوات"],
   ["تاريخ ووقت التنزيل",fmt(reportInfo.exportedAt)],
   ["إجمالي YER",Number(totals.YER||0)],
   ["إجمالي SAR",Number(totals.SAR||0)]
  ]);
  info["!cols"]=[{wch:28},{wch:60}];
  X.utils.book_append_sheet(wb,info,"بيانات التقرير");
  var datePart=String(reportInfo.exportedAt||new Date().toISOString()).slice(0,10);
  X.writeFile(wb,"كشف_إجمالي_العهد_"+datePart+".xlsx",{compression:true});
 });
}
var CUSTODY_IMPORT_FIELDS={
 employees:[['employeeNo','رقم الموظف*',20],['employeeName','اسم الموظف*',30],['department','القسم',22],['jobTitle','المسمى الوظيفي',24],['branch','الفرع',18],['employmentStatus','الحالة الوظيفية',20],['hireDate','تاريخ التعيين',18],['phone','رقم الهاتف',20],['notes','ملاحظات',30]],
 items:[['itemCode','كود الصنف*',20],['itemName','اسم الصنف*',30],['category','التصنيف',20],['unit','وحدة القياس*',18],['referenceValue','سعر الوحدة المرجعي',22],['currency','العملة (YER/SAR)',18],['requiresSerial','يتطلب رقماً تسلسلياً؟',24],['description','وصف الصنف',30],['notes','ملاحظات',30]]
};
function downloadCustodyTemplate(kind){
 return loadCustodyXlsx().then(function(X){
  var fields=CUSTODY_IMPORT_FIELDS[kind],wb=X.utils.book_new(),rows=[fields.map(function(f){return f[1]})];
  wb.Workbook=wb.Workbook||{};wb.Workbook.Views=[{RTL:true}];
  for(var i=0;i<200;i++)rows.push(fields.map(function(){return ''}));
  var ws=X.utils.aoa_to_sheet(rows);ws['!cols']=fields.map(function(f){return {wch:f[2]}});ws['!autofilter']={ref:'A1:'+X.utils.encode_col(fields.length-1)+'201'};
  X.utils.book_append_sheet(wb,ws,kind==='employees'?'الموظفون':'الأصناف');
  var guide=X.utils.aoa_to_sheet([['تعليمات التعبئة'],['لا تغيّر أسماء الأعمدة في الصف الأول أو اسم ورقة البيانات.'],['الحقول الإلزامية للصنف فقط: كود الصنف واسم الصنف ووحدة القياس.'],['سعر الوحدة المرجعي والعملة حقول اختيارية؛ يمكن تركهما فارغين.'],['إذا أدخلت السعر، فيجب أن يكون صفراً أو رقماً موجباً. وإذا أدخلت العملة، فاختر YER أو SAR.'],['الأرقام والأكواد يجب أن تكون فريدة، وأدخلها كنص إذا بدأت بأصفار.'],['الخلايا الاختيارية الفارغة لا تمسح بيانات السجل الموجود عند التحديث.'],['الاستيراد يضيف الجديد ويحدّث المطابق ولا يحذف السجلات الغائبة عن الملف.'],['الحد الأقصى 1000 سجل في كل عملية.']]);
  guide['!cols']=[{wch:110}];X.utils.book_append_sheet(wb,guide,'تعليمات');
  X.writeFile(wb,kind==='employees'?'نموذج_استيراد_الموظفين.xlsx':'نموذج_استيراد_الأصناف.xlsx');
 });
}
function importCell(row,labels){var keys=Object.keys(row||{});for(var i=0;i<labels.length;i++){var k=keys.find(function(x){return String(x).trim()===labels[i]});if(k!==undefined)return row[k]}return ''}
function importDate(v){
 if(v==null||String(v).trim()==='')return '';
 if(v instanceof Date&&!isNaN(v.getTime()))return v.getFullYear()+'-'+String(v.getMonth()+1).padStart(2,'0')+'-'+String(v.getDate()).padStart(2,'0');
 if(typeof v==='number'||/^\d{4,6}(\.\d+)?$/.test(String(v).trim())){
  var code=window.XLSX&&XLSX.SSF&&XLSX.SSF.parse_date_code?XLSX.SSF.parse_date_code(Number(v)):null;
  if(code&&code.y&&code.m&&code.d)return code.y+'-'+String(code.m).padStart(2,'0')+'-'+String(code.d).padStart(2,'0');
 }
 var s=String(v).trim();if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
 var m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);if(!m)throw new Error('تاريخ التعيين غير صحيح: '+s);
 var d=Number(m[1]),mo=Number(m[2]),y=Number(m[3]),dt=new Date(Date.UTC(y,mo-1,d));
 if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)throw new Error('تاريخ التعيين غير صحيح: '+s);
 return y+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0');
}
function custodyRowsFromExcel(kind,rows){
 var out=[];(rows||[]).forEach(function(r){
  if(kind==='employees'){
   var no=String(importCell(r,['رقم الموظف*','رقم الموظف','Employee No'])||'').trim(),name=String(importCell(r,['اسم الموظف*','اسم الموظف','Employee Name'])||'').trim();if(!no&&!name)return;
   out.push({employeeNo:no,employeeName:name,department:String(importCell(r,['القسم'])||'').trim(),jobTitle:String(importCell(r,['المسمى الوظيفي'])||'').trim(),branch:String(importCell(r,['الفرع'])||'').trim(),employmentStatus:String(importCell(r,['الحالة الوظيفية'])||'').trim(),hireDate:importDate(importCell(r,['تاريخ التعيين'])),phone:String(importCell(r,['رقم الهاتف','الهاتف'])||'').trim(),notes:String(importCell(r,['ملاحظات'])||'').trim()});
  }else{
   var code=String(importCell(r,['كود الصنف*','كود الصنف','Item Code'])||'').trim(),name2=String(importCell(r,['اسم الصنف*','اسم الصنف','Item Name'])||'').trim();if(!code&&!name2)return;
   var value=importCell(r,['سعر الوحدة المرجعي*','سعر الوحدة المرجعي','السعر المرجعي']),currency=String(importCell(r,['العملة (YER/SAR)*','العملة (YER/SAR)','العملة'])||'').trim().toUpperCase(),serial=String(importCell(r,['يتطلب رقماً تسلسلياً؟','يتطلب رقم تسلسلي؟'])||'').trim().toLowerCase();
   var item={itemCode:code,itemName:name2,category:String(importCell(r,['التصنيف'])||'').trim(),unit:String(importCell(r,['وحدة القياس*','وحدة القياس'])||'').trim(),referenceValue:value===''||value===null?null:Number(String(value).replace(/[,،\s]/g,'')),currency:currency||null,description:String(importCell(r,['وصف الصنف','الوصف'])||'').trim(),notes:String(importCell(r,['ملاحظات'])||'').trim()};
   if(serial!=='')item.requiresSerial=['نعم','yes','true','1','y'].includes(serial);out.push(item);
  }
 });return out;
}
function custodyImportPreview(kind,fileName,records,result){
 var dlg=el('dialog',{className:'custody-dialog'}),content=el('section',{className:'custody-card'});
 content.appendChild(el('h2',{text:'معاينة استيراد '+(kind==='employees'?'الموظفين':'الأصناف')}));
 content.appendChild(el('p',{className:'custody-muted',text:fileName+' — لم يتم حفظ أي بيانات حتى الآن.'}));
 var metrics=el('div',{className:'custody-metrics'});
 [['إجمالي الصفوف',result.total],['سجلات جديدة',result.created],['سجلات ستُحدّث',result.updated],['صفوف بها أخطاء',result.errorCount]].forEach(function(x){metrics.appendChild(metric(x[0],x[1]||0))});content.appendChild(metrics);
 var pcard=card('عينة من الصفوف','أول 20 صفاً بعد فحص المفاتيح.');pcard.appendChild(table(['صف Excel','الرقم / الكود','الإجراء'],(result.preview||[]).map(function(x){return [x.row,x.key,x.action==='create'?'إضافة':'تحديث']})));content.appendChild(pcard);
 if(result.errors&&result.errors.length){var ec=card('الأخطاء','صحّح الصفوف التالية ثم أعد رفع الملف.');ec.appendChild(table(['الصف','الرقم / الكود','سبب الرفض'],result.errors.map(function(x){return [x.row,x.key||'—',x.message]})));content.appendChild(ec)}
 else content.appendChild(el('p',{className:'custody-notice success',text:'اجتاز الملف الفحص الأولي. راجع الأعداد قبل الاعتماد.'}));
 var actions=el('div',{className:'custody-actions'}),approve=el('button',{type:'button',className:'primary'},['اعتماد الاستيراد']);approve.disabled=(result.errorCount||0)>0||!records.length;
 var cancel=button('إلغاء',function(){dlg.close();dlg.remove()});
 approve.addEventListener('click',async function(){approve.disabled=true;cancel.disabled=true;try{var done=await api({command:'import',entity:kind,records:records});dlg.close();dlg.remove();await refreshAfterMutation('تم الاستيراد: '+done.created+' سجل جديد و'+done.updated+' سجل محدّث.')}catch(e){setNotice(e.message,'error');approve.disabled=false;cancel.disabled=false}});
 actions.appendChild(approve);actions.appendChild(cancel);content.appendChild(actions);dlg.appendChild(content);D.body.appendChild(dlg);dlg.addEventListener('close',function(){dlg.remove()});dlg.showModal();
}
async function startCustodyImport(kind,file){
 if(!file)return;if(file.size>5*1024*1024)throw new Error('حجم الملف يتجاوز 5 ميجابايت.');
 var X=await loadCustodyXlsx(),book=X.read(await file.arrayBuffer(),{type:'array',cellDates:true}),sheet=book.Sheets[kind==='employees'?'الموظفون':'الأصناف']||book.Sheets[book.SheetNames[0]];
 if(!sheet)throw new Error('لم يتم العثور على ورقة البيانات.');
 var raw=X.utils.sheet_to_json(sheet,{defval:'',raw:false,blankrows:false}),records=custodyRowsFromExcel(kind,raw);
 if(!records.length)throw new Error('لا توجد صفوف بيانات قابلة للاستيراد.');if(records.length>1000)throw new Error('الحد الأقصى 1000 سجل.');
 var result=await api({command:'preview_import',entity:kind,records:records});custodyImportPreview(kind,file.name,records,result);
}
function chooseCustodyImport(kind){
 var input=D.createElement('input');input.type='file';input.accept='.xlsx,.xls,.csv';input.hidden=true;D.body.appendChild(input);
 input.addEventListener('change',async function(){var f=input.files&&input.files[0];if(!f){input.remove();return}setNotice('جارٍ قراءة ملف Excel وفحص البيانات…');try{await startCustodyImport(kind,f);setNotice('اكتملت المعاينة. راجع النتائج قبل الاعتماد.','success')}catch(e){setNotice(e.message||'تعذّر قراءة الملف.','error')}finally{input.remove()}});
 input.click();
}
function addCustodyImportButtons(section,kind){
 var toolbar=section.querySelector('.custody-card-head');
 var subject=kind==='employees'?'الموظفين':'الأصناف';
 toolbar.appendChild(button('تنزيل نموذج '+subject,function(){setNotice('جارٍ تجهيز نموذج '+subject+'…');downloadCustodyTemplate(kind).then(function(){setNotice('تم تنزيل نموذج '+subject+'. املأه ثم ارفعه.','success')}).catch(function(e){setNotice(e.message,'error')})}));
 if(can(kind+'.import'))toolbar.appendChild(button('رفع قاعدة '+subject,function(){chooseCustodyImport(kind)},'primary'));
}

async function renderEmployees(){
 var listing=await api({command:'list',entity:'employees',includeDeleted:state.includeDeleted===true});state.data.employees=listing.records||[];
 var section=card('دليل الموظفين','رقم الموظف هو مفتاح المطابقة، ولا يعتمد النظام على الاسم كمفتاح.');
 addCustodyImportButtons(section,'employees');
 if(isAdmin())section.querySelector('.custody-card-head').appendChild(button(state.includeDeleted?'عرض السجلات النشطة':'عرض السجلات المحذوفة',async function(){state.includeDeleted=!state.includeDeleted;await renderTab()}));
 if(can('employees.add')&&!state.includeDeleted)section.querySelector('.custody-card-head').appendChild(button('إضافة موظف',function(){showForm('إضافة موظف',[
 {key:'employeeNo',label:'رقم الموظف',required:true},{key:'employeeName',label:'اسم الموظف',required:true},
 {key:'department',label:'القسم'},{key:'jobTitle',label:'المسمى الوظيفي'},{key:'branch',label:'الفرع'},
 {key:'employmentStatus',label:'الحالة الوظيفية',value:'على رأس العمل',options:['على رأس العمل','منقول','منتهي الخدمة','موقوف'].map(x=>({label:x,value:x}))},
 {key:'hireDate',label:'تاريخ التعيين',type:'date'},{key:'phone',label:'الهاتف'},{key:'notes',label:'ملاحظات',multiline:true}
 ],{},async function(data){await api({command:'create',entity:'employees',data:data});await refreshAfterMutation('تم الحفظ بنجاح: تمت إضافة الموظف.')} )},'primary'));
 var allEmployees=state.data.employees||[];
 var filterBar=el('div',{className:'custody-table-filters'});
 var searchInput=el('input',{type:'search',id:'custody-emp-search',placeholder:'ابحث برقم الموظف، الاسم، القسم أو المسمى…',autocomplete:'off','aria-label':'بحث في دليل الموظفين'});
 var countLabel=el('span',{className:'custody-filter-count',role:'status','aria-live':'polite'});
 var tableHost=el('div',{className:'custody-table-host'});
 filterBar.appendChild(searchInput);filterBar.appendChild(countLabel);
 function paintEmployees(){
  var q=normalizeCustodySearch(searchInput.value);
  var filtered=allEmployees.filter(function(r){
   if(!q)return true;
   return normalizeCustodySearch([r.employeeNo,r.employeeName,r.department,r.jobTitle,r.branch,r.employmentStatus,r.phone].join(' ')).includes(q);
  });
  countLabel.textContent='عرض '+filtered.length+' من أصل '+allEmployees.length;
  var rows=filtered.map(function(r){return [r.employeeNo,r.employeeName,r.department,r.jobTitle,r.employmentStatus,meta(r),recordActions('employees',r)]});
  tableHost.textContent='';
  tableHost.appendChild(table(['رقم الموظف','اسم الموظف','القسم','المسمى الوظيفي','الحالة','تتبع السجل','الإجراءات'],rows));
 }
 searchInput.addEventListener('input',paintEmployees);
 section.appendChild(filterBar);section.appendChild(tableHost);paintEmployees();panel.appendChild(section);
}
async function renderItems(){
 var listing=await api({command:'list',entity:'items',includeDeleted:state.includeDeleted===true});state.data.items=listing.records||[];
 var section=card('دليل الأصناف','كود الصنف واسم الصنف ووحدة القياس حقول إلزامية فقط. السعر المرجعي والعملة والتصنيف والوصف والملاحظات حقول اختيارية.');
 addCustodyImportButtons(section,'items');
 if(isAdmin())section.querySelector('.custody-card-head').appendChild(button(state.includeDeleted?'عرض السجلات النشطة':'عرض السجلات المحذوفة',async function(){state.includeDeleted=!state.includeDeleted;await renderTab()}));
 if(can('items.add')&&!state.includeDeleted)section.querySelector('.custody-card-head').appendChild(button('إضافة صنف',function(){showForm('إضافة صنف',[
 {key:'itemCode',label:'كود الصنف',required:true},{key:'itemName',label:'اسم الصنف',required:true},
 {key:'category',label:'التصنيف'},{key:'unit',label:'وحدة القياس',required:true},{key:'referenceValue',label:'سعر الوحدة المرجعي',type:'number'},
 {key:'currency',label:'العملة',options:[{label:'اختياري — اختر العملة عند الحاجة',value:''},{label:'ريال يمني YER',value:'YER'},{label:'ريال سعودي SAR',value:'SAR'}]},
 {key:'description',label:'الوصف',multiline:true},{key:'notes',label:'ملاحظات',multiline:true}
 ],{},async function(data){data.requiresSerial=false;await api({command:'create',entity:'items',data:data});await refreshAfterMutation('تم الحفظ بنجاح: تمت إضافة الصنف.')})},'primary'));
 var allItems=state.data.items||[];
 var filterBar=el('div',{className:'custody-table-filters'});
 var searchInput=el('input',{type:'search',id:'custody-item-search',placeholder:'ابحث بكود الصنف، الاسم، التصنيف أو الوحدة…',autocomplete:'off','aria-label':'بحث في دليل الأصناف'});
 var countLabel=el('span',{className:'custody-filter-count',role:'status','aria-live':'polite'});
 var tableHost=el('div',{className:'custody-table-host'});
 filterBar.appendChild(searchInput);filterBar.appendChild(countLabel);
 function paintItems(){
  var q=normalizeCustodySearch(searchInput.value);
  var filtered=allItems.filter(function(r){
   if(!q)return true;
   return normalizeCustodySearch([r.itemCode,r.itemName,r.category,r.unit,r.currency,r.description,r.notes].join(' ')).includes(q);
  });
  countLabel.textContent='عرض '+filtered.length+' من أصل '+allItems.length;
  var rows=filtered.map(function(r){return [r.itemCode,r.itemName,r.category,r.unit,r.referenceValue==null?'—':r.referenceValue,r.currency||'—',meta(r),recordActions('items',r)]});
  tableHost.textContent='';
  tableHost.appendChild(table(['كود الصنف','اسم الصنف','التصنيف','الوحدة','السعر المرجعي','العملة','تتبع السجل','الإجراءات'],rows));
 }
 searchInput.addEventListener('input',paintItems);
 section.appendChild(filterBar);section.appendChild(tableHost);paintItems();panel.appendChild(section);
}
async function renderDocuments(){
 var listing=await api({command:'list',entity:'documents',includeDeleted:state.includeDeleted===true});
 state.data.documents=listing.records||[];
 var allDocuments=state.data.documents||[];
 var documents=state.includeDeleted?allDocuments:allDocuments.filter(function(r){return !state.documentFilter||r.status===state.documentFilter;});
 var filterTitle=state.includeDeleted?'السجلات المحذوفة':({
  submitted:'بانتظار الاعتماد',returned:'السندات المعادة للتعديل',draft:'مسوداتي والمسودات المتاحة',approved:'السندات المعتمدة'
 }[state.documentFilter]||'جميع السندات');
 var section=card(filterTitle,'راجع تفاصيل السندات المتاحة في هذا العرض. يستطيع المدير اعتماد سند منفرد أو تحديد عدة سندات واعتمادها دفعة واحدة.');
 if(isAdmin())section.querySelector('.custody-card-head').appendChild(button(state.includeDeleted?'عرض السجلات النشطة':'عرض السجلات المحذوفة',async function(){state.includeDeleted=!state.includeDeleted;await renderTab()}));
 if(can('documents.add')&&!state.includeDeleted)section.querySelector('.custody-card-head').appendChild(button('إنشاء سند',function(){createDocument()},'primary'));
 var canBulk=can('documents.approve')&&!state.includeDeleted;
 var eligible=documents.filter(function(r){return !r.isDeleted&&r.status==='submitted'});
 var selected=new Set();
 if(canBulk&&eligible.length){
  var bulkBar=el('div',{className:'custody-bulk-bar'});
  var selectAllWrap=el('label',{className:'custody-bulk-select'}),selectAll=el('input',{type:'checkbox'});
  selectAllWrap.appendChild(selectAll);selectAllWrap.appendChild(el('span',{text:'تحديد كل السندات المنتظرة'}));
  var bulkBtn=button('اعتماد المحدد (0)',async function(){
   var ids=Array.from(selected);if(!ids.length)return;
   if(!(await openConfirmDialog({title:'تأكيد الاعتماد الجماعي',message:'سيتم اعتماد '+ids.length+' سند من السندات المحددة. هل تريد المتابعة؟',confirmText:'اعتماد المحدد'})))return;
   bulkBtn.disabled=true;approveAllBtn.disabled=true;
   try{var result=await api({command:'bulk_approve',ids:ids});await refreshAfterMutation('تم اعتماد '+result.approved+' سند من المحدد.')}
   catch(e){setNotice(e.message,'error');bulkBtn.disabled=false;approveAllBtn.disabled=false}
  },'primary');
  bulkBtn.disabled=true;
  var approveAllBtn=button('اعتماد الكل ('+eligible.length+')',async function(){
   if(!eligible.length)return;
   if(eligible.length>500){setNotice('عدد السندات يتجاوز الحد الأقصى للاعتماد الجماعي (500). استخدم التحديد على دفعات.','error');return}
   if(!(await openConfirmDialog({title:'تأكيد اعتماد الكل',message:'سيتم اعتماد جميع السندات المنتظرة وعددها '+eligible.length+' سند. هل تريد المتابعة؟',confirmText:'اعتماد الكل'})))return;
   approveAllBtn.disabled=true;bulkBtn.disabled=true;
   try{var result=await api({command:'bulk_approve',ids:eligible.map(function(r){return r.id})});await refreshAfterMutation('تم اعتماد جميع السندات: '+result.approved+' سند.')}
   catch(e){setNotice(e.message,'error');approveAllBtn.disabled=false;bulkBtn.disabled=selected.size===0}
  },'primary');
  approveAllBtn.disabled=eligible.length===0||eligible.length>500;
  function syncBulk(){
   bulkBtn.textContent='اعتماد المحدد ('+selected.size+')';bulkBtn.disabled=selected.size===0;
   selectAll.checked=eligible.length>0&&selected.size===eligible.length;
   selectAll.indeterminate=selected.size>0&&selected.size<eligible.length;
  }
  selectAll.addEventListener('change',function(){
   selected.clear();if(selectAll.checked)eligible.forEach(function(r){selected.add(r.id)});
   $$('[data-bulk-document]',bulkBar).forEach(function(input){input.checked=selected.has(input.value)});
   syncBulk();
  });
  bulkBar.appendChild(selectAllWrap);bulkBar.appendChild(approveAllBtn);bulkBar.appendChild(bulkBtn);section.appendChild(bulkBar);
  section._makeBulkCheckbox=function(record){
   var checkbox=el('input',{type:'checkbox'});checkbox.value=record.id;checkbox.setAttribute('data-bulk-document','');
   checkbox.setAttribute('aria-label','تحديد السند '+(record.documentNo||record.id));
   checkbox.addEventListener('change',function(){if(checkbox.checked)selected.add(record.id);else selected.delete(record.id);syncBulk()});
   return checkbox;
  };
  section._syncBulk=syncBulk;
 }
 var docFilterBar=el('div',{className:'custody-table-filters custody-doc-filters'});
 var docSearch=el('input',{type:'search',id:'custody-doc-search',placeholder:'ابحث برقم السند، المرجع، التسلسل أو اسم الموظف…',autocomplete:'off','aria-label':'بحث في سندات العهد'});
 var docTypeSelect=el('select',{id:'custody-doc-type-filter','aria-label':'تصفية حسب نوع السند'});
 [['','كل الأنواع'],['issue','صرف عهدة'],['return','توريد عهدة'],['transfer','نقل عهدة'],['disposal','إتلاف عهدة']].forEach(function(pair){
  docTypeSelect.appendChild(el('option',{value:pair[0],text:pair[1]}));
 });
 var docFrom=el('input',{type:'date',id:'custody-doc-from','aria-label':'من تاريخ السند',title:'من تاريخ'});
 var docTo=el('input',{type:'date',id:'custody-doc-to','aria-label':'إلى تاريخ السند',title:'إلى تاريخ'});
 var docCount=el('span',{className:'custody-filter-count',role:'status','aria-live':'polite'});
 docFilterBar.appendChild(docSearch);
 docFilterBar.appendChild(docTypeSelect);
 docFilterBar.appendChild(el('label',{className:'custody-filter-date'},[el('span',{text:'من'}),docFrom]));
 docFilterBar.appendChild(el('label',{className:'custody-filter-date'},[el('span',{text:'إلى'}),docTo]));
 docFilterBar.appendChild(docCount);
 var docTableHost=el('div',{className:'custody-table-host'});
 var headers=['التسلسل الآلي','رقم السند','رقم المرجع','التاريخ','النوع','الموظف','التفاصيل','الحالة','تتبع السجل','الإجراءات'];
 if(canBulk)headers.unshift('تحديد');
 function paintDocuments(){
  var q=normalizeCustodySearch(docSearch.value);
  var dt=docTypeSelect.value;
  var df=docFrom.value;
  var dto=docTo.value;
  var filtered=documents.filter(function(r){
   if(dt&&r.docType!==dt)return false;
   if(df&&String(r.date||'')<df)return false;
   if(dto&&String(r.date||'')>dto)return false;
   if(q){
    var emp=(state.data.employees||[]).find(function(x){return x.id===r.employeeId});
    var fromEmp=(state.data.employees||[]).find(function(x){return x.id===r.fromEmployeeId});
    var toEmp=(state.data.employees||[]).find(function(x){return x.id===r.toEmployeeId});
    var haystack=[r.systemSerial,r.documentNo,r.referenceNo,r.id,emp&&emp.employeeName,fromEmp&&fromEmp.employeeName,toEmp&&toEmp.employeeName,r.notes].join(' ');
    if(!normalizeCustodySearch(haystack).includes(q))return false;
   }
   return true;
  });
  docCount.textContent='عرض '+filtered.length+' من أصل '+documents.length;
  var rows=filtered.map(function(r){
   var emp=(state.data.employees||[]).find(function(x){return x.id===r.employeeId});
   var fromEmp=(state.data.employees||[]).find(function(x){return x.id===r.fromEmployeeId});
   var toEmp=(state.data.employees||[]).find(function(x){return x.id===r.toEmployeeId});
   var kind={issue:'صرف عهدة',return:'توريد عهدة',transfer:'نقل عهدة',disposal:'إتلاف عهدة'}[r.docType]||r.docType;
   var employeeLabel=r.docType==='transfer'?((fromEmp&&fromEmp.employeeName)||'—')+' ← '+((toEmp&&toEmp.employeeName)||'—'):((emp&&emp.employeeName)||'—');
   var row=[r.systemSerial||'—',r.documentNo||r.id.slice(0,14),r.referenceNo||'—',r.date,kind,employeeLabel,String((r.items||[]).length)+' صنف',statusPill(r),meta(r),recordActions('documents',r)];
   if(canBulk)row.unshift(eligible.includes(r)?section._makeBulkCheckbox(r):'—');
   return row;
  });
  docTableHost.textContent='';
  docTableHost.appendChild(table(headers,rows));
  if(section._syncBulk)section._syncBulk();
 }
 docSearch.addEventListener('input',paintDocuments);
 docTypeSelect.addEventListener('change',paintDocuments);
 docFrom.addEventListener('change',paintDocuments);
 docTo.addEventListener('change',paintDocuments);
 section.appendChild(docFilterBar);section.appendChild(docTableHost);paintDocuments();panel.appendChild(section);
}

function formatCustodyDocumentDate(value){
 var parts=String(value||'').split('-');
 if(parts.length!==3||parts[0].length!==4||parts[1].length!==2||parts[2].length!==2)return value||'—';
 var year=Number(parts[0]),month=Number(parts[1]),day=Number(parts[2]);
 if(!Number.isInteger(year)||month<1||month>12||day<1||day>31)return value||'—';
 var parsed=new Date(year,month-1,day);
 if(parsed.getFullYear()!==year||parsed.getMonth()!==month-1||parsed.getDate()!==day)return value||'—';
 var months=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
 return String(day)+' / '+months[month-1]+' / '+String(year);
}
function localDateInputValue(){
 var d=new Date();
 return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
function createDocument(existing){
 if(existing&&!existing.id){setNotice('تعذّر تحديد رقم السند الداخلي. حدّث قائمة حركات العهد ثم افتح السند المطلوب من جديد.','error');return}
 var employees=state.data.employees||[],items=state.data.items||[];
 if(!employees.length||!items.length){setNotice('أدخل الموظفين والأصناف أولاً قبل إنشاء سند.','error');return}
 var isEdit=!!existing,isReturned=isEdit&&existing.status==='returned';
 var dialog=el('dialog',{className:'custody-dialog custody-document-dialog'}),form=el('form',{className:'custody-card'});
 form.noValidate=true;
 form.appendChild(el('h2',{text:isEdit?'تعديل سند '+(existing.documentNo||''):'إنشاء سند عهدة'}));
 var formNotice=el('div',{className:'custody-notice custody-inline-notice',role:'alert'});formNotice.hidden=true;form.appendChild(formNotice);
 var top=el('div',{className:'custody-form'}),type=el('select'),date=el('input'),reference=el('input'),notes=el('textarea');
 [['issue','صرف عهدة'],['return','توريد عهدة'],['transfer','نقل عهدة'],['disposal','إتلاف عهدة']].forEach(function(x){type.appendChild(el('option',{value:x[0],text:x[1]}))});
 type.value=existing?existing.docType:'issue';type.required=true;
 date.type='date';date.required=true;date.value=existing?existing.date:localDateInputValue();date.className='custody-date-native';date.setAttribute('aria-label','تاريخ السند');date.setAttribute('lang','en-GB');
 var dateDisplay=el('input',{type:'text',className:'custody-date-display',readonly:'readonly','aria-hidden':'true',tabindex:'-1'});
 dateDisplay.readOnly=true;dateDisplay.value=formatCustodyDocumentDate(date.value);
 date.addEventListener('change',function(){dateDisplay.value=formatCustodyDocumentDate(date.value)});
 reference.type='text';reference.required=true;reference.maxLength=100;reference.placeholder='أدخل رقم المرجع';reference.value=existing?existing.referenceNo||'':'';
 function field(label,input,parent){
  var w=el('label',{className:'custody-field'});w.appendChild(el('span',{text:label}));w.appendChild(input);
  (parent||top).appendChild(w);return w;
 }
 field('نوع السند *',type);
 var dateWrap=el('label',{className:'custody-field custody-date-field'});
 dateWrap.appendChild(el('span',{text:'التاريخ *'}));
 var dateRow=el('div',{className:'custody-date-row'});
 dateRow.appendChild(dateDisplay);
 dateRow.appendChild(date);
 var calendarButton=button('📅',function(){
  try{if(typeof date.showPicker==='function')date.showPicker();else{date.focus();date.click()}}
  catch(error){date.focus();date.click()}
 },'custody-date-button');
 calendarButton.setAttribute('aria-label','فتح التقويم');calendarButton.title='اختيار التاريخ';
 dateRow.appendChild(calendarButton);dateWrap.appendChild(dateRow);top.appendChild(dateWrap);
 field('رقم المرجع *',reference);
 var serialDisplay=el('input',{type:'text',className:'custody-system-serial-display',readonly:'readonly'});
 serialDisplay.readOnly=true;
 serialDisplay.value=existing?(existing.systemSerial||'سيظهر بعد تحديث البيانات'):'يُنشأ تلقائياً بعد أول حفظ';
 field('التسلسل الآلي للنظام',serialDisplay);

 function normalizePickerSearch(value){
  return String(value||'').trim().toLocaleLowerCase()
   .replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
   .replace(/[٠-٩]/g,function(d){return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))})
   .replace(/[۰-۹]/g,function(d){return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))}).replace(/\s+/g,' ');
 }
 var employeeLookup,fromLookup,toLookup;
 var lineRows=[];
 var sourceInventory={employeeId:'',items:[]};
 var inventoryRequest=0;
 function sourceEmployeeId(){
  if(type.value==='transfer')return fromLookup?fromLookup.getId():'';
  if(type.value==='return'||type.value==='disposal')return employeeLookup?employeeLookup.getId():'';
  return '';
 }
 function clearLineItemSelections(){
  lineRows.forEach(function(line){
   line.itemLookup.clear();
   line.qty.value='';
   line.value.value='';
   line.currency.value='';
   line.serial.value='';
   line.unit.value='';
  });
 }
 async function refreshSourceInventory(force){
  if(type.value==='issue')return {restricted:false,items:items};
  var employeeId=sourceEmployeeId();
  if(!employeeId){sourceInventory={employeeId:'',items:[]};return {restricted:true,items:[]}}
  if(!force&&sourceInventory.employeeId===employeeId)return {restricted:true,items:sourceInventory.items};
  var requestNo=++inventoryRequest;
  var result=await api({command:'available_items',employeeId:employeeId});
  if(requestNo===inventoryRequest&&sourceEmployeeId()===employeeId){
   sourceInventory={employeeId:employeeId,items:result.items||[]};
  }
  return {restricted:true,items:result.items||[]};
 }
 function updateNarration(){
  var ref=reference.value.trim();
  var suffix=ref?' - رقم المرجع: '+ref:'';
  var generated='';
  if(type.value==='issue')generated='عليكم مقابل صرف عهدة عينية'+suffix;
  else if(type.value==='return')generated='لكم مقابل توريد عهدة عينية'+suffix;
  else if(type.value==='disposal')generated='لكم مقابل محضر إتلاف عهدة'+suffix;
  else if(type.value==='transfer'){
   var from=fromLookup&&fromLookup.getEmployee(),to=toLookup&&toLookup.getEmployee();
   if(from&&to)generated='لكم مقابل نقل العهدة إلى '+to.employeeName+suffix;
   else generated='اختر الموظف السابق والجديد ليكتمل البيان تلقائياً.';
  }
  notes.value=generated;
 }
 function lookupChanged(){
  updateNarration();
  if(type.value==='issue')return;
  var selectedSource=sourceEmployeeId();
  if(sourceInventory.employeeId&&sourceInventory.employeeId!==selectedSource)clearLineItemSelections();
  refreshSourceInventory(true).catch(function(error){
   sourceInventory={employeeId:'',items:[]};
   setNotice(error.message,'error');
  });
 }
 function makeEmployeeLookup(label,onChange){
  var selectedId='',wrap=el('div',{className:'custody-field custody-employee-lookup'});
  wrap.appendChild(el('span',{text:label+' *'}));
  var line=el('div',{className:'custody-employee-searchline'});
  var input=el('input',{type:'text',placeholder:'اختر الموظف...',readonly:'readonly',autocomplete:'off'});
  input.readOnly=true;input.required=true;
  function chooseEmployee(employee){
   selectedId=employee.id;input.value=String(employee.employeeNo||'')+' — '+String(employee.employeeName||'');
   input.title=employee.employeeName||'';if(onChange)onChange();
  }
  function openPicker(){
   var picker=el('dialog',{className:'custody-dialog custody-employee-picker-dialog'});
   var content=el('section',{className:'custody-employee-picker-content'});
   var header=el('div',{className:'custody-employee-picker-header'});
   header.appendChild(el('h2',{text:label.indexOf('السابق')>=0?'اختيار الموظف السابق':label.indexOf('الجديد')>=0?'اختيار الموظف الجديد':'اختيار الموظف'}));
   header.appendChild(button('×',function(){picker.close();picker.remove()},'custody-employee-picker-close'));
   content.appendChild(header);
   var search=el('input',{type:'search',placeholder:'ابحث بالاسم أو الرقم الوظيفي',autocomplete:'off'});
   search.className='custody-employee-picker-search';content.appendChild(search);
   content.appendChild(el('p',{className:'custody-employee-picker-hint',text:'يمكن البحث باسم الموظف أو الرقم الوظيفي أو جزء منهما.'}));
   var list=el('div',{className:'custody-employee-picker-list'}),tempId=selectedId;
   var footer=el('div',{className:'custody-employee-picker-footer'});
   var confirmButton=button('اختيار الموظف',function(){
    var found=employees.find(function(x){return x.id===tempId});
    if(!found){setNotice('حدد موظفاً من النتائج أولاً.','error');return}
    chooseEmployee(found);picker.close();picker.remove();
   },'primary');
   var cancelButton=button('إلغاء',function(){picker.close();picker.remove()});
   confirmButton.disabled=!tempId;footer.appendChild(cancelButton);footer.appendChild(confirmButton);
   content.appendChild(list);content.appendChild(footer);picker.appendChild(content);D.body.appendChild(picker);
   function renderResults(){
    list.textContent='';
    var query=normalizePickerSearch(search.value);
    var matches=employees.filter(function(employee){
     return !query||normalizePickerSearch(employee.employeeNo).includes(query)||
      normalizePickerSearch(employee.employeeName).includes(query)||normalizePickerSearch(employee.department).includes(query);
    }).sort(function(a,b){return String(a.employeeName||'').localeCompare(String(b.employeeName||''),'ar')});
    var heading=el('div',{className:'custody-employee-picker-row custody-employee-picker-head'});
    ['اختيار','اسم الموظف','الرقم الوظيفي','القسم'].forEach(function(x){heading.appendChild(el('span',{text:x}))});
    list.appendChild(heading);
    if(!matches.length){list.appendChild(el('div',{className:'custody-employee-picker-empty',text:'لا توجد نتائج مطابقة.'}));return}
    matches.forEach(function(employee){
     var row=el('button',{type:'button',className:'custody-employee-picker-row'+(employee.id===tempId?' selected':'')});
     row.appendChild(el('span',{className:'custody-employee-picker-radio'+(employee.id===tempId?' checked':'')}));
     row.appendChild(el('strong',{text:String(employee.employeeName||'—')}));
     row.appendChild(el('span',{text:String(employee.employeeNo||'—')}));
     row.appendChild(el('span',{text:String(employee.department||'—')}));
     row.addEventListener('click',function(){tempId=employee.id;confirmButton.disabled=false;renderResults()});
     list.appendChild(row);
    });
   }
   search.addEventListener('input',renderResults);renderResults();
   picker.addEventListener('close',function(){picker.remove()});picker.showModal();search.focus();
  }
  var choose=button('اختيار',openPicker,'primary');
  var clear=button('مسح',function(){selectedId='';input.value='';input.title='';if(onChange)onChange()},'custody-employee-clear');
  line.appendChild(input);line.appendChild(choose);line.appendChild(clear);wrap.appendChild(line);
  input.addEventListener('click',openPicker);
  return {
   element:wrap,getId:function(){return selectedId},focus:openPicker,
   setHidden:function(hidden){wrap.hidden=hidden;input.required=!hidden},
   setSelected:function(id){var employee=employees.find(function(x){return x.id===id});if(employee)chooseEmployee(employee)},
   getEmployee:function(){return employees.find(function(x){return x.id===selectedId})||null}
  };
 }
 employeeLookup=makeEmployeeLookup('الموظف',lookupChanged);
 fromLookup=makeEmployeeLookup('من الموظف السابق',lookupChanged);
 toLookup=makeEmployeeLookup('إلى الموظف الجديد',lookupChanged);
 top.appendChild(employeeLookup.element);top.appendChild(fromLookup.element);top.appendChild(toLookup.element);
 if(existing){
  if(existing.docType==='transfer'){fromLookup.setSelected(existing.fromEmployeeId);toLookup.setSelected(existing.toEmployeeId)}
  else employeeLookup.setSelected(existing.employeeId);
 }
 var lines=el('div',{className:'custody-document-lines'});
 function makeItemLookup(onChange){
  var selectedId='',wrap=el('div',{className:'custody-field custody-item-lookup'});
  wrap.appendChild(el('span',{text:'الصنف *'}));
  var line=el('div',{className:'custody-item-searchline'});
  var input=el('input',{type:'text',readonly:'readonly',placeholder:'اختر الصنف...'});
  input.readOnly=true;
  function currentItem(){return items.find(function(x){return x.id===selectedId})||null}
  function selectItem(item){
   selectedId=item.id;input.value=String(item.itemCode||'')+' — '+String(item.itemName||'');
   input.title=item.itemName||'';if(onChange)onChange();
  }
  function openPicker(){
   var restricted=type.value!=='issue';
   var candidates=items;
   var employeeId=restricted?sourceEmployeeId():'';
   var load=restricted?refreshSourceInventory(true):Promise.resolve({items:items});
   load.then(function(result){
    if(restricted){
     if(!employeeId){setNotice('اختر الموظف صاحب العهدة أولاً لعرض الأصناف الموجودة في حسابه.','error');return}
     if(sourceEmployeeId()!==employeeId){setNotice('تغير الموظف المحدد. أعد فتح قائمة الأصناف.','warning');return}
     candidates=(result.items||[]).filter(function(x){return Number(x.availableQuantity||0)>0.000001});
    }
    var picker=el('dialog',{className:'custody-dialog custody-item-picker-dialog'});
    var content=el('section',{className:'custody-employee-picker-content'});
    var header=el('div',{className:'custody-employee-picker-header'});
    header.appendChild(el('h2',{text:restricted?'اختيار صنف من عهدة الموظف':'اختيار الصنف'}));
    header.appendChild(button('×',function(){picker.close();picker.remove()},'custody-employee-picker-close'));
    content.appendChild(header);
    var search=el('input',{type:'search',placeholder:'ابحث باسم الصنف أو كوده',autocomplete:'off'});
    search.className='custody-employee-picker-search';content.appendChild(search);
    content.appendChild(el('p',{className:'custody-employee-picker-hint',text:restricted?'تظهر الأصناف ذات الرصيد الموجب في عهدة الموظف المحدد فقط.':'ابحث باسم الصنف أو كود الصنف ثم اختره.'}));
    var list=el('div',{className:'custody-employee-picker-list'}),tempId=selectedId;
    var footer=el('div',{className:'custody-employee-picker-footer'});
    var confirmButton=button('اختيار الصنف',function(){
     var found=candidates.find(function(x){return x.id===tempId});
     if(!found){setNotice('حدد صنفاً من النتائج أولاً.','error');return}
     selectItem(found);picker.close();picker.remove();
    },'primary');
    var cancelButton=button('إلغاء',function(){picker.close();picker.remove()});
    confirmButton.disabled=!tempId||!candidates.some(function(x){return x.id===tempId});
    footer.appendChild(cancelButton);footer.appendChild(confirmButton);
    content.appendChild(list);content.appendChild(footer);picker.appendChild(content);D.body.appendChild(picker);
    function renderResults(){
     list.textContent='';
     var query=normalizePickerSearch(search.value);
     var matches=candidates.filter(function(item){
      return !query||normalizePickerSearch(item.itemCode).includes(query)||
       normalizePickerSearch(item.itemName).includes(query)||normalizePickerSearch(item.category).includes(query);
     }).sort(function(a,b){return String(a.itemName||'').localeCompare(String(b.itemName||''),'ar')});
     var heading=el('div',{className:'custody-item-picker-row custody-item-picker-head'});
     ['اختيار','كود الصنف','اسم الصنف','الوحدة',restricted?'الرصيد المتاح':'السعر المرجعي'].forEach(function(x){heading.appendChild(el('span',{text:x}))});
     list.appendChild(heading);
     if(!matches.length){
      list.appendChild(el('div',{className:'custody-employee-picker-empty',text:restricted?'لا توجد أصناف متاحة في عهدة هذا الموظف.':'لا توجد أصناف مطابقة.'}));
      return;
     }
     matches.forEach(function(item){
      var row=el('button',{type:'button',className:'custody-item-picker-row'+(item.id===tempId?' selected':'')});
      row.appendChild(el('span',{className:'custody-employee-picker-radio'+(item.id===tempId?' checked':'')}));
      row.appendChild(el('span',{text:String(item.itemCode||'—')}));
      row.appendChild(el('strong',{text:String(item.itemName||'—')}));
      row.appendChild(el('span',{text:String(item.unit||'—')}));
      row.appendChild(el('span',{text:restricted?formatCustodyNumber(item.availableQuantity):formatCustodyNumber(item.referenceValue)+' '+(item.currency||'')}));
      row.addEventListener('click',function(){tempId=item.id;confirmButton.disabled=false;renderResults()});
      list.appendChild(row);
     });
    }
    search.addEventListener('input',renderResults);renderResults();
    picker.addEventListener('close',function(){picker.remove()});picker.showModal();search.focus();
   }).catch(function(error){setNotice(error.message,'error')});
  }
  var choose=button('اختيار',openPicker,'primary');
  var clear=button('مسح',function(){selectedId='';input.value='';input.title='';if(onChange)onChange()},'custody-employee-clear');
  line.appendChild(input);line.appendChild(choose);line.appendChild(clear);wrap.appendChild(line);
  input.addEventListener('click',openPicker);
  return {
   element:wrap,getId:function(){return selectedId},getItem:currentItem,focus:openPicker,
   setSelected:function(id){var found=items.find(function(x){return x.id===id});if(found)selectItem(found)},
   clear:function(){selectedId='';input.value='';input.title='';if(onChange)onChange()}
  };
 }
 function lookupChangedAfterItem(){
  updateNarration();
 }
 function addLine(initial){
  var row=el('div',{className:'custody-line'}),qty=el('input'),unit=el('input'),value=el('input'),currency=el('select'),serial=el('input');
  var remove=button('حذف',function(){row.remove();lineRows=lineRows.filter(function(x){return x.row!==row})},'custody-line-remove');
  qty.type='number';qty.min='0.001';qty.step='0.001';qty.placeholder='الكمية *';qty.required=true;
  unit.type='text';unit.readOnly=true;unit.placeholder='تحدد تلقائياً';unit.className='custody-unit-display';
  value.type='number';value.min='0';value.step='0.01';value.placeholder='قيمة الوحدة *';value.required=true;
  currency.required=true;currency.appendChild(el('option',{value:'',text:'اختر العملة *'}));
  currency.appendChild(el('option',{value:'YER',text:'YER'}));currency.appendChild(el('option',{value:'SAR',text:'SAR'}));
  serial.type='text';serial.maxLength=100;serial.placeholder='الرقم التسلسلي';
  var itemLookup;
  function updateItemDefaults(){
   var selectedItem=itemLookup&&itemLookup.getItem();
   unit.value=selectedItem&&selectedItem.unit?selectedItem.unit:'';
   value.value=selectedItem&&selectedItem.referenceValue!==null&&selectedItem.referenceValue!==undefined&&selectedItem.referenceValue!==''?selectedItem.referenceValue:'';
   currency.value=selectedItem&&['YER','SAR'].includes(String(selectedItem.currency||'').toUpperCase())?String(selectedItem.currency).toUpperCase():'';
   serial.required=!!(selectedItem&&selectedItem.requiresSerial);
   serialField.hidden=!serial.required;
  }
  itemLookup=makeItemLookup(updateItemDefaults);
  var serialField=null;
  var itemField=itemLookup.element;itemField.classList.add('line-item');row.appendChild(itemField);
  [['الكمية *',qty],['الوحدة',unit],['قيمة الوحدة *',value],['العملة *',currency]].forEach(function(x){
   var w=el('label',{className:'custody-field'});w.appendChild(el('span',{text:x[0]}));w.appendChild(x[1]);row.appendChild(w);
  });
  serialField=field('الرقم التسلسلي',serial,row);
  var removeField=el('label',{className:'custody-field custody-line-remove-field'});
  removeField.appendChild(el('span',{text:'إجراء'}));removeField.appendChild(remove);row.appendChild(removeField);
  lines.appendChild(row);lineRows.push({row,itemLookup,qty,unit,value,currency,serial});
  if(initial){
   itemLookup.setSelected(initial.itemId);updateItemDefaults();
   qty.value=initial.quantity==null?'':initial.quantity;
   if(initial.unitValue!==null&&initial.unitValue!==undefined&&initial.unitValue!=='')value.value=initial.unitValue;
   if(initial.currency)currency.value=String(initial.currency).toUpperCase();
   serial.value=initial.serialNo||'';
  }
 }
 if(existing&&(existing.items||[]).length)existing.items.forEach(function(line){addLine(line)});else addLine();
 var addBtn=button('إضافة صنف آخر',function(){addLine()});
 var noteWrap=el('label',{className:'custody-field'});
 noteWrap.appendChild(el('span',{text:'البيان (يُنشأ تلقائياً)'}));
 notes.placeholder='يُنشأ البيان تلقائياً حسب نوع السند ورقم المرجع والموظف.';
 notes.readOnly=true;notes.setAttribute('aria-readonly','true');
 notes.value=existing?existing.notes||'':'';
 noteWrap.appendChild(notes);
 form.appendChild(top);
 form.appendChild(el('div',{className:'custody-card-head'},[el('h3',{text:'أصناف السند'}),addBtn]));
 form.appendChild(lines);form.appendChild(noteWrap);
 if(existing&&existing.returnReason)form.appendChild(el('p',{className:'custody-notice warning',text:'سبب الإرجاع من المدير: '+existing.returnReason}));
 var actions=el('div',{className:'custody-actions custody-form-actions'});
 var save=el('button',{type:'submit',className:'primary'},[isReturned?'حفظ التعديلات وإعادة الإرسال':isEdit?'حفظ التعديلات':'حفظ المسودة']);
 var cancel=button('إلغاء',function(){dialog.close();dialog.remove()});
 actions.appendChild(save);actions.appendChild(cancel);form.appendChild(actions);
 dialog.appendChild(form);D.body.appendChild(dialog);

 function updateVisibility(){
  var isTransfer=type.value==='transfer';
  employeeLookup.setHidden(isTransfer);fromLookup.setHidden(!isTransfer);toLookup.setHidden(!isTransfer);
  updateNarration();
 }
 var lastDocType=type.value;
 type.addEventListener('change',function(){
  if(lastDocType!==type.value){
   clearLineItemSelections();
   sourceInventory={employeeId:'',items:[]};lastDocType=type.value;
  }
  updateVisibility();
  if(type.value!=='issue')refreshSourceInventory(true).catch(function(error){setNotice(error.message,'error')});
 });
 reference.addEventListener('input',updateNarration);
 updateVisibility();
 if(type.value!=='issue')refreshSourceInventory(true).catch(function(error){setNotice(error.message,'error')});
 form.addEventListener('invalid',function(){setInlineNotice(formNotice,'يرجى استكمال الحقول الإلزامية قبل حفظ السند.','error')},true);
 form.addEventListener('submit',async function(event){
  event.preventDefault();
  if(save.dataset.saving==='1')return;
  if(!date.value){setInlineNotice(formNotice,'يرجى تحديد تاريخ السند من التقويم.','error');date.focus();return}
  if(!reference.value.trim()){setInlineNotice(formNotice,'يرجى إدخال رقم المرجع قبل الحفظ.','error');reference.focus();return}
  var docType=type.value;
  var linesData=lineRows.map(function(x){return {itemId:x.itemLookup.getId(),quantity:x.qty.value,unit:x.unit.value,unitValue:x.value.value,currency:x.currency.value,serialNo:x.serial.value}});
  if(!linesData.length||linesData.some(function(x){return !x.itemId||!x.quantity||!Number.isFinite(Number(x.quantity))||Number(x.quantity)<=0||x.unit===''||x.unitValue===''||!Number.isFinite(Number(x.unitValue))||Number(x.unitValue)<0||!x.currency})){
   setInlineNotice(formNotice,'يرجى استكمال بيانات كل صنف: الصنف والكمية الأكبر من صفر والوحدة وقيمة الوحدة والعملة الصحيحة.','error');return;
  }
  if(lineRows.some(function(x){var itemRecord=x.itemLookup.getItem();return itemRecord&&itemRecord.requiresSerial&&!x.serial.value.trim()})){
   setInlineNotice(formNotice,'يرجى إدخال الرقم التسلسلي لكل صنف يشترط رقماً تسلسلياً.','error');return;
  }
  if(docType!=='transfer'&&!employeeLookup.getId()){setInlineNotice(formNotice,'يرجى اختيار الموظف صاحب العهدة من زر «اختيار».','error');employeeLookup.focus();return}
  if(docType==='transfer'){
   if(!fromLookup.getId()||!toLookup.getId()){setInlineNotice(formNotice,'يرجى اختيار الموظف السابق والموظف الجديد من زر «اختيار».','error');if(!fromLookup.getId())fromLookup.focus();else toLookup.focus();return}
   if(fromLookup.getId()===toLookup.getId()){setInlineNotice(formNotice,'يرجى اختيار موظف مختلف لاستلام العهدة؛ لا يمكن النقل إلى الموظف نفسه.','error');toLookup.focus();return}
  }
  updateNarration();
  if(docType==='transfer'&&(!fromLookup.getEmployee()||!toLookup.getEmployee())){setInlineNotice(formNotice,'يرجى اختيار الموظف السابق والموظف الجديد لإكمال بيان النقل.','error');return}
  var data={docType:docType,date:date.value,referenceNo:reference.value.trim(),employeeId:docType==='transfer'?'':employeeLookup.getId(),
   fromEmployeeId:docType==='transfer'?fromLookup.getId():'',toEmployeeId:docType==='transfer'?toLookup.getId():'',
   items:linesData,notes:notes.value,reason:notes.value};
  save.disabled=true;save.dataset.saving='1';save.textContent='جارٍ الحفظ...';
  try{
   if(docType!=='issue'){ // صرف العهدة مسموح دون رصيد سابق في هذا النظام المساعد.
    var inventory=await refreshSourceInventory(true);
    var availableMap=new Map((inventory.items||[]).map(function(item){return [item.id,Number(item.availableQuantity||0)]}));
    var requestedMap=new Map();
    linesData.forEach(function(line){requestedMap.set(line.itemId,(requestedMap.get(line.itemId)||0)+Number(line.quantity||0))});
    for(const entry of requestedMap.entries()){
     var itemId=entry[0],qty=entry[1],available=availableMap.get(itemId)||0;
     if(available<=0.000001){
      var missingItem=items.find(function(item){return item.id===itemId});
      throw new Error('الصنف «'+(missingItem?missingItem.itemName:itemId)+'» غير موجود في عهدة الموظف المحدد.');
     }
     if(qty>available+0.000001){
      var limitedItem=items.find(function(item){return item.id===itemId});
      throw new Error('الكمية المطلوبة للصنف «'+(limitedItem?limitedItem.itemName:itemId)+'» أكبر من الرصيد المتاح ('+formatCustodyNumber(available)+').');
     }
    }
   }
   var successMessage;
   if(existing){
    await api({command:'update',entity:'documents',id:existing.id,data:data,submitAfterUpdate:isReturned});
    successMessage=isReturned?'تم التعديل والحفظ بنجاح، وأُعيد إرسال السند للاعتماد.':'تم التعديل والحفظ بنجاح.';
   }else{
    await api({command:'create',entity:'documents',data:data});
    successMessage='تم الحفظ بنجاح. حُفظت المسودة، ويمكنك إرسالها للاعتماد من قائمة حركات العهد.';
   }
   dialog.close();dialog.remove();await refreshAfterMutation(successMessage);
  }catch(error){
   var message=error.message||'يرجى مراجعة بيانات السند والمتطلبات المطلوبة.';
   setInlineNotice(formNotice,'تعذّر الحفظ: '+message,'error');setNotice('تعذّر الحفظ: '+message,'error');
   save.disabled=false;delete save.dataset.saving;
   save.textContent=isReturned?'حفظ التعديلات وإعادة الإرسال':isEdit?'حفظ التعديلات':'حفظ المسودة';
  }
 });
 dialog.addEventListener('close',function(){dialog.remove()});dialog.showModal();
}

function reportNumber(value){
 return formatCustodyNumber(Number(value||0));
}
function reportCurrencyCode(currency){
 return currency==="YER"?"YER":currency==="SAR"?"SAR":"—";
}
function reportMoney(value,currency){
 if(value===null||value===undefined||!Number.isFinite(Number(value)))return "غير مسعر";
 var code=reportCurrencyCode(currency);
 return formatCustodyNumber(value)+(code==="—"?"":" "+code);
}
function reportValueSource(valueSource){
 return valueSource==="document"?"قيمة مدخلة في السند":valueSource==="item_reference"?"السعر المرجعي للصنف": "غير مسعّر";
}
function makeCustodyPrintHeader(){
 var data=state.printHeader||{};
 var hasCompany=!!(data.companyName||data.subtitle||data.address||data.phone||data.email||data.registration||data.footerNote||data.logoDataUrl);
 if(!hasCompany)return null;
 var header=el('div',{className:'custody-print-letterhead'});
 if(data.logoDataUrl){
  var logoBox=el('div',{className:'custody-print-logo'});
  var image=el('img',{src:data.logoDataUrl,alt:'شعار الجهة'});
  logoBox.appendChild(image);header.appendChild(logoBox);
 }
 var details=el('div',{className:'custody-print-company'});
 if(data.companyName)details.appendChild(el('strong',{className:'custody-print-company-name',text:data.companyName}));
 if(data.subtitle)details.appendChild(el('div',{className:'custody-print-subtitle',text:data.subtitle}));
 var contacts=[];
 if(data.address)contacts.push('العنوان: '+data.address);
 if(data.phone)contacts.push('هاتف: '+data.phone);
 if(data.email)contacts.push('البريد: '+data.email);
 if(data.registration)contacts.push('السجل/الرقم: '+data.registration);
 if(contacts.length)details.appendChild(el('div',{className:'custody-print-contact',text:contacts.join('  |  ')}));
 if(data.footerNote)details.appendChild(el('div',{className:'custody-print-footer-note',text:data.footerNote}));
 header.appendChild(details);
 return header;
}
function makeReportEmployeePicker(){
 var employees=state.data.employees||[],selected=new Set();
 var wrap=el('div',{className:'custody-field custody-report-picker'});
 wrap.appendChild(el('span',{text:'تحديد الموظفين'}));
 var search=el('input',{type:'search',placeholder:'ابحث بالاسم أو الرقم الوظيفي',autocomplete:'off'});
 var actions=el('div',{className:'custody-report-picker-actions'});
 var selectAll=button('تحديد جميع الموظفين ('+employees.length+')',function(){
  employees.forEach(function(employee){selected.add(employee.id)});
  renderOptions();updateCount();
 },'custody-small-btn');
 var clear=button('إلغاء التحديد',function(){selected.clear();renderOptions();updateCount()},'custody-small-btn');
 actions.appendChild(selectAll);actions.appendChild(clear);
 var count=el('div',{className:'custody-report-picker-count',text:'لم يتم تحديد موظفين.'});
 var results=el('div',{className:'custody-report-picker-results'});
 results.hidden=true;
 function updateCount(){
  count.textContent=selected.size===employees.length&&employees.length
   ?'تم تحديد جميع الموظفين ('+selected.size+').'
   :'تم تحديد '+selected.size+' من '+employees.length+' موظف.';
  selectAll.disabled=selected.size===employees.length;
  clear.disabled=selected.size===0;
 }
 function renderOptions(){
  results.textContent='';
  var query=String(search.value||'').trim().toLocaleLowerCase();
  var normalized=query.replace(/[٠-٩]/g,function(d){return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))})
    .replace(/[۰-۹]/g,function(d){return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))});
  var found=employees.filter(function(employee){
   return !query||String(employee.employeeNo||'').toLocaleLowerCase().includes(normalized)||
    String(employee.employeeName||'').toLocaleLowerCase().includes(query);
  }).slice(0,100);
  if(!found.length)results.appendChild(el('div',{className:'custody-employee-no-results',text:'لا توجد نتائج مطابقة.'}));
  found.forEach(function(employee){
   var option=el('label',{className:'custody-report-option'});
   var check=D.createElement('input');check.type='checkbox';check.checked=selected.has(employee.id);
   check.addEventListener('change',function(){
    if(check.checked)selected.add(employee.id);else selected.delete(employee.id);
    updateCount();
   });
   option.appendChild(check);
   option.appendChild(el('span',{text:String(employee.employeeName||'')+' — '+String(employee.employeeNo||'')}));
   results.appendChild(option);
  });
  if(found.length===100)results.appendChild(el('small',{className:'custody-muted',text:'تظهر أول 100 نتيجة مطابقة؛ استخدم البحث لتضييق القائمة.'}));
 }
 search.addEventListener('focus',function(){renderOptions();results.hidden=false});
 search.addEventListener('input',function(){renderOptions();results.hidden=false});
 wrap.appendChild(search);wrap.appendChild(actions);wrap.appendChild(count);wrap.appendChild(results);
 updateCount();
 return {element:wrap,getIds:function(){return Array.from(selected)},focus:function(){search.focus()},isAll:function(){return employees.length>0&&selected.size===employees.length},count:function(){return employees.length}};
}
function statementItemsTable(items,currency){
 return table(['كود الصنف','اسم الأداة','الوحدة','الرصيد','متوسط قيمة الوحدة','إجمالي القيمة','كمية غير مسعّرة'],
  (items||[]).map(function(x){return [x.itemCode,x.itemName,x.unit,reportNumber(x.quantity),reportMoney(x.unitValue,currency),reportMoney(x.value,currency),reportNumber(x.unpricedQuantity)]}));
}
function statementCopyrightNode(){
 return el('div',{className:'custody-statement-copyright',text:'جميع حقوق الحفظ والنشر محفوظة © مدونة تطوير الذات وتنمية المهارات'});
}
function renderStatementPage(page,statement){
 var section=el('section',{className:'custody-statement-page'});
 var heading=el('div',{className:'custody-statement-heading'});
 var letterhead=makeCustodyPrintHeader();if(letterhead)section.appendChild(letterhead);
 heading.appendChild(el('h2',{text:'كشف حساب عهدة موظف — '+page.currencyLabel}));
 heading.appendChild(el('p',{text:'العملة: '+(page.currency==='YER'?'YER':page.currency==='SAR'?'SAR':'غير محددة')}));
 section.appendChild(heading);
 var identity=card('بيانات الموظف','كشف تفصيلي لحركات العهد المعتمدة فقط.');
 var identityGrid=el('div',{className:'custody-statement-identity'});
 [
  ['اسم الموظف',statement.employee.employeeName],
  ['الرقم الوظيفي',statement.employee.employeeNo],
  ['القسم',statement.employee.department||'—'],
  ['المسمى الوظيفي',statement.employee.jobTitle||'—'],
  ['من تاريخ',statement.period.fromDate||'بداية السجل'],
  ['إلى تاريخ',statement.period.toDate||'حتى آخر حركة'],
  ['تاريخ إعداد الكشف',fmt(statement.generatedAt)]
 ].forEach(function(pair){var item=el('div',{className:'custody-statement-identity-item'});item.appendChild(el('span',{text:pair[0]}));item.appendChild(el('strong',{text:safe(pair[1])}));identityGrid.appendChild(item)});
 identity.appendChild(identityGrid);section.appendChild(identity);
 var summary=card('ملخص الكشف','كل المبالغ في هذه الصفحة بعملة '+page.currency+'.');
 var metrics=el('div',{className:'custody-metrics'});
 metrics.appendChild(metric('رصيد بداية الفترة',reportNumber(page.opening.quantity)));
 metrics.appendChild(metric('قيمة بداية الفترة',reportMoney(page.opening.totalValue,page.currency)));
 metrics.appendChild(metric('الكميات المستلمة',reportNumber(page.totals.incomingQuantity)));
 metrics.appendChild(metric('قيمة المستلم',reportMoney(page.totals.incomingValue,page.currency)));
 metrics.appendChild(metric('الكميات المصروفة',reportNumber(page.totals.outgoingQuantity)));
 metrics.appendChild(metric('قيمة المصروف',reportMoney(page.totals.outgoingValue,page.currency)));
 metrics.appendChild(metric('إجمالي عدد الأدوات',reportNumber(page.closing.quantity)));
 metrics.appendChild(metric('إجمالي مبلغ العهدة',reportMoney(page.closing.totalValue,page.currency)));
 summary.appendChild(metrics);
 if(page.opening.unpricedQuantity>0.000001||page.closing.unpricedQuantity>0.000001||
    page.totals.incomingUnpricedQuantity>0.000001||page.totals.outgoingUnpricedQuantity>0.000001){
  summary.appendChild(el('p',{className:'custody-notice',text:'تنبيه: توجد كميات غير مسعّرة. الوارد غير المسعّر: '+reportNumber(page.totals.incomingUnpricedQuantity)+'، والصادر غير المسعّر: '+reportNumber(page.totals.outgoingUnpricedQuantity)+'، والمتبقي غير المسعّر: '+reportNumber(page.closing.unpricedQuantity)+'. لم تدخل هذه الكميات في إجمالي المبلغ.'}));
 }
 section.appendChild(summary);
 var movementsCard=card('تفاصيل الحركة','تظهر كل حركة مع قيمة الأداة وقيمة الحركة والرصيد بعد الحركة.');
 var movementRows=(page.movements||[]).map(function(m){
  return [m.date,m.documentNo,m.referenceNo||'—',m.movementType,m.narration||m.notes||'—',m.itemCode,m.itemName,
   m.direction==='in'?reportNumber(m.quantity):'—',
   m.direction==='out'?reportNumber(m.quantity):'—',
   reportMoney(m.unitValue,page.currency),reportValueSource(m.valueSource),
   m.valueKnown?reportMoney(Math.abs(m.movementValue),page.currency):'غير مسعر',
   reportNumber(m.balanceQuantity)];
 });
 movementsCard.appendChild(table(['التاريخ','رقم السند','رقم المرجع','نوع الحركة','البيان','كود الأداة','اسم الأداة','وارد','صادر','قيمة الوحدة','مصدر القيمة','قيمة الحركة','الرصيد'],movementRows));
 section.appendChild(movementsCard);
 var closingCard=card('تفصيل العهد القائمة','الأصناف التي لا يزال لها رصيد في عهدة الموظف بهذه العملة.');
 closingCard.appendChild(statementItemsTable(page.closing.items,page.currency));section.appendChild(closingCard);
 var footer=el('div',{className:'custody-statement-footer'});
 footer.appendChild(el('strong',{text:'الإجمالي النهائي — '+page.currencyLabel}));
 footer.appendChild(el('div',{text:'إجمالي عدد الأدوات / الوحدات: '+reportNumber(page.closing.quantity)}));
 footer.appendChild(el('div',{text:'عدد أنواع الأدوات: '+reportNumber(page.closing.distinctItems)}));
 footer.appendChild(el('div',{text:'إجمالي مبلغ العهدة: '+reportMoney(page.closing.totalValue,page.currency)}));
 section.appendChild(footer);
 section.appendChild(statementCopyrightNode());
 return section;
}
function renderStatementResult(result,container){
 var statement=result.statement||result;
 renderAnalyticalStatements([statement],container,false);
}
function analyticalItemCell(itemName,continuation){
 var cell=el('div',{className:'custody-analysis-item-cell'});
 cell.appendChild(el('strong',{className:'custody-analysis-item-name',text:itemName||'—'}));
 if(continuation){
  cell.appendChild(el('small',{className:'custody-analysis-item-continuation',text:'تكملة السندات المرتبطة ('+continuation+')'}));
 }
 return cell;
}
function formatStatementMovementDate(value){
 var raw=String(value||'');
 if(raw.length===10&&raw.charAt(4)==='-'&&raw.charAt(7)==='-'){
  return raw.slice(8,10)+'/'+raw.slice(5,7)+'/'+raw.slice(0,4);
 }
 return raw||'—';
}
function analyticalVoucherCell(movement){
 var cell=el('div',{className:'custody-analysis-voucher-cell'});
 var number=el('strong',{text:safe(movement.documentNo||movement.documentId||'—')});
 number.setAttribute('dir','ltr');cell.appendChild(number);
 if(movement.referenceNo)cell.appendChild(el('small',{text:'المرجع: '+safe(movement.referenceNo)}));
 cell.appendChild(el('small',{text:formatStatementMovementDate(movement.date)}));
 return cell;
}
function analyticalMovementTypeCell(movement){
 var type=String(movement.movementType||'');
 var tone=/صرف/.test(type)?'is-issue':(/توريد/.test(type)?'is-return':(/نقل/.test(type)?'is-transfer':(/إتلاف/.test(type)?'is-disposal':'')));
 var cell=el('div',{className:'custody-analysis-movement-cell'});
 cell.appendChild(el('strong',{className:'custody-analysis-type-pill '+tone,text:safe(type||'—')}));
 return cell;
}
function analyticalReportItemCell(itemCode,itemName){
 var cell=el('div',{className:'custody-analysis-asset-cell custody-report-item-cell custody-movement-item-cell'});
 var code=el('strong',{className:'custody-report-item-code',text:safe(itemCode||'—')});
 code.setAttribute('dir','ltr');
 code.setAttribute('aria-label','رقم الصنف '+safe(itemCode||'غير محدد'));
 cell.appendChild(code);
 cell.appendChild(el('span',{className:'custody-report-item-name',text:safe(itemName||'—')}));
 return cell;
}
function analyticalUnitCell(movement){
 return el('span',{className:'custody-analysis-unit-cell',text:safe(movement.unit||'—')});
}
function analyticalBalanceValueCell(movement,currency){
 return el('strong',{className:'custody-analysis-balance-cell',text:reportNumber(movement.balanceQuantity)});
}
function analyticalMovementValueCell(movement,currency){
 var cell=el('div',{className:'custody-analysis-value-cell'});
 cell.appendChild(el('strong',{text:movement.valueKnown?reportMoney(Math.abs(Number(movement.movementValue||0)),currency):'غير مسعر'}));
 if(movement.valueSource)cell.appendChild(el('small',{text:reportValueSource(movement.valueSource)}));
 return cell;
}
function analyticalRows(movements,currency){
 var movementList=Array.isArray(movements)?movements:[];
 return movementList.map(function(m){
  var incoming=m.direction==='in'?reportNumber(m.quantity):'—';
  var outgoing=m.direction==='out'?reportNumber(m.quantity):'—';
  return [
   analyticalVoucherCell(m),
   analyticalMovementTypeCell(m),
   analyticalReportItemCell(m.itemCode,m.itemName),
   analyticalUnitCell(m),
   incoming,
   outgoing,
   analyticalBalanceValueCell(m,currency),
   analyticalMovementValueCell(m,currency)
  ];
 });
}
function analyticalStatementRepeatHeader(page,statement){
 var content=el('div',{className:'custody-analysis-repeat-head-content'});
 var titleLine=el('div',{className:'custody-analysis-repeat-title-line'});
 titleLine.appendChild(el('strong',{className:'custody-analysis-repeat-title',text:'كشف حركة العهدة — '+reportCurrencyCode(page.currency)}));
 titleLine.appendChild(el('span',{className:'custody-analysis-repeat-currency',text:reportCurrencyCode(page.currency)}));
 content.appendChild(titleLine);

 var personLine=el('div',{className:'custody-analysis-repeat-person-line'});
 var employee=el('span',{className:'custody-analysis-repeat-person'});
 employee.appendChild(el('small',{text:'اسم الموظف'}));
 employee.appendChild(el('strong',{text:safe(statement.employee.employeeName||'—')}));
 var account=el('span',{className:'custody-analysis-repeat-person'});
 account.appendChild(el('small',{text:'رقم الحساب'}));
 account.appendChild(el('strong',{text:safe(statement.employee.employeeNo||'—')}));
 personLine.appendChild(employee);
 personLine.appendChild(account);
 content.appendChild(personLine);
 return content;
}
function analyticalStatementEmptyHeader(page,statement){
 var header=el('div',{className:'custody-analysis-empty-header'});
 header.appendChild(analyticalStatementRepeatHeader(page,statement));
 return header;
}
function statementInfoCell(label,value){
 var cell=el('div',{className:'custody-analysis-info-cell'});
 cell.appendChild(el('small',{text:label}));
 cell.appendChild(el('strong',{text:safe(value||'—')}));
 return cell;
}
function statementSummaryCell(label,quantity,value,currency,tone,glyph){
 var cell=el('div',{className:'custody-report-summary-card '+(tone||'')});
 cell.appendChild(el('span',{className:'custody-report-summary-icon',text:glyph||'▦','aria-hidden':'true'}));
 var copy=el('div',{className:'custody-report-summary-copy'});
 copy.appendChild(el('strong',{text:label}));
 copy.appendChild(el('span',{text:reportNumber(quantity)+' قطعة'}));
 copy.appendChild(el('b',{text:reportMoney(value,currency)}));
 cell.appendChild(copy);
 return cell;
}
function reportSectionTitle(label){
 return el('div',{className:'custody-report-section-title'},[el('span',{text:label})]);
}
function reportSignatureBlock(){
 var block=el('div',{className:'custody-report-signatures'});
 [['إعداد','الاسم والتوقيع'],['مراجعة','الاسم والتوقيع'],['اعتماد','الاسم والتوقيع']].forEach(function(pair){
  var cell=el('div',{className:'custody-report-signature'});
  cell.appendChild(el('strong',{text:pair[0]}));
  cell.appendChild(el('span',{text:pair[1]}));
  cell.appendChild(el('i',{}));
  block.appendChild(cell);
 });
 return block;
}
function renderAnalyticalStatementPage(page,statement,orientation){
 orientation=orientation==='portrait'?'portrait':'landscape';
 var section=el('section',{className:'custody-statement-page custody-analysis-page custody-report-sheet'});
 section.setAttribute('data-orientation',orientation);

 // Official Steel World identity supplied by the user.
 var masthead=el('div',{className:'custody-report-masthead'});
 var brand=el('div',{className:'custody-report-brand'});
 var logo=el('img',{className:'custody-report-company-logo',src:'assets/steel-world-logo.webp',alt:'شعار عالم الصلب للصناعات الحديدية'});
 brand.appendChild(logo);
 brand.appendChild(el('div',{className:'custody-report-brand-copy'},[
  el('strong',{text:'عالم الصلب للصناعات الحديدية'}),
  el('small',{text:'STEEL WORLD FOR STEEL INDUSTRIES'})
 ]));
 var titlebar=el('div',{className:'custody-report-titlebar'});
 titlebar.appendChild(el('h1',{text:'كشف حساب عهدة موظف'}));
 titlebar.appendChild(el('div',{className:'custody-report-title-meta'},[
  el('span',{className:'custody-report-mode-pill',text:'كشف حركة'}),
  el('span',{className:'custody-report-currency-pill',text:reportCurrencyCode(page.currency)})
 ]));
 masthead.appendChild(brand);masthead.appendChild(titlebar);section.appendChild(masthead);

 // Employee identity panel.
 var identityPanel=el('section',{className:'custody-report-employee-panel'});
 identityPanel.appendChild(reportSectionTitle('بيانات الموظف'));
 var identityBody=el('div',{className:'custody-report-employee-body'});
 identityBody.appendChild(el('div',{className:'custody-report-employee-avatar',text:'♙','aria-hidden':'true'}));
 var identityGrid=el('div',{className:'custody-report-employee-grid'});
 [
  ['اسم الموظف',statement.employee.employeeName],
  ['الرقم الوظيفي',statement.employee.employeeNo],
  ['القسم',statement.employee.department||'—'],
  ['المسمى الوظيفي',statement.employee.jobTitle||'—'],
  ['الفترة',(page.period&&page.period.fromDate?page.period.fromDate:'بداية السجل')+' — '+(page.period&&page.period.toDate?page.period.toDate:'حتى آخر حركة')]
 ].forEach(function(pair){
  var item=el('div',{className:'custody-report-employee-field'});
  item.appendChild(el('span',{text:pair[0]}));
  item.appendChild(el('strong',{text:safe(pair[1]||'—')}));
  identityGrid.appendChild(item);
 });
 identityBody.appendChild(identityGrid);
 identityPanel.appendChild(identityBody);section.appendChild(identityPanel);

 // Movement statement: one row per approved movement.
 var detail=el('section',{className:'custody-card custody-analysis-details custody-report-detail-panel'});
 detail.appendChild(reportSectionTitle('تفاصيل حركة العهد'));
 detail.appendChild(el('p',{className:'custody-report-detail-hint',text:'كل حركة معروضة في صف مستقل مع رقم السند وتاريخه ومرجعه ونوع الحركة والرصيد بعد الحركة.'}));
 var movements=Array.isArray(page.movements)?page.movements:[];
 if(!movements.length){
  detail.appendChild(el('div',{className:'custody-empty',text:'لا توجد حركات خلال الفترة المحددة. يظهر الرصيد المتبقي أعلاه إن وجد.'}));
 }else{
  var analyticalHeaders=[
   'رقم السند / التاريخ / المرجع','نوع الحركة','رقم الصنف / اسم الصنف','الوحدة',
   'وارد','صادر','الرصيد بعد الحركة','قيمة الحركة'
  ];
  var analyticalTable=table(analyticalHeaders,analyticalRows(movements,page.currency));
  analyticalTable.classList.add('custody-analysis-table-wrap');
  var reportTable=analyticalTable.querySelector('table');
  if(reportTable){
   var reportHead=reportTable.tHead;
   if(reportHead){
    var repeatRow=el('tr',{className:'custody-analysis-repeat-head-row'});
    var repeatCell=el('th',{colspan:String(analyticalHeaders.length),className:'custody-analysis-repeat-head-cell'});
    repeatCell.appendChild(analyticalStatementRepeatHeader(page,statement));
    repeatRow.appendChild(repeatCell);reportHead.insertBefore(repeatRow,reportHead.firstChild);
   }
   reportTable.classList.add('custody-analysis-detail-table','custody-analysis-detail-standard');
   reportTable.classList.add(orientation==='portrait'?'custody-analysis-detail-portrait':'custody-analysis-detail-landscape');
   var totalFoot=el('tfoot'),totalRow=el('tr',{className:'custody-analysis-total-row'});
   totalRow.appendChild(el('td',{colspan:'4',text:'الإجمالي خلال الفترة'}));
   [
    reportNumber(page.totals.incomingQuantity),
    reportNumber(page.totals.outgoingQuantity),
    reportNumber(page.closing.quantity),
    reportMoney(page.closing.totalValue,page.currency)
   ].forEach(function(value,index){
    totalRow.appendChild(el('td',{className:'custody-analysis-total-cell custody-analysis-total-cell-'+(index+1),text:value}));
   });
   totalFoot.appendChild(totalRow);reportTable.appendChild(totalFoot);
  }
  detail.appendChild(analyticalTable);
 }
 section.appendChild(detail);

 section.appendChild(reportSignatureBlock());

 var printMeta=el('div',{className:'custody-report-print-meta'});
 printMeta.appendChild(el('span',{text:'تاريخ إعداد الكشف: '+fmt(statement.generatedAt||new Date().toISOString())}));
 printMeta.appendChild(el('span',{text:'العملة: '+reportCurrencyCode(page.currency)}));
 section.appendChild(printMeta);
 section.appendChild(statementCopyrightNode());
 return section;
}
function custodyStatementNeedsLandscape(statements){
 var needsLandscape=false;
 (Array.isArray(statements)?statements:[]).forEach(function(statement){
  (Array.isArray(statement.pages)?statement.pages:[]).forEach(function(page){
   var movements=Array.isArray(page.movements)?page.movements:[];
   var maxAssetName=0,maxReference=0,maxDocument=0;
   movements.forEach(function(movement){
    maxAssetName=Math.max(maxAssetName,String(movement.itemName||'').trim().length);
    maxReference=Math.max(maxReference,String(movement.referenceNo||'').trim().length);
    maxDocument=Math.max(maxDocument,String(movement.documentNo||'').trim().length);
   });
   if(movements.length>1||maxAssetName>30||maxReference>12||maxDocument>16)needsLandscape=true;
  });
 });
 return needsLandscape;
}
function renderAnalyticalStatements(statements,container){
 state.reportOrientation='auto';
 var orientation=custodyStatementNeedsLandscape(statements)?'landscape':'portrait';
 container.textContent='';
 var toolbar=el('div',{className:'custody-actions custody-noprint custody-statement-toolbar'});
 var orientationInfo=el('div',{className:'custody-report-auto-status'});
 orientationInfo.appendChild(el('span',{className:'custody-report-auto-dot'}));
 orientationInfo.appendChild(el('strong',{text:'اتجاه الطباعة التلقائي'}));
 orientationInfo.appendChild(el('b',{text:orientation==='landscape'?'A4 أفقي':'A4 عمودي'}));
 orientationInfo.appendChild(el('small',{text:orientation==='landscape'?'اختير لاستيعاب تفاصيل الحركات دون تزاحم.':'البيانات تتسع للعرض العمودي بوضوح.'}));
 toolbar.appendChild(orientationInfo);
 var pages=el('div',{className:'custody-statement-pages','data-orientation':orientation});
 var statementList=Array.isArray(statements)?statements:[];
 if(!statementList.length)pages.appendChild(el('div',{className:'custody-empty',text:'لا توجد نتائج للموظفين المحددين.'}));
 statementList.forEach(function(statement){
  if(!statement.pages||!statement.pages.length){
   var empty=el('section',{className:'custody-statement-page custody-analysis-page custody-report-sheet'});
   empty.appendChild(el('h2',{text:statement.employee.employeeName+' — '+statement.employee.employeeNo}));
   empty.appendChild(el('div',{className:'custody-empty',text:'لا توجد حركات عهدة معتمدة خلال الفترة المحددة.'}));
   pages.appendChild(empty);return;
  }
  statement.pages.forEach(function(page){pages.appendChild(renderAnalyticalStatementPage(page,statement,orientation))});
 });
 var balancePrintButton=button('طباعة كشف أرصدة العهد',function(){
  var balanceHost=el('div',{});
  renderBalanceStatements(statements,balanceHost);
  var balancePages=$('.custody-statement-pages',balanceHost);
  if(!balancePages){setNotice('تعذّر تجهيز كشف الأرصدة؛ أعد إعداد كشف الحركة ثم حاول مرة أخرى.','error');return}
  printCustodyElement(balancePages,'statement','تم تجهيز كشف أرصدة العهد للموظفين المحددين.',{orientation:'landscape'});
 },'secondary');
 toolbar.appendChild(balancePrintButton);
 var printButton=button('طباعة كشف الحركة',function(){
  var printOrientation=custodyStatementNeedsLandscape(statements)?'landscape':'portrait';
  if(printOrientation!==orientation)renderAnalyticalStatements(statements,container);
  var currentPages=$('.custody-statement-pages',container)||pages;
  printCustodyElement(currentPages,'statement','تم تجهيز كشف الحركة للطباعة.',{orientation:'auto',statements:statements});
 },'primary');
 toolbar.appendChild(printButton);
 container.appendChild(toolbar);
 container.appendChild(pages);
}
function renderBalanceStatementPage(page,statement){
 var section=el('section',{className:'custody-statement-page custody-analysis-page custody-report-sheet custody-balance-report-sheet'});
 section.setAttribute('data-orientation','landscape');
 var masthead=el('div',{className:'custody-report-masthead'});
 var brand=el('div',{className:'custody-report-brand'});
 brand.appendChild(el('img',{className:'custody-report-company-logo',src:'assets/steel-world-logo.webp',alt:'شعار عالم الصلب للصناعات الحديدية'}));
 brand.appendChild(el('div',{className:'custody-report-brand-copy'},[
  el('strong',{text:'عالم الصلب للصناعات الحديدية'}),
  el('small',{text:'STEEL WORLD FOR STEEL INDUSTRIES'})
 ]));
 var titlebar=el('div',{className:'custody-report-titlebar'});
 titlebar.appendChild(el('h1',{text:'كشف أرصدة عهدة موظف'}));
 titlebar.appendChild(el('div',{className:'custody-report-title-meta'},[
  el('span',{className:'custody-report-mode-pill',text:'الأرصدة الحالية'}),
  el('span',{className:'custody-report-currency-pill',text:reportCurrencyCode(page.currency)})
 ]));
 masthead.appendChild(brand);masthead.appendChild(titlebar);section.appendChild(masthead);

 var identityPanel=el('section',{className:'custody-report-employee-panel'});
 identityPanel.appendChild(reportSectionTitle('بيانات الموظف'));
 var identityBody=el('div',{className:'custody-report-employee-body'});
 identityBody.appendChild(el('div',{className:'custody-report-employee-avatar',text:'♙','aria-hidden':'true'}));
 var identityGrid=el('div',{className:'custody-report-employee-grid'});
 [
  ['اسم الموظف',statement.employee.employeeName],['الرقم الوظيفي',statement.employee.employeeNo],
  ['القسم',statement.employee.department||'—'],['المسمى الوظيفي',statement.employee.jobTitle||'—'],
  ['تاريخ التقرير',fmt(statement.generatedAt||new Date().toISOString())]
 ].forEach(function(pair){
  var field=el('div',{className:'custody-report-employee-field'});
  field.appendChild(el('span',{text:pair[0]}));field.appendChild(el('strong',{text:safe(pair[1]||'—')}));
  identityGrid.appendChild(field);
 });
 identityBody.appendChild(identityGrid);identityPanel.appendChild(identityBody);section.appendChild(identityPanel);

 var detail=el('section',{className:'custody-card custody-analysis-details custody-report-detail-panel'});
 detail.appendChild(reportSectionTitle('الأصناف الموجودة في العهدة'));
 detail.appendChild(el('p',{className:'custody-report-detail-hint',text:'يعرض هذا الكشف الرصيد المتبقي من كل صنف حتى تاريخ إعداد التقرير، دون سرد تفاصيل السندات.'}));
 var openingItems=new Map((page.opening&&page.opening.items||[]).map(function(item){return [item.itemId,item]}));
 var movementTotals=new Map();
 (Array.isArray(page.movements)?page.movements:[]).forEach(function(movement){
  var totals=movementTotals.get(movement.itemId)||{incoming:0,outgoing:0};
  if(movement.direction==='in')totals.incoming+=Math.abs(Number(movement.quantity||0));
  else if(movement.direction==='out')totals.outgoing+=Math.abs(Number(movement.quantity||0));
  movementTotals.set(movement.itemId,totals);
 });
 var currentItems=Array.isArray(page.closing&&page.closing.items)?page.closing.items:[];
 var rows=currentItems.map(function(item,index){
  var opening=openingItems.get(item.itemId)||{},movement=movementTotals.get(item.itemId)||{incoming:0,outgoing:0};
  return [
   index+1,item.itemCode||'—',item.itemName||'—',item.unit||'—',
   reportNumber(opening.quantity||0),reportNumber(movement.incoming),reportNumber(movement.outgoing),
   reportNumber(item.quantity),reportMoney(item.value||0,page.currency)
  ];
 });
 var balanceTable=table(
  ['م','كود الصنف','اسم الصنف','الوحدة','رصيد أول المدة','وارد','صادر','الرصيد الحالي','قيمة الرصيد'],
  rows
 );
 balanceTable.classList.add('custody-analysis-table-wrap');
 var tableElement=balanceTable.querySelector('table');
 if(tableElement){
  tableElement.classList.add('custody-balance-table');
  var foot=el('tfoot'),total=el('tr',{className:'custody-analysis-total-row'});
  total.appendChild(el('td',{colspan:'4',text:'الإجمالي'}));
  [
   reportNumber(page.opening&&page.opening.quantity||0),
   reportNumber(page.totals&&page.totals.incomingQuantity||0),
   reportNumber(page.totals&&page.totals.outgoingQuantity||0),
   reportNumber(page.closing&&page.closing.quantity||0),
   reportMoney(page.closing&&page.closing.totalValue||0,page.currency)
  ].forEach(function(value){total.appendChild(el('td',{text:value}))});
  foot.appendChild(total);tableElement.appendChild(foot);
 }
 if(!currentItems.length)detail.appendChild(el('div',{className:'custody-empty',text:'لا توجد أصناف ذات رصيد قائم لهذا الموظف بهذه العملة.'}));
 else detail.appendChild(balanceTable);
 section.appendChild(detail);
 section.appendChild(reportSignatureBlock());
 var meta=el('div',{className:'custody-report-print-meta'});
 meta.appendChild(el('span',{text:'تاريخ إعداد الكشف: '+fmt(statement.generatedAt||new Date().toISOString())}));
 meta.appendChild(el('span',{text:'العملة: '+reportCurrencyCode(page.currency)}));
 section.appendChild(meta);section.appendChild(statementCopyrightNode());
 return section;
}
function renderBalanceStatements(statements,container){
 container.textContent='';
 var pages=el('div',{className:'custody-statement-pages','data-orientation':'landscape'});
 var list=Array.isArray(statements)?statements:[];
 if(!list.length)pages.appendChild(el('div',{className:'custody-empty',text:'لا توجد أرصدة للموظفين المحددين.'}));
 list.forEach(function(statement){
  if(!Array.isArray(statement.pages)||!statement.pages.length){
   pages.appendChild(el('section',{className:'custody-report-sheet'},[
    el('h2',{text:statement.employee.employeeName+' — '+statement.employee.employeeNo}),
    el('div',{className:'custody-empty',text:'لا توجد أرصدة عهدة لهذا الموظف.'})
   ]));
   return;
  }
  statement.pages.forEach(function(page){pages.appendChild(renderBalanceStatementPage(page,statement))});
 });
 var toolbar=el('div',{className:'custody-actions custody-noprint custody-statement-toolbar'});
 toolbar.appendChild(el('div',{className:'custody-report-auto-status'},[
  el('span',{className:'custody-report-auto-dot'}),el('strong',{text:'كشف الأرصدة — A4 أفقي'}),
  el('small',{text:'أعمدة مستقلة للصنف والرصيد والقيمة.'})
 ]));
 toolbar.appendChild(button('طباعة كشف الأرصدة',function(){
  printCustodyElement(pages,'statement','تم تجهيز كشف الأرصدة للطباعة.',{orientation:'landscape'});
 },'primary'));
 container.appendChild(toolbar);container.appendChild(pages);
}
function financialBalanceIsZero(employeeRow){
 var currencies=employeeRow&&employeeRow.currencies||{};
 return ['YER','SAR','UNSPECIFIED'].every(function(currency){
  var balance=currencies[currency]||{};
  var valueIsZero=Math.abs(Number(balance.totalValue||0))<=0.000001;
  var valuationIsComplete=Math.abs(Number(balance.unpricedQuantity||0))<=0.000001;
  return valueIsZero&&valuationIsComplete;
 });
}
function financialAmountText(balance,currency){
 balance=balance||{};
 var value=Number(balance.totalValue||0);
 var unpriced=Math.abs(Number(balance.unpricedQuantity||0))>0.000001;
 var formatted=currency==='UNSPECIFIED'
  ?formatCustodyNumber(value)
  :reportMoney(value,currency);
 if(unpriced)return value>0.000001?'قيمة جزئية: '+formatted:'غير مسعر';
 return formatted;
}
async function renderFinancialAggregateReport(container,ignoreZeroBalances){
 container.textContent='';
 container.appendChild(el('div',{className:'custody-notice',text:'جارٍ حساب إجمالي المبالغ لجميع الموظفين…'}));
 try{
  var result=await api({command:'employee_balance_summary'});
  var allEmployees=Array.isArray(result.employees)?result.employees:[];
  var employees=ignoreZeroBalances?allEmployees.filter(function(row){return !financialBalanceIsZero(row)}):allEmployees.slice();
  var currencies=['YER','SAR','UNSPECIFIED'];
  var totals={YER:0,SAR:0,UNSPECIFIED:0};
  var hasUnpriced={YER:false,SAR:false,UNSPECIFIED:false};
  employees.forEach(function(row){
   currencies.forEach(function(currency){
    var balance=row.currencies&&row.currencies[currency]||{};
    totals[currency]+=Number(balance.totalValue||0);
    if(Math.abs(Number(balance.unpricedQuantity||0))>0.000001)hasUnpriced[currency]=true;
   });
  });

  var sheet=el('section',{className:'custody-report-sheet custody-financial-aggregate-sheet'});
  var masthead=el('div',{className:'custody-report-masthead'});
  var brand=el('div',{className:'custody-report-brand'});
  brand.appendChild(el('img',{className:'custody-report-company-logo',src:'assets/steel-world-logo.webp',alt:'شعار عالم الصلب للصناعات الحديدية'}));
  brand.appendChild(el('div',{className:'custody-report-brand-copy'},[
   el('strong',{text:'عالم الصلب للصناعات الحديدية'}),
   el('small',{text:'STEEL WORLD FOR STEEL INDUSTRIES'})
  ]));
  var titlebar=el('div',{className:'custody-report-titlebar'});
  titlebar.appendChild(el('h1',{text:'كشف إجمالي المبالغ في عهد الموظفين'}));
  titlebar.appendChild(el('div',{className:'custody-report-title-meta'},[
   el('span',{className:'custody-report-mode-pill',text:'كشف مالي إجمالي'}),
   el('span',{className:'custody-report-currency-pill',text:'جميع العملات'})
  ]));
  masthead.appendChild(brand);masthead.appendChild(titlebar);sheet.appendChild(masthead);

  var letterhead=makeCustodyPrintHeader();
  if(letterhead)sheet.appendChild(letterhead);
  var meta=el('div',{className:'custody-financial-aggregate-meta'});
  [
   ['تاريخ التقرير',fmt(result.generatedAt||new Date().toISOString())],
   ['عدد الموظفين',String(employees.length)],
   ['الأرصدة الصفرية',ignoreZeroBalances?'مستبعدة':'مشمولة']
  ].forEach(function(pair){
   var cell=el('div',{});
   cell.appendChild(el('span',{text:pair[0]}));cell.appendChild(el('strong',{text:pair[1]}));
   meta.appendChild(cell);
  });
  sheet.appendChild(meta);

  var detail=el('section',{className:'custody-card custody-financial-aggregate-detail'});
  detail.appendChild(reportSectionTitle('المبالغ القائمة حسب الموظف والعملة'));
  detail.appendChild(el('p',{className:'custody-report-detail-hint',text:'يعرض المبالغ فقط دون كميات أو تفاصيل أصناف. كل عملة مستقلة ولا يتم جمع العملات المختلفة معاً.'}));
  var rows=employees.map(function(row,index){
   var values=row.currencies||{};
   return [
    index+1,row.employee&&row.employee.employeeNo||'—',
    row.employee&&row.employee.employeeName||'—',
    financialAmountText(values.YER,'YER'),
    financialAmountText(values.SAR,'SAR'),
    financialAmountText(values.UNSPECIFIED,'UNSPECIFIED')
   ];
  });
  var reportTable=table([
   'م','الرقم الوظيفي','اسم الموظف',
   'الريال اليمني (YER)','الريال السعودي (SAR)','عملة غير محددة'
  ],rows);
  reportTable.classList.add('custody-analysis-table-wrap');
  var tableElement=reportTable.querySelector('table');
  if(tableElement){
   tableElement.classList.add('custody-financial-aggregate-table');
   var foot=el('tfoot'),total=el('tr',{className:'custody-financial-aggregate-total'});
   total.appendChild(el('td',{colspan:'3',text:'الإجمالي العام'}));
   currencies.forEach(function(currency){
    var value=hasUnpriced[currency]
     ?(totals[currency]>0.000001?'قيمة جزئية: ':'')+(totals[currency]>0.000001?(currency==='UNSPECIFIED'?formatCustodyNumber(totals[currency]):reportMoney(totals[currency],currency)):'غير مسعر')
     :(currency==='UNSPECIFIED'?formatCustodyNumber(totals[currency]):reportMoney(totals[currency],currency));
    total.appendChild(el('td',{text:value}));
   });
   foot.appendChild(total);tableElement.appendChild(foot);
  }
  detail.appendChild(reportTable);
  if(currencies.some(function(currency){return hasUnpriced[currency]})){
   detail.appendChild(el('p',{className:'custody-financial-aggregate-note',text:'تنبيه: توجد أرصدة لم تتوفر لها قيمة مسعّرة؛ تظهر بعبارة «غير مسعر» أو «قيمة جزئية»، ولا تدخل قيمتها غير المعروفة ضمن الإجماليات.'}));
  }
  sheet.appendChild(detail);
  sheet.appendChild(reportSignatureBlock());
  sheet.appendChild(statementCopyrightNode());

  var pages=el('div',{className:'custody-statement-pages','data-orientation':'landscape'});
  pages.appendChild(sheet);
  var toolbar=el('div',{className:'custody-actions custody-noprint custody-statement-toolbar'});
  toolbar.appendChild(el('div',{className:'custody-report-auto-status'},[
   el('span',{className:'custody-report-auto-dot'}),
   el('strong',{text:'كشف إجمالي مالي — A4 أفقي'}),
   el('small',{text:ignoreZeroBalances?'تم استبعاد الموظفين ذوي الأرصدة الصفرية.':'تم تضمين جميع الموظفين.'})
  ]));
  toolbar.appendChild(button('طباعة الكشف الإجمالي المالي',function(){
   printCustodyElement(pages,'statement','تم تجهيز الكشف الإجمالي المالي للطباعة.',{orientation:'landscape'});
  },'primary'));
  container.textContent='';
  container.appendChild(toolbar);
  container.appendChild(pages);
 }catch(error){
  container.textContent='';
  container.appendChild(el('div',{className:'custody-notice error',text:error.message||'تعذّر إعداد الكشف الإجمالي المالي.'}));
 }
}
function renderAggregateReport(container){
 container.textContent='';
 var loading=el('div',{className:'custody-notice',text:'جارٍ إعداد الكشف الإجمالي لجميع الموظفين…'});
 container.appendChild(loading);
 api({command:'employee_balance_summary'}).then(function(result){
  container.textContent='';
  var employees=result.employees||[];
  var totals={YER:0,SAR:0};
  employees.forEach(function(row){['YER','SAR'].forEach(function(currency){
   var value=row.currencies&&row.currencies[currency]||{};
   totals[currency]+=Number(value.totalValue||0);
  })});

  var list=card('تفاصيل أرصدة الموظفين','');
  list.classList.add('custody-aggregate-list');
  var detailHost=el('div',{className:'custody-statement-output custody-aggregate-detail custody-noprint'});
  var expandedId='',expandedStatements=[];

  var rows=employees.map(function(row,index){
   var currencies=row.currencies||{},yer=currencies.YER||{},sar=currencies.SAR||{};
   var show=button('عرض كشف الأرصدة',async function(){
    if(expandedId===row.employee.id){expandedId='';expandedStatements=[];detailHost.textContent='';return}
    expandedId=row.employee.id;detailHost.textContent='جارٍ تحميل كشف '+row.employee.employeeName+'…';
    try{
     var statementResult=await api({command:'employee_statements',employeeIds:[row.employee.id]});
     expandedStatements=statementResult.statements||[];
     detailHost.textContent='';
     var heading=el('div',{className:'custody-card'});
     heading.appendChild(el('h2',{text:'كشف الأرصدة — '+row.employee.employeeName}));
     detailHost.appendChild(heading);
     renderBalanceStatements(expandedStatements,detailHost);
    }catch(error){detailHost.textContent='';detailHost.appendChild(el('div',{className:'custody-notice error',text:error.message||'تعذّر تحميل كشف الموظف.'}))}
   },'primary custody-noprint');
   return [
    index+1,
    row.employee.employeeNo||'—',
    row.employee.employeeName||'—',
    formatCustodyNumber(yer.totalValue||0),
    formatCustodyNumber(sar.totalValue||0),
    show
   ];
  });
  var aggregateTable=table(
   ['م','الرقم الوظيفي','اسم الموظف','إجمالي YER','إجمالي SAR','كشف الأرصدة'],
   rows
  );
  aggregateTable.classList.add('custody-aggregate-table-wrap');
  var aggregateTableElement=aggregateTable.querySelector('table');
  var totalRow=el('tr',{className:'custody-aggregate-total-row'});
  [
   '','',
   'الإجمالي العام',
   formatCustodyNumber(totals.YER),
   formatCustodyNumber(totals.SAR),
   ''
  ].forEach(function(value,index){
   var cell=el('td',{text:value});
   if(index===2)cell.className='custody-aggregate-total-label';
   totalRow.appendChild(cell);
  });
  aggregateTableElement.querySelector('tbody').appendChild(totalRow);
  list.appendChild(aggregateTable);
  list.appendChild(detailHost);

  var printActions=el('div',{className:'custody-actions custody-noprint'});
  var printButton=button('معاينة / طباعة الكشف الإجمالي',function(){
   printedBy.textContent=(state.data&&state.data.actor&&state.data.actor.name)||'مستخدم مركز الأدوات';
   printedAt.textContent=fmt(new Date().toISOString());
   var printArea=el('div',{className:'custody-aggregate-print-area'});
   printArea.appendChild(printPages.cloneNode(true));
   D.body.appendChild(printArea);
   var cleanupDone=false,cleanupTimer=0;
   function cleanupAggregatePrint(){
    if(cleanupDone)return;
    cleanupDone=true;
    if(cleanupTimer)window.clearTimeout(cleanupTimer);
    window.removeEventListener('afterprint',cleanupAggregatePrint);
    printArea.remove();
   }
   window.addEventListener('afterprint',cleanupAggregatePrint,{once:true});
   cleanupTimer=window.setTimeout(cleanupAggregatePrint,60000);
   try{
    window.print();
    setNotice('تم تجهيز الكشف للطباعة. ألغِ خيار «رؤوس وتذييلات» في نافذة الطباعة لإزالة بيانات المتصفح المكررة.','success');
   }catch(printError){
    cleanupAggregatePrint();
    setNotice('تعذّرت الطباعة: '+(printError.message||'يرجى السماح للمتصفح بفتح نافذة الطباعة.'),'error');
   }
  },'primary');
  printActions.appendChild(printButton);
  printActions.appendChild(el('small',{className:'custody-print-settings-hint custody-noprint',text:'لمنع تكرار التاريخ واسم الصفحة، ألغِ خيار «رؤوس وتذييلات» في نافذة الطباعة.'}));
  var excelButton=button('تنزيل الكشف Excel',async function(){
   excelButton.disabled=true;excelButton.textContent='جارٍ تجهيز ملف Excel…';
   try{
    await downloadAggregateCustodyExcel(employees,totals,{
     generatedAt:result.generatedAt,
     exportedAt:new Date().toISOString()
    });
    setNotice('تم تنزيل الكشف الإجمالي بصيغة Excel.','success');
   }catch(error){setNotice(error.message||'تعذّر تنزيل ملف Excel.','error')}
   finally{excelButton.disabled=false;excelButton.textContent='تنزيل الكشف Excel'}
  },'secondary');
  printActions.appendChild(excelButton);
  var printPages=el('div',{className:'custody-statement-pages custody-aggregate-print'});
  var firstBlock=el('div',{className:'custody-aggregate-first-block'});
  var aggregateLetterhead=makeCustodyPrintHeader();
  if(aggregateLetterhead)firstBlock.appendChild(aggregateLetterhead);

  var reportHeading=el('div',{className:'custody-aggregate-report-heading'});
  reportHeading.appendChild(el('h2',{text:'كشف أرصدة العهد لدى الموظفين'}));
  reportHeading.appendChild(el('p',{text:'الأصناف والأرصدة الحالية حسب الموظف والعملة'}));
  firstBlock.appendChild(reportHeading);

  var reportMeta=el('div',{className:'custody-aggregate-report-meta'});
  reportMeta.appendChild(el('div',{},[
   el('span',{text:'تاريخ التقرير'}),
   el('strong',{text:fmt(result.generatedAt||new Date().toISOString())})
  ]));
  reportMeta.appendChild(el('div',{},[
   el('span',{text:'عدد الموظفين'}),
   el('strong',{text:String(employees.length)})
  ]));
  var printByBox=el('div',{});
  printByBox.appendChild(el('span',{text:'طُبع بواسطة'}));
  var printedBy=el('strong',{text:'—'});printByBox.appendChild(printedBy);
  reportMeta.appendChild(printByBox);
  var printAtBox=el('div',{});
  printAtBox.appendChild(el('span',{text:'تاريخ ووقت الطباعة'}));
  var printedAt=el('strong',{text:'يُحدد عند الطباعة'});printAtBox.appendChild(printedAt);
  reportMeta.appendChild(printAtBox);
  firstBlock.appendChild(reportMeta);
  printPages.appendChild(firstBlock);
  printPages.appendChild(list);

  var rights=el('div',{className:'custody-aggregate-rights',text:'جميع حقوق الحفظ والنشر محفوظة © مركز الأدوات — تطوير الذات وتنمية المهارات'});
  printPages.appendChild(rights);

  var signatures=el('div',{className:'custody-aggregate-signatures'});
  [['إعداد','الاسم والتوقيع'],['مراجعة','الاسم والتوقيع'],['اعتماد','الاسم والتوقيع']].forEach(function(pair){
   var item=el('div',{className:'custody-aggregate-signature'});
   item.appendChild(el('strong',{text:pair[0]}));
   item.appendChild(el('span',{text:pair[1]}));
   item.appendChild(el('i',{}));
   signatures.appendChild(item);
  });
  printPages.appendChild(signatures);

  container.appendChild(printActions);container.appendChild(printPages);
 }).catch(function(error){
  container.textContent='';
  container.appendChild(el('div',{className:'custody-notice error',text:error.message||'تعذّر إعداد الكشف الإجمالي.'}));
 });
}
async function renderReports(){
 try{var headerResult=await api({command:'print_header_get'});state.printHeader=headerResult.printHeader||{}}
 catch(error){state.printHeader=state.printHeader||{};setNotice('تعذّر تحميل بيانات ترويسة الطباعة: '+(error.message||''),'error')}
 var root=el('div',{className:'custody-reports-workspace'});
 var overview=card('تقارير العهد','نوعان مستقلان: كشف حركة يعرض كل عملية في صف، وكشف أرصدة يعرض الأصناف المتبقية وقيمها الحالية.');
 var s=state.data.summary||{},metrics=el('div',{className:'custody-metrics'});
 [['عدد الموظفين',s.employees||0],['عدد الأصناف',s.items||0],['إجمالي السندات',s.documents||0],['السندات المعتمدة',s.approvedDocuments||0]].forEach(function(x){metrics.appendChild(metric(x[0],x[1]))});
 overview.appendChild(metrics);root.appendChild(overview);
 var selector=el('div',{className:'custody-report-mode'});
 var analysisBtn=button('كشف حركة العهد',function(){showMode('movement')},'primary');
 var aggregateBtn=button('كشف أرصدة العهد',function(){showMode('balance')});
 selector.appendChild(analysisBtn);selector.appendChild(aggregateBtn);root.appendChild(selector);
 var contentHost=el('div',{className:'custody-report-mode-content'});root.appendChild(contentHost);
 function showMode(mode){
  analysisBtn.classList.toggle('primary',mode==='movement');aggregateBtn.classList.toggle('primary',mode==='balance');
  contentHost.textContent='';
  if(mode==='balance'){
   var wrapper=el('div',{className:'custody-report-result'});
   var output=el('div',{className:'custody-aggregate-output'});wrapper.appendChild(output);contentHost.appendChild(wrapper);
   renderAggregateReport(output);
   return;
  }
  var panelCard=card('كشف حركة العهد','حدد موظفاً واحداً أو عدة موظفين أو اختر جميع الموظفين لإعداد كشف مستقل لكل موظف.');
  var picker=makeReportEmployeePicker();
  var dateGrid=el('div',{className:'custody-form'});
  var from=el('input',{type:'date'}),to=el('input',{type:'date'});
  function dateField(label,input){var field=el('label',{className:'custody-field'});field.appendChild(el('span',{text:label}));field.appendChild(input);dateGrid.appendChild(field)}
  dateField('من تاريخ (اختياري)',from);dateField('إلى تاريخ (اختياري)',to);
  var actions=el('div',{className:'custody-actions'});
  var output=el('div',{className:'custody-statement-output'});
  var statements=[];
  var generate=button('إعداد كشف الحركة',async function(){
   var ids=picker.getIds();
   if(!ids.length){setNotice('حدد موظفاً واحداً أو أكثر، أو استخدم زر «تحديد جميع الموظفين».','error');picker.focus();return}
   generate.disabled=true;setNotice('جارٍ إعداد كشف الحركة للموظفين المحددين…');
   try{
    var request={command:'employee_statements',employeeIds:ids,fromDate:from.value,toDate:to.value};
    if(picker.isAll())request.allEmployees=true;
    var result=await api(request);statements=result.statements||[];
    renderAnalyticalStatements(statements,output);
    setNotice('تم إعداد كشف الحركة لعدد '+statements.length+' موظف.','success');
   }catch(error){setNotice(error.message||'تعذّر إعداد الكشف التحليلي.','error')}
   finally{generate.disabled=false}
  },'primary');
    actions.appendChild(generate);
  panelCard.appendChild(picker.element);panelCard.appendChild(dateGrid);panelCard.appendChild(actions);panelCard.appendChild(output);
  contentHost.appendChild(panelCard);

  var financialCard=card('كشف إجمالي مبالغ جميع الموظفين','كشف مالي مختصر يعرض مبالغ العهد حسب الموظف والعملة، دون تفاصيل الأصناف أو الكميات.');
  var financialOptions=el('div',{className:'custody-financial-aggregate-controls'});
  var ignoreZero=el('input',{type:'checkbox'});
  var ignoreZeroLabel=el('label',{className:'custody-financial-zero-option'});
  ignoreZeroLabel.appendChild(ignoreZero);
  ignoreZeroLabel.appendChild(el('span',{text:'تجاهل الموظفين ذوي الأرصدة الصفرية'}));
  financialOptions.appendChild(ignoreZeroLabel);
  financialOptions.appendChild(el('small',{className:'custody-muted',text:'عند تفعيل الخيار، يتم استبعاد الموظف فقط إذا لم يكن لديه أي رصيد قائم في جميع العملات.'}));
  var financialOutput=el('div',{className:'custody-financial-aggregate-output'});
  var financialGenerate=button('إعداد الكشف الإجمالي المالي',async function(){
   financialGenerate.disabled=true;
   financialGenerate.textContent='جارٍ إعداد الكشف…';
   try{await renderFinancialAggregateReport(financialOutput,ignoreZero.checked)}
   finally{financialGenerate.disabled=false;financialGenerate.textContent='إعداد الكشف الإجمالي المالي'}
  },'primary');
  financialOptions.appendChild(financialGenerate);
  financialCard.appendChild(financialOptions);
  financialCard.appendChild(financialOutput);
  contentHost.appendChild(financialCard);
 }
 showMode('movement');panel.appendChild(root);
}
function auditEntityLabel(entity){
 return {employees:"موظف",items:"صنف",documents:"سند عهدة",permissions:"صلاحيات مستخدم",settings:"إعدادات الطباعة"}[entity]||"سجل";
}
function auditRecordLabel(event){
 var data=event.after||event.before||{},entity=event.entity;
 if(entity==="employees")return "الموظف: "+(data.employeeName||"غير محدد")+" — الرقم الوظيفي: "+(data.employeeNo||event.recordId);
 if(entity==="items")return "الصنف: "+(data.itemName||"غير محدد")+" — الكود: "+(data.itemCode||event.recordId);
 if(entity==="documents"){
  var type={issue:"تسليم",return:"إرجاع",transfer:"نقل"}[data.docType]||"عهدة";
  var employee=(state.data.employees||[]).find(function(x){return x.id===data.employeeId});
  var from=(state.data.employees||[]).find(function(x){return x.id===data.fromEmployeeId});
  var to=(state.data.employees||[]).find(function(x){return x.id===data.toEmployeeId});
  var who=data.docType==="transfer"?((from&&from.employeeName)||data.fromEmployeeId||"—")+" ← "+((to&&to.employeeName)||data.toEmployeeId||"—"):((employee&&employee.employeeName)||data.employeeId||"—");
  return "سند "+type+" رقم "+(data.documentNo||event.recordId)+" — "+who;
 }
 if(entity==="permissions")return "مستخدم: "+(event.recordId||"غير محدد");
 return event.recordId||"—";
}
function auditOperationLabel(event){
 var data=event.after||event.before||{},type={issue:"صرف عهدة",return:"توريد عهدة",transfer:"نقل عهدة",disposal:"إتلاف عهدة"}[data.docType]||"";
 if(event.action==="created"){
  if(event.entity==="employees")return "إضافة موظف جديد";
  if(event.entity==="items")return "إضافة صنف جديد";
  if(event.entity==="documents")return "إنشاء سند "+type;
  return "إنشاء "+auditEntityLabel(event.entity);
 }
 if(event.action==="updated"){
  if(event.entity==="employees")return "تعديل بيانات موظف";
  if(event.entity==="items")return "تعديل بيانات صنف";
  if(event.entity==="documents")return "تعديل مسودة سند "+type;
  return "تعديل بيانات "+auditEntityLabel(event.entity);
 }
 if(event.action==="imported_created")return "استيراد "+auditEntityLabel(event.entity)+" جديد من Excel";
 if(event.action==="imported_updated")return "تحديث بيانات "+auditEntityLabel(event.entity)+" من Excel";
 if(event.action==="deleted")return "حذف منطقي لـ "+auditEntityLabel(event.entity);
 if(event.action==="restored")return "استعادة "+auditEntityLabel(event.entity)+" من المحذوفات";
 if(event.action==="approved")return "اعتماد سند "+type;
 if(event.action==="approval_revoked_for_correction")return "إلغاء اعتماد وإعادة سند "+type+" للتعديل";
 if(event.action==="cancelled")return "إلغاء سند "+type;
 if(event.action==="permissions")return "تعديل صلاحيات مستخدم";
 return "عملية على "+auditEntityLabel(event.entity);
}
async function renderAudit(){
 var node=card('سجل التدقيق','يوضح نوع السجل وبيانه والعملية المحددة ومن نفذها ووقت التنفيذ وسببها.');
 if(!can('audit.view')&&!isAdmin()){node.appendChild(el('p',{className:'custody-empty',text:'ليس لديك صلاحية عرض سجل التدقيق.'}));panel.appendChild(node);return}
 var res=await api({command:'audit'});state.audit=res.events||[];
 var rows=state.audit.map(function(x){
  var details=el('details');details.appendChild(el('summary',{text:'عرض القيم قبل / بعد'}));
  var pre=el('pre',{text:JSON.stringify({before:x.before,after:x.after},null,2)});
  pre.style.cssText='max-width:520px;max-height:260px;overflow:auto;white-space:pre-wrap;direction:ltr;text-align:left;font-size:.72rem;background:var(--bg);padding:.6rem;border-radius:8px';
  details.appendChild(pre);
  return [auditEntityLabel(x.entity),auditRecordLabel(x),auditOperationLabel(x),x.actorName,fmt(x.at),x.reason||'—',details];
 });
 node.appendChild(table(['نوع السجل','بيان السجل','العملية بالتفصيل','منفذ العملية','التاريخ والوقت','السبب','التغييرات المسجلة'],rows));
 panel.appendChild(node);
}
async function openCustodyPurgeDialog(){
 if(!isAdmin()){setNotice('هذه العملية متاحة لمدير النظام فقط.','error');return}
 var preview;
 try{preview=await api({command:'purge_preview'})}
 catch(error){setNotice('تعذّر فحص بيانات وحدة العهد: '+error.message,'error');return}
 var summary=preview.summary||{},records=summary.records||{};
 var dialog=el('dialog',{className:'custody-dialog custody-purge-dialog'});
 var form=el('form',{className:'custody-card'});
 form.noValidate=true;
 form.appendChild(el('h2',{text:'مسح جميع بيانات إدارة العهد'}));
 form.appendChild(el('p',{className:'custody-notice error',text:'تحذير: هذه العملية تمسح نهائياً السجلات النشطة والمحذوفة وسجل الحركات السابق وصلاحيات المستخدمين، ثم تعيد ترقيم السندات من البداية لكل سنة. لا يمكن التراجع عن هذا المسح.'}));
 var rows=['employees','items','documents'].map(function(kind){
  var labels={employees:'الموظفون',items:'الأصناف',documents:'سندات العهد'};
  var item=records[kind]||{};
  return [labels[kind],item.active||0,item.deleted||0,item.total||0];
 });
 form.appendChild(table(['نوع البيانات','نشطة','محذوفة','الإجمالي'],rows));
 form.appendChild(el('p',{className:'custody-muted',text:'أحداث التدقيق الحالية: '+(summary.auditEvents||0)+' — سجلات صلاحيات المستخدمين: '+(summary.permissionGrants||0)+'. سيُمسح سجل التدقيق الحالي، ويُحتفظ بحدث واحد فقط يثبت تنفيذ إعادة التهيئة دون الاحتفاظ بتفاصيل السجلات السابقة.'}));
 form.appendChild(el('p',{text:'للتأكيد، اكتب العبارة التالية كما هي: مسح جميع بيانات العهد'}));
 var phrase=el('input',{type:'text',autocomplete:'off',placeholder:'اكتب: مسح جميع بيانات العهد'});
 var reason=el('textarea',{rows:'3',placeholder:'سبب إعادة التهيئة (3 أحرف على الأقل)'});
 var formNotice=el('div',{className:'custody-notice custody-inline-notice',role:'alert'});formNotice.hidden=true;
 form.appendChild(el('label',{className:'custody-field'},[el('span',{text:'عبارة التأكيد'}),phrase]));
 form.appendChild(el('label',{className:'custody-field'},[el('span',{text:'سبب المسح'}),reason]));
 form.appendChild(formNotice);
 var actions=el('div',{className:'custody-actions'});
 var submit=el('button',{type:'submit',className:'danger'},['مسح جميع البيانات نهائياً']);
 var cancel=button('إلغاء',function(){dialog.close();dialog.remove()});
 actions.appendChild(submit);actions.appendChild(cancel);form.appendChild(actions);
 dialog.appendChild(form);D.body.appendChild(dialog);
 form.addEventListener('submit',async function(event){
  event.preventDefault();
  if(phrase.value.trim()!=='مسح جميع بيانات العهد'){
   setInlineNotice(formNotice,'يرجى كتابة عبارة التأكيد بصورة مطابقة تماماً قبل المسح.','error');phrase.focus();return;
  }
  if(reason.value.trim().length<3){
   setInlineNotice(formNotice,'يرجى إدخال سبب لإعادة التهيئة لا يقل عن 3 أحرف.','error');reason.focus();return;
  }
  submit.disabled=true;submit.textContent='جارٍ مسح البيانات...';
  try{
   var result=await api({command:'purge_all',confirmation:phrase.value.trim(),reason:reason.value.trim()});
   dialog.close();dialog.remove();
   state.includeDeleted=false;state.tab='dashboard';
   state.documentFilter='';syncCustodyNavigation();
   await refresh();
   setNotice('تم مسح جميع بيانات وحدة العهد بنجاح. تم حذف '+result.deletedRecords+' سجل وإعادة ضبط تسلسل كل سنة ليبدأ من 000001.','success');
  }catch(error){
   setInlineNotice(formNotice,'تعذّر تنفيذ المسح: '+(error.message||'يرجى مراجعة المتطلبات والمحاولة مجدداً.'),'error');
   submit.disabled=false;submit.textContent='مسح جميع البيانات نهائياً';
  }
 });
 dialog.addEventListener('close',function(){dialog.remove()});
 dialog.showModal();
}
async function renderPrintSettings(){
 var node=card('بيانات ترويسة الطباعة','أدخل بيانات الجهة وارفع الشعار الذي سيظهر أعلى تقارير العهد عند الطباعة. هذه البيانات مشتركة لكل مستخدمي وحدة العهد.');
 if(!isAdmin()){
  node.appendChild(el('p',{className:'custody-empty',text:'تعديل بيانات الترويسة متاح لمدير النظام فقط.'}));
  panel.appendChild(node);return;
 }
 var loaded;
 try{loaded=await api({command:'print_header_get'});state.printHeader=loaded.printHeader||{}}
 catch(error){node.appendChild(el('div',{className:'custody-notice error',text:error.message||'تعذّر تحميل بيانات الترويسة.'}));panel.appendChild(node);return}
 var saved=state.printHeader||{};
 var form=el('div',{className:'custody-print-settings-form'});
 var fields={};
 function addTextField(key,label,placeholder,value){
  var wrap=el('label',{className:'custody-field custody-print-settings-field'});
  wrap.appendChild(el('span',{text:label}));
  var input=el('input',{type:'text',maxlength:key==='address'?'240':key==='footerNote'?'240':'180',placeholder:placeholder||'',value:value||''});
  wrap.appendChild(input);form.appendChild(wrap);fields[key]=input;
 }
 function addAreaField(key,label,placeholder,value){
  var wrap=el('label',{className:'custody-field custody-print-settings-field custody-print-settings-wide'});
  wrap.appendChild(el('span',{text:label}));
  var area=D.createElement('textarea');area.rows=2;area.maxLength=240;area.placeholder=placeholder||'';area.value=value||'';
  wrap.appendChild(area);form.appendChild(wrap);fields[key]=area;
 }
 addTextField('companyName','اسم الشركة / الجهة','اكتب الاسم الذي يظهر أعلى التقرير',saved.companyName);
 addTextField('subtitle','السطر التعريفي','مثال: الإدارة المالية أو اسم المصنع',saved.subtitle);
 addAreaField('address','العنوان','المدينة، الشارع، الموقع أو أي بيانات تعريفية',saved.address);
 addTextField('phone','رقم الهاتف','رقم التواصل',saved.phone);
 addTextField('email','البريد الإلكتروني','البريد الرسمي',saved.email);
 addTextField('registration','رقم السجل أو الرقم الضريبي','اختياري',saved.registration);
 addAreaField('footerNote','ملاحظة إضافية','تظهر ضمن بيانات الترويسة قبل محتوى التقرير',saved.footerNote);

 var logoCard=el('section',{className:'custody-logo-settings'});
 logoCard.appendChild(el('h3',{text:'شعار الشركة'}));
 logoCard.appendChild(el('p',{className:'custody-muted',text:'ارفع صورة PNG أو JPG أو WEBP. الحد الأقصى 650 كيلوبايت. ستظهر الصورة في ترويسة الكشف عند الطباعة.'}));
 var logoRow=el('div',{className:'custody-logo-settings-row'});
 var preview=el('div',{className:'custody-logo-preview'});
 var previewImage=D.createElement('img');previewImage.alt='معاينة شعار الجهة';previewImage.hidden=!saved.logoDataUrl;
 if(saved.logoDataUrl)previewImage.src=saved.logoDataUrl;
 var empty=el('span',{text:'لا يوجد شعار مرفوع'});empty.hidden=!!saved.logoDataUrl;
 preview.appendChild(previewImage);preview.appendChild(empty);
 var upload=el('label',{className:'custody-logo-upload custody-field'});
 upload.appendChild(el('span',{text:'اختيار صورة الشعار'}));
 var fileInput=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp'});
 upload.appendChild(fileInput);
 var uploadHint=el('small',{className:'custody-muted',text:'الصيغ المدعومة: PNG / JPG / WEBP'});
 upload.appendChild(uploadHint);
 logoRow.appendChild(preview);logoRow.appendChild(upload);logoCard.appendChild(logoRow);
 var logoActions=el('div',{className:'custody-actions'});
 var removeLogo=button('إزالة الشعار',function(){
  currentLogo='';fileInput.value='';previewImage.removeAttribute('src');previewImage.hidden=true;empty.hidden=false;
 },'secondary');
 logoActions.appendChild(removeLogo);logoCard.appendChild(logoActions);
 var currentLogo=saved.logoDataUrl||'';
 fileInput.addEventListener('change',function(){
  var file=fileInput.files&&fileInput.files[0];if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)){
   setNotice('صيغة الشعار غير مدعومة. استخدم PNG أو JPG أو WEBP.','error');fileInput.value='';return;
  }
  if(file.size>650*1024){
   setNotice('حجم الشعار يتجاوز 650 كيلوبايت. اختر صورة أصغر.','error');fileInput.value='';return;
  }
  var reader=new FileReader();
  reader.onload=function(){
   currentLogo=String(reader.result||'');
   previewImage.src=currentLogo;previewImage.hidden=false;empty.hidden=true;
   setNotice('تم تجهيز معاينة الشعار. اضغط حفظ الإعدادات لاعتماده.','success');
  };
  reader.onerror=function(){setNotice('تعذرت قراءة صورة الشعار.','error');fileInput.value=''};
  reader.readAsDataURL(file);
 });
 node.appendChild(form);node.appendChild(logoCard);
 var note=el('div',{className:'custody-notice',text:'ملاحظة: لن يتغير شكل مركز الأدوات أو ثيمه؛ هذه البيانات خاصة بترويسة التقارير المطبوعة فقط.'});
 node.appendChild(note);
 var status=el('div',{className:'custody-muted custody-print-settings-status',text:saved.updatedAt?'آخر تحديث: '+fmt(saved.updatedAt):'لم تُحفظ ترويسة مخصصة بعد.'});
 node.appendChild(status);
 var save=button('حفظ بيانات الترويسة والشعار',async function(){
  save.disabled=true;save.textContent='جارٍ حفظ بيانات الترويسة…';
  var payload={};
  Object.keys(fields).forEach(function(key){payload[key]=String(fields[key].value||'').trim()});
  payload.logoDataUrl=currentLogo;
  try{
   var result=await api({command:'print_header_save',printHeader:payload});
   state.printHeader=result.printHeader||payload;
   status.textContent='تم الحفظ مركزياً — آخر تحديث: '+fmt(state.printHeader.updatedAt);
   setNotice('تم حفظ بيانات الترويسة والشعار. ستظهر في تقارير الطباعة للمستخدمين المخولين.','success');
  }catch(error){setNotice(error.message||'تعذّر حفظ بيانات الترويسة.','error')}
  finally{save.disabled=false;save.textContent='حفظ بيانات الترويسة والشعار'}
 },'primary');
 node.appendChild(el('div',{className:'custody-actions'},[save]));
 panel.appendChild(node);
}
async function renderPermissions(){
 var node=card('صلاحيات وحدة العهد','مدير النظام وحده يستطيع منح وسحب صلاحيات الإضافة والتعديل والحذف والاعتماد.');
 if(!isAdmin()){node.appendChild(el('p',{className:'custody-empty',text:'هذه الشاشة متاحة لمدير النظام فقط.'}));panel.appendChild(node);return}
 var dir=await api({command:'directory'});state.directory=dir.users||[];
 var saved=await api({command:'permissions'});state.permissions=saved.permissions||[];state.catalog=saved.catalog||[];
 var select=el('select');select.appendChild(el('option',{value:'',text:'اختر المستخدم'}));
 state.directory.forEach(u=>{var key=u.internal?'i:'+u.username:'f:'+u.uid;select.appendChild(el('option',{value:key,text:u.displayName+' — '+(u.department||u.email||u.username)}))});
 var holder=el('div',{className:'custody-form'}),label=el('label',{className:'custody-field'});label.appendChild(el('span',{text:'المستخدم'}));label.appendChild(select);holder.appendChild(label);node.appendChild(holder);
 var checks=el('div',{className:'custody-permission-grid'});node.appendChild(checks);
 function paintChecks(){checks.textContent='';var chosen=state.permissions.find(x=>x.actorKey===select.value);var current=chosen?chosen.permissions:[];state.catalog.forEach(p=>{if(p==='permissions.manage')return;var w=el('label',{className:'custody-permission'}),c=el('input',{type:'checkbox',value:p});c.checked=current.includes(p);w.appendChild(c);w.appendChild(el('span',{text:PERM_LABELS[p]||p}));checks.appendChild(w)})}
 select.addEventListener('change',paintChecks);
 var save=button('حفظ صلاحيات المستخدم',async function(){if(!select.value){setNotice('اختر مستخدماً أولاً.','error');return}var u=state.directory.find(x=>(x.internal?'i:'+x.username:'f:'+x.uid)===select.value);var selected=$$('input[type=checkbox]',checks).filter(x=>x.checked).map(x=>x.value);try{await api({command:'set_permissions',targetKey:select.value,targetName:u?u.displayName:select.value,permissions:selected});await renderPermissionsRefresh();setNotice('تم تحديث صلاحيات المستخدم.','success')}catch(e){setNotice(e.message,'error')}},'primary');
 node.appendChild(el('div',{className:'custody-actions'},[save]));if(select.value)paintChecks();panel.appendChild(node);
 var resetCard=card('إعادة تهيئة وحدة العهد','خيار خاص بمدير النظام لمسح جميع البيانات وبدء سجل جديد.');
 resetCard.appendChild(el('p',{className:'custody-muted',text:'يشمل الموظفين والأصناف والسندات النشطة والمحذوفة وسجل التدقيق وصلاحيات الأعضاء والعدادات السنوية. يتطلب كتابة عبارة تأكيد وسبب للمسح.'}));
 resetCard.appendChild(el('div',{className:'custody-actions'},[
  button('مسح جميع بيانات العهد',openCustodyPurgeDialog,'danger')
 ]));
 panel.appendChild(resetCard);
}
async function renderPermissionsRefresh(){await refresh();state.tab='permissions';await renderTab()}
async function renderTab(){
 panel.textContent='';
 if(!state.data)return;
 if(state.tab==='dashboard')await renderDashboard();
 else if(state.tab==='employees')await renderEmployees();
 else if(state.tab==='items')await renderItems();
 else if(state.tab==='documents')await renderDocuments();
 else if(state.tab==='reports')await renderReports();
 else if(state.tab==='audit')await renderAudit();
 else if(state.tab==='permissions')await renderPermissions();
 else if(state.tab==='printSettings')await renderPrintSettings();
}
async function refresh(){
 var data=await api({command:'bootstrap'});state.data=data;
 $('#custody-user').textContent=data.actor.name||'المستخدم';$('#custody-role').textContent=data.actor.isAdmin?'مدير النظام':'مستخدم بوحدة العهد';
 $$('[data-tab="audit"]').forEach(function(b){b.hidden=!data.canViewAudit});
 $$('[data-tab="permissions"]').forEach(function(b){b.hidden=!data.canManagePermissions});
 $$('[data-tab="printSettings"]').forEach(function(b){b.hidden=!data.canManagePermissions});
 var summary=data.summary||{},counts={submitted:summary.submittedDocuments||0,returned:summary.returnedDocuments||0,draft:summary.draftDocuments||0,approved:summary.approvedDocuments||0};
 $$('[data-count-for]').forEach(function(b){var value=counts[b.dataset.countFor]||0;b.textContent=String(value);b.hidden=value===0});
 syncCustodyNavigation();
 await renderTab();
}
Array.prototype.forEach.call(D.querySelectorAll('#custody-tabs button'),function(b){b.addEventListener('click',function(){openCustodyTab(b.dataset.tab,b.dataset.filter||'')})});
var menuToggle=$('#custody-menu-toggle'),sidebarBackdrop=$('#custody-sidebar-backdrop'),custodyShell=$('#custody-shell');
if(menuToggle&&custodyShell)menuToggle.addEventListener('click',function(){
 if(window.innerWidth<=760){custodyShell.classList.toggle('is-open');menuToggle.setAttribute('aria-expanded',custodyShell.classList.contains('is-open')?'true':'false')}
 else{custodyShell.classList.toggle('is-collapsed');menuToggle.setAttribute('aria-expanded',custodyShell.classList.contains('is-collapsed')?'false':'true')}
});
if(sidebarBackdrop&&custodyShell)sidebarBackdrop.addEventListener('click',function(){custodyShell.classList.remove('is-open');if(menuToggle)menuToggle.setAttribute('aria-expanded','false')});
window.addEventListener('resize',function(){if(window.innerWidth>760&&custodyShell)custodyShell.classList.remove('is-open')});
$('#custody-refresh').addEventListener('click',async function(){try{await refresh();setNotice('تم تحديث البيانات.','success')}catch(e){setNotice(e.message,'error')}});
(async function init(){try{if(!TG.loggedIn()){setNotice('سجّل الدخول إلى مركز الأدوات أولاً.','error');return}await refresh();app.hidden=false;notice.hidden=true}catch(e){setNotice(e.message,'error')}})();
})();