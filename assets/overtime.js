(function () {
"use strict";
var TG=window.TG, $=function(id){return document.getElementById(id);};
if(!TG)return;
var DB_NAME="tg-overtime-workspaces",DB_VERSION=1,dbPromise=null;
var TYPES={
 ordinary:{label:"يوم عادي",factor:"ordinary"},
 night:{label:"عمل ليلي",factor:"night"},
 rest:{label:"راحة أسبوعية",factor:"rest"},
 holiday:{label:"عطلة رسمية",factor:"holiday"}
};
var state={ownerKey:"",ownerName:"",spaces:[],active:null,editingEntry:"",editingEmployee:"",logoDraft:null,permissions:{},remoteIds:new Set(),localBackupDone:false};
var OVERTIME_PERMISSION_LABELS={overtime_view_all:"عرض جميع بيانات الأجر الإضافي",overtime_record:"تسجيل ساعات العمل الإضافي",overtime_edit:"تعديل السجلات",overtime_delete:"حذف التكليفات والسجلات غير المعتمدة (مدير النظام فقط)",overtime_approve_hours:"اعتماد ساعات العمل الإضافي",overtime_approve_payroll:"اعتماد كشف المستحقات",overtime_manage_policy:"إدارة قواعد الاحتساب",overtime_manage_brand:"إدارة هوية الشركة",overtime_export:"تصدير وطباعة الكشوف",overtime_manage_workspaces:"إدارة الشركات والفروع",overtime_delete_approved:"إلغاء أو تصحيح سجل بعد الاعتماد (مدير النظام فقط)"};
function today(){var d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function currentMonth(){return today().slice(0,7);}
function uid(prefix){var b=new Uint8Array(10);crypto.getRandomValues(b);return(prefix||"ot_")+Array.prototype.map.call(b,function(x){return x.toString(16).padStart(2,"0");}).join("");}
function esc(v){return String(v==null?"":v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}

function labelOvertimeCardTables(root){
 var scope=root&&root.querySelectorAll?root:document;
 var tables=[];
 if(scope.matches&&scope.matches("table.ot-table,.ot-import-preview table"))tables.push(scope);
 if(scope.closest){var parentTable=scope.closest("table.ot-table,.ot-import-preview table");if(parentTable&&tables.indexOf(parentTable)<0)tables.push(parentTable);}
 Array.prototype.push.apply(tables,scope.querySelectorAll("table.ot-table,.ot-import-preview table"));
 tables.forEach(function(table){
  var header=table.querySelector("thead tr:last-child");
  if(!header)return;
  var labels=Array.from(header.children).map(function(cell){return String(cell.textContent||"").trim();});
  table.querySelectorAll("tbody tr").forEach(function(row){
   Array.from(row.children).forEach(function(cell,index){
    if(cell.tagName!=="TD")return;
    var label=labels[index]||"بيانات";
    cell.setAttribute("data-label",label);
    cell.setAttribute("aria-label",label+": "+String(cell.textContent||"").trim().slice(0,240));
   });
  });
 });
}
window.TG_OVERTIME_CARD_TABLES={refresh:labelOvertimeCardTables};
if(window.MutationObserver&&document.body){
 var overtimeCardTableObserver=new MutationObserver(function(records){
  records.forEach(function(record){Array.from(record.addedNodes||[]).forEach(function(node){
   if(node.nodeType===1)labelOvertimeCardTables(node);
  });});
 });
 overtimeCardTableObserver.observe(document.body,{childList:true,subtree:true});
}

function num(v){var n=Number(v);return Number.isFinite(n)?n:0;}
function money(v){return num(v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});}
function fmtHours(v){return num(v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});}
function say(message,bad){var el=$("ot-save-state");if(el){el.textContent=message;el.style.color=bad?"#b42318":"";}}
function loadOvertimePermissions(){
 var base=String((TG.C||{})["رابط خادم الذكاء الاصطناعي"]||"").trim().replace(/\/$/,"");
 return TG.getIdToken().then(function(token){
  if(!base||!token)return {};
  return fetch(base+"/api/permissions",{headers:{"Authorization":"Bearer "+token},cache:"no-store"}).then(function(response){
   if(!response.ok)throw new Error("تعذّر تحميل صلاحيات الأجر الإضافي.");
   return response.json();
  }).then(function(data){return data&&data.overtimePermissions&&typeof data.overtimePermissions==="object"?data.overtimePermissions:{};});
 }).catch(function(){return {};});
}
function renderCurrentPermissions(){
 var host=$("ot-current-permissions");if(!host)return;
 host.textContent="";
 Object.keys(OVERTIME_PERMISSION_LABELS).forEach(function(id){
  var row=document.createElement("div");row.className="ot-permission-item";
  var label=document.createElement("span");label.textContent=OVERTIME_PERMISSION_LABELS[id];
  var status=document.createElement("strong");var allowed=state.permissions[id]===true;
  status.textContent=allowed?"ممنوحة":"غير ممنوحة";status.className=allowed?"is-granted":"is-denied";
  row.appendChild(label);row.appendChild(status);host.appendChild(row);
 });
}
function active(){return state.active;}
function authData(){return TG.store.get("auth",{})||{};}
function makeOwnerKey(){var a=authData();var value=a.uid||a.username||a.email||"";return value?"member:"+String(value).toLowerCase():"";}
function makeOwnerName(){var a=authData();return String(a.displayName||a.name||a.username||a.email||"مستخدم").slice(0,80);}
function openDb(){
 if(dbPromise)return dbPromise;
 dbPromise=new Promise(function(resolve,reject){
  if(!window.indexedDB){reject(new Error("المتصفح لا يدعم التخزين المحلي الآمن لهذه الأداة."));return;}
  var request=indexedDB.open(DB_NAME,DB_VERSION);
  request.onupgradeneeded=function(){var db=request.result;if(!db.objectStoreNames.contains("spaces"))db.createObjectStore("spaces",{keyPath:"id"});};
  request.onsuccess=function(){resolve(request.result);};
  request.onerror=function(){reject(request.error||new Error("تعذّر فتح قاعدة بيانات الأداة."));};
 });
 return dbPromise;
}
function transact(mode,action){
 return openDb().then(function(db){return new Promise(function(resolve,reject){
  var tx=db.transaction("spaces",mode),store=tx.objectStore("spaces"),req=action(store),result;
  if(req){req.onsuccess=function(){result=req.result;};req.onerror=function(){reject(req.error);};}
  tx.oncomplete=function(){resolve(result);};tx.onerror=function(){reject(tx.error||new Error("تعذّر حفظ البيانات."));};tx.onabort=function(){reject(tx.error||new Error("أُلغيت عملية الحفظ."));};
 });});
}
function overtimeApi(path,method,payload){
 var base=String((TG.C||{})["رابط خادم الذكاء الاصطناعي"]||"").trim().replace(/\/$/,"");
 if(!base)return Promise.reject(new Error("رابط خادم مركز الأدوات غير مضبوط في الإعدادات."));
 return TG.getIdToken().then(function(token){
  if(!token)throw new Error("انتهت جلسة الدخول. سجّل الدخول مجدداً.");
  var options={method:method||"GET",headers:{"Authorization":"Bearer "+token},cache:"no-store"};
  if(payload!==undefined){options.headers["Content-Type"]="application/json";options.body=JSON.stringify(payload);}
  return fetch(base+path,options).then(function(response){
   return response.json().catch(function(){return {};}).then(function(data){
    if(!response.ok)throw new Error(data&&data.error&&(data.error.message||data.error)||"تعذّر الاتصال بقاعدة البيانات المركزية.");
    return data;
   });
  });
 });
}
function listLocalSpaces(){
 return transact("readonly",function(store){return store.getAll();}).then(function(all){
  return(all||[]).filter(function(item){return item&&item.ownerKey===state.ownerKey;});
 });
}
function listSpaces(){
 return overtimeApi("/api/overtime/workspaces","GET").then(function(data){
  var rows=Array.isArray(data.workspaces)?data.workspaces:[];
  state.remoteIds=new Set(rows.map(function(item){return item.id;}));
  return rows;
 });
}
function syncWorkspaces(){
 var selected=active()&&active().id;
 return listSpaces().then(function(items){
  state.spaces=items;
  state.active=items.find(function(item){return item.id===selected;})||items[0]||null;
  if(state.active)renderAll();
  say("تم تحديث البيانات من الخادم.");
 }).catch(function(error){say(error.message,true);});
}
function putSpace(space,options){
 options=options||{};
 space.updatedAt=new Date().toISOString();
 var exists=state.remoteIds.has(space.id);
 var path=exists?"/api/overtime/workspaces/"+encodeURIComponent(space.id):"/api/overtime/workspaces";
 var body={workspace:space};
 if(!exists&&options.legacyImport===true)body.legacyImport=true;
 return overtimeApi(path,exists?"PUT":"POST",body).then(function(data){
  var saved=data.workspace;
  if(!saved)throw new Error("لم يرجع الخادم بيانات مساحة العمل المحفوظة.");
  state.remoteIds.add(saved.id);
  state.active=saved;
  var i=state.spaces.findIndex(function(item){return item.id===saved.id;});
  if(i<0)state.spaces.push(saved);else state.spaces[i]=saved;
  TG.store.set("ot-active:"+state.ownerKey,saved.id);
  renderWorkspaceOptions();
  say("تم الحفظ في قاعدة البيانات المركزية");
  return saved;
 });
}
function refreshWorkspace(){
 var current=active();if(!current)return Promise.resolve();
 return overtimeApi("/api/overtime/workspaces/"+encodeURIComponent(current.id),"GET").then(function(data){
  var saved=data.workspace;if(!saved)return;
  state.active=saved;
  var i=state.spaces.findIndex(function(item){return item.id===saved.id;});
  if(i<0)state.spaces.push(saved);else state.spaces[i]=saved;
  renderAll();
  return saved;
 });
}
function defaultSpace(name){
 return {id:uid("company_"),ownerKey:state.ownerKey,createdBy:state.ownerName,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),revision:1,
  company:{name:name||"شركة جديدة",branch:"",address:"",contact:"",currency:"YER"},
  brand:{primary:"#24496a",secondary:"#a57e42",heading:"#19364f",logoData:"",showLogo:true,watermark:false},
  policy:{factors:{ordinary:1.5,night:2,rest:2,holiday:2},monthDivisor:30,dailyHours:8,ramadanHours:6,dailyLimit:12,ramadan:false},
  employees:[],entries:[],assignments:[]};
}
function activateSpace(id){
 state.active=state.spaces.find(function(x){return x.id===id;})||null;
 if(state.active){TG.store.set("ot-active:"+state.ownerKey,state.active.id);renderAll();}
}
function renderWorkspaceOptions(){
 var select=$("ot-workspace-select");if(!select)return;
 select.textContent="";
 state.spaces.forEach(function(s){var o=document.createElement("option");o.value=s.id;o.textContent=(s.company&&s.company.name)||"شركة دون اسم";select.appendChild(o);});
 if(state.active&&state.spaces.some(function(s){return s.id===state.active.id;}))select.value=state.active.id;
 var has=!!state.active;
 document.querySelectorAll("#ot-app .ot-tabs,#ot-app .ot-panel,#ot-app .ot-hero").forEach(function(n){n.hidden=!has;});
 $("ot-duplicate-workspace").disabled=!has||!state.permissions.overtime_manage_workspaces;
}
function createWorkspace(){
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية إنشاء الشركات أو الفروع.",true);return;}
 var name=window.prompt("اكتب اسم الشركة أو الفرع الجديد:","شركة جديدة");
 if(name===null)return;
 name=name.trim().slice(0,140);
 if(!name){say("اسم الشركة مطلوب",true);return;}
 var s=defaultSpace(name);
 putSpace(s).then(function(){renderAll();}).catch(function(e){say(e.message,true);});
}
function duplicateWorkspace(){
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية إنشاء مساحة عمل جديدة.",true);return;}
 var s=active();if(!s)return;
 var name=window.prompt("اسم مساحة العمل المنسوخة:",(s.company.name||"شركة")+" – نسخة");
 if(name===null)return;
 var copy=JSON.parse(JSON.stringify(s));copy.id=uid("company_");copy.company.name=name.trim().slice(0,140)||"نسخة جديدة";copy.employees=[];copy.entries=[];copy.createdAt=new Date().toISOString();copy.revision=1;
 putSpace(copy).then(renderAll).catch(function(e){say(e.message,true);});
}
function refreshLimitFlags(){
 var s=active();if(!s)return;
 s.entries.forEach(function(r){
  var duration=getDuration(r.date,r.start,r.end,r.breakMinutes);
  if(!duration)return;
  var limit=num(r.limit)||num(s.policy.dailyLimit)||12;
  var regular=r.regularHours==null?num(s.policy.dailyHours)||8:num(r.regularHours);
  r.limitExceeded=dailyLimitExceeded(duration.firstDayHours,duration.nextDayHours,regular,limit);
  r.limit=limit;
 });
}
function renderAll(){
 var s=active();if(!s)return;
 refreshLimitFlags();
 applyBrand();syncPermissionControls();
 renderWorkspaceOptions();
 $("ot-company-label").textContent=s.company.name+(s.company.branch?" · "+s.company.branch:"");
 $("ot-period-label").textContent="الفترة: "+(currentMonth());
 renderEmployeeOptions();renderEmployees();renderRecords();renderDashboard();renderReports();fillPolicyForm();fillBrandForm();refreshPreview();updateEntryClassification();
 document.dispatchEvent(new Event("ot-workspace-ready"));
 $("ot-dashboard-month").value=currentMonth();$("ot-record-month").value=currentMonth();$("ot-report-from").value=currentMonth();$("ot-report-to").value=currentMonth();
}
function applyBrand(){
 var s=active();if(!s)return;var b=s.brand||{};
 var root=$("overtime-root");
 root.style.setProperty("--ot-primary",safeColor(b.primary,"#24496a"));
 root.style.setProperty("--ot-secondary",safeColor(b.secondary,"#a57e42"));
 root.style.setProperty("--ot-heading",safeColor(b.heading,"#19364f"));
}
function safeColor(value,fallback){return /^#[0-9a-f]{6}$/i.test(String(value||""))?String(value):fallback;}
function employee(id){var s=active();return s&&s.employees.find(function(e){return e.id===id;});}
function currentDailyHours(emp){var p=active().policy;return p.ramadan?num(p.ramadanHours):num(emp.dailyHours||p.dailyHours||8);}
function hourlyRate(emp){var s=active(),hours=num(currentDailyHours(emp))||8;if(emp&&emp.kind==="daily")return num(emp.dailyWage)/hours;var days=num(s.policy.monthDivisor)||30;return num(emp&&emp.salary)/(days*hours);}
function renderEmployeeOptions(){
 var s=active();if(!s)return;
 ["ot-entry-employee","ot-record-employee"].forEach(function(id){
  var select=$(id),old=select.value;var first=id==="ot-entry-employee"?'<option value="">اختر الموظف</option>':'<option value="">جميع الموظفين</option>';
  select.innerHTML=first+s.employees.map(function(e){return'<option value="'+esc(e.id)+'">'+esc(e.name)+' – '+esc(e.code||"عامل يومي دون رقم")+(e.kind==="daily"?" · أجر يومي":"")+'</option>';}).join("");
  if(Array.from(select.options).some(function(o){return o.value===old;}))select.value=old;
 });
}
function renderEmployees(){
 var s=active(),body=$("ot-employees-body"),empty=$("ot-employees-empty");body.textContent="";
 if(!s.employees.length){empty.textContent="لا توجد بيانات موظفين. أضف أول موظف للبدء.";empty.classList.add("show");$("ot-employee-list-count").textContent="0 موظف";return;}
 var query=String($("ot-employee-list-search").value||"").trim().toLocaleLowerCase("ar");
 var rows=s.employees.filter(function(e){return !query||[e.code,e.name,e.department,e.costCenter,e.job].join(" ").toLocaleLowerCase("ar").includes(query);});
 $("ot-employee-list-count").textContent=rows.length+" من "+s.employees.length+" موظف";
 if(!rows.length){empty.textContent="لا توجد نتائج مطابقة للبحث. جرّب اسماً أو رقماً آخر.";empty.classList.add("show");return;}
 empty.textContent="لا توجد بيانات موظفين. أضف أول موظف للبدء.";empty.classList.remove("show");
 rows.forEach(function(e){
  var tr=document.createElement("tr"),rate=hourlyRate(e);
  var actions=state.permissions.overtime_manage_workspaces
   ? "<button class='btn' data-edit-employee='"+esc(e.id)+"' type='button'>تعديل</button> <button class='btn' data-delete-employee='"+esc(e.id)+"' type='button'>حذف</button>"
   : "<span class='ot-muted'>عرض فقط</span>";
  var payLabel=e.kind==="daily"?"أجر يومي: "+money(e.dailyWage):"راتب شهري: "+money(e.salary);
  tr.innerHTML="<td>"+esc(e.code||"—")+"</td><td><strong>"+esc(e.name)+"</strong><small style='display:block;color:var(--muted)'>"+(e.kind==="daily"?"عامل يومي":"موظف رسمي")+" · "+esc(e.job||"")+(e.phone?" · "+esc(e.phone):"")+"</small></td><td>"+esc(e.department||"—")+"</td><td>"+esc(e.costCenter||"—")+"</td><td>"+payLabel+" "+esc(e.currency)+(e.salaryMissing?" · راتب غير مكتمل":"")+"</td><td>"+money(rate)+" "+esc(e.currency)+" / ساعة</td><td>"+actions+"</td>";
  body.appendChild(tr);
 });
}
function updateEmployeeFormType(){var daily=$("ot-employee-kind").value==="daily";$("ot-employee-code-field").hidden=daily;$("ot-employee-code").required=!daily;$("ot-employee-salary-field").hidden=daily;$("ot-employee-salary").required=!daily;$("ot-employee-daily-wage-field").hidden=!daily;$("ot-employee-daily-wage").required=daily;}
function showEmployeeForm(e){
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية إدارة بيانات الموظفين.",true);return;}
 state.editingEmployee=e?e.id:"";
 $("ot-employee-form-card").hidden=false;
 $("ot-employee-form-title").textContent=e?"تعديل بيانات الموظف":"إضافة موظف";
 $("ot-employee-id").value=e?e.id:"";
 $("ot-employee-code").value=e?e.code:"";
 $("ot-employee-kind").value=e&&e.kind==="daily"?"daily":"official";
 $("ot-employee-code").value=e?e.code||"":"";
 $("ot-employee-name").value=e?e.name:"";
 $("ot-employee-phone").value=e?e.phone||"":"";
 $("ot-employee-cost-center").value=e?e.costCenter||"":"";
 $("ot-employee-department").value=e?e.department||"":"";
 $("ot-employee-job").value=e?e.job||"":"";
 $("ot-employee-salary").value=e&&e.kind!=="daily"?e.salary:"";
 $("ot-employee-daily-wage").value=e&&e.kind==="daily"?e.dailyWage:"";
 $("ot-employee-daily-hours").value=e?e.dailyHours:active().policy.dailyHours;
 updateEmployeeFormType();
 $("ot-employee-currency").value=e?e.currency:(active().company.currency||"YER");
 $("ot-employee-effective").value=e?e.effectiveDate||today():today();
 $("ot-employee-form-card").scrollIntoView({behavior:"smooth",block:"center"});
}
function saveEmployee(ev){
 ev.preventDefault();if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية إدارة بيانات الموظفين.",true);return;}
 var s=active(),id=$("ot-employee-id").value,kind=$("ot-employee-kind").value,code=$("ot-employee-code").value.trim(),name=$("ot-employee-name").value.trim();
 if(!name){say("اسم الموظف أو العامل مطلوب.",true);return;}if(kind==="official"&&!code){say("الرقم الوظيفي مطلوب للموظف الرسمي.",true);return;}
 if(code&&s.employees.some(function(e){return String(e.code||"").toLowerCase()===code.toLowerCase()&&e.id!==id;})){say("الرقم الوظيفي مستخدم لموظف آخر.",true);return;}
 var dailyHours=num($("ot-employee-daily-hours").value),salary=kind==="daily"?0:num($("ot-employee-salary").value),dailyWage=kind==="daily"?num($("ot-employee-daily-wage").value):0;
 if(dailyHours<=0||dailyHours>12||(kind==="official"&&salary<0)||(kind==="daily"&&dailyWage<=0)){say("تحقق من الراتب أو الأجر اليومي وساعات الدوام.",true);return;}
 var oldEmployee=s.employees.find(function(e){return e.id===id;});
 var item={id:id||uid("emp_"),kind:kind,code:kind==="official"?code.slice(0,40):"",name:name.slice(0,120),phone:$("ot-employee-phone").value.trim().slice(0,30),costCenter:$("ot-employee-cost-center").value.trim().slice(0,120),department:$("ot-employee-department").value.trim().slice(0,100),job:$("ot-employee-job").value.trim().slice(0,100),salary:salary,salaryMissing:kind==="official"&&salary<=0,dailyWage:dailyWage,dailyHours:dailyHours,currency:$("ot-employee-currency").value,effectiveDate:$("ot-employee-effective").value||today(),isActive:oldEmployee?oldEmployee.isActive!==false:true,history:oldEmployee&&Array.isArray(oldEmployee.history)?oldEmployee.history.slice():[]};
 if(oldEmployee){var changedFields=["kind","code","name","phone","costCenter","department","job","salary","dailyWage","dailyHours","currency"].filter(function(k){return String(oldEmployee[k]||"")!==String(item[k]||"");});if(changedFields.length){item.history.push({at:new Date().toISOString(),by:state.ownerName,action:"manual-update",fields:changedFields,before:{kind:oldEmployee.kind||"official",code:oldEmployee.code||"",name:oldEmployee.name,phone:oldEmployee.phone||"",costCenter:oldEmployee.costCenter||"",department:oldEmployee.department||"",job:oldEmployee.job||"",salary:oldEmployee.salary||0,dailyWage:oldEmployee.dailyWage||0},after:{kind:item.kind,code:item.code,name:item.name,phone:item.phone,costCenter:item.costCenter,department:item.department,job:item.job,salary:item.salary,dailyWage:item.dailyWage}});item.history=item.history.slice(-50);}}
 var index=s.employees.findIndex(function(e){return e.id===item.id;});if(index<0)s.employees.push(item);else s.employees[index]=item;
 $("ot-employee-form-card").hidden=true;$("ot-employee-form").reset();putSpace(s).then(renderAll).catch(function(e){say(e.message,true);});
}
function removeEmployee(id){
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية إدارة بيانات الموظفين.",true);return;}
 var s=active();if(s.entries.some(function(r){return r.employeeId===id;})){say("لا يمكن حذف موظف لديه سجلات عمل إضافي؛ احتفظ بسجل الموظف لأغراض المراجعة.",true);return;}
 if(!window.confirm("حذف ملف هذا الموظف؟"))return;
 s.employees=s.employees.filter(function(e){return e.id!==id;});putSpace(s).then(renderAll);
}
function splitOvernightMinutes(from,to,breakMinutes){
 var firstGross=Math.max(0,Math.min(to,1440)-from);
 var nextGross=Math.max(0,to-1440);
 var breakFirst=Math.min(Math.max(0,breakMinutes),firstGross);
 var breakNext=Math.max(0,breakMinutes-breakFirst);
 return {firstDayMinutes:firstGross-breakFirst,nextDayMinutes:nextGross-breakNext};
}
function dailyLimitExceeded(firstDayHours,nextDayHours,regularHours,limit){
 var firstDayTotal=num(regularHours)+num(firstDayHours);
 var nextDayTotal=num(nextDayHours);
 return Math.max(firstDayTotal,nextDayTotal)>num(limit)+0.001;
}
function overlapsNightWindow(from,to){
 for(var day=-1;day<=1;day++){
  var nightStart=1200+day*1440,nightEnd=1740+day*1440;
  if(Math.max(from,nightStart)<Math.min(to,nightEnd))return true;
 }
 return false;
}
function classifyWorkday(date,start,end,specialDay,specialLabel){
 var label=String(specialLabel||"").trim();
 if(specialDay)return {type:"holiday",label:"يوم مميز",specialLabel:label};
 if(date){
  var weekday=new Date(date+"T00:00:00Z").getUTCDay();
  if(weekday===5)return {type:"rest",label:"الجمعة / الراحة الأسبوعية",specialLabel:""};
 }
 if(start&&end){
  var a=start.split(":").map(Number),b=end.split(":").map(Number);
  var from=a[0]*60+a[1],to=b[0]*60+b[1];
  if(to<=from)to+=1440;
  if(overlapsNightWindow(from,to))return {type:"night",label:"عمل ليلي (20:00–05:00)",specialLabel:""};
 }
 return {type:"ordinary",label:"يوم عادي",specialLabel:""};
}
function getDuration(date,start,end,breakMinutes){
 if(!date||!start||!end)return null;
 var a=start.split(":").map(Number),b=end.split(":").map(Number),from=a[0]*60+a[1],to=b[0]*60+b[1];
 if(to<=from)to+=1440;
 if(from<0||from>=1440||to-from<=0||to-from>1440)return null;
 var split=splitOvernightMinutes(from,to,num(breakMinutes));
 var minutes=split.firstDayMinutes+split.nextDayMinutes;
 if(minutes<=0||minutes>1440)return null;
 return {minutes:minutes,hours:minutes/60,firstDayMinutes:split.firstDayMinutes,nextDayMinutes:split.nextDayMinutes,
  firstDayHours:split.firstDayMinutes/60,nextDayHours:split.nextDayMinutes/60,endDayOffset:to>1440?1:0};
}
function calculation(emp,date,start,end,breakMinutes,regularHours,type){
 var s=active(),duration=getDuration(date,start,end,breakMinutes);if(!emp||!duration)return null;
 var factors=s.policy.factors||{},factor=num(factors[type]||0);
 if(!factor)factor=type==="ordinary"?1.5:2;
 var rate=hourlyRate(emp),amount=rate*duration.hours*factor;
 var limit=num(s.policy.dailyLimit)||12;
 var startDayTotal=num(regularHours)+duration.firstDayHours,nextDayTotal=duration.nextDayHours;
 var totalDaily=Math.max(startDayTotal,nextDayTotal);
 return {duration:duration,hourlyRate:rate,factor:factor,amount:amount,currency:emp.currency,regularHours:num(regularHours),
  startDayTotal:startDayTotal,nextDayTotal:nextDayTotal,totalDaily:totalDaily,limit:limit,
  limitExceeded:dailyLimitExceeded(duration.firstDayHours,duration.nextDayHours,regularHours,limit)};
}
function updateEntryClassification(){
 var special=$("ot-entry-special-day").checked;
 $("ot-entry-special-label-wrap").hidden=!special;
 var classification=classifyWorkday($("ot-entry-date").value,$("ot-entry-start").value,$("ot-entry-end").value,special,$("ot-entry-special-label").value);
 $("ot-entry-type").value=classification.type;
 var factor=active()&&active().policy.factors?num(active().policy.factors[classification.type]):0;
 $("ot-entry-classification").textContent=classification.label+(special&&classification.specialLabel?" · "+classification.specialLabel:"")+" · معامل "+(factor||0)+"×";
 return classification;
}
function previewEntry(){
 var classification=updateEntryClassification();
 var emp=employee($("ot-entry-employee").value),calc=calculation(emp,$("ot-entry-date").value,$("ot-entry-start").value,$("ot-entry-end").value,$("ot-entry-break").value,$("ot-entry-regular").value,classification.type);
 $("ot-preview-hours").textContent=calc?fmtHours(calc.duration.hours)+" ساعة":"0.00 ساعة";
 $("ot-preview-amount").textContent=calc?money(calc.amount)+" "+calc.currency:"0.00";
 $("ot-preview-rate").textContent=calc?"أجر الساعة "+money(calc.hourlyRate)+" × معامل "+calc.factor+(calc.limitExceeded?" · تنبيه: مجموع العمل في أحد اليومين يتجاوز "+calc.limit+" ساعة يومياً":""):"اختر موظفاً وأدخل وقتاً صحيحاً لعرض الحساب.";
 $("ot-live-preview").classList.toggle("ot-preview-danger",!!(calc&&calc.limitExceeded));
 return calc;
}
function saveEntry(ev){
 ev.preventDefault();var s=active(),emp=employee($("ot-entry-employee").value);
 if(!emp){say("اختر الموظف أولاً",true);return;}
 var date=$("ot-entry-date").value,specialDay=$("ot-entry-special-day").checked,specialLabel=$("ot-entry-special-label").value.trim();
 if(specialDay&&!specialLabel){say("اكتب اسم المناسبة أو وصف اليوم المميز.",true);$("ot-entry-special-label").focus();return;}
 var classification=classifyWorkday(date,$("ot-entry-start").value,$("ot-entry-end").value,specialDay,specialLabel),type=classification.type;
 $("ot-entry-type").value=type;
 var calc=calculation(emp,date,$("ot-entry-start").value,$("ot-entry-end").value,$("ot-entry-break").value,$("ot-entry-regular").value,type);
 if(!calc){say("بيانات التاريخ أو الوقت غير صحيحة. تأكد أن مدة العمل موجبة.",true);return;}
 if(calc.limitExceeded&&!window.confirm("يتجاوز مجموع الدوام المعتاد والإضافي الحد اليومي المحدد ("+calc.limit+" ساعة). سيُحفظ السجل مع علامة تجاوز للمراجعة، دون إسقاط أجر الساعات المسجلة. هل تريد المتابعة؟"))return;
 var id=$("ot-entry-save").dataset.entryId||"";
 var old=s.entries.find(function(r){return r.id===id;});
 var rec={id:id||uid("entry_"),employeeId:emp.id,employeeCode:emp.code||"",employeeName:emp.name,department:emp.department||"",date:date,start:$("ot-entry-start").value,end:$("ot-entry-end").value,breakMinutes:num($("ot-entry-break").value),hours:calc.duration.hours,minutes:calc.duration.minutes,type:type,typeLabel:classification.label,specialDay:specialDay,specialLabel:specialDay?specialLabel:"",regularHours:calc.regularHours,hourlyRate:calc.hourlyRate,factor:calc.factor,amount:calc.amount,currency:calc.currency,limitExceeded:calc.limitExceeded,limit:calc.limit,note:$("ot-entry-note").value.trim().slice(0,600),createdAt:old?old.createdAt:new Date().toISOString(),createdBy:old?old.createdBy:state.ownerName,updatedAt:new Date().toISOString(),assignmentId:old&&old.assignmentId||"",assignmentNumber:old&&old.assignmentNumber||"",assignmentDepartment:old&&old.assignmentDepartment||"",originalCostCenter:old&&old.originalCostCenter||emp.costCenter||"",assignedCostCenter:old&&old.assignedCostCenter||"",isSummoned:old&&old.isSummoned===true,summonFromCostCenter:old&&old.summonFromCostCenter||"",transportAmount:num(old&&old.transportAmount||0),transportCurrency:old&&old.transportCurrency||emp.currency,employeeJob:old&&old.employeeJob||emp.job||"",employeeKind:old&&old.employeeKind||emp.kind||"official",employeeDailyWage:num(old&&old.employeeDailyWage||emp.dailyWage||0)};
 if(old){var i=s.entries.findIndex(function(r){return r.id===id;});s.entries[i]=rec;}else s.entries.push(rec);
 s.entries.sort(function(a,b){return a.date.localeCompare(b.date)||a.start.localeCompare(b.start);});
 resetEntryForm();putSpace(s).then(function(){renderAll();selectTab("records");}).catch(function(e){say(e.message,true);});
}
function resetEntryForm(){
 state.editingEntry="";$("ot-entry-form").reset();$("ot-entry-date").value=today();$("ot-entry-regular").value=active()?active().policy.dailyHours:8;$("ot-entry-special-label").value="";$("ot-entry-special-label-wrap").hidden=true;$("ot-entry-save").textContent="حفظ وإرسال لاعتماد الساعات";delete $("ot-entry-save").dataset.entryId;
 var cancel=$("ot-entry-cancel-edit");if(cancel)cancel.hidden=true;
 previewEntry();
}
function editEntry(id){
 var r=active().entries.find(function(x){return x.id===id;});if(!r)return;
 selectTab("entry");state.editingEntry=id;$("ot-entry-employee").value=r.employeeId;$("ot-entry-date").value=r.date;$("ot-entry-start").value=r.start;$("ot-entry-end").value=r.end;$("ot-entry-break").value=r.breakMinutes;$("ot-entry-regular").value=r.regularHours;$("ot-entry-special-day").checked=r.specialDay===true;$("ot-entry-special-label").value=r.specialLabel||"";$("ot-entry-special-label-wrap").hidden=!r.specialDay;$("ot-entry-type").value=r.type;$("ot-entry-note").value=r.note;$("ot-entry-save").textContent="حفظ التعديلات";$("ot-entry-save").dataset.entryId=id;
 var cancel=$("ot-entry-cancel-edit");if(cancel)cancel.hidden=false;
 previewEntry();
}
function deleteEntry(id){
 if(!state.permissions.overtime_delete){say("لا تملك صلاحية حذف السجلات.",true);return;}
 var s=active(),record=s.entries.find(function(x){return x.id===id;});
 if(!record)return;
 if(["pending_payroll","approved"].indexOf(record.status)>=0){say("لا يمكن حذف سجل اجتاز اعتماد الساعات أو المستحقات.",true);return;}
 var assignment=record.assignmentId&&s.assignments.find(function(a){return a.id===record.assignmentId;});
 if(assignment&&(assignment.workflowStatus||"draft")!=="draft"){say("لا يمكن حذف سجل تكليف أُرسل للمراجعة أو اعتمد؛ احتفظ به لأغراض التدقيق.",true);return;}
 if(!window.confirm("حذف سجل العمل الإضافي غير المعتمد؟"))return;
 s.entries=s.entries.filter(function(x){return x.id!==id;});
 putSpace(s).then(renderAll).catch(function(e){say(e.message,true);});
}
function entryWorkflowAction(id,action,reason){
 var s=active();if(!s)return Promise.resolve();
 var path="/api/overtime/workspaces/"+encodeURIComponent(s.id)+"/entries/"+encodeURIComponent(id)+"/"+action;
 return overtimeApi(path,"POST",action==="reject-hours"?{reason:reason||""}:{}).then(function(){
  return refreshWorkspace().then(function(){say("تم تحديث حالة السجل.");});
 }).catch(function(e){say(e.message,true);});
}
function submitEntry(id){return entryWorkflowAction(id,"submit");}
function approveHours(id){return entryWorkflowAction(id,"approve-hours");}
function rejectHours(id){
 var reason=window.prompt("اكتب سبب رفض ساعات العمل الإضافي (إلزامي):","");
 if(reason===null)return;
 reason=reason.trim();if(!reason){say("سبب الرفض إلزامي.",true);return;}
 return entryWorkflowAction(id,"reject-hours",reason);
}
function approvePayroll(){
 var s=active();if(!s||!state.permissions.overtime_approve_payroll)return;
 var from=$("ot-report-from").value,to=$("ot-report-to").value,currency=$("ot-report-currency").value;
 var pending=s.entries.filter(function(r){return r.status==="pending_payroll"&&(!from||r.date.slice(0,7)>=from)&&(!to||r.date.slice(0,7)<=to)&&(!currency||r.currency===currency);});
 if(!pending.length){say("لا توجد سجلات بانتظار اعتماد المستحقات في الفترة المختارة.",true);return;}
 if(!window.confirm("سيتم اعتماد "+pending.length+" سجل/سجلات مستحقة ضمن الفترة المحددة. هل تريد المتابعة؟"))return;
 overtimeApi("/api/overtime/workspaces/"+encodeURIComponent(s.id)+"/payroll/approve","POST",{from:from,to:to,currency:currency}).then(function(result){
  return refreshWorkspace().then(function(){say("تم اعتماد كشف المستحقات لعدد "+result.count+" سجلاً.");});
 }).catch(function(e){say(e.message,true);});
}
function rejectPayroll(){
 var s=active();if(!s||!state.permissions.overtime_approve_payroll)return;
 var from=$("ot-report-from").value,to=$("ot-report-to").value,currency=$("ot-report-currency").value;
 var reason=window.prompt("اكتب سبب إعادة كشف المستحقات للمراجعة (إلزامي):","");
 if(reason===null)return;reason=reason.trim();if(!reason){say("سبب الرفض إلزامي.",true);return;}
 overtimeApi("/api/overtime/workspaces/"+encodeURIComponent(s.id)+"/payroll/reject","POST",{from:from,to:to,currency:currency,reason:reason}).then(function(result){
  return refreshWorkspace().then(function(){say("أُعيد "+result.count+" سجلاً للمراجعة.");});
 }).catch(function(e){say(e.message,true);});
}
function showEntryHistory(id){
 var record=active()&&active().entries.find(function(item){return item.id===id;});
 if(!record)return;
 var events=Array.isArray(record.events)?record.events:[];
 var message=events.map(function(item){return (item.at||"")+" — "+(item.actorName||item.actor||"مستخدم")+" — "+(item.details||item.action||"عملية");}).join("\n");
 window.alert(message||"لا يوجد سجل عمليات لهذا السجل.");
}
function filteredRecords(){
 var s=active();if(!s)return[];
 var month=$("ot-record-month").value,emp=$("ot-record-employee").value,type=$("ot-record-type").value;
 return s.entries.filter(function(r){return(!month||r.date.slice(0,7)===month)&&(!emp||r.employeeId===emp)&&(!type||r.type===type);});
}
function statusLabel(status){
 var labels={draft:"مسودة قديمة",pending_hours:"بانتظار اعتماد الساعات",rejected_hours:"مرفوضة – الساعات",pending_payroll:"بانتظار اعتماد المستحقات",rejected_payroll:"مرفوضة – المستحقات",approved:"معتمد"};
 return labels[status]||"بانتظار اعتماد الساعات";
}
function renderRecords(){
 renderDeletedEntries();
 var body=$("ot-records-body"),empty=$("ot-records-empty");body.textContent="";
 var rows=filteredRecords().slice().sort(function(a,b){return b.date.localeCompare(a.date)||b.start.localeCompare(a.start);});
 if(!rows.length){empty.classList.add("show");return;}empty.classList.remove("show");
 rows.forEach(function(r){
  var status=r.status||"pending_hours",current=active(),assignment=current.assignments.find(function(a){return a.id===r.assignmentId;}),managedByAssignment=!!assignment,actions=[];
  if(!managedByAssignment&&status==="pending_hours"&&state.permissions.overtime_approve_hours){
   actions.push("<button class='btn primary' data-approve-hours='"+esc(r.id)+"' type='button'>اعتماد الساعات</button>");
   actions.push("<button class='btn' data-reject-hours='"+esc(r.id)+"' type='button'>رفض</button>");
  }
  if(!managedByAssignment&&["draft","rejected_hours","rejected_payroll"].indexOf(status)>=0&&state.permissions.overtime_record){
   actions.push("<button class='btn' data-submit-entry='"+esc(r.id)+"' type='button'>إرسال للاعتماد</button>");
  }
  if(!managedByAssignment&&["draft","rejected_hours","rejected_payroll","pending_hours"].indexOf(status)>=0&&state.permissions.overtime_edit){
   actions.push("<button class='btn' data-edit-entry='"+esc(r.id)+"' type='button'>تعديل</button>");
  }
  var assignmentIsDraft=!assignment||(assignment.workflowStatus||"draft")==="draft";
  if(assignmentIsDraft&&["pending_payroll","approved"].indexOf(status)<0&&state.permissions.overtime_delete){
   actions.push("<button class='btn' data-delete-entry='"+esc(r.id)+"' type='button'>حذف</button>");
  }
  actions.push("<button class='btn' data-history-entry='"+esc(r.id)+"' type='button'>السجل</button>");
  var tr=document.createElement("tr");
  tr.innerHTML="<td>"+esc(r.date)+"</td><td><strong>"+esc(r.employeeName)+"</strong><small style='display:block;color:var(--muted)'>"+esc(r.employeeCode)+"</small></td><td>"+esc(r.typeLabel||TYPES[r.type].label)+"</td><td>"+esc(r.specialDay?r.specialLabel||"—":"—")+"</td><td>"+esc(r.start)+" – "+esc(r.end)+"</td><td>"+fmtHours(r.hours)+"</td><td>"+r.factor+"×</td><td><strong>"+money(r.amount)+" "+esc(r.currency)+"</strong></td><td>"+(r.limitExceeded?"<span class='ot-bad-flag'>تجاوز "+r.limit+" ساعة</span>":"<span class='ot-ok-flag'>ضمن الحد</span>")+"</td><td><span class='ot-status ot-status-"+esc(status)+"'>"+esc(statusLabel(status))+"</span></td><td>"+actions.join(" ")+"</td>";
  body.appendChild(tr);
 });
}
function renderDeletedEntries(){
 var host=$("ot-deleted-records"),body=$("ot-deleted-records-body"),s=active();
 if(!host||!body||!s)return;
 body.textContent="";
 var deleted=Array.isArray(s.deletedEntries)?s.deletedEntries.slice().sort(function(a,b){return String(b.deletedAt||"").localeCompare(String(a.deletedAt||""));}):[];
 host.hidden=!deleted.length;
 deleted.slice(0,200).forEach(function(record){
  var tr=document.createElement("tr");
  var values=[
   String(record.employeeName||"—"),
   String(record.date||"—"),
   fmtHours(record.hours||0),
   money(record.amount||0)+" "+String(record.currency||""),
   String(record.deletedBy&&record.deletedBy.name||"—"),
   String(record.deletedAt||"—"),
   (Array.isArray(record.events)?record.events:[]).slice(-1).map(function(event){return String(event.actorName||event.actor||"")+(event.details?" — "+String(event.details):"");}).join("")||"حذف سجل غير معتمد"
  ];
  values.forEach(function(value){var td=document.createElement("td");td.textContent=value;tr.appendChild(td);});
  body.appendChild(tr);
 });
}
function amountByCurrency(rows){
 var totals={};rows.forEach(function(r){totals[r.currency]=(totals[r.currency]||0)+num(r.amount);});
 return Object.keys(totals).sort().map(function(k){return money(totals[k])+" "+k;}).join(" · ")||"0.00";
}
function renderDashboard(){
 var s=active();if(!s)return;var month=$("ot-dashboard-month").value||currentMonth();
 var rows=s.entries.filter(function(r){return r.date.slice(0,7)===month;});
 $("ot-stat-employees").textContent=s.employees.length;
 $("ot-stat-hours").textContent=fmtHours(rows.reduce(function(n,r){return n+r.hours;},0));
 $("ot-stat-amount").textContent=amountByCurrency(rows);
 $("ot-stat-currency").textContent="مجموع حسب العملة";
 $("ot-stat-records").textContent=rows.length;
 var sum={};rows.forEach(function(r){sum[r.type]=(sum[r.type]||0)+r.hours;});
 var max=Math.max(1,...Object.values(sum));$("ot-type-summary").innerHTML=Object.keys(TYPES).map(function(k){var v=sum[k]||0;return'<div class="ot-type-row"><span>'+TYPES[k].label+'</span><div class="ot-type-track"><div class="ot-type-fill" style="width:'+(v/max*100)+'%"></div></div><strong>'+fmtHours(v)+'</strong></div>';}).join("");
 var recent=rows.slice().sort(function(a,b){return b.date.localeCompare(a.date)||b.start.localeCompare(a.start);}).slice(0,5);
 $("ot-latest-records").innerHTML=recent.length?recent.map(function(r){return'<div class="ot-latest-row"><div><strong>'+esc(r.employeeName)+'</strong><small>'+esc(r.date)+' · '+esc(r.typeLabel)+'</small></div><b>'+money(r.amount)+' '+esc(r.currency)+'</b></div>';}).join(""):'<div class="ot-muted">لا توجد سجلات في هذه الفترة.</div>';
}
function reportRows(){
 var s=active();if(!s)return[];
 var from=$("ot-report-from").value,to=$("ot-report-to").value,currency=$("ot-report-currency").value;
 return s.entries.filter(function(r){return(!from||r.date.slice(0,7)>=from)&&(!to||r.date.slice(0,7)<=to)&&(!currency||r.currency===currency);});
}
function aggregateReport(rows){
 var map={};rows.forEach(function(r){var key=r.employeeId+"|"+r.currency;if(!map[key])map[key]={employeeId:r.employeeId,name:r.employeeName,department:r.department,currency:r.currency,hours:0,amount:0,ordinary:0,other:0,flagged:0,specialDays:[]};var x=map[key];x.hours+=r.hours;x.amount+=r.amount;if(r.type==="ordinary")x.ordinary+=r.hours;else x.other+=r.hours;if(r.limitExceeded)x.flagged++;if(r.specialDay&&r.specialLabel){var item=r.date+" — "+r.specialLabel;if(x.specialDays.indexOf(item)<0)x.specialDays.push(item);}});
 return Object.values(map).sort(function(a,b){return a.name.localeCompare(b.name,"ar");});
}
function renderReports(){
 var rows=reportRows(),agg=aggregateReport(rows),body=$("ot-report-body");body.textContent="";
 $("ot-report-hours").textContent=fmtHours(rows.reduce(function(n,r){return n+r.hours;},0));
 $("ot-report-amount").textContent=amountByCurrency(rows);
 $("ot-report-people").textContent=new Set(rows.map(function(r){return r.employeeId;})).size;
 $("ot-report-flags").textContent=rows.filter(function(r){return r.limitExceeded;}).length;
 $("ot-report-empty").classList.toggle("show",!agg.length);
 agg.forEach(function(x){var tr=document.createElement("tr");tr.innerHTML="<td><strong>"+esc(x.name)+"</strong></td><td>"+esc(x.department||"—")+"</td><td>"+fmtHours(x.hours)+"</td><td><strong>"+money(x.amount)+"</strong></td><td>"+esc(x.currency)+"</td><td>"+fmtHours(x.ordinary)+"</td><td>"+fmtHours(x.other)+"</td><td>"+esc(x.specialDays.join(" · ")||"—")+"</td>";body.appendChild(tr);});
}
function fillPolicyForm(){
 var p=active().policy,f=p.factors;
 $("ot-factor-ordinary").value=f.ordinary;$("ot-factor-night").value=f.night;$("ot-factor-rest").value=f.rest;$("ot-factor-holiday").value=f.holiday;
 $("ot-month-divisor").value=p.monthDivisor;$("ot-default-daily-hours").value=p.dailyHours;$("ot-ramadan-hours").value=p.ramadanHours;$("ot-daily-limit").value=p.dailyLimit;$("ot-ramadan-active").checked=!!p.ramadan;
}
function savePolicy(ev){
 ev.preventDefault();var s=active(),p=s.policy;
 p.factors={ordinary:num($("ot-factor-ordinary").value),night:num($("ot-factor-night").value),rest:num($("ot-factor-rest").value),holiday:num($("ot-factor-holiday").value)};
 p.monthDivisor=num($("ot-month-divisor").value);p.dailyHours=num($("ot-default-daily-hours").value);p.ramadanHours=num($("ot-ramadan-hours").value);p.dailyLimit=num($("ot-daily-limit").value);p.ramadan=$("ot-ramadan-active").checked;
 if(p.monthDivisor<=0||p.dailyHours<=0||p.ramadanHours<=0||p.dailyLimit<=0||Object.values(p.factors).some(function(x){return x<=0;})){say("تأكد من صحة قيم السياسة",true);return;}
 putSpace(s).then(function(){renderAll();say("تم حفظ سياسة الاحتساب");});
}
function resetPolicy(){
 if(!window.confirm("استعادة القيم المرجعية اليمنية؟"))return;
 active().policy={factors:{ordinary:1.5,night:2,rest:2,holiday:2},monthDivisor:30,dailyHours:8,ramadanHours:6,dailyLimit:12,ramadan:false};
 putSpace(active()).then(renderAll);
}
function fillBrandForm(){
 var s=active(),c=s.company,b=s.brand;
 $("ot-brand-company").value=c.name||"";$("ot-brand-branch").value=c.branch||"";$("ot-brand-address").value=c.address||"";$("ot-brand-contact").value=c.contact||"";
 $("ot-brand-primary").value=safeColor(b.primary,"#24496a");$("ot-brand-secondary").value=safeColor(b.secondary,"#a57e42");$("ot-brand-heading").value=safeColor(b.heading,"#19364f");
 $("ot-brand-show-logo").checked=b.showLogo!==false;$("ot-brand-watermark").checked=!!b.watermark;state.logoDraft=null;$("ot-brand-logo").value="";
 drawLogoPreview();refreshPreview();
}
function saveBrand(ev){
 ev.preventDefault();var s=active(),c=s.company,b=s.brand;
 c.name=$("ot-brand-company").value.trim().slice(0,140);c.branch=$("ot-brand-branch").value.trim().slice(0,140);c.address=$("ot-brand-address").value.trim().slice(0,220);c.contact=$("ot-brand-contact").value.trim().slice(0,160);
 b.primary=$("ot-brand-primary").value;b.secondary=$("ot-brand-secondary").value;b.heading=$("ot-brand-heading").value;b.showLogo=$("ot-brand-show-logo").checked;b.watermark=$("ot-brand-watermark").checked;
 if(state.logoDraft)b.logoData=state.logoDraft;
 if(!c.name){say("اسم الشركة مطلوب",true);return;}
 putSpace(s).then(function(){applyBrand();renderAll();say("تم حفظ هوية الشركة");});
}
function drawLogoPreview(){
 var host=$("ot-logo-preview");if(!host)return;host.textContent="";
 var s=active(),data=state.logoDraft||(s&&s.brand.logoData);
 if(data&&s.brand.showLogo!==false){var img=document.createElement("img");img.src=data;img.alt="شعار الشركة";host.appendChild(img);}else host.textContent="لا يوجد شعار محفوظ";
}
function readLogo(file){
 if(!file)return;
 if(!/^image\/(png|jpeg|webp)$/.test(file.type)){say("الصيغ المدعومة: PNG وJPG وWebP",true);return;}
 if(file.size>1500000){say("حجم الشعار يتجاوز 1.5 ميجابايت",true);return;}
 var reader=new FileReader();
 reader.onerror=function(){say("تعذّرت قراءة الشعار",true);};
 reader.onload=function(){
  var img=new Image();
  img.onerror=function(){say("ملف الصورة غير صالح",true);};
  img.onload=function(){
   var scale=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   var ctx=canvas.getContext("2d");ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   var data=canvas.toDataURL("image/png");
   if(data.length>1300000){say("الشعار كبير بعد المعالجة؛ استخدم صورة أصغر أو مضغوطة",true);return;}
   state.logoDraft=data;drawLogoPreview();refreshPreview();say("تم تحميل الشعار. احفظ الهوية لتثبيته.");
  };
  img.src=String(reader.result);
 };
 reader.readAsDataURL(file);
}
function refreshPreview(){
 var s=active();if(!s)return;var b=s.brand,c=s.company,host=$("ot-paper-preview");
 host.style.setProperty("--ot-primary",safeColor(b.primary,"#24496a"));host.style.setProperty("--ot-secondary",safeColor(b.secondary,"#a57e42"));host.style.setProperty("--ot-heading",safeColor(b.heading,"#19364f"));
 var logo=state.logoDraft||b.logoData;host.innerHTML='<div class="ot-preview-head">'+(logo&&b.showLogo!==false?'<img src="'+logo+'" alt="شعار الشركة">':'')+'<div><h3>'+esc(c.name||"اسم الشركة")+'</h3><p>'+esc(c.branch||"")+'</p><p>'+esc(c.address||"")+' '+esc(c.contact||"")+'</p></div></div><div class="ot-preview-title"><strong>كشف الأجر الإضافي</strong><small>الفترة: '+esc(currentMonth())+'</small></div><div class="ot-preview-grid"><span></span><span></span><span></span><span></span><span></span><span></span></div>';
}
function exportCsv(rows,filename,headers,mapper){
 var csv=[headers].concat(rows.map(mapper)).map(function(row){return row.map(function(v){return'"'+String(v==null?"":v).replace(/"/g,'""')+'"';}).join(",");}).join("\r\n");
 var blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(function(){URL.revokeObjectURL(url);},1000);
}
function exportRecords(){
 var rows=filteredRecords();if(!rows.length){say("لا توجد سجلات لتصديرها",true);return;}
 exportCsv(rows,"كشف-الاجور-الاضافية-"+(active().company.name||"company")+".csv",["التاريخ","الرقم الوظيفي","الموظف","القسم","النوع","المناسبة الخاصة","من","إلى","الدقائق","الساعات","أجر الساعة","المعامل","المستحق","العملة","ساعات الدوام المعتادة","تجاوز الحد","سبب التكليف"],function(r){return[r.date,r.employeeCode,r.employeeName,r.department,r.typeLabel,r.specialDay?r.specialLabel:"",r.start,r.end,r.minutes,r.hours,r.hourlyRate,r.factor,r.amount,r.currency,r.regularHours,r.limitExceeded?"نعم":"لا",r.note];});
}
function exportReport(){
 var rows=aggregateReport(reportRows());if(!rows.length){say("لا توجد بيانات للتقرير",true);return;}
 exportCsv(rows,"تقرير-العمل-الاضافي-"+(active().company.name||"company")+".csv",["الموظف","القسم","الساعات","المستحق","العملة","عادي","ليلي/راحة/عطلة","الأيام المميزة"],function(r){return[r.name,r.department,r.hours,r.amount,r.currency,r.ordinary,r.other,r.specialDays.join(" · ")];});
}
function printHeader(title,period){
 var s=active(),c=s.company,b=s.brand,logo=b.logoData&&b.showLogo!==false?'<img src="'+b.logoData+'" alt="">':"";
 return '<header class="ot-print-head" style="--ot-primary:'+safeColor(b.primary,"#24496a")+';--ot-heading:'+safeColor(b.heading,"#19364f")+'">'+logo+'<div class="ot-print-company"><h1>'+esc(c.name)+'</h1><p>'+esc(c.branch||"")+'</p><p>'+esc(c.address||"")+' · '+esc(c.contact||"")+'</p></div></header><div class="ot-print-title"><h2>'+esc(title)+'</h2><p>'+esc(period||"")+' · تاريخ الطباعة: '+esc(new Date().toLocaleDateString("ar"))+'</p></div>';
}
function printTable(headers,rows){
 return '<table class="ot-print-table"><thead><tr>'+headers.map(function(x){return"<th>"+esc(x)+"</th>";}).join("")+'</tr></thead><tbody>'+rows.map(function(row){return"<tr>"+row.map(function(x){return"<td>"+esc(x)+"</td>";}).join("")+"</tr>";}).join("")+"</tbody></table>";
}
function printDocument(title,period,headers,rows,summary,note,orientation){
 var s=active(),b=s.brand;
 var pageStyle=document.getElementById("ot-dynamic-print-page");
 if(!pageStyle){pageStyle=document.createElement("style");pageStyle.id="ot-dynamic-print-page";document.head.appendChild(pageStyle);}
 pageStyle.textContent="@page{size:A4 "+(orientation==="landscape"?"landscape":"portrait")+";margin:9mm;}";
 var html=printHeader(title,period)+printTable(headers,rows);
 if(summary)html+='<div class="ot-print-total">'+esc(summary)+'</div>';
 if(note)html+='<p class="ot-print-note">'+esc(note)+'</p>';
 html+='<div class="ot-print-signatures"><span>إعداد</span><span>مراجعة الموارد البشرية</span><span>اعتماد الإدارة المالية</span></div><footer class="ot-print-footer"><span>'+esc(s.company.name)+'</span><span>صفحة الطباعة · مركز أدوات</span></footer>';
 var host=$("overtime-print-sheet");host.innerHTML=html;host.style.setProperty("--ot-primary",safeColor(b.primary,"#24496a"));host.style.setProperty("--ot-secondary",safeColor(b.secondary,"#a57e42"));host.style.setProperty("--ot-heading",safeColor(b.heading,"#19364f"));
 window.print();
}
function printRecords(){
 var rows=filteredRecords();if(!rows.length){say("لا توجد سجلات للطباعة",true);return;}
 var sum=rows.reduce(function(n,r){return n+r.hours;},0);
 printDocument("كشف ساعات العمل الإضافي",$("ot-record-month").value||"جميع الفترات",["التاريخ","الموظف","القسم","نوع العمل","المناسبة الخاصة","الفترة","الساعات","المعامل","المبلغ","العملة"],rows.map(function(r){return[r.date,r.employeeName,r.department,r.typeLabel,r.specialDay?r.specialLabel:"—",r.start+" – "+r.end,fmtHours(r.hours),r.factor+"×",money(r.amount),r.currency];}),"إجمالي الساعات: "+fmtHours(sum)+" · إجمالي المستحقات: "+amountByCurrency(rows),"المبالغ تمثل أجر الساعات الإضافية وفق المعامل المحفوظ لكل سجل. أجر العطلة الأساسي المستحق لا يضاف هنا مرة ثانية.");
}
function printReport(){
 var rows=reportRows(),agg=aggregateReport(rows);if(!agg.length){say("لا توجد بيانات للتقرير",true);return;}
 var period=($("ot-report-from").value||"البداية")+" إلى "+($("ot-report-to").value||"الآن");
 printDocument("تقرير مستحقات العمل الإضافي",period,["الموظف","القسم","الساعات","المستحق","العملة","عادي","ليلي / راحة / عطلة","الأيام المميزة"],agg.map(function(r){return[r.name,r.department,fmtHours(r.hours),money(r.amount),r.currency,fmtHours(r.ordinary),fmtHours(r.other),r.specialDays.join(" · ")||"—"];}),"إجمالي المستحقات حسب العملة: "+amountByCurrency(rows),"يعرض التقرير الساعات والمبالغ الإضافية المسجلة فقط، ولا يمثل كشف راتب كاملاً.");
}
function downloadBackupData(workspaces,filename){
 var data={format:"tg-overtime-backup-v1",exportedAt:new Date().toISOString(),workspaces:workspaces};
 var blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename||"نسخة-احتياطية-الاجر-الاضافي.json";a.click();setTimeout(function(){URL.revokeObjectURL(url);},1000);
}
function exportBackup(){if(!state.permissions.overtime_export){say("لا تملك صلاحية تصدير البيانات.",true);return;}downloadBackupData(state.spaces,"نسخة-احتياطية-الاجر-الاضافي.json");}
function showLocalMigrationFallback(local,canCreate){
 var card=$("ot-access-card");
 card.hidden=false;
 var heading=card.querySelector("h2"),message=card.querySelector("p");
 if(heading)heading.textContent="بيانات محلية قديمة";
 if(message)message.textContent="عُثر على بيانات محفوظة في هذا المتصفح لم تُنقل بعد إلى الخادم المركزي. يمكنك ترحيلها أو تنزيل نسخة احتياطية للاحتفاظ بها.";
 card.querySelectorAll(".ot-local-migration-actions").forEach(function(node){node.remove();});
 var actions=document.createElement("div");
 actions.className="ot-local-migration-actions";
 var backup=document.createElement("button");backup.className="btn primary";backup.type="button";backup.textContent="تنزيل نسخة البيانات المحلية";
 backup.addEventListener("click",function(){
  downloadBackupData(local,"نسخة-محلية-قبل-الترحيل.json");
  state.localBackupDone=true;
  TG.store.set("ot-local-backup-exported:"+state.ownerKey,true);
  if(create)create.disabled=false;
  else if(state.spaces.length)card.hidden=true;
  say("تم طلب تنزيل النسخة المحلية. احتفظ بالملف لاستيرادها لاحقاً عند الحاجة.");
 });
 actions.appendChild(backup);
 var create=null;
 if(canCreate){
  create=document.createElement("button");create.className="btn";create.type="button";create.textContent="إنشاء مساحة عمل جديدة";create.disabled=true;
  create.addEventListener("click",function(){
   if(!state.localBackupDone)return;
   var fresh=defaultSpace("شركة جديدة");
   putSpace(fresh).then(function(){
    card.hidden=true;$("ot-app").hidden=false;renderAll();
   }).catch(function(error){say(error.message,true);});
  });
  actions.appendChild(create);
 }
 card.appendChild(actions);
}
function migrateLocalSpaces(local){
 var migratedIds=[];
 return local.reduce(function(chain,original){
  return chain.then(function(){
   var space=JSON.parse(JSON.stringify(original));
   if(!space.id||state.remoteIds.has(space.id))space.id=uid("company_");
   migratedIds.push(space.id);
   return putSpace(space,{legacyImport:true});
  });
 },Promise.resolve()).then(function(){
  return listSpaces();
 }).then(function(rows){
  state.spaces=rows;state.remoteIds=new Set(rows.map(function(item){return item.id;}));
  state.active=rows.find(function(item){return item.id===migratedIds[migratedIds.length-1];})||rows[0]||null;
  TG.store.set("ot-local-migrated:"+state.ownerKey,true);
  $("ot-access-card").hidden=true;$("ot-app").hidden=false;
  if(state.active)renderAll();
  say("تم ترحيل "+migratedIds.length+" مساحة عمل. السجلات القديمة حُفظت كمسودات للمراجعة.");
 });
}
function importBackup(file){
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية استيراد مساحات العمل.",true);return;}
 if(!file)return;var reader=new FileReader();
 reader.onload=function(){try{
  var data=JSON.parse(String(reader.result||""));if(data.format!=="tg-overtime-backup-v1"||!Array.isArray(data.workspaces))throw new Error("ملف النسخة الاحتياطية غير معروف.");
  var valid=data.workspaces.filter(function(s){return s&&s.company&&Array.isArray(s.employees)&&Array.isArray(s.entries);});
  if(!valid.length)throw new Error("لا توجد مساحات عمل صالحة في الملف.");
  var oldIds=new Set(state.spaces.map(function(s){return s.id;}));
  valid.forEach(function(s){s.ownerKey=state.ownerKey;s.id=oldIds.has(s.id)||state.remoteIds.has(s.id)?uid("company_"):s.id;});
  valid.reduce(function(chain,space){return chain.then(function(){return putSpace(space,{legacyImport:true});});},Promise.resolve()).then(function(){return listSpaces();}).then(function(items){state.spaces=items;state.remoteIds=new Set(items.map(function(x){return x.id;}));state.active=items[items.length-1]||null;renderAll();say("تم ترحيل "+valid.length+" مساحة عمل. السجلات القديمة محفوظة كمسودات آمنة.");}).catch(function(e){say(e.message,true);});
 }catch(e){say(e.message||"تعذّر استيراد النسخة الاحتياطية",true);}};
 reader.onerror=function(){say("تعذّرت قراءة الملف",true);};reader.readAsText(file);
}
function isOvertimeSystemAdmin(){var p=state.permissions||{};return p.overtime_delete===true&&p.overtime_manage_policy===true&&p.overtime_manage_brand===true;}
function selectSettingsPane(name){
 if(!isOvertimeSystemAdmin())return;
 document.querySelectorAll("[data-settings-target]").forEach(function(b){var active=b.dataset.settingsTarget===name;b.classList.toggle("is-active",active);b.setAttribute("aria-selected",active?"true":"false");});
 document.querySelectorAll("[data-settings-pane]").forEach(function(p){p.classList.toggle("is-active",p.dataset.settingsPane===name);});
}
function selectTab(name){
 if(name==="settings"&&!isOvertimeSystemAdmin()){say("الإعدادات متاحة لمدير النظام فقط.",true);name="dashboard";}
 document.querySelectorAll(".ot-tab").forEach(function(b){b.classList.toggle("is-active",b.dataset.tab===name);});
 document.querySelectorAll(".ot-panel").forEach(function(p){p.classList.toggle("is-active",p.dataset.panel===name);});
}
function showDialog(){var d=$("ot-help-dialog");if(d.showModal)d.showModal();else d.setAttribute("open","open");}
window.TGOT={getWorkspace:function(){return active();},getState:function(){return state;},employee:function(id){return employee(id);},uid:uid,save:function(){return active()?putSpace(active()):Promise.reject(new Error("لا توجد مساحة عمل نشطة."));},workflow:function(path,payload){var s=active();if(!s)return Promise.reject(new Error("لا توجد مساحة عمل نشطة."));return overtimeApi("/api/overtime/workspaces/"+encodeURIComponent(s.id)+"/"+path,"POST",payload||{}).then(function(result){return refreshWorkspace().then(function(){return result;});});},editEntry:editEntry,deleteEntry:deleteEntry,render:function(){renderAll();},can:function(id){return state.permissions[id]===true;},calculate:function(emp,date,start,end,breakMinutes,regularHours,type){return calculation(emp,date,start,end,breakMinutes,regularHours,type);},classifyWorkday:classifyWorkday,today:today,money:money,fmtHours:fmtHours,esc:esc,say:say,selectTab:selectTab,printDocument:printDocument,exportCsv:exportCsv};
function bind(){
 document.querySelectorAll(".ot-tab").forEach(function(b){b.addEventListener("click",function(){selectTab(b.dataset.tab);});});
 document.querySelectorAll("[data-goto]").forEach(function(b){b.addEventListener("click",function(){selectTab(b.dataset.goto);});});
 $("ot-settings-nav").addEventListener("click",function(e){var b=e.target.closest("[data-settings-target]");if(b)selectSettingsPane(b.dataset.settingsTarget);});
 $("ot-workspace-select").addEventListener("change",function(){activateSpace(this.value);});
 $("ot-sync-workspaces").addEventListener("click",syncWorkspaces);
 $("ot-new-workspace").addEventListener("click",createWorkspace);$("ot-duplicate-workspace").addEventListener("click",duplicateWorkspace);
 $("ot-help-button").addEventListener("click",showDialog);
 $("ot-add-employee").addEventListener("click",function(){showEmployeeForm(null);});
 $("ot-employee-kind").addEventListener("change",updateEmployeeFormType);
 $("ot-employee-form").addEventListener("submit",saveEmployee);
 $("ot-employee-cancel").addEventListener("click",function(){$("ot-employee-form-card").hidden=true;});
 $("ot-employee-list-search").addEventListener("input",renderEmployees);
 $("ot-employees-body").addEventListener("click",function(e){var edit=e.target.closest("[data-edit-employee]"),del=e.target.closest("[data-delete-employee]");if(edit)showEmployeeForm(employee(edit.dataset.editEmployee));if(del)removeEmployee(del.dataset.deleteEmployee);});
 $("ot-entry-form").addEventListener("submit",saveEntry);
 ["ot-entry-employee","ot-entry-date","ot-entry-start","ot-entry-end","ot-entry-break","ot-entry-regular"].forEach(function(id){$(id).addEventListener("input",previewEntry);$(id).addEventListener("change",previewEntry);});
 ["ot-entry-special-day","ot-entry-special-label"].forEach(function(id){$(id).addEventListener("input",previewEntry);$(id).addEventListener("change",previewEntry);});
 $("ot-entry-form").addEventListener("reset",function(){setTimeout(resetEntryForm,0);});
 $("ot-entry-cancel-edit").addEventListener("click",function(){resetEntryForm();selectTab("records");renderRecords();say("تم التراجع عن تعديل السجل دون حفظ.");});
 $("ot-records-body").addEventListener("click",function(e){
  var edit=e.target.closest("[data-edit-entry]"),del=e.target.closest("[data-delete-entry]");
  var submit=e.target.closest("[data-submit-entry]"),approve=e.target.closest("[data-approve-hours]");
  var reject=e.target.closest("[data-reject-hours]"),history=e.target.closest("[data-history-entry]");
  if(edit)editEntry(edit.dataset.editEntry);
  if(del)deleteEntry(del.dataset.deleteEntry);
  if(submit)submitEntry(submit.dataset.submitEntry);
  if(approve)approveHours(approve.dataset.approveHours);
  if(reject)rejectHours(reject.dataset.rejectHours);
  if(history)showEntryHistory(history.dataset.historyEntry);
 });
 ["ot-record-month","ot-record-employee","ot-record-type"].forEach(function(id){$(id).addEventListener("change",renderRecords);});
 $("ot-clear-record-filters").addEventListener("click",function(){$("ot-record-month").value="";$("ot-record-employee").value="";$("ot-record-type").value="";renderRecords();});
 $("ot-export-records").addEventListener("click",exportRecords);$("ot-print-records").addEventListener("click",printRecords);
 $("ot-report-from").addEventListener("change",renderReports);$("ot-report-to").addEventListener("change",renderReports);$("ot-report-currency").addEventListener("change",renderReports);$("ot-run-report").addEventListener("click",renderReports);
 $("ot-export-report").addEventListener("click",exportReport);$("ot-print-report").addEventListener("click",printReport);
 $("ot-approve-payroll").addEventListener("click",approvePayroll);$("ot-reject-payroll").addEventListener("click",rejectPayroll);
 $("ot-dashboard-month").addEventListener("change",renderDashboard);$("ot-dashboard-refresh").addEventListener("click",renderDashboard);
 $("ot-policy-form").addEventListener("submit",savePolicy);$("ot-policy-reset").addEventListener("click",resetPolicy);
 $("ot-brand-form").addEventListener("submit",saveBrand);$("ot-brand-logo").addEventListener("change",function(){readLogo(this.files&&this.files[0]);});
 $("ot-brand-clear-logo").addEventListener("click",function(){state.logoDraft="";active().brand.logoData="";drawLogoPreview();refreshPreview();});
 ["ot-brand-company","ot-brand-branch","ot-brand-address","ot-brand-contact","ot-brand-primary","ot-brand-secondary","ot-brand-heading","ot-brand-show-logo","ot-brand-watermark"].forEach(function(id){$(id).addEventListener("input",refreshPreview);$(id).addEventListener("change",refreshPreview);});
 var backup=document.createElement("button");backup.id="ot-backup-export";backup.className="btn";backup.type="button";backup.textContent="نسخة احتياطية";backup.addEventListener("click",exportBackup);
 var bar=document.querySelector(".ot-workspace-actions");if(bar){bar.appendChild(backup);var restore=document.createElement("label");restore.id="ot-backup-import";restore.className="btn";restore.textContent="استيراد نسخة";var file=document.createElement("input");file.type="file";file.accept="application/json,.json";file.hidden=true;file.addEventListener("change",function(){importBackup(file.files&&file.files[0]);file.value="";});restore.appendChild(file);restore.addEventListener("click",function(){file.click();});bar.appendChild(restore);}
}
function syncPermissionControls(){
 var p=state.permissions||{};
 $("ot-new-workspace").disabled=!p.overtime_manage_workspaces;
 var adminOnlySettings=p.overtime_delete===true&&p.overtime_manage_policy===true&&p.overtime_manage_brand===true;
 $("ot-settings-tab").hidden=!adminOnlySettings;
 if(!adminOnlySettings&&document.querySelector(".ot-panel[data-panel='settings'].is-active"))selectTab("dashboard");
 $("ot-assignment-tab").hidden=!(p.overtime_record||p.overtime_edit||p.overtime_export);
 $("ot-assignment-review-tab").hidden=!p.overtime_approve_hours;
 $("ot-assignment-changes-tab").hidden=!p.overtime_record;
 $("ot-assignment-print-tab").hidden=!p.overtime_export;
 $("ot-assignment-missed-tab").hidden=!p.overtime_record;
 $("ot-duplicate-workspace").disabled=!p.overtime_manage_workspaces||!active();
 $("ot-add-employee").disabled=!p.overtime_manage_workspaces;
 $("ot-entry-save").disabled=!(p.overtime_record||p.overtime_edit);
 $("ot-policy-form").querySelector("button[type=submit]").disabled=!p.overtime_manage_policy;
 $("ot-policy-reset").disabled=!p.overtime_manage_policy;
 $("ot-brand-form").querySelector("button[type=submit]").disabled=!p.overtime_manage_brand;
 $("ot-brand-clear-logo").disabled=!p.overtime_manage_brand;
 ["ot-export-records","ot-print-records","ot-export-report","ot-print-report","ot-backup-export"].forEach(function(id){$(id).disabled=!p.overtime_export;});
 $("ot-backup-import").style.display=p.overtime_manage_workspaces?"":"none";
 $("ot-approve-payroll").disabled=!p.overtime_approve_payroll;
 $("ot-reject-payroll").disabled=!p.overtime_approve_payroll;
}
function showNoWorkspace(message){
 $("ot-access-card").hidden=false;
 $("ot-access-card").querySelector("p").textContent=message;
}
function start(){
 state.ownerKey=makeOwnerKey();state.ownerName=makeOwnerName();
 if(!state.ownerKey){showNoWorkspace("سجّل الدخول أولاً لفتح مساحة العمل الخاصة بحسابك.");return;}
 Promise.all([TG.allowedIds(),loadOvertimePermissions()]).then(function(results){
  var ids=results[0]||[];state.permissions=results[1]||{};renderCurrentPermissions();
  if(ids.indexOf("overtime")<0){showNoWorkspace("يجب منح الحساب صلاحية فتح أداة حساب الأجر الإضافي من لوحة إدارة مركز الأدوات.");return;}
  return listLocalSpaces().then(function(local){
   var migrated=TG.store.get("ot-local-migrated:"+state.ownerKey,false)===true;
   var backupExported=TG.store.get("ot-local-backup-exported:"+state.ownerKey,false)===true;
   var localPending=local.length&&!migrated&&!backupExported;
   if(!state.permissions.overtime_view_all){
    if(localPending)showLocalMigrationFallback(local,false);
    else showNoWorkspace("يجب منح الحساب صلاحية «عرض جميع بيانات الأجر الإضافي» للوصول إلى مساحات العمل المشتركة.");
    return;
   }
   return listSpaces().then(function(items){
    state.spaces=items;$("ot-app").hidden=false;syncPermissionControls();
    if(items.length){
     var saved=TG.store.get("ot-active:"+state.ownerKey,""),chosen=items.find(function(x){return x.id===saved;})||items[0];
     state.active=chosen;renderAll();
    }
    if(localPending){
     var canMigrate=state.permissions.overtime_manage_workspaces===true;
     if(canMigrate){
      var message=items.length
       ?"وجدنا "+local.length+" مساحة عمل محلية بالإضافة إلى مساحات مشتركة. هل تريد ترحيل البيانات المحلية كمساحات جديدة؟ ستُحفظ السجلات القديمة كمسودات."
       :"وجدنا "+local.length+" مساحة عمل محفوظة محلياً. هل تريد ترحيلها إلى قاعدة البيانات المركزية؟ ستُحفظ السجلات القديمة كمسودات.";
      if(window.confirm(message))return migrateLocalSpaces(local);
      showLocalMigrationFallback(local,items.length===0);
      return;
     }
     showLocalMigrationFallback(local,false);
     return;
    }
    if(items.length)return;
    if(state.permissions.overtime_manage_workspaces){
     var fresh=defaultSpace("شركة جديدة");return putSpace(fresh).then(function(){renderAll();});
    }
    showNoWorkspace("لا توجد مساحة عمل مشتركة لهذه الشركة بعد. اطلب من مدير النظام إنشاء الشركة ومنحك صلاحية الوصول.");
   });
  });
 }).catch(function(e){showNoWorkspace(e.message||"تعذّر الاتصال بقاعدة البيانات المركزية أو التحقق من الصلاحيات.");});
}
bind();
$("ot-entry-date").value=today();
$("ot-dashboard-month").value=currentMonth();$("ot-record-month").value=currentMonth();$("ot-report-from").value=currentMonth();$("ot-report-to").value=currentMonth();
start();
})();