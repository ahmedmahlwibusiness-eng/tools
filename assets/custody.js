(function(){
'use strict';
var TG=window.TG, D=document, $=function(s,c){return(c||D).querySelector(s)}, $$=function(s,c){return Array.prototype.slice.call((c||D).querySelectorAll(s))};
var panel=$('#custody-panel'),notice=$('#custody-notice'),app=$('#custody-app');
if(!TG||!panel||!notice||!app)return;
var base=String((TG.C||{})['رابط خادم الذكاء الاصطناعي']||'').replace(/\/+$/,'');
var state={tab:'dashboard',data:null,audit:[],directory:[],permissions:[],catalog:[],selectedUser:'',includeDeleted:false};
var PERM_LABELS={
 'employees.view':'عرض الموظفين','employees.add':'إضافة الموظفين','employees.edit':'تعديل الموظفين','employees.delete':'حذف الموظفين',
 'items.view':'عرض الأصناف','items.add':'إضافة الأصناف','items.edit':'تعديل الأصناف','items.delete':'حذف الأصناف',
 'documents.view':'عرض حركات العهد','documents.add':'إضافة سندات العهد','documents.edit':'تعديل المسودات',
 'documents.delete':'حذف مستندات (غير معتمد)','documents.approve':'اعتماد السندات','documents.cancel':'إلغاء السندات',
 'reports.view':'عرض التقارير','audit.view':'عرض سجل التدقيق','permissions.manage':'إدارة الصلاحيات'
};
function setNotice(message,kind){notice.textContent=message;notice.className='custody-notice'+(kind?' '+kind:'')}
function el(tag,attrs,children){var n=D.createElement(tag);Object.keys(attrs||{}).forEach(function(k){if(k==='text')n.textContent=attrs[k];else if(k==='className')n.className=attrs[k];else n.setAttribute(k,attrs[k])});(children||[]).forEach(function(x){n.appendChild(typeof x==='string'?D.createTextNode(x):x)});return n}
function safe(value){return value==null?'':String(value)}
function fmt(value){if(!value)return'—';try{return new Date(value).toLocaleString('ar-YE')}catch(e){return safe(value)}}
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
 return n;
}
function statusPill(record){var label=record.isDeleted?'محذوف':record.status==='approved'?'معتمد':record.status==='cancelled'?'ملغى':record.status==='draft'?'مسودة':'نشط';return el('span',{className:'custody-pill '+(record.isDeleted||record.status==='cancelled'?'cancelled':record.status==='draft'?'pending':'')},[label])}
function showForm(title,fields,initial,onSave){
 var dialog=el('dialog',{className:'custody-dialog'}),form=el('form',{className:'custody-card'});form.appendChild(el('h2',{text:title}));
 var controls={};var grid=el('div',{className:'custody-form'});
 fields.forEach(function(f){var wrap=el('label',{className:'custody-field'});wrap.appendChild(el('span',{text:f.label}));var input;
 if(f.options){input=el('select',{name:f.key});f.options.forEach(function(o){input.appendChild(el('option',{value:o.value,text:o.label}))})}
 else{input=el(f.multiline?'textarea':'input',{name:f.key,type:f.type||'text'});if(f.max)input.maxLength=f.max}
 input.value=safe(initial&&initial[f.key]!==undefined?initial[f.key]:f.value||'');if(f.required)input.required=true;wrap.appendChild(input);grid.appendChild(wrap);controls[f.key]=input});
 form.appendChild(grid);var actions=el('div',{className:'custody-actions'});var save=el('button',{type:'submit',className:'primary'},['حفظ']);var cancel=el('button',{type:'button'},['إلغاء']);cancel.addEventListener('click',function(){dialog.close();dialog.remove()});actions.appendChild(save);actions.appendChild(cancel);form.appendChild(actions);dialog.appendChild(form);D.body.appendChild(dialog);
 form.addEventListener('submit',async function(e){e.preventDefault();var data={};Object.keys(controls).forEach(function(k){data[k]=controls[k].type==='checkbox'?controls[k].checked:controls[k].value});save.disabled=true;try{await onSave(data);dialog.close();dialog.remove()}catch(err){setNotice(err.message,'error');save.disabled=false}});
 dialog.addEventListener('close',function(){dialog.remove()});dialog.showModal();
}
function renderDashboard(){
 var node=card('لوحة المعلومات','ملخص السجلات المتاحة لحسابك.');
 var m=el('div',{className:'custody-metrics'});
 var s=state.data.summary||{};m.appendChild(metric('الموظفون',s.employees||0));m.appendChild(metric('الأصناف',s.items||0));m.appendChild(metric('سندات العهد',s.documents||0));m.appendChild(metric('السندات المعتمدة',s.approvedDocuments||0));m.appendChild(metric('المسودات',s.draftDocuments||0));node.appendChild(m);
 node.appendChild(el('p',{className:'custody-muted',text:'تظهر بيانات هذه الوحدة وفق صلاحيات حسابك. عمليات الإضافة والتعديل والحذف والاعتماد تتطلب تفويضاً مستقلاً من مدير النظام.'}));
 panel.appendChild(node);
}
function recordActions(kind,r){
 var box=el('div',{className:'custody-actions'});
 if(r.isDeleted){
  if(isAdmin())box.appendChild(button('استعادة',async function(){if(!confirm('استعادة هذا السجل إلى القوائم النشطة؟'))return;try{await api({command:'restore',entity:kind,id:r.id});await renderTab();setNotice('تمت استعادة السجل.','success')}catch(e){setNotice(e.message,'error')}},'primary'));
  return box;
 }
 if((kind==='employees'||kind==='items')&&can(kind+'.edit'))box.appendChild(button('تعديل',function(){editRecord(kind,r)}));
 if((kind==='employees'||kind==='items')&&can(kind+'.delete'))box.appendChild(button('حذف',async function(){var reason=prompt('اكتب سبب حذف السجل:');if(reason===null)return;try{await api({command:'delete',entity:kind,id:r.id,reason:reason});await refresh();setNotice('تم حذف السجل من القوائم مع الاحتفاظ بأثره.','success')}catch(e){setNotice(e.message,'error')}},'danger'));
 if(kind==='documents'&&r.status==='draft'&&can('documents.delete'))box.appendChild(button('حذف المسودة',async function(){var reason=prompt('اكتب سبب حذف مسودة السند:');if(reason===null)return;try{await api({command:'delete',entity:'documents',id:r.id,reason:reason});await refresh();setNotice('تم حذف المسودة مع الاحتفاظ بأثرها.','success')}catch(e){setNotice(e.message,'error')}},'danger'));
 if(kind==='documents'&&r.status==='draft'&&can('documents.approve'))box.appendChild(button('اعتماد',async function(){try{await api({command:'approve',id:r.id});await refresh();setNotice('تم اعتماد السند.','success')}catch(e){setNotice(e.message,'error')}},'primary'));
 if(kind==='documents'&&(r.status==='draft'||r.status==='approved')&&can('documents.cancel'))box.appendChild(button('إلغاء',async function(){var reason=prompt('سبب الإلغاء إلزامي:');if(reason===null)return;try{await api({command:'cancel',id:r.id,reason:reason});await refresh();setNotice('تم إلغاء السند وتسجيل السبب.','success')}catch(e){setNotice(e.message,'error')}},'danger'));
 return box;
}
function editRecord(kind,r){
 if(kind==='employees')showForm('تعديل بيانات الموظف',[
  {key:'employeeNo',label:'رقم الموظف',required:true},{key:'employeeName',label:'اسم الموظف',required:true},
  {key:'department',label:'القسم'},{key:'jobTitle',label:'المسمى الوظيفي'},{key:'branch',label:'الفرع'},
  {key:'employmentStatus',label:'الحالة الوظيفية',options:['على رأس العمل','منقول','منتهي الخدمة','موقوف'].map(x=>({label:x,value:x}))},
  {key:'hireDate',label:'تاريخ التعيين',type:'date'},{key:'phone',label:'الهاتف'},{key:'notes',label:'ملاحظات',multiline:true}
 ],r,async function(data){await api({command:'update',entity:kind,id:r.id,data:data});await refresh();setNotice('تم تعديل بيانات الموظف.','success')});
 else if(kind==='items')showForm('تعديل بيانات الصنف',[
  {key:'itemCode',label:'كود الصنف',required:true},{key:'itemName',label:'اسم الصنف',required:true},
  {key:'category',label:'التصنيف'},{key:'unit',label:'وحدة القياس',required:true},{key:'referenceValue',label:'السعر المرجعي',type:'number'},
  {key:'currency',label:'العملة',options:[{label:'غير محددة',value:''},{label:'ريال يمني YER',value:'YER'},{label:'ريال سعودي SAR',value:'SAR'}]},
  {key:'description',label:'الوصف',multiline:true},{key:'notes',label:'ملاحظات',multiline:true}
 ],r,async function(data){await api({command:'update',entity:kind,id:r.id,data:data});await refresh();setNotice('تم تعديل الصنف.','success')});
}
async function renderEmployees(){
 var listing=await api({command:'list',entity:'employees',includeDeleted:state.includeDeleted===true});state.data.employees=listing.records||[];
 var section=card('دليل الموظفين','رقم الموظف هو مفتاح المطابقة، ولا يعتمد النظام على الاسم كمفتاح.');
 if(isAdmin())section.querySelector('.custody-card-head').appendChild(button(state.includeDeleted?'عرض السجلات النشطة':'عرض السجلات المحذوفة',async function(){state.includeDeleted=!state.includeDeleted;await renderTab()}));
 if(can('employees.add')&&!state.includeDeleted)section.querySelector('.custody-card-head').appendChild(button('إضافة موظف',function(){showForm('إضافة موظف',[
 {key:'employeeNo',label:'رقم الموظف',required:true},{key:'employeeName',label:'اسم الموظف',required:true},
 {key:'department',label:'القسم'},{key:'jobTitle',label:'المسمى الوظيفي'},{key:'branch',label:'الفرع'},
 {key:'employmentStatus',label:'الحالة الوظيفية',value:'على رأس العمل',options:['على رأس العمل','منقول','منتهي الخدمة','موقوف'].map(x=>({label:x,value:x}))},
 {key:'hireDate',label:'تاريخ التعيين',type:'date'},{key:'phone',label:'الهاتف'},{key:'notes',label:'ملاحظات',multiline:true}
 ],{},async function(data){await api({command:'create',entity:'employees',data:data});await refresh();setNotice('تمت إضافة الموظف.','success')} )},'primary'));
 var rows=(state.data.employees||[]).map(function(r){return [r.employeeNo,r.employeeName,r.department,r.jobTitle,r.employmentStatus,meta(r),recordActions('employees',r)]});
 section.appendChild(table(['رقم الموظف','اسم الموظف','القسم','المسمى الوظيفي','الحالة','تتبع السجل','الإجراءات'],rows));panel.appendChild(section);
}
async function renderItems(){
 var listing=await api({command:'list',entity:'items',includeDeleted:state.includeDeleted===true});state.data.items=listing.records||[];
 var section=card('دليل الأصناف','كود الصنف فريد. يمكن ترك السعر المرجعي فارغاً وتحديد القيمة عند تسليم العهدة.');
 if(isAdmin())section.querySelector('.custody-card-head').appendChild(button(state.includeDeleted?'عرض السجلات النشطة':'عرض السجلات المحذوفة',async function(){state.includeDeleted=!state.includeDeleted;await renderTab()}));
 if(can('items.add')&&!state.includeDeleted)section.querySelector('.custody-card-head').appendChild(button('إضافة صنف',function(){showForm('إضافة صنف',[
 {key:'itemCode',label:'كود الصنف',required:true},{key:'itemName',label:'اسم الصنف',required:true},
 {key:'category',label:'التصنيف'},{key:'unit',label:'وحدة القياس',required:true},{key:'referenceValue',label:'السعر المرجعي',type:'number'},
 {key:'currency',label:'العملة',options:[{label:'غير محددة',value:''},{label:'ريال يمني YER',value:'YER'},{label:'ريال سعودي SAR',value:'SAR'}]},
 {key:'description',label:'الوصف',multiline:true},{key:'notes',label:'ملاحظات',multiline:true}
 ],{},async function(data){data.requiresSerial=false;await api({command:'create',entity:'items',data:data});await refresh();setNotice('تمت إضافة الصنف.','success')})},'primary'));
 var rows=(state.data.items||[]).map(function(r){return [r.itemCode,r.itemName,r.category,r.unit,r.referenceValue==null?'—':r.referenceValue,r.currency||'—',meta(r),recordActions('items',r)]});
 section.appendChild(table(['كود الصنف','اسم الصنف','التصنيف','الوحدة','السعر المرجعي','العملة','تتبع السجل','الإجراءات'],rows));panel.appendChild(section);
}
async function renderDocuments(){
 var listing=await api({command:'list',entity:'documents',includeDeleted:state.includeDeleted===true});state.data.documents=listing.records||[];
 var section=card('حركات العهد','التسليم والإرجاع والنقل تُحفظ كمسودات ثم تعتمد بصلاحية مستقلة.');
 if(isAdmin())section.querySelector('.custody-card-head').appendChild(button(state.includeDeleted?'عرض السجلات النشطة':'عرض السجلات المحذوفة',async function(){state.includeDeleted=!state.includeDeleted;await renderTab()}));
 if(can('documents.add')&&!state.includeDeleted)section.querySelector('.custody-card-head').appendChild(button('إنشاء سند',createDocument,'primary'));
 var rows=(state.data.documents||[]).map(function(r){
  var emp=(state.data.employees||[]).find(x=>x.id===r.employeeId);
  var fromEmp=(state.data.employees||[]).find(x=>x.id===r.fromEmployeeId);
  var toEmp=(state.data.employees||[]).find(x=>x.id===r.toEmployeeId);
  var kind={issue:'تسليم',return:'إرجاع',transfer:'نقل',inventory:'جرد'}[r.docType]||r.docType;
  var employeeLabel=r.docType==='transfer'?((fromEmp&&fromEmp.employeeName)||'—')+' ← '+((toEmp&&toEmp.employeeName)||'—'):((emp&&emp.employeeName)||'—');
  return [r.documentNo||r.id.slice(0,14),r.date,kind,employeeLabel,String((r.items||[]).length)+' صنف',statusPill(r),meta(r),recordActions('documents',r)];
 });
 section.appendChild(table(['رقم المرجع','التاريخ','النوع','الموظف','التفاصيل','الحالة','تتبع السجل','الإجراءات'],rows));panel.appendChild(section);
}
function createDocument(){
 var employees=state.data.employees||[],items=state.data.items||[];
 if(!employees.length||!items.length){setNotice('أدخل الموظفين والأصناف أولاً قبل إنشاء سند.','error');return}
 var dialog=el('dialog',{className:'custody-dialog'}),form=el('form',{className:'custody-card'});form.appendChild(el('h2',{text:'إنشاء سند عهدة'}));
 var top=el('div',{className:'custody-form'}),type=el('select'),date=el('input'),emp=el('select'),from=el('select'),to=el('select'),notes=el('textarea');
 [['issue','تسليم'],['return','إرجاع'],['transfer','نقل'],['inventory','جرد']].forEach(x=>type.appendChild(el('option',{value:x[0],text:x[1]})));
 date.type='date';date.value=new Date().toISOString().slice(0,10);
 function opts(select,arr){select.textContent='';select.appendChild(el('option',{value:'',text:'اختر…'}));arr.forEach(x=>select.appendChild(el('option',{value:x.id,text:(x.employeeNo||x.itemCode)+' — '+(x.employeeName||x.itemName)})))}
 opts(emp,employees);opts(from,employees);opts(to,employees);
 function field(label,input){var w=el('label',{className:'custody-field'});w.appendChild(el('span',{text:label}));w.appendChild(input);top.appendChild(w)}
 field('نوع السند',type);field('التاريخ',date);field('الموظف',emp);field('من الموظف',from);field('إلى الموظف',to);
 var lines=el('div',{}),lineRows=[];
 function addLine(){var row=el('div',{className:'custody-line'}),item=el('select'),qty=el('input'),value=el('input'),currency=el('select'),remove=button('×',function(){row.remove();lineRows=lineRows.filter(x=>x.row!==row)});
  item.className='line-item';item.appendChild(el('option',{value:'',text:'اختر الصنف'}));items.forEach(x=>item.appendChild(el('option',{value:x.id,text:x.itemCode+' — '+x.itemName})));
  qty.type='number';qty.min='0.001';qty.step='0.001';qty.placeholder='الكمية';
  value.type='number';value.min='0';value.step='0.0001';value.placeholder='قيمة الوحدة';
  currency.appendChild(el('option',{value:'YER',text:'YER'}));currency.appendChild(el('option',{value:'SAR',text:'SAR'}));
  [['الصنف',item],['الكمية',qty],['قيمة الوحدة',value],['العملة',currency],['حذف',remove]].forEach(x=>{var w=el('label',{className:'custody-field'});w.appendChild(el('span',{text:x[0]}));w.appendChild(x[1]);row.appendChild(w)});
  lines.appendChild(row);lineRows.push({row,item,qty,value,currency});
 }
 addLine();
 var addBtn=button('إضافة صنف آخر',addLine);var noteWrap=el('label',{className:'custody-field'});noteWrap.appendChild(el('span',{text:'ملاحظات / سبب الحركة'}));notes.placeholder='اكتب التفاصيل أو سبب الحركة';noteWrap.appendChild(notes);
 form.appendChild(top);form.appendChild(el('div',{className:'custody-card-head'},[el('h3',{text:'أصناف السند'}),addBtn]));form.appendChild(lines);form.appendChild(noteWrap);
 var actions=el('div',{className:'custody-actions'}),save=el('button',{type:'submit',className:'primary'},['حفظ المسودة']),cancel=button('إلغاء',function(){dialog.close();dialog.remove()});actions.appendChild(save);actions.appendChild(cancel);form.appendChild(actions);dialog.appendChild(form);D.body.appendChild(dialog);
 function updateVisibility(){emp.closest('label').hidden=type.value==='transfer';from.closest('label').hidden=type.value!=='transfer';to.closest('label').hidden=type.value!=='transfer'}
 type.addEventListener('change',updateVisibility);updateVisibility();
 form.addEventListener('submit',async function(e){e.preventDefault();var docType=type.value,linesData=lineRows.map(x=>({itemId:x.item.value,quantity:x.qty.value,unitValue:x.value.value||null,currency:x.currency.value}));if(linesData.some(x=>!x.itemId||!x.quantity)){setNotice('أكمل الصنف والكمية في جميع السطور.','error');return}
  var data={docType:docType,date:date.value,employeeId:emp.value,fromEmployeeId:from.value,toEmployeeId:to.value,items:linesData,notes:notes.value,reason:notes.value};
  save.disabled=true;try{await api({command:'create',entity:'documents',data:data});dialog.close();dialog.remove();await refresh();setNotice('تم حفظ المسودة. يلزم اعتمادها لتؤثر في رصيد العهد.','success')}catch(err){setNotice(err.message,'error');save.disabled=false}
 });
 dialog.addEventListener('close',function(){dialog.remove()});dialog.showModal();
}
function renderReports(){
 var node=card('التقارير المختصرة','الملخص محسوب من السجلات المركزية المتاحة.');
 var s=state.data.summary||{},m=el('div',{className:'custody-metrics'});
 [['عدد الموظفين',s.employees||0],['عدد الأصناف',s.items||0],['السندات المعتمدة',s.approvedDocuments||0],['السندات المسودة',s.draftDocuments||0]].forEach(x=>m.appendChild(metric(x[0],x[1])));
 node.appendChild(m);panel.appendChild(node);
}
async function renderAudit(){
 var node=card('سجل التدقيق','يعرض من أنشأ السجل ومن عدّله ومن حذفه ووقت العملية وسبب الحذف.');
 if(!can('audit.view')&&!isAdmin()){node.appendChild(el('p',{className:'custody-empty',text:'ليس لديك صلاحية عرض سجل التدقيق.'}));panel.appendChild(node);return}
 var res=await api({command:'audit'});state.audit=res.events||[];
 var rows=state.audit.map(x=>{
  var details=el('details');details.appendChild(el('summary',{text:'عرض التفاصيل'}));
  var pre=el('pre',{text:JSON.stringify({before:x.before,after:x.after},null,2)});
  pre.style.cssText='max-width:520px;max-height:260px;overflow:auto;white-space:pre-wrap;direction:ltr;text-align:left;font-size:.72rem;background:var(--bg);padding:.6rem;border-radius:8px';
  details.appendChild(pre);
  return [x.entity,x.recordId,x.action==='created'?'إنشاء':x.action==='updated'?'تعديل':x.action==='deleted'?'حذف سجل':x.action==='approved'?'اعتماد':x.action==='cancelled'?'إلغاء':x.action==='permissions'?'تعديل صلاحيات':x.action==='restored'?'استعادة سجل':x.action,x.actorName,fmt(x.at),x.reason||'—',details];
 });
 node.appendChild(table(['نوع السجل','معرّف السجل','العملية','منفذ العملية','التاريخ والوقت','السبب','التغييرات المسجلة'],rows));panel.appendChild(node);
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
}
async function renderPermissionsRefresh(){await refresh();state.tab='permissions';await renderTab()}
async function renderTab(){
 panel.textContent='';
 if(!state.data)return;
 if(state.tab==='dashboard')renderDashboard();
 else if(state.tab==='employees')await renderEmployees();
 else if(state.tab==='items')await renderItems();
 else if(state.tab==='documents')await renderDocuments();
 else if(state.tab==='reports')renderReports();
 else if(state.tab==='audit')await renderAudit();
 else if(state.tab==='permissions')await renderPermissions();
}
async function refresh(){
 var data=await api({command:'bootstrap'});state.data=data;
 $('#custody-user').textContent=data.actor.name||'المستخدم';$('#custody-role').textContent=data.actor.isAdmin?'مدير النظام':'مستخدم بوحدة العهد';
 $('[data-tab="audit"]').forEach(function(b){b.hidden=!data.canViewAudit});
 $('[data-tab="permissions"]').forEach(function(b){b.hidden=!data.canManagePermissions});
 await renderTab();
}
$$('#custody-tabs button').forEach(function(b){b.addEventListener('click',async function(){state.tab=b.dataset.tab;$$('#custody-tabs button').forEach(x=>x.classList.toggle('is-active',x===b));try{await renderTab()}catch(e){setNotice(e.message,'error')}})});
$('#custody-refresh').addEventListener('click',async function(){try{await refresh();setNotice('تم تحديث البيانات.','success')}catch(e){setNotice(e.message,'error')}});
(async function init(){try{if(!TG.loggedIn()){setNotice('سجّل الدخول إلى مركز الأدوات أولاً.','error');return}await refresh();app.hidden=false;notice.hidden=true}catch(e){setNotice(e.message,'error')}})();
})();