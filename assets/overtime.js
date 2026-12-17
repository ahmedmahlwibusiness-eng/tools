(function () {
"use strict";
var TG=window.TG, $=function(id){return document.getElementById(id);};
if(!TG)return;
var TYPES={
 ordinary:{label:"يوم عادي",factor:"ordinary"},
 night:{label:"عمل ليلي",factor:"night"},
 rest:{label:"راحة أسبوعية",factor:"rest"},
 holiday:{label:"عطلة رسمية",factor:"holiday"}
};
var state={ownerKey:"",ownerName:"",spaces:[],active:null,editingEntry:"",editingEmployee:"",logoDraft:null,permissions:{},remoteIds:new Set(),pendingExcelRestore:null,pendingWorkspaceReset:null,pendingEmployeeImport:null};
var OVERTIME_PERMISSION_LABELS={overtime_view_all:"عرض جميع بيانات الأجر الإضافي",overtime_record:"تسجيل ساعات العمل الإضافي",overtime_edit:"تعديل السجلات",overtime_delete:"حذف التكليفات والسجلات غير المعتمدة (مدير النظام فقط)",overtime_approve_hours:"اعتماد ساعات العمل الإضافي",overtime_approve_payroll:"اعتماد كشف المستحقات",overtime_manage_policy:"إدارة قواعد الاحتساب",overtime_manage_brand:"إدارة هوية الشركة",overtime_export:"تصدير وطباعة الكشوف",overtime_manage_workspaces:"إدارة الشركات والفروع",overtime_delete_approved:"إلغاء أو تصحيح سجل بعد الاعتماد (مدير النظام فقط)"};
function today(){var d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function currentMonth(){return today().slice(0,7);}
function uid(prefix){var b=new Uint8Array(10);crypto.getRandomValues(b);return(prefix||"ot_")+Array.prototype.map.call(b,function(x){return x.toString(16).padStart(2,"0");}).join("");}
function esc(v){return String(v==null?"":v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}

function num(v){var n=Number(v);return Number.isFinite(n)?n:0;}
function money(v){return num(v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});}
function fmtHours(v){return num(v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});}
function say(message,bad){var el=$("ot-save-state");if(el){el.textContent=message;el.style.color=bad?"#b42318":"";}}
var overtimeOperationBusy=false,overtimeOperationButton=null;
function beginOperation(title,detail,button){
 if(overtimeOperationBusy)return false;
 var overlay=$("ot-operation-overlay");
 if(!overlay){say("تعذر إظهار مؤشر العملية. أعد تحميل الصفحة وحاول مرة أخرى.",true);return false;}
 overtimeOperationBusy=true;overtimeOperationButton=button||null;
 if(overtimeOperationButton)overtimeOperationButton.disabled=true;
 overlay.hidden=false;overlay.setAttribute("aria-hidden","false");overlay.className="ot-operation-overlay";
 $("ot-operation-title").textContent=title||"جارٍ تنفيذ العملية";
 $("ot-operation-detail").textContent=detail||"يتم حفظ التغييرات في قاعدة البيانات المركزية. يرجى عدم إغلاق الصفحة.";
 $("ot-operation-status").textContent="جارٍ الاتصال بالخادم وحفظ البيانات…";
 $("ot-operation-indicator").querySelector("span").textContent="";
 return true;
}
function releaseOperation(){
 var overlay=$("ot-operation-overlay");
 if(overlay){overlay.hidden=true;overlay.setAttribute("aria-hidden","true");overlay.className="ot-operation-overlay";}
 overtimeOperationBusy=false;
 if(overtimeOperationButton)overtimeOperationButton.disabled=false;
 overtimeOperationButton=null;
}
function finishOperation(message){
 var overlay=$("ot-operation-overlay");
 if(overlay){
  overlay.hidden=false;overlay.setAttribute("aria-hidden","false");overlay.className="ot-operation-overlay is-success";
  $("ot-operation-title").textContent="اكتملت العملية بنجاح";
  $("ot-operation-detail").textContent=message||"تم حفظ البيانات بنجاح.";
  $("ot-operation-status").textContent="تم تحديث البيانات دون إعادة تحميل الصفحة.";
 }
 say(message||"اكتملت العملية وتم تحديث البيانات.");
 window.setTimeout(releaseOperation,550);
}
function completeOperation(message,context){
 if(context){
  if(context.panel==="settings"){
   selectTab("settings");
   if(context.settingsPane)selectSettingsPane(context.settingsPane);
  }else if(context.panel)selectTab(context.panel);
 }
 try{renderAll();}catch(error){if(window.console&&console.warn)console.warn("تعذّر تحديث واجهة الأجر الإضافي بعد الحفظ:",error);}
 finishOperation(message||"اكتملت العملية وتم تحديث البيانات.");
}
function failOperation(error,fallback){
 var message=error&&error.message?error.message:(fallback||"تعذّر إكمال العملية. لم يتم اعتماد التغييرات.");
 var overlay=$("ot-operation-overlay");
 if(overlay){
  overlay.hidden=false;overlay.setAttribute("aria-hidden","false");overlay.className="ot-operation-overlay is-error";
  $("ot-operation-title").textContent="لم تكتمل العملية";
  $("ot-operation-detail").textContent=message;
  $("ot-operation-status").textContent="لم يتم تحديث الصفحة؛ يمكنك مراجعة الرسالة والمحاولة مجدداً.";
 }
 window.setTimeout(function(){
  if(overlay){overlay.hidden=true;overlay.setAttribute("aria-hidden","true");overlay.className="ot-operation-overlay";}
  overtimeOperationBusy=false;
  if(overtimeOperationButton)overtimeOperationButton.disabled=false;
  overtimeOperationButton=null;
  say(message,true);
 },2600);
}
function restoreOperationAfterReload(){
 var context=null,message="";
 try{
  context=JSON.parse(sessionStorage.getItem("ot-operation-reload-context")||"null");
  message=sessionStorage.getItem("ot-operation-reload-message")||"";
 }catch(_){}
 if(context){
  if(context.panel==="settings"){
   selectTab("settings");
   if(context.settingsPane)selectSettingsPane(context.settingsPane);
  }else if(context.panel)selectTab(context.panel);
  try{sessionStorage.removeItem("ot-operation-reload-context");}catch(_){}
 }
 if(message){
  try{sessionStorage.removeItem("ot-operation-reload-message");}catch(_){}
  window.setTimeout(function(){say(message,false);},280);
 }
}
var xlsxLoadPromise=null;
function ensureXlsx(){
 if(window.XLSX)return Promise.resolve(window.XLSX);
 if(xlsxLoadPromise)return xlsxLoadPromise;
 xlsxLoadPromise=new Promise(function(resolve,reject){
  var script=document.createElement("script");
  script.src="https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
  script.async=true;
  script.onload=function(){if(window.XLSX)resolve(window.XLSX);else reject(new Error("تعذّر تهيئة مكتبة Excel."));};
  script.onerror=function(){script.remove();xlsxLoadPromise=null;reject(new Error("تعذّر تحميل مكتبة Excel. تحقق من الاتصال ثم أعد المحاولة."));};
  document.head.appendChild(script);
 });
 return xlsxLoadPromise;
}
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
function listWorkspaceSummaries(){
 return overtimeApi("/api/overtime/workspaces/summary","GET").then(function(data){
  var rows=Array.isArray(data.workspaces)?data.workspaces:[];
  state.remoteIds=new Set(rows.map(function(item){return item.id;}));
  return rows;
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
 return refreshWorkspace().then(function(){
  say("تم تحديث بيانات الشركة الحالية من الخادم.");
 }).catch(function(error){say(error.message,true);});
}
function appendAssignmentDay(assignmentId,date,entries){
 var space=active();
 if(!space)return Promise.reject(new Error("لا توجد شركة محددة لحفظ يوم العمل."));
 return overtimeApi("/api/overtime/workspaces/"+encodeURIComponent(space.id)+"/assignments/"+encodeURIComponent(assignmentId)+"/entries/batch","POST",{
  expectedRevision:Number(space.revision||1),date:date,entries:entries
 }).then(function(result){
  if(!Array.isArray(result.entries)||result.entries.length!==entries.length)throw new Error("لم يرجع الخادم جميع سجلات اليوم المحفوظة.");
  var byId=new Map((space.entries||[]).map(function(item){return[String(item.id),item];}));
  result.entries.forEach(function(item){byId.set(String(item.id),item);});
  space.entries=Array.from(byId.values()).sort(function(a,b){return String(a.date||"").localeCompare(String(b.date||""))||String(a.start||"").localeCompare(String(b.start||""));});
  space.revision=Number(result.revision||space.revision||1);
  space.updatedAt=result.updatedAt||new Date().toISOString();
  return result;
 });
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
function choosePrimaryWorkspace(items){
 var rows=(items||[]).slice();
 function count(row,fullKey,summaryKey){return Array.isArray(row[fullKey])?row[fullKey].length:Number(row[summaryKey]||0);}
 rows.sort(function(a,b){
  var employeesA=count(a,"employees","employeeCount"),employeesB=count(b,"employees","employeeCount");
  if(employeesA!==employeesB)return employeesB-employeesA;
  function weight(s){
   return count(s,"entries","entryCount")+
    10*count(s,"assignmentGroups","assignmentGroupCount")+
    3*count(s,"assignments","assignmentCount")+
    2*count(s,"deletedEntries","deletedEntryCount");
  }
  var diff=weight(b)-weight(a);
  if(diff)return diff;
  var dateA=Date.parse(a.createdAt||a.updatedAt||"")||Number.MAX_SAFE_INTEGER;
  var dateB=Date.parse(b.createdAt||b.updatedAt||"")||Number.MAX_SAFE_INTEGER;
  return dateA-dateB;
 });
 return rows[0]||null;
}
function renderWorkspaceOptions(){
 var label=$("ot-current-company-name"),space=active();
 if(label)label.textContent=space&&space.company&&space.company.name?
  space.company.name+(space.company.branch?" · "+space.company.branch:""):"لم يُسجّل اسم الشركة بعد؛ أدخله من الإعدادات.";
 var has=!!space;
 document.querySelectorAll("#ot-app .ot-tabs,#ot-app .ot-panel,#ot-app .ot-hero").forEach(function(n){n.hidden=!has;});
}
function createWorkspace(){
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية إنشاء الشركات أو الفروع.",true);return;}
 var name=window.prompt("اكتب اسم الشركة أو الفرع الجديد:","شركة جديدة");
 if(name===null)return;
 name=name.trim().slice(0,140);
 if(!name){say("اسم الشركة مطلوب",true);return;}
 var s=defaultSpace(name);
 if(!beginOperation("إنشاء مساحة عمل جديدة","يجري إنشاء مساحة الشركة الجديدة وحفظ بياناتها الأساسية.",null))return;
 putSpace(s).then(function(){completeOperation("تم إنشاء مساحة العمل "+name+" بنجاح.",{panel:"settings",settingsPane:"brand"});})
 .catch(function(e){failOperation(e,"تعذّر إنشاء مساحة العمل.");});
}
function duplicateWorkspace(){
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية إنشاء مساحة عمل جديدة.",true);return;}
 var s=active();if(!s)return;
 var name=window.prompt("اسم مساحة العمل المنسوخة:",(s.company.name||"شركة")+" – نسخة");
 if(name===null)return;
 var copy=JSON.parse(JSON.stringify(s));copy.id=uid("company_");copy.company.name=name.trim().slice(0,140)||"نسخة جديدة";copy.employees=[];copy.entries=[];copy.createdAt=new Date().toISOString();copy.revision=1;
 if(!beginOperation("إنشاء نسخة مساحة عمل","يجري إنشاء مساحة مستقلة للشركة دون نسخ سجلات الموظفين أو ساعات العمل.",null))return;
 putSpace(copy).then(function(){completeOperation("تم إنشاء نسخة مساحة العمل "+copy.company.name+" بنجاح.",{panel:"settings",settingsPane:"brand"});})
 .catch(function(e){failOperation(e,"تعذّر إنشاء نسخة مساحة العمل.");});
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
 applyBrand();syncPermissionControls();
 renderWorkspaceOptions();
 $("ot-company-label").textContent=s.company.name+(s.company.branch?" · "+s.company.branch:"");
 $("ot-period-label").textContent="الفترة: "+currentMonth();
 $("ot-dashboard-month").value=$("ot-dashboard-month").value||currentMonth();
 $("ot-record-month").value=$("ot-record-month").value||currentMonth();
 $("ot-report-from").value=$("ot-report-from").value||currentMonth();
 $("ot-report-to").value=$("ot-report-to").value||currentMonth();
 renderActivePanel();
}
function renderActivePanel(){
 var s=active();if(!s)return;
 var panel=document.querySelector(".ot-panel.is-active");
 var name=panel&&panel.dataset.panel||"dashboard";
 var guide=$("ot-assignment-guidance");
 if(guide)guide.hidden=!["assignments","assignment-review","assignment-changes","assignment-print","assignment-missed"].includes(name);
 if(["assignments","assignment-review","assignment-changes","assignment-print","assignment-missed"].includes(name)){
  document.dispatchEvent(new Event("ot-workspace-ready"));
  return;
 }
 if(name==="dashboard"){renderDashboard();return;}
 if(name==="entry"){renderEmployeeOptions();updateEntryClassification();return;}
 if(name==="records"){renderEmployeeOptions();renderRecords();return;}
 if(name==="reports"){renderReports();return;}
 if(name==="settings"){
  var pane=document.querySelector("[data-settings-pane].is-active");
  var target=pane&&pane.dataset.settingsPane;
  if(target==="database"){renderEmployees();return;}
  if(target==="policy"){fillPolicyForm();return;}
  if(target==="brand"){fillBrandForm();return;}
 }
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
 var index=s.employees.findIndex(function(e){return e.id===item.id;});
 var isNewEmployee=index<0,employeeSnapshot=oldEmployee?JSON.parse(JSON.stringify(oldEmployee)):null;
 if(!beginOperation(isNewEmployee?"إضافة موظف جديد":"حفظ تعديل بيانات الموظف","يجري حفظ بيانات الموظف وتحديث قاعدة البيانات المركزية.",$("ot-employee-form").querySelector('button[type="submit"]')))return;
 if(isNewEmployee)s.employees.push(item);else s.employees[index]=item;
 putSpace(s).then(function(){
  completeOperation(isNewEmployee?"تمت إضافة الموظف إلى قاعدة البيانات بنجاح.":"تم حفظ تعديلات ملف الموظف بنجاح.",{panel:"settings",settingsPane:"database"});
 }).catch(function(e){
  if(isNewEmployee)s.employees=s.employees.filter(function(employee){return employee.id!==item.id;});
  else if(employeeSnapshot)s.employees[index]=employeeSnapshot;
  $("ot-employee-form-card").hidden=false;
  failOperation(e,"تعذّر حفظ بيانات الموظف.");
 });
}
function removeEmployee(id){
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية إدارة بيانات الموظفين.",true);return;}
 var s=active();if(s.entries.some(function(r){return r.employeeId===id;})){say("لا يمكن حذف موظف لديه سجلات عمل إضافي؛ احتفظ بسجل الموظف لأغراض المراجعة.",true);return;}
 if(!window.confirm("حذف ملف هذا الموظف؟"))return;
 var snapshot=s.employees.slice();
 if(!beginOperation("حذف ملف الموظف","يجري حذف ملف الموظف وتحديث قاعدة البيانات مع الإبقاء على بيانات بقية الموظفين.",null))return;
 s.employees=s.employees.filter(function(e){return e.id!==id;});
 putSpace(s).then(function(){completeOperation("تم حذف ملف الموظف بنجاح.",{panel:"settings",settingsPane:"database"});})
 .catch(function(error){s.employees=snapshot;failOperation(error,"تعذّر حذف ملف الموظف.");});
}

var EMPLOYEE_IMPORT_ALIASES={
 code:["الرقم الوظيفي","الرقم الالي","رقم الموظف","كود الموظف","employee id","employee code","code","id"],
 name:["اسم الموظف","اسم العامل","الاسم","اسم","employee name","name"],
 phone:["رقم الجوال","رقم الهاتف","الجوال","الهاتف","phone","mobile"],
 department:["القسم","الادارة","الإدارة","department","department name"],
 costCenter:["مركز التكلفة","مركز الكلفة","cost center","costcenter","cost code"],
 job:["المسمى الوظيفي","المسمى","الوظيفة","job title","position","job"],
 salary:["الراتب الشهري","الراتب الاساسي الشهري","الاجر الاساسي الشهري","الراتب","الاجر الاساسي","basic salary","monthly salary","salary"],
 dailyWage:["الاجر اليومي","الأجر اليومي","اجر يومي","daily wage","daily salary"],
 dailyHours:["ساعات الدوام اليومية","ساعات الدوام","ساعات اليوم","daily hours","hours per day"],
 currency:["العملة","currency"],
 kind:["نوع الموظف","نوع العامل","employee type","kind","type"],
 effectiveDate:["تاريخ سريان الاجر","تاريخ السريان","effective date","salary effective date"]
};
function normalizeEmployeeImportHeader(value){
 return String(value==null?"":value).normalize("NFKC").toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g,"")
  .replace(/[أإآٱ]/g,"ا").replace(/ة/g,"ه").replace(/[ىي]/g,"ي")
  .replace(/[^\p{L}\p{N}]+/gu,"");
}
function employeeImportField(header){
 var key=normalizeEmployeeImportHeader(header);
 if(!key)return "";
 var fields=Object.keys(EMPLOYEE_IMPORT_ALIASES);
 for(var f=0;f<fields.length;f++){
  var field=fields[f],aliases=EMPLOYEE_IMPORT_ALIASES[field]
   .map(normalizeEmployeeImportHeader).sort(function(a,b){return b.length-a.length;});
  for(var i=0;i<aliases.length;i++){
   var alias=aliases[i];
   if(key===alias||(alias.length>=5&&key.indexOf(alias)>=0))return field;
  }
 }
 return "";
}
function findEmployeeImportHeader(rows){
 var best=null,limit=Math.min(rows.length,12);
 for(var r=0;r<limit;r++){
  var map={},row=rows[r]||[];
  row.forEach(function(value,index){var field=employeeImportField(value);if(field&&map[field]===undefined)map[field]=index;});
  var score=(map.name!==undefined?10:0)+(map.code!==undefined?5:0)+
   (map.department!==undefined?2:0)+(map.salary!==undefined?2:0)+
   (map.dailyWage!==undefined?2:0)+(map.job!==undefined?1:0);
  if(map.name!==undefined&&(!best||score>best.score))best={rowIndex:r,map:map,score:score};
 }
 if(!best||best.score<10)throw new Error("لم أتعرف على عناوين الأعمدة. يجب أن يتضمن الملف عمود «اسم الموظف» أو «الاسم»، ويفضل «الرقم الوظيفي».");
 return best;
}
function employeeImportCell(row,map,field){
 var index=map[field];
 if(index===undefined||index===null)return "";
 var value=row&&row[index];
 return value===undefined||value===null?"":value;
}
function employeeImportText(value){
 if(value instanceof Date&&!Number.isNaN(value.getTime()))return value.toISOString().slice(0,10);
 return String(value==null?"":value).trim();
}
function employeeImportNumber(value){
 if(value===undefined||value===null||String(value).trim()==="")return null;
 if(typeof value==="number")return Number.isFinite(value)?value:null;
 var text=String(value).trim()
  .replace(/[٠-٩]/g,function(d){return String("٠١٢٣٤٥٦٧٨٩".indexOf(d));})
  .replace(/[۰-۹]/g,function(d){return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d));})
  .replace(/[٬,]/g,"").replace(/[٫]/g,".");
 var number=Number(text);
 return Number.isFinite(number)?number:null;
}
function employeeImportDate(value){
 if(value===undefined||value===null||String(value).trim()==="")return "";
 if(value instanceof Date&&!Number.isNaN(value.getTime()))return value.toISOString().slice(0,10);
 if(typeof value==="number"&&window.XLSX&&window.XLSX.SSF&&window.XLSX.SSF.parse_date_code){
  var parsed=window.XLSX.SSF.parse_date_code(value);
  if(parsed&&parsed.y&&parsed.m&&parsed.d)return String(parsed.y)+"-"+String(parsed.m).padStart(2,"0")+"-"+String(parsed.d).padStart(2,"0");
 }
 var text=String(value).trim(),match=text.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
 if(match)return match[3]+"-"+match[2].padStart(2,"0")+"-"+match[1].padStart(2,"0");
 if(/^\d{4}-\d{2}-\d{2}$/.test(text))return text;
 var date=new Date(text);
 return Number.isNaN(date.getTime())?"":date.toISOString().slice(0,10);
}
function cloneEmployeeData(value){return JSON.parse(JSON.stringify(value||[]));}
function buildEmployeeImportPlan(records,map,workspace){
 var employees=cloneEmployeeData(workspace.employees||[]),seen=new Set(),preview=[],added=0,updated=0,skipped=0;
 records.forEach(function(record){
  var row=record.cells||[],line=record.line||0;
  var name=employeeImportText(employeeImportCell(row,map,"name"));
  var code=employeeImportText(employeeImportCell(row,map,"code"));
  var department=employeeImportText(employeeImportCell(row,map,"department"));
  var phone=employeeImportText(employeeImportCell(row,map,"phone"));
  var costCenter=employeeImportText(employeeImportCell(row,map,"costCenter"));
  var job=employeeImportText(employeeImportCell(row,map,"job"));
  var salary=employeeImportNumber(employeeImportCell(row,map,"salary"));
  var dailyWage=employeeImportNumber(employeeImportCell(row,map,"dailyWage"));
  var dailyHours=employeeImportNumber(employeeImportCell(row,map,"dailyHours"));
  var currency=employeeImportText(employeeImportCell(row,map,"currency")).toUpperCase();
  var kindText=normalizeEmployeeImportHeader(employeeImportCell(row,map,"kind"));
  var explicitKind=kindText?(/يومي|daily|غيررسمي/.test(kindText)?"daily":"official"):"";
  var rowHasData=row.some(function(value){return employeeImportText(value)!=="";});
  if(!rowHasData)return;
  if(!name){skipped++;preview.push({line:line,code:code,name:"—",department:department,status:"تجاوز",reason:"اسم الموظف فارغ"});return;}
  var matchIndex=-1;
  if(code)matchIndex=employees.findIndex(function(item){return normalizeEmployeeImportHeader(item.code)===normalizeEmployeeImportHeader(code);});
  if(matchIndex<0&&!code){
   var normalizedName=normalizeEmployeeImportHeader(name),normalizedDepartment=normalizeEmployeeImportHeader(department);
   matchIndex=employees.findIndex(function(item){
    return normalizeEmployeeImportHeader(item.name)===normalizedName&&
     normalizeEmployeeImportHeader(item.department||"")===normalizedDepartment;
   });
  }
  var old=matchIndex>=0?employees[matchIndex]:null;
  var kind=explicitKind||(old?(old.kind==="daily"?"daily":"official"):(dailyWage!==null&&(salary===null||salary===0)?"daily":"official"));
  var identity=code?"code:"+normalizeEmployeeImportHeader(code):
   "name:"+normalizeEmployeeImportHeader(name)+"|"+normalizeEmployeeImportHeader(department);
  if(seen.has(identity)){skipped++;preview.push({line:line,code:code,name:name,department:department,status:"تجاوز",reason:"صف مكرر داخل الملف"});return;}
  seen.add(identity);
  if(!old&&kind==="official"&&!code){
   skipped++;preview.push({line:line,code:code,name:name,department:department,status:"تجاوز",reason:"الرقم الوظيفي مطلوب للموظف الرسمي"});return;
  }
  if(kind==="daily"&&(dailyWage===null||dailyWage<=0)&&!(old&&Number(old.dailyWage)>0)){
   skipped++;preview.push({line:line,code:code,name:name,department:department,status:"تجاوز",reason:"الأجر اليومي مطلوب للعامل اليومي"});return;
  }
  if((salary!==null&&salary<0)||(dailyWage!==null&&dailyWage<0)||
     (dailyHours!==null&&(dailyHours<=0||dailyHours>12))){
   skipped++;preview.push({line:line,code:code,name:name,department:department,status:"تجاوز",reason:"قيمة الأجر أو ساعات الدوام غير صحيحة"});return;
  }
  var next=old?cloneEmployeeData([old])[0]:{
   id:uid("emp_"),kind:kind,code:"",name:name,phone:"",costCenter:"",department:"",job:"",
   salary:0,salaryMissing:false,dailyWage:0,dailyHours:num(workspace.policy&&workspace.policy.dailyHours)||8,
   currency:String(workspace.company&&workspace.company.currency||"YER"),effectiveDate:today(),isActive:true,history:[]
  };
  var changed=[];
  function setField(field,value){
   if(value===undefined||value===null||value==="")return;
   if(String(next[field]===undefined?"":next[field])!==String(value)){next[field]=value;changed.push(field);}
  }
  setField("kind",kind);
  if(code)setField("code",code.slice(0,40));
  setField("name",name.slice(0,120));
  setField("phone",phone.slice(0,30));
  setField("department",department.slice(0,100));
  setField("costCenter",costCenter.slice(0,120));
  setField("job",job.slice(0,100));
  if(salary!==null&&kind==="official")setField("salary",salary);
  if(dailyWage!==null&&kind==="daily")setField("dailyWage",dailyWage);
  if(dailyHours!==null)setField("dailyHours",dailyHours);
  if(currency&&["YER","SAR","USD","EUR"].indexOf(currency)>=0)setField("currency",currency);
  var effectiveDate=employeeImportDate(employeeImportCell(row,map,"effectiveDate"));
  if(effectiveDate)setField("effectiveDate",effectiveDate);
  if(kind==="daily"){next.salary=0;next.salaryMissing=false;}
  else{next.dailyWage=0;next.salaryMissing=!(Number(next.salary)>0);}
  next.history=Array.isArray(next.history)?next.history:[];
  if(!old||changed.length){
   next.history.push({at:new Date().toISOString(),by:state.ownerName,
    action:old?"excel-import-update":"excel-import-create",fields:old?changed.slice(0,30):["new-employee"]});
   next.history=next.history.slice(-50);
  }
  if(old){employees[matchIndex]=next;updated++;}
  else{employees.push(next);added++;}
  preview.push({line:line,code:next.code||code,name:name,department:department||next.department||"",status:old?"تحديث":"إضافة",reason:""});
 });
 return {employees:employees,added:added,updated:updated,skipped:skipped,preview:preview};
}
function renderEmployeeImportPreview(pending,plan){
 var host=$("ot-employee-import-preview");host.textContent="";host.hidden=false;
 var stats=document.createElement("div");stats.className="ot-import-stats";
 [["إضافة جديدة",plan.added],["تحديث موظف",plan.updated],["صفوف متجاوزة",plan.skipped]].forEach(function(item){
  var badge=document.createElement("span");badge.className="ot-import-stat";badge.textContent=item[0]+": "+item[1];stats.appendChild(badge);
 });
 host.appendChild(stats);
 var note=document.createElement("p");note.className="ot-muted";
 note.textContent="الملف: "+pending.fileName+" · تمت مطابقة السجلات بالرقم الوظيفي. لن تُحذف أي سجلات غير موجودة في الملف، ولن تستبدل الخلايا الفارغة بيانات محفوظة.";
 host.appendChild(note);
 var shown=plan.preview.slice(0,30),table=document.createElement("div");table.className="ot-table-wrap";
 table.innerHTML="<table><thead><tr><th>صف Excel</th><th>الرقم الوظيفي</th><th>اسم الموظف</th><th>القسم</th><th>النتيجة</th><th>ملاحظة</th></tr></thead><tbody>"+
  shown.map(function(item){return "<tr><td>"+esc(item.line)+"</td><td>"+esc(item.code||"—")+"</td><td>"+esc(item.name)+"</td><td>"+esc(item.department||"—")+"</td><td class='ot-import-result'>"+esc(item.status)+"</td><td>"+esc(item.reason||"—")+"</td></tr>";}).join("")+
  "</tbody></table>";
 host.appendChild(table);
 if(plan.preview.length>shown.length){
  var more=document.createElement("p");more.className="ot-muted";more.textContent="تم إخفاء بقية الصفوف في المعاينة ("+(plan.preview.length-shown.length)+" صفاً إضافياً).";host.appendChild(more);
 }
 var actions=document.createElement("div");actions.className="ot-import-actions";
 var approve=document.createElement("button");approve.type="button";approve.id="ot-employee-import-confirm";approve.className="btn primary";
 approve.textContent="اعتماد تحديث قاعدة الموظفين";approve.disabled=plan.added+plan.updated===0;
 var cancel=document.createElement("button");cancel.type="button";cancel.id="ot-employee-import-cancel";cancel.className="btn";cancel.textContent="إلغاء المعاينة";
 actions.appendChild(approve);actions.appendChild(cancel);host.appendChild(actions);
 approve.addEventListener("click",confirmEmployeeImport);
 cancel.addEventListener("click",cancelEmployeeImport);
}
async function previewEmployeeImport(file){
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية إدارة قاعدة بيانات الموظفين.",true);return;}
 if(!file)return;
 if(file.size>15000000){say("حجم ملف الموظفين أكبر من 15 ميجابايت.",true);return;}
 try{
  say("يجري تحميل قارئ Excel...");
  await ensureXlsx();
  say("يجري قراءة ملف الموظفين...");
  var buffer=await file.arrayBuffer(),workbook=window.XLSX.read(buffer,{type:"array",cellDates:true});
  var names=workbook.SheetNames||[];
  var sheetName=names.find(function(name){
   var key=normalizeEmployeeImportHeader(name);return key==="الموظفون"||key==="employees";
  });
  if(!sheetName)sheetName=names.find(function(name){return normalizeEmployeeImportHeader(name)!=="restoredata";});
  if(!sheetName)throw new Error("ملف Excel لا يحتوي على ورقة بيانات قابلة للقراءة.");
  var rows=window.XLSX.utils.sheet_to_json(workbook.Sheets[sheetName],{header:1,raw:true,defval:"",blankrows:false});
  var header=findEmployeeImportHeader(rows);
  var records=rows.slice(header.rowIndex+1).map(function(cells,index){return {cells:cells,line:header.rowIndex+index+2};})
   .filter(function(record){return record.cells.some(function(value){return employeeImportText(value)!=="";});});
  if(!records.length)throw new Error("تم العثور على عناوين الأعمدة، لكن الملف لا يحتوي على سجلات موظفين.");
  if(records.length>10000)throw new Error("عدد صفوف الملف يتجاوز الحد المسموح وهو 10,000 صف.");
  var workspace=active();if(!workspace)throw new Error("اختر الشركة أولاً.");
  var pending={workspaceId:workspace.id,revision:Number(workspace.revision||1),fileName:file.name,records:records,map:header.map};
  var plan=buildEmployeeImportPlan(records,header.map,workspace);
  if(plan.employees.length>3000)throw new Error("سيصبح عدد الموظفين أكبر من الحد المسموح (3,000 موظف).");
  state.pendingEmployeeImport=pending;
  $("ot-employee-import-filename").textContent=file.name;
  renderEmployeeImportPreview(pending,plan);
  say("اكتملت قراءة الملف. راجع المعاينة ثم اعتمد تحديث قاعدة البيانات.");
 }catch(error){
  state.pendingEmployeeImport=null;$("ot-employee-import-preview").hidden=true;
  say(error.message||"تعذرت قراءة ملف الموظفين.",true);
 }
}
function cancelEmployeeImport(){
 state.pendingEmployeeImport=null;
 $("ot-employee-import-preview").textContent="";
 $("ot-employee-import-preview").hidden=true;
 $("ot-employee-import-filename").textContent="لم يتم اختيار ملف";
 say("تم إلغاء معاينة استيراد الموظفين دون تعديل قاعدة البيانات.");
}
async function confirmEmployeeImport(){
 var pending=state.pendingEmployeeImport;
 if(!pending)return;
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية تحديث قاعدة الموظفين.",true);return;}
 if(!active()||active().id!==pending.workspaceId){say("تغيرت الشركة المحددة. أعد اختيار الملف بعد فتح الشركة الصحيحة.",true);return;}
 var button=$("ot-employee-import-confirm");if(!button)return;
 if(!beginOperation("استيراد قاعدة الموظفين","يجري فحص النسخة الحالية ودمج صفوف Excel ثم حفظ التغييرات. يرجى عدم إغلاق الصفحة.",button))return;
 button.disabled=true;button.textContent="يجري حفظ الموظفين...";
 try{
  var latest=await overtimeApi("/api/overtime/workspaces/"+encodeURIComponent(pending.workspaceId),"GET");
  var fresh=latest.workspace;
  if(!fresh)throw new Error("لم يتم العثور على قاعدة بيانات الشركة في الخادم.");
  if(Number(fresh.revision||1)!==pending.revision)throw new Error("تغيرت بيانات الشركة منذ معاينة الملف. حدّث البيانات وأعد اختيار الملف حتى لا تستبدل تعديلات أحدث.");
  var plan=buildEmployeeImportPlan(pending.records,pending.map,fresh);
  if(!plan.added&&!plan.updated)throw new Error("لا توجد صفوف صالحة للإضافة أو التحديث. راجع ملاحظات الصفوف المتجاوزة.");
  if(plan.employees.length>3000)throw new Error("عدد الموظفين بعد الاستيراد يتجاوز الحد المسموح.");
  fresh.employees=plan.employees;
  if(new TextEncoder().encode(JSON.stringify(fresh)).byteLength>1800000)throw new Error("حجم قاعدة البيانات بعد الاستيراد يتجاوز حد التخزين الآمن. قلّل حجم البيانات أو أرشف السجلات القديمة.");
  await putSpace(fresh);
  state.pendingEmployeeImport=null;
  $("ot-employee-import-preview").textContent="";
  $("ot-employee-import-preview").hidden=true;
  $("ot-employee-import-filename").textContent="تم استيراد: "+pending.fileName;
  renderAll();
  completeOperation("تم تحديث قاعدة الموظفين بنجاح: إضافة "+plan.added+" موظف، وتحديث "+plan.updated+" موظف. لم تُحذف السجلات غير الموجودة في الملف.",{panel:"settings",settingsPane:"database"});
 }catch(error){failOperation(error,"تعذّر حفظ قاعدة الموظفين.");}
 finally{
  var current=$("ot-employee-import-confirm");
  if(current){current.disabled=false;current.textContent="اعتماد تحديث قاعدة الموظفين";}
 }
}
async function downloadEmployeeTemplate(){
 try{await ensureXlsx();}catch(error){say(error.message,true);return;}
 var headers=["الرقم الوظيفي","اسم الموظف","القسم","مركز التكلفة","المسمى الوظيفي","رقم الجوال","الراتب الشهري","الأجر اليومي","ساعات الدوام اليومية","العملة","نوع الموظف","تاريخ سريان الأجر"];
 var workbook=window.XLSX.utils.book_new(),sheet=window.XLSX.utils.aoa_to_sheet([headers]);
 sheet["!cols"]=headers.map(function(value){return {wch:Math.max(18,String(value).length+5)};});
 window.XLSX.utils.book_append_sheet(workbook,sheet,"الموظفون");
 var output=window.XLSX.write(workbook,{bookType:"xlsx",type:"array",compression:true});
 downloadExcelBlob(new Blob([output],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),"نموذج-قاعدة-الموظفين.xlsx");
 say("تم تنزيل نموذج قاعدة الموظفين. أدخل البيانات ثم اختره من زر استيراد Excel.");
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
 var snapshot=s.entries.slice();
 if(!beginOperation("حذف سجل العمل الإضافي","يجري حذف السجل غير المعتمد وتحديث إجماليات الموظف والتقارير.",null))return;
 s.entries=s.entries.filter(function(x){return x.id!==id;});
 putSpace(s).then(function(){completeOperation("تم حذف سجل العمل الإضافي وتحديث البيانات والتقارير.",{panel:"records"});})
 .catch(function(e){s.entries=snapshot;failOperation(e,"تعذّر حذف سجل العمل الإضافي.");});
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
 refreshLimitFlags();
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
 putSpace(s).then(function(){applyBrand();renderAll();say("تم حفظ اسم الشركة وبيانات الكليشة والألوان والشعار من الإعدادات.");});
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
async function exportXlsxSheet(sheetName,filename,headers,rows){
 try{await ensureXlsx();}catch(error){say(error.message,true);return;}
 var workbook=window.XLSX.utils.book_new();
 var matrix=[headers].concat((rows||[]).map(function(row){return headers.map(function(_,index){var value=row[index];return value===undefined||value===null?"":value;});}));
 var sheet=window.XLSX.utils.aoa_to_sheet(matrix);
 sheet["!cols"]=headers.map(function(value){return{wch:Math.min(36,Math.max(14,String(value).length+4))};});
 if(sheet["!ref"])sheet["!autofilter"]={ref:sheet["!ref"]};
 window.XLSX.utils.book_append_sheet(workbook,sheet,sheetName);
 var output=window.XLSX.write(workbook,{bookType:"xlsx",type:"array",compression:true});
 downloadExcelBlob(new Blob([output],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),filename);
}
function exportRecords(){
 var rows=filteredRecords();if(!rows.length){say("لا توجد سجلات لتصديرها",true);return;}
 exportXlsxSheet("سجل الساعات","كشف-الاجور-الاضافية-"+safeBackupPart(active().company.name)+".xlsx",
 ["التاريخ","الرقم الوظيفي","الموظف","القسم","النوع","المناسبة الخاصة","من","إلى","الدقائق","الساعات","أجر الساعة","المعامل","المستحق","العملة","ساعات الدوام المعتادة","تجاوز الحد","سبب التكليف"],
 rows.map(function(r){return[r.date,r.employeeCode,r.employeeName,r.department,r.typeLabel,r.specialDay?r.specialLabel:"",r.start,r.end,r.minutes,r.hours,r.hourlyRate,r.factor,r.amount,r.currency,r.regularHours,r.limitExceeded?"نعم":"لا",r.note];}));
}
function exportReport(){
 var rows=aggregateReport(reportRows());if(!rows.length){say("لا توجد بيانات للتقرير",true);return;}
 exportXlsxSheet("تقرير المستحقات","تقرير-العمل-الاضافي-"+safeBackupPart(active().company.name)+".xlsx",
 ["الموظف","القسم","الساعات","المستحق","العملة","عادي","ليلي/راحة/عطلة","الأيام المميزة"],
 rows.map(function(r){return[r.name,r.department,r.hours,r.amount,r.currency,r.ordinary,r.other,r.specialDays.join(" · ")];}));
}
function exportXlsxRows(sheetName,filename,headers,rows,mapper){
 var data=(rows||[]).map(function(row,index){return mapper?mapper(row,index):row;});
 exportXlsxSheet(sheetName,filename,headers,data);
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

function safeBackupPart(value){
 return String(value||"شركة").trim().replace(/[\\\\/:*?"<>|]+/g,"-").replace(/\s+/g,"-").slice(0,50)||"شركة";
}
function downloadExcelBlob(blob,filename){
 var url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download=filename;a.rel="noopener";document.body.appendChild(a);a.click();a.remove();
 setTimeout(function(){URL.revokeObjectURL(url);},1500);
}
function sha256Hex(value){
 if(!window.crypto||!crypto.subtle)return Promise.reject(new Error("المتصفح لا يدعم التحقق الآمن من ملف Excel."));
 return crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)).then(function(buffer){
  return Array.prototype.map.call(new Uint8Array(buffer),function(x){return x.toString(16).padStart(2,"0");}).join("");
 });
}
function splitBackupPayload(payload){
 var chunks=[],offset=0,size=28000;
 while(offset<payload.length){
  var end=Math.min(payload.length,offset+size);
  if(end<payload.length&&/^[\uDC00-\uDFFF]$/.test(payload.charAt(end)))end--;
  chunks.push(payload.slice(offset,end));offset=end;
 }
 return chunks.length?chunks:[""];
}
function addBackupSheet(workbook,name,headers,rows){
 var matrix=[headers].concat((rows||[]).map(function(row){
  return headers.map(function(key){var value=row[key];return value===undefined||value===null?"":value;});
 }));
 var sheet=window.XLSX.utils.aoa_to_sheet(matrix);
 sheet["!cols"]=headers.map(function(key){return{wch:Math.min(38,Math.max(14,String(key).length+4))};});
 if(sheet["!ref"])sheet["!autofilter"]={ref:sheet["!ref"]};
 window.XLSX.utils.book_append_sheet(workbook,sheet,name);
}
function collectBackupAuditRows(space){
 var rows=[];
 function push(scope,recordId,actor,action,at,details){
  rows.push({scope:scope,recordId:recordId||"",actor:actor||"",action:action||"",at:at||"",details:details||""});
 }
 (space.systemEvents||[]).forEach(function(event){push("النظام",space.id,event.actorName,event.action,event.at,event.details);});
 (space.employees||[]).forEach(function(employee){
  (employee.history||[]).forEach(function(event){push("الموظف",employee.id,event.by,event.action,event.at,
   "الحقول: "+(event.fields||[]).join("، ")+" | قبل: "+JSON.stringify(event.before||{})+" | بعد: "+JSON.stringify(event.after||{}));});
 });
 (space.entries||[]).forEach(function(entry){
  (entry.events||[]).forEach(function(event){push("سجل ساعات",entry.id,event.actorName||event.actor,event.action,event.at,event.details);});
 });
 (space.deletedEntries||[]).forEach(function(entry){
  (entry.events||[]).forEach(function(event){push("سجل محذوف",entry.id,event.actorName||event.actor,event.action,event.at,event.details);});
  if(entry.deletedAt)push("سجل محذوف",entry.id,entry.deletedBy&&entry.deletedBy.name,"deleted",entry.deletedAt,entry.voidReason||"حذف سجل غير معتمد");
 });
 (space.assignments||[]).forEach(function(assignment){
  (assignment.reviewHistory||[]).forEach(function(event){push("تبويب إدارة",assignment.id,event.actorName,event.actionLabel||event.action,event.at,event.comment);});
  (assignment.employeeReviews||[]).forEach(function(review){
   (review.history||[]).forEach(function(event){push("مراجعة موظف",review.employeeId,event.actorName,event.actionLabel||event.action,event.at,event.comment);});
  });
 });
 (space.assignmentGroups||[]).forEach(function(group){
  (group.reviewHistory||[]).forEach(function(event){push("تكليف رئيسي",group.id,event.actorName,event.actionLabel||event.action,event.at,event.comment);});
 });
 return rows;
}
async function createExcelBackup(space){
 await ensureXlsx();
 var exportedAt=new Date().toISOString();
 var backup={format:"TG_OVERTIME_EXCEL_BACKUP",schemaVersion:1,exportedAt:exportedAt,exportedBy:state.ownerName,workspace:space};
 var payload=JSON.stringify(backup);
 var bytes=new TextEncoder().encode(JSON.stringify(space)).byteLength;
 if(bytes>1800000)return Promise.reject(new Error("حجم بيانات الشركة أكبر من حد النسخ الاحتياطي المسموح. قلّل حجم الشعار أو أرشف السجلات القديمة."));
 return sha256Hex(payload).then(function(checksum){
  var chunks=splitBackupPayload(payload),workbook=window.XLSX.utils.book_new();
  var company=space.company||{},brand=space.brand||{},policy=space.policy||{};
  addBackupSheet(workbook,"دليل النسخة",["البيان","القيمة"],[
   {البيان:"نوع الملف",القيمة:"نسخة احتياطية كاملة لحساب الأجر الإضافي"},
   {البيان:"إصدار النسخة",القيمة:"1"},
   {البيان:"تاريخ النسخ",القيمة:exportedAt},
   {البيان:"منفذ النسخ",القيمة:state.ownerName},
   {البيان:"الشركة",القيمة:company.name||""},
   {البيان:"الفرع",القيمة:company.branch||""},
   {البيان:"معرّف الشركة في قاعدة البيانات",القيمة:space.id},
   {البيان:"عدد الموظفين",القيمة:(space.employees||[]).length},
   {البيان:"سجلات الساعات الحالية",القيمة:(space.entries||[]).length},
   {البيان:"التكليفات الرئيسية",القيمة:(space.assignmentGroups||[]).length},
   {البيان:"تبويبات الإدارات",القيمة:(space.assignments||[]).length},
   {البيان:"السجلات المحذوفة",القيمة:(space.deletedEntries||[]).length},
   {البيان:"سجل حركات النظام",القيمة:collectBackupAuditRows(space).length},
   {البيان:"بصمة سلامة البيانات",القيمة:checksum},
   {البيان:"طريقة الاستعادة",القيمة:"من زر استعادة Excel داخل حساب الأجر الإضافي"},
   {البيان:"تنبيه",القيمة:"لا تعدّل ورقة RESTORE_DATA. تعديلها يمنع التحقق من سلامة النسخة."}
  ]);
  addBackupSheet(workbook,"بيانات الشركة",["القسم","البيان","القيمة"],[
   {القسم:"الشركة",البيان:"الاسم",القيمة:company.name||""},
   {القسم:"الشركة",البيان:"الفرع",القيمة:company.branch||""},
   {القسم:"الشركة",البيان:"العنوان",القيمة:company.address||""},
   {القسم:"الشركة",البيان:"الاتصال",القيمة:company.contact||""},
   {القسم:"الشركة",البيان:"العملة",القيمة:company.currency||""},
   {القسم:"السياسة",البيان:"معاملات الاحتساب",القيمة:JSON.stringify(policy.factors||{})},
   {القسم:"السياسة",البيان:"مقسوم الراتب",القيمة:policy.monthDivisor||""},
   {القسم:"السياسة",البيان:"ساعات اليوم",القيمة:policy.dailyHours||""},
   {القسم:"السياسة",البيان:"ساعات رمضان",القيمة:policy.ramadanHours||""},
   {القسم:"السياسة",البيان:"الحد اليومي",القيمة:policy.dailyLimit||""},
   {القسم:"السياسة",البيان:"رمضان مفعل",القيمة:policy.ramadan===true?"نعم":"لا"},
   {القسم:"الهوية",البيان:"الألوان",القيمة:JSON.stringify({primary:brand.primary,secondary:brand.secondary,heading:brand.heading,showLogo:brand.showLogo,watermark:brand.watermark})},
   {القسم:"الهوية",البيان:"الشعار محفوظ ضمن ملف الاستعادة الكامل",القيمة:brand.logoData?"نعم":"لا"}
  ]);
  addBackupSheet(workbook,"الموظفون",["المعرّف","الرقم الوظيفي","الاسم","نوع الموظف","القسم","مركز التكلفة","المسمى","الراتب الشهري","الأجر اليومي","ساعات اليوم","العملة","تاريخ سريان الأجر","فعال","عدد تغييرات السجل"],(space.employees||[]).map(function(item){return{
   "المعرّف":item.id,"الرقم الوظيفي":item.code,"الاسم":item.name,"نوع الموظف":item.kind==="daily"?"عامل يومي":"رسمي",
   "القسم":item.department,"مركز التكلفة":item.costCenter,"المسمى":item.job,"الراتب الشهري":item.salary,
   "الأجر اليومي":item.dailyWage,"ساعات اليوم":item.dailyHours,"العملة":item.currency,
   "تاريخ سريان الأجر":item.effectiveDate,"فعال":item.isActive===false?"لا":"نعم","عدد تغييرات السجل":(item.history||[]).length
  };}));
  addBackupSheet(workbook,"التكليفات الرئيسية",["المعرّف","رقم التكليف","الموضوع","من تاريخ","إلى تاريخ","الإدارات","عدد التبويبات","عدد ملاحظات المراجعة","التكليفات المدمجة"],(space.assignmentGroups||[]).map(function(item){return{
   "المعرّف":item.id,"رقم التكليف":item.number,"الموضوع":item.title,"من تاريخ":item.fromDate,"إلى تاريخ":item.toDate,
   "الإدارات":(item.departments||[]).join("، "),"عدد التبويبات":(item.tabIds||[]).length,
   "عدد ملاحظات المراجعة":(item.reviewHistory||[]).length,"التكليفات المدمجة":(item.mergedFrom||[]).join("، ")
  };}));
  addBackupSheet(workbook,"تبويبات الإدارات",["المعرّف","رقم التبويب","التكليف الرئيسي","الإدارة","من تاريخ","إلى تاريخ","الحالة","عدد الموظفين المراجعين","عدد أحداث المراجعة"],(space.assignments||[]).map(function(item){return{
   "المعرّف":item.id,"رقم التبويب":item.number,"التكليف الرئيسي":item.masterNumber,"الإدارة":item.department,
   "من تاريخ":item.fromDate,"إلى تاريخ":item.toDate,"الحالة":item.workflowStatus,
   "عدد الموظفين المراجعين":(item.employeeReviews||[]).length,"عدد أحداث المراجعة":(item.reviewHistory||[]).length
  };}));
  addBackupSheet(workbook,"سجلات الساعات",["المعرّف","التاريخ","الرقم الوظيفي","الموظف","القسم","نوع العمل","من","إلى","الاستراحة بالدقائق","الساعات","ساعات الدوام","المعامل","أجر الساعة","المبلغ","العملة","مركز التكلفة الأصلي","المركز المستفيد","المواصلات","حالة الاعتماد","اعتماد الساعات","اعتماد المستحقات","سبب العمل","عدد حركات السجل"],(space.entries||[]).map(function(item){return{
   "المعرّف":item.id,"التاريخ":item.date,"الرقم الوظيفي":item.employeeCode,"الموظف":item.employeeName,"القسم":item.department,
   "نوع العمل":item.typeLabel||item.type,"من":item.start,"إلى":item.end,"الاستراحة بالدقائق":item.breakMinutes,
   "الساعات":item.hours,"ساعات الدوام":item.regularHours,"المعامل":item.factor,"أجر الساعة":item.hourlyRate,
   "المبلغ":item.amount,"العملة":item.currency,"مركز التكلفة الأصلي":item.originalCostCenter,
   "المركز المستفيد":item.assignedCostCenter||item.assignmentDepartment,"المواصلات":item.transportAmount,
   "حالة الاعتماد":item.status,"اعتماد الساعات":item.hoursApprovedAt,"اعتماد المستحقات":item.payrollApprovedAt,
   "سبب العمل":item.note,"عدد حركات السجل":(item.events||[]).length
  };}));
  addBackupSheet(workbook,"السجلات المحذوفة",["المعرّف","التاريخ","الموظف","الرقم الوظيفي","الساعات","المبلغ","العملة","سبب الحذف","من حذف","تاريخ الحذف","عدد الحركات"],(space.deletedEntries||[]).map(function(item){return{
   "المعرّف":item.id,"التاريخ":item.date,"الموظف":item.employeeName,"الرقم الوظيفي":item.employeeCode,
   "الساعات":item.hours,"المبلغ":item.amount,"العملة":item.currency,"سبب الحذف":item.voidReason,
   "من حذف":item.deletedBy&&item.deletedBy.name,"تاريخ الحذف":item.deletedAt,"عدد الحركات":(item.events||[]).length
  };}));
  addBackupSheet(workbook,"سجل العمليات",["النطاق","معرّف السجل","المنفذ","العملية","التاريخ والوقت","التفاصيل"],collectBackupAuditRows(space).map(function(item){return{
   "النطاق":item.scope,"معرّف السجل":item.recordId,"المنفذ":item.actor,"العملية":item.action,"التاريخ والوقت":item.at,"التفاصيل":item.details
  };}));
  var rawRows=[["format","schemaVersion","exportedAt","workspaceId","chunkIndex","chunkCount","sha256","payload"]];
  chunks.forEach(function(chunk,index){rawRows.push([backup.format,backup.schemaVersion,backup.exportedAt,space.id,index+1,chunks.length,checksum,chunk]);});
  var rawSheet=window.XLSX.utils.aoa_to_sheet(rawRows);
  rawSheet["!cols"]=[{wch:32},{wch:12},{wch:28},{wch:28},{wch:12},{wch:12},{wch:66},{wch:50}];
  window.XLSX.utils.book_append_sheet(workbook,rawSheet,"RESTORE_DATA");
  workbook.Workbook=workbook.Workbook||{};
  workbook.Workbook.Sheets=workbook.SheetNames.map(function(name){return{name:name,Hidden:name==="RESTORE_DATA"?1:0};});
  workbook.Props={Title:"نسخة احتياطية كاملة لحساب الأجر الإضافي",Subject:"نسخة قابلة للاستعادة",Author:state.ownerName,CreatedDate:new Date()};
  return window.XLSX.write(workbook,{bookType:"xlsx",type:"array",compression:true});
 });
}
function exportBackup(){
 if(!state.permissions.overtime_export){say("لا تملك صلاحية تصدير البيانات.",true);return;}
 var activeId=active()&&active().id;if(!activeId){say("اختر الشركة أولاً.",true);return;}
 say("يجري تحديث بيانات الشركة وتجهيز نسخة Excel كاملة...");
 listSpaces().then(function(items){
  state.spaces=items;state.remoteIds=new Set(items.map(function(item){return item.id;}));
  var space=items.find(function(item){return item.id===activeId;});
  if(!space)throw new Error("الشركة المحددة غير موجودة في قاعدة البيانات.");
  state.active=space;renderWorkspaceOptions();
  return createExcelBackup(space).then(function(output){
   var blob=new Blob([output],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
   downloadExcelBlob(blob,"نسخة-احتياطية-"+safeBackupPart(space.company.name)+"-"+today()+".xlsx");
   say("تم تنزيل نسخة Excel كاملة من قاعدة البيانات، وتشمل السجلات وسجل العمليات والتكليفات.");
  });
 }).catch(function(error){say(error.message||"تعذّر إنشاء نسخة Excel.",true);});
}
async function readExcelBackup(file){
 await ensureXlsx();
 if(!file||!file.name||!/\.xlsx$/i.test(file.name))throw new Error("اختر ملف نسخة احتياطية بصيغة XLSX.");
 if(file.size>20000000)throw new Error("حجم ملف النسخة أكبر من 20 ميجابايت.");
 var buffer=await file.arrayBuffer();
 var workbook=window.XLSX.read(buffer,{type:"array",cellDates:false});
 var sheet=workbook.Sheets.RESTORE_DATA;
 if(!sheet)throw new Error("هذا الملف لا يحتوي على ورقة بيانات الاستعادة. استخدم نسخة Excel صادرة من حساب الأجر الإضافي.");
 var rows=window.XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:""});
 if(!rows.length||rows[0][0]!=="format"||rows[0][7]!=="payload")throw new Error("بنية ورقة الاستعادة غير معروفة.");
 var records=rows.slice(1).filter(function(row){return row&&row.length&&row[0]!=="";});
 if(!records.length)throw new Error("ورقة الاستعادة لا تحتوي على بيانات.");
 var first=records[0],format=String(first[0]||""),version=Number(first[1]),exportedAt=String(first[2]||"");
 var workspaceId=String(first[3]||""),chunkCount=Number(first[5]),checksum=String(first[6]||"");
 if(format!=="TG_OVERTIME_EXCEL_BACKUP"||version!==1||!workspaceId||!Number.isInteger(chunkCount)||chunkCount<1||chunkCount>1000||records.length!==chunkCount){
  throw new Error("إصدار النسخة أو عدد أجزاء بياناتها غير صحيح.");
 }
 var chunks=new Array(chunkCount);
 records.forEach(function(row){
  if(String(row[0])!==format||Number(row[1])!==version||String(row[2])!==exportedAt||String(row[3])!==workspaceId||
     Number(row[5])!==chunkCount||String(row[6])!==checksum)throw new Error("توجد أجزاء لا تتطابق مع بيانات تعريف النسخة.");
  var index=Number(row[4])-1;
  if(!Number.isInteger(index)||index<0||index>=chunkCount||chunks[index]!==undefined)throw new Error("ترقيم أجزاء النسخة غير صحيح أو مكرر.");
  chunks[index]=String(row[7]||"");
 });
 if(chunks.some(function(chunk){return chunk===undefined;}))throw new Error("بعض أجزاء النسخة الاحتياطية مفقودة.");
 var payload=chunks.join("");
 if(await sha256Hex(payload)!==checksum)throw new Error("فشل التحقق من سلامة ملف Excel. قد يكون عُدّل أو تلف.");
 var backup;
 try{backup=JSON.parse(payload);}catch(_){throw new Error("بيانات الاستعادة داخل Excel غير قابلة للقراءة.");}
 var space=backup&&backup.workspace;
 if(!backup||backup.format!==format||backup.schemaVersion!==version||!space||space.id!==workspaceId||
    !space.company||!String(space.company.name||"").trim()||!Array.isArray(space.employees)||
    !Array.isArray(space.entries)||!Array.isArray(space.assignments)||!Array.isArray(space.assignmentGroups)){
  throw new Error("ملف النسخة غير مكتمل: يجب أن يحتوي على الشركة والموظفين والساعات والتكليفات.");
 }
 if(new TextEncoder().encode(JSON.stringify(space)).byteLength>1800000)throw new Error("بيانات النسخة أكبر من الحد المسموح للاستعادة.");
 if(space.employees.length>3000||space.entries.length>20000||space.assignments.length>2000||space.assignmentGroups.length>1000){
  throw new Error("تتجاوز النسخة الحدود المسموحة لعدد الموظفين أو السجلات أو التكليفات.");
 }
 return backup;
}
function showExcelRestoreDialog(backup,fileName,existing){
 state.pendingExcelRestore={backup:backup,fileName:fileName||"نسخة Excel.xlsx"};
 var space=backup.workspace,host=$("ot-excel-restore-summary");
 host.textContent="";
 var company=space.company||{};
 var details=[
  ["الشركة",company.name+(company.branch?" · "+company.branch:"")],
  ["معرّف الشركة",space.id],
  ["تاريخ إنشاء النسخة",backup.exportedAt||"غير محدد"],
  ["الموظفون",(space.employees||[]).length+" موظف"],
  ["سجلات ساعات العمل",(space.entries||[]).length+" سجل"],
  ["التكليفات الرئيسية",(space.assignmentGroups||[]).length+" تكليف"],
  ["تبويبات الإدارات",(space.assignments||[]).length+" تبويب"],
  ["السجلات المحذوفة",(space.deletedEntries||[]).length+" سجل"],
  ["حركات المراجعة والتدقيق",collectBackupAuditRows(space).length+" حركة"],
  ["مكان الاستعادة",existing?"استبدال مساحة العمل المطابقة لهذا المعرّف":"إعادة إنشاء مساحة العمل من النسخة"]
 ];
 details.forEach(function(item){
  var row=document.createElement("div"),label=document.createElement("strong"),value=document.createElement("span");
  row.className="ot-restore-summary-row";label.textContent=item[0];value.textContent=String(item[1]||"—");
  row.appendChild(label);row.appendChild(value);host.appendChild(row);
 });
 var dialog=$("ot-excel-restore-dialog");
 if(dialog.showModal)dialog.showModal();else dialog.setAttribute("open","open");
}
async function importBackup(file){
 if(!state.permissions.overtime_manage_workspaces){say("استعادة النسخة الاحتياطية متاحة لمدير النظام فقط.",true);return;}
 if(!file)return;
 try{
  say("يجري فحص ملف Excel والتحقق من سلامته...");
  var backup=await readExcelBackup(file);
  var spaces=await listSpaces();
  state.spaces=spaces;state.remoteIds=new Set(spaces.map(function(item){return item.id;}));
  var existing=spaces.find(function(item){return item.id===backup.workspace.id;})||null;
  if(active()&&spaces.some(function(item){return item.id===active().id;}))state.active=spaces.find(function(item){return item.id===active().id;});
  showExcelRestoreDialog(backup,file.name,existing);
 }catch(error){say(error.message||"تعذّرت قراءة ملف Excel.",true);}
}
async function confirmExcelRestore(){
 var pending=state.pendingExcelRestore,button=$("ot-excel-restore-confirm");
 if(!pending||!pending.backup||!button)return;
 if(!state.permissions.overtime_manage_workspaces){say("لا تملك صلاحية استعادة النسخ الاحتياطية.",true);return;}
 if(!beginOperation("استعادة نسخة Excel","يجري تجهيز نسخة أمان من البيانات الحالية ثم استعادة بيانات الملف والتحقق من حفظها.",button))return;
 button.disabled=true;button.textContent="يجري تجهيز الاستعادة...";
 try{
  var backup=pending.backup,space=backup.workspace;
  var spaces=await listSpaces(),existing=spaces.find(function(item){return item.id===space.id;})||null;
  var expectedRevision=existing?Number(existing.revision||1):0;
  if(existing){
   var preRestore=await createExcelBackup(existing);
   var preBlob=new Blob([preRestore],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
   downloadExcelBlob(preBlob,"نسخة-قبل-الاستعادة-"+safeBackupPart(existing.company.name)+"-"+today()+".xlsx");
  }
  var result=await overtimeApi("/api/overtime/workspaces/"+encodeURIComponent(space.id)+"/restore-from-excel","POST",{
   workspace:space,expectedRevision:expectedRevision,backupExportedAt:backup.exportedAt||"",backupFileName:pending.fileName
  });
  if(!result.workspace)throw new Error("لم يرجع الخادم بيانات الشركة بعد الاستعادة.");
  var updated=await listSpaces();
  state.spaces=updated;state.remoteIds=new Set(updated.map(function(item){return item.id;}));
  state.active=updated.find(function(item){return item.id===space.id;})||result.workspace;
  if(!updated.some(function(item){return item.id===space.id;}))state.spaces.push(result.workspace);
  renderWorkspaceOptions();renderAll();
  var dialog=$("ot-excel-restore-dialog");if(dialog.open)dialog.close();
  state.pendingExcelRestore=null;
  selectTab("dashboard");
  completeOperation(result.created?"أُعيد إنشاء الشركة من نسخة Excel واستُعيدت جميع تفاصيلها في قاعدة البيانات.":"تمت استعادة بيانات Excel بالكامل إلى قاعدة البيانات، مع حفظ حركة الاستعادة في سجل التدقيق.",{panel:"dashboard"});
 }catch(error){failOperation(error,"تعذّرت استعادة نسخة Excel.");}
 finally{button.disabled=false;button.textContent="تنزيل نسخة حالية ثم تنفيذ الاستعادة";}
}

function resetWorkspaceDialogSummary(space){
 var host=$("ot-reset-workspace-summary");host.textContent="";
 var rows=[
  ["الشركة",space.company&&space.company.name||"—"],
  ["قاعدة الموظفين (ستبقى)",((space.employees||[]).length)+" موظف"],
  ["سجلات ساعات العمل (سيتم تصفيرها)",((space.entries||[]).length)+" سجل"],
  ["التكليفات الرئيسية (سيتم تصفيرها)",((space.assignmentGroups||[]).length)+" تكليف"],
  ["تبويبات الإدارات (سيتم تصفيرها)",((space.assignments||[]).length)+" تبويب"],
  ["السجلات المؤرشفة (ستبقى)",((space.deletedEntries||[]).length)+" سجل"],
  ["سجل العمليات (سيبقى)",((space.systemEvents||[]).length)+" حركة"]
 ];
 rows.forEach(function(item){
  var row=document.createElement("div"),label=document.createElement("strong"),value=document.createElement("span");
  row.className="ot-restore-summary-row";label.textContent=item[0];value.textContent=String(item[1]);
  row.appendChild(label);row.appendChild(value);host.appendChild(row);
 });
}
function showResetWorkspaceDialog(){
 if(!isOvertimeSystemAdmin()||!state.permissions.overtime_manage_workspaces){
  say("تصفير بيانات العمل متاح لمدير النظام فقط.",true);return;
 }
 var space=active();if(!space){say("اختر الشركة المراد تصفير بياناتها أولاً.",true);return;}
 state.pendingWorkspaceReset={id:space.id,revision:Number(space.revision||1),companyName:String(space.company&&space.company.name||"")};
 $("ot-reset-confirm-company").value="";
 $("ot-reset-workspace-confirm").disabled=true;
 resetWorkspaceDialogSummary(space);
 var dialog=$("ot-reset-workspace-dialog");
 if(dialog.showModal)dialog.showModal();else dialog.setAttribute("open","open");
}
function updateResetConfirmation(){
 var pending=state.pendingWorkspaceReset,input=$("ot-reset-confirm-company"),button=$("ot-reset-workspace-confirm");
 if(!pending||!input||!button)return;
 button.disabled=input.value.trim()!==pending.companyName;
}
function closeResetWorkspaceDialog(){
 var dialog=$("ot-reset-workspace-dialog");if(dialog.open)dialog.close();else dialog.removeAttribute("open");
 state.pendingWorkspaceReset=null;
 $("ot-reset-confirm-company").value="";
 $("ot-reset-workspace-confirm").disabled=true;
}
async function confirmResetWorkspace(){
 var pending=state.pendingWorkspaceReset,button=$("ot-reset-workspace-confirm");
 if(!pending||!button||!active()||active().id!==pending.id)return;
 if(!isOvertimeSystemAdmin()||!state.permissions.overtime_manage_workspaces){
  say("تصفير بيانات العمل متاح لمدير النظام فقط.",true);return;
 }
 if($("ot-reset-confirm-company").value.trim()!==pending.companyName){
  say("اكتب اسم الشركة المطابق تماماً لتأكيد التصفير.",true);return;
 }
 if(!beginOperation("تصفير بيانات العمل","يجري التحقق من الشركة وتجهيز نسخة Excel احتياطية قبل تصفير سجلات العمل. يرجى عدم إغلاق الصفحة.",button))return;
 button.disabled=true;button.textContent="يجري تجهيز النسخة الاحتياطية...";
 try{
  var spaces=await listSpaces(),fresh=spaces.find(function(item){return item.id===pending.id;});
  if(!fresh)throw new Error("الشركة المحددة لم تعد موجودة في قاعدة البيانات.");
  if(Number(fresh.revision||1)!==pending.revision){
   throw new Error("تغيرت بيانات الشركة بعد فتح نافذة التصفير. ألغِ العملية، حدّث البيانات، ثم راجع الأعداد من جديد.");
  }
  if(String(fresh.company&&fresh.company.name||"")!==pending.companyName){
   throw new Error("تغير اسم الشركة منذ فتح نافذة التصفير. لم يتم حذف أي بيانات.");
  }
  var backupOutput=await createExcelBackup(fresh);
  var backupBlob=new Blob([backupOutput],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  downloadExcelBlob(backupBlob,"نسخة-قبل-التصفير-"+safeBackupPart(fresh.company.name)+"-"+today()+".xlsx");
  button.textContent="تم تجهيز النسخة، يجري تصفير البيانات...";
  await new Promise(function(resolve){setTimeout(resolve,700);});
  var result=await overtimeApi("/api/overtime/workspaces/"+encodeURIComponent(fresh.id)+"/reset-workspace","POST",{
   expectedRevision:Number(fresh.revision||1),confirmCompanyName:pending.companyName
  });
  if(!result.workspace)throw new Error("لم يرجع الخادم بيانات الشركة بعد التصفير.");
  var updated=await listSpaces();
  state.spaces=updated;state.remoteIds=new Set(updated.map(function(item){return item.id;}));
  state.active=updated.find(function(item){return item.id===fresh.id;})||result.workspace;
  if(!updated.some(function(item){return item.id===fresh.id;}))state.spaces.push(result.workspace);
  renderWorkspaceOptions();renderAll();selectTab("dashboard");
  closeResetWorkspaceDialog();
  var counts=result.cleared||{};
  completeOperation("تم تصفير سجلات العمل الإضافي للشركة "+pending.companyName+". قاعدة الموظفين وتاريخهم، والسجلات المؤرشفة، وسجل العمليات، وملف الشركة، والهوية، وقواعد الاحتساب بقيت محفوظة. تم إفراغ "+(counts.entries||0)+" سجل ساعات و"+(counts.assignments||0)+" تبويب إداري و"+(counts.assignmentGroups||0)+" تكليف رئيسي.",{panel:"dashboard"});
 }catch(error){failOperation(error,"تعذّر تصفير بيانات العمل.");}
 finally{button.disabled=$("ot-reset-confirm-company").value.trim()!==pending.companyName;button.textContent="تنزيل نسخة Excel ثم تصفير العمل";}
}

function isOvertimeSystemAdmin(){var p=state.permissions||{};return p.overtime_delete===true&&p.overtime_manage_policy===true&&p.overtime_manage_brand===true;}
function canOpenEmployeeDatabase(){var p=state.permissions||{};return p.overtime_view_all===true&&p.overtime_manage_workspaces===true;}
function selectSettingsPane(name){
 if(name==="database"){if(!state.permissions.overtime_view_all)return;}
 else if(!isOvertimeSystemAdmin())return;
 document.querySelectorAll("[data-settings-target]").forEach(function(b){
  var active=b.dataset.settingsTarget===name;
  b.classList.toggle("is-active",active);
  b.setAttribute("aria-selected",active?"true":"false");
 });
 document.querySelectorAll("[data-settings-pane]").forEach(function(p){p.classList.toggle("is-active",p.dataset.settingsPane===name);});
 renderActivePanel();
}
function selectTab(name){
 if(name==="settings"&&!isOvertimeSystemAdmin()&&!canOpenEmployeeDatabase()){say("قاعدة البيانات في الإعدادات غير متاحة لهذا الحساب.",true);name="dashboard";}
 if(name==="settings"&&!isOvertimeSystemAdmin()&&canOpenEmployeeDatabase())selectSettingsPane("database");
 document.querySelectorAll(".ot-tab").forEach(function(b){b.classList.toggle("is-active",b.dataset.tab===name);});
 document.querySelectorAll(".ot-panel").forEach(function(p){p.classList.toggle("is-active",p.dataset.panel===name);});
 renderActivePanel();
}
function showDialog(){var d=$("ot-help-dialog");if(d.showModal)d.showModal();else d.setAttribute("open","open");}
window.TGOT={getWorkspace:function(){return active();},getState:function(){return state;},employee:function(id){return employee(id);},uid:uid,refreshWorkspace:refreshWorkspace,appendAssignmentDay:appendAssignmentDay,beginOperation:beginOperation,completeOperation:completeOperation,finishOperation:finishOperation,failOperation:failOperation,save:function(){return active()?putSpace(active()):Promise.reject(new Error("لا توجد مساحة عمل نشطة."));},workflow:function(path,payload){var s=active();if(!s)return Promise.reject(new Error("لا توجد مساحة عمل نشطة."));return overtimeApi("/api/overtime/workspaces/"+encodeURIComponent(s.id)+"/"+path,"POST",payload||{}).then(function(result){return refreshWorkspace().then(function(){return result;});});},editEntry:editEntry,deleteEntry:deleteEntry,render:function(){renderAll();},can:function(id){return state.permissions[id]===true;},calculate:function(emp,date,start,end,breakMinutes,regularHours,type){return calculation(emp,date,start,end,breakMinutes,regularHours,type);},classifyWorkday:classifyWorkday,today:today,money:money,fmtHours:fmtHours,esc:esc,say:say,selectTab:selectTab,printDocument:printDocument,exportXlsx:exportXlsxRows};
function bind(){
 document.querySelectorAll(".ot-tab").forEach(function(b){b.addEventListener("click",function(){selectTab(b.dataset.tab);});});
 document.querySelectorAll("[data-goto]").forEach(function(b){b.addEventListener("click",function(){selectTab(b.dataset.goto);});});
 $("ot-settings-nav").addEventListener("click",function(e){var b=e.target.closest("[data-settings-target]");if(b)selectSettingsPane(b.dataset.settingsTarget);});
 $("ot-sync-workspaces").addEventListener("click",syncWorkspaces);
 $("ot-help-button").addEventListener("click",showDialog);
 $("ot-add-employee").addEventListener("click",function(){showEmployeeForm(null);});
 $("ot-employee-kind").addEventListener("change",updateEmployeeFormType);
 $("ot-employee-form").addEventListener("submit",saveEmployee);
 $("ot-employee-cancel").addEventListener("click",function(){$("ot-employee-form-card").hidden=true;});
 $("ot-employee-list-search").addEventListener("input",renderEmployees);
 $("ot-employee-import-file").addEventListener("change",function(){var file=this.files&&this.files[0];previewEmployeeImport(file);this.value="";});
 $("ot-employee-template").addEventListener("click",downloadEmployeeTemplate);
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
 var backup=document.createElement("button");backup.id="ot-backup-export";backup.className="btn";backup.type="button";backup.textContent="نسخة احتياطية Excel";backup.addEventListener("click",exportBackup);
 var bar=document.querySelector(".ot-workspace-actions");if(bar){bar.appendChild(backup);var reset=document.createElement("button");reset.id="ot-reset-workspace";reset.className="btn danger";reset.type="button";reset.textContent="تصفير بيانات العمل";reset.hidden=true;reset.addEventListener("click",showResetWorkspaceDialog);bar.appendChild(reset);var restore=document.createElement("label");restore.id="ot-backup-import";restore.className="btn";restore.textContent="استعادة نسخة قاعدة البيانات";var file=document.createElement("input");file.id="ot-backup-import-file";file.type="file";file.accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";file.hidden=true;file.addEventListener("change",function(){importBackup(file.files&&file.files[0]);file.value="";});restore.appendChild(file);bar.appendChild(restore);}
 $("ot-excel-restore-confirm").addEventListener("click",confirmExcelRestore);
 $("ot-reset-confirm-company").addEventListener("input",updateResetConfirmation);
 $("ot-reset-workspace-confirm").addEventListener("click",confirmResetWorkspace);
 $("ot-reset-workspace-cancel").addEventListener("click",closeResetWorkspaceDialog);
 $("ot-reset-workspace-close").addEventListener("click",closeResetWorkspaceDialog);
}
function syncPermissionControls(){
 var p=state.permissions||{};
 var adminOnlySettings=p.overtime_delete===true&&p.overtime_manage_policy===true&&p.overtime_manage_brand===true;
 var canDatabaseSettings=canOpenEmployeeDatabase();
 $("ot-settings-tab").hidden=!(adminOnlySettings||canDatabaseSettings);
 document.querySelectorAll("[data-settings-target]").forEach(function(button){button.hidden=button.dataset.settingsTarget==="database"?!p.overtime_view_all:!adminOnlySettings;});
 if(!p.overtime_view_all&&document.querySelector("[data-settings-pane='database'].is-active"))selectSettingsPane("policy");
 if(!(adminOnlySettings||canDatabaseSettings)&&document.querySelector(".ot-panel[data-panel='settings'].is-active"))selectTab("dashboard");
 $("ot-assignment-tab").hidden=!(p.overtime_record||p.overtime_edit||p.overtime_export);
 $("ot-assignment-review-tab").hidden=!p.overtime_approve_hours;
 $("ot-assignment-changes-tab").hidden=!p.overtime_record;
 $("ot-assignment-print-tab").hidden=!p.overtime_export;
 $("ot-assignment-missed-tab").hidden=!p.overtime_record;
 $("ot-add-employee").disabled=!p.overtime_manage_workspaces;
 $("ot-employee-import-file").disabled=!p.overtime_manage_workspaces;
 $("ot-employee-template").disabled=false;
 $("ot-entry-save").disabled=!(p.overtime_record||p.overtime_edit);
 $("ot-policy-form").querySelector("button[type=submit]").disabled=!p.overtime_manage_policy;
 $("ot-policy-reset").disabled=!p.overtime_manage_policy;
 $("ot-brand-form").querySelector("button[type=submit]").disabled=!p.overtime_manage_brand;
 $("ot-brand-clear-logo").disabled=!p.overtime_manage_brand;
 ["ot-export-records","ot-print-records","ot-export-report","ot-print-report","ot-backup-export"].forEach(function(id){$(id).disabled=!p.overtime_export;});
 $("ot-backup-import").style.display=p.overtime_manage_workspaces?"":"none";
 var resetButton=$("ot-reset-workspace");
 if(resetButton){resetButton.hidden=!(adminOnlySettings&&p.overtime_manage_workspaces&&!!active());resetButton.disabled=!adminOnlySettings||!p.overtime_manage_workspaces||!active();}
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
  if(!state.permissions.overtime_view_all){
   showNoWorkspace("يجب منح الحساب صلاحية «عرض جميع بيانات الأجر الإضافي» للوصول إلى قاعدة البيانات المركزية.");
   return;
  }
  return listWorkspaceSummaries().then(function(summaries){
   $("ot-app").hidden=false;syncPermissionControls();
   var selected=choosePrimaryWorkspace(summaries);
   if(selected){
    return overtimeApi("/api/overtime/workspaces/"+encodeURIComponent(selected.id),"GET").then(function(result){
     if(!result.workspace)throw new Error("تعذّر تحميل بيانات الشركة المحددة.");
     state.spaces=[result.workspace];state.active=result.workspace;
     refreshLimitFlags();renderAll();
     say("تم تحميل بيانات الشركة المحددة فقط؛ بقية الشركات تظهر كملخصات خفيفة ولا تُحمّل سجلاتها.");
     restoreOperationAfterReload();
    });
   }
   if(state.permissions.overtime_manage_workspaces){
    var fresh=defaultSpace("شركة جديدة");
    return putSpace(fresh).then(function(){renderAll();});
   }
   showNoWorkspace("لا توجد مساحة عمل مشتركة لهذه الشركة بعد. اطلب من مدير النظام إنشاء الشركة ومنحك صلاحية الوصول.");
  });
 }).catch(function(error){showNoWorkspace(error.message||"تعذّر الاتصال بقاعدة البيانات المركزية أو التحقق من الصلاحيات.");});
}
bind();
$("ot-entry-date").value=today();
$("ot-dashboard-month").value=currentMonth();$("ot-record-month").value=currentMonth();$("ot-report-from").value=currentMonth();$("ot-report-to").value=currentMonth();
start();
})();