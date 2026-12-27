(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
var worker="",token="",actor=null,manager=false,globalManager=false,scopeDepartment="",goals=[],people=[],selectedId="";
var levelLabels={company:"الشركة",department:"الإدارة",personal:"شخصي"};
var categoryLabels={strategic:"استراتيجي",operational:"تشغيلي",development:"تطوير مهني",quality:"جودة وتحسين",personal:"شخصي"};
var statusLabels={planned:"مخطط",in_progress:"قيد التنفيذ",pending_review:"بانتظار المراجعة",returned:"معاد للتحديث",approved:"معتمد",cancelled:"مؤرشف"};
function el(tag,cls,text){var node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=String(text);return node}
function setMessage(id,text,bad){var node=$(id);if(node){node.textContent=text||"";node.classList.toggle("error",!!bad)}}
function escDate(value){if(!value)return "—";try{return new Date(value+"T00:00:00").toLocaleDateString("ar")}catch(_){return value}}
function todayKey(){var d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function api(path,method,data){return fetch(worker+path,{method:method||"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json","Content-Type":"application/json"},body:data?JSON.stringify(data):undefined,cache:"no-store"}).then(function(response){return response.json().catch(function(){return{}}).then(function(body){if(!response.ok)throw new Error(body.error&&body.error.message||body.error||"تعذر تنفيذ الطلب ("+response.status+")");return body})})}
function active(g){return !["approved","cancelled"].includes(g.status)}
function overdue(g){return active(g)&&g.endDate<todayKey()}
function dueSoon(g){var now=todayKey(),d=new Date();d.setDate(d.getDate()+7);var end=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");return active(g)&&g.endDate>=now&&g.endDate<=end}
function weighted(items){var list=items.filter(function(goal){return goal.status!=="cancelled"}),sum=0,weight=0;list.forEach(function(g){var w=Math.max(1,Number(g.weight)||1);sum+=Math.max(0,Math.min(100,Number(g.progress)||0))*w;weight+=w});return weight?Math.round(sum/weight):0}
function levelText(g){return levelLabels[g.level]||"شخصي"}
function statusText(g){return overdue(g)?"متأخر":(statusLabels[g.status]||g.status)}
function renderStats(){
 var box=$("eg-stats");box.textContent="";
 var values=[["إجمالي الأهداف",goals.length],["قيد التنفيذ",goals.filter(function(g){return ["planned","in_progress","returned"].includes(g.status)}).length],["بانتظار المراجعة",goals.filter(function(g){return g.status==="pending_review"}).length],["أهداف معتمدة",goals.filter(function(g){return g.status==="approved"}).length],["أهداف متأخرة",goals.filter(overdue).length]];
 values.forEach(function(item){var card=el("div","eg-stat");card.appendChild(el("strong","",item[1]));card.appendChild(el("span","",item[0]));box.appendChild(card)});
 var value=weighted(goals),ring=$("eg-ring");ring.style.setProperty("--eg-progress",String(value));$("eg-weighted").textContent=value+"%";ring.setAttribute("aria-label","نسبة الإنجاز المرجح "+value+" بالمئة");
}
function filteredGoals(){
 var query=$("eg-search").value.trim().toLocaleLowerCase(),level=$("eg-level").value,status=$("eg-status").value;
 return goals.filter(function(g){
  if(level&&g.level!==level)return false;
  if(status&&(status==="overdue"?!overdue(g):g.status!==status))return false;
  var blob=[g.title,g.description,g.department,g.assignee&&g.assignee.displayName,levelText(g),categoryLabels[g.category]].join(" ").toLocaleLowerCase();
  return !query||blob.includes(query)
 }).sort(function(a,b){var late=Number(overdue(b))-Number(overdue(a));return late||String(a.endDate).localeCompare(String(b.endDate))||String(b.updatedAt).localeCompare(String(a.updatedAt))})
}
function renderList(){
 var box=$("eg-list");box.textContent="";var items=filteredGoals();
 if(!items.length){box.appendChild(el("div","eg-empty","لا توجد أهداف مطابقة. أضف هدفاً جديداً أو غيّر خيارات البحث."));return}
 items.forEach(function(g){
  var card=el("article","eg-card");card.tabIndex=0;card.setAttribute("role","button");card.setAttribute("aria-label","فتح الهدف "+g.title);
  var head=el("div","eg-card-head"),copy=el("div");copy.appendChild(el("h3","",g.title));copy.appendChild(el("p","",g.description||"لا توجد تفاصيل إضافية."));head.appendChild(copy);head.appendChild(el("span","eg-pill "+g.status,statusText(g)));card.appendChild(head);
  var meta=el("div","eg-card-meta");
  [levelText(g),categoryLabels[g.category]||"تشغيلي","المسؤول: "+(g.assignee&&g.assignee.displayName||"—"),"القسم: "+(g.department||"—"),"النهاية: "+escDate(g.endDate),"الوزن: "+(g.weight||1)].forEach(function(v){meta.appendChild(el("span","",v))});
  card.appendChild(meta);var progress=el("div","eg-progress"),fill=el("span");fill.style.width=Math.max(0,Math.min(100,Number(g.progress)||0))+"%";progress.appendChild(fill);card.appendChild(progress);
  var progressLabel=el("div","eg-progress-label");progressLabel.appendChild(el("span","",(Number(g.progress)||0)+"% إنجاز"));progressLabel.appendChild(el("span","",g.targetValue>0?String(g.actualValue||0)+" / "+String(g.targetValue)+" "+(g.unit||""):"تقدم يدوي"));card.appendChild(progressLabel);
  card.addEventListener("click",function(){showDetail(g.id)});card.addEventListener("keydown",function(event){if(event.key==="Enter"||event.key===" "){event.preventDefault();showDetail(g.id)}});box.appendChild(card)
 })
}
function statGroup(items,name){
 var considered=items.filter(function(goal){return goal.status!=="cancelled"});
 var totalWeight=0,weightedProgress=0,activeCount=0,lateCount=0,approved=0;
 considered.forEach(function(g){var weight=Math.max(1,Number(g.weight)||1);totalWeight+=weight;weightedProgress+=(Number(g.progress)||0)*weight;if(active(g))activeCount++;if(overdue(g))lateCount++;if(g.status==="approved")approved++});
 return {name:name,total:considered.length,active:activeCount,late:lateCount,approved:approved,score:totalWeight?Math.round(weightedProgress/totalWeight):0}
}
function reportItems(){
 var from=$("eg-from").value,to=$("eg-to").value;
 return goals.filter(function(g){return (!from||g.endDate>=from)&&(!to||g.endDate<=to)})
}
function reportGroups(kind){
 var map=new Map();reportItems().forEach(function(g){
  var key=kind==="department"?(g.department||"غير محدد"):(g.assignee&&g.assignee.displayName||"غير معروف");
  if(!map.has(key))map.set(key,[]);map.get(key).push(g)
 });
 return Array.from(map.entries()).map(function(pair){return statGroup(pair[1],pair[0])}).sort(function(a,b){return b.late-a.late||b.score-a.score||a.name.localeCompare(b.name,"ar")})
}
function appendReportRows(bodyId,emptyId,rows){
 var body=$(bodyId);body.textContent="";
 rows.forEach(function(g){var row=el("tr");[g.name,g.total,g.active,g.late,g.approved,g.score+"%"].forEach(function(v){row.appendChild(el("td","",v))});body.appendChild(row)});
 $(emptyId).hidden=rows.length>0
}
function renderReports(){
 var panel=$("eg-reports");panel.hidden=!manager;if(!manager)return;
 appendReportRows("eg-dept-rows","eg-dept-empty",reportGroups("department"));
 appendReportRows("eg-employee-rows","eg-employee-empty",reportGroups("employee"))
}
function exportReport(){
 var rows=[["نوع التقرير","الإدارة / الموظف","عدد الأهداف","نشطة","متأخرة","معتمدة","الإنجاز المرجح"]];
 [["إدارة","department"],["موظف","employee"]].forEach(function(config){reportGroups(config[1]).forEach(function(g){rows.push([config[0],g.name,g.total,g.active,g.late,g.approved,g.score+"%"])})});
 var csvCell=function(value){var text=String(value);if(/^[\s]*[=+\-@]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"'};
 var csv="\uFEFF"+rows.map(function(row){return row.map(csvCell).join(",")}).join("\r\n");
 var blob=new Blob([csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=el("a");a.href=url;a.download="تقرير-الأهداف-"+todayKey()+".csv";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url)
}
function detailField(parent,label,value){var box=el("div");box.appendChild(el("strong","",label));box.appendChild(el("p","",value||"—"));parent.appendChild(box)}
function showDetail(id){
 var g=goals.find(function(item){return item.id===id});if(!g)return;selectedId=id;
 var box=$("eg-detail");box.textContent="";box.hidden=false;
 var head=el("div","eg-detail-head"),intro=el("div");intro.appendChild(el("h2","",g.title));intro.appendChild(el("p","eg-detail-intro",g.description||"لا يوجد وصف إضافي."));head.appendChild(intro);head.appendChild(el("span","eg-pill "+g.status,statusText(g)));box.appendChild(head);
 var grid=el("div","eg-detail-grid");
 [["المستوى",levelText(g)],["التصنيف",categoryLabels[g.category]],["المسؤول",g.assignee&&g.assignee.displayName],["الإدارة",g.department],["بداية الفترة",escDate(g.startDate)],["نهاية الفترة",escDate(g.endDate)],["المستهدف",g.targetValue>0?g.targetValue+" "+(g.unit||""):"غير محدد"],["المحقق",g.targetValue>0?g.actualValue+" "+(g.unit||""):"—"],["الوزن النسبي",String(g.weight||1)+" / 100"],["نسبة الإنجاز",String(g.progress||0)+"%"]].forEach(function(pair){detailField(grid,pair[0],pair[1])});
 box.appendChild(grid);
 var own=g.assignee&&actor&&g.assignee.key===actor.key,canReview=manager&&g.status==="pending_review",canArchive=manager&&g.status!=="approved"&&g.status!=="cancelled";
 if(own&&active(g)){
  var form=el("form","eg-update-form");
  var actualLabel=el("label","",g.targetValue>0?"الكمية / القيمة المحققة":"نسبة الإنجاز");
  var actual=document.createElement("input");actual.type="number";actual.min="0";actual.max=g.targetValue>0?"1000000000000":"100";actual.step=g.targetValue>0?"any":"1";actual.name=g.targetValue>0?"actualValue":"progress";actual.value=g.targetValue>0?String(g.actualValue||0):String(g.progress||0);actualLabel.appendChild(actual);form.appendChild(actualLabel);
  var noteLabel=el("label","");noteLabel.appendChild(el("span","", "ملاحظة التحديث اليومي"));var note=document.createElement("textarea");note.name="updateNote";note.rows=2;note.maxLength=2000;note.placeholder="ما الذي أُنجز؟ وما الذي يحتاج متابعة؟";noteLabel.appendChild(note);noteLabel.classList.add("wide");form.appendChild(noteLabel);
  var save=el("button","eg-primary","حفظ التحديث");save.type="submit";form.appendChild(save);form.addEventListener("submit",async function(event){event.preventDefault();save.disabled=true;try{var data={updateNote:note.value};data[g.targetValue>0?"actualValue":"progress"]=Number(actual.value);await api("/api/employee-goals/"+encodeURIComponent(id),"PATCH",data);await load();showDetail(id)}catch(error){alert(error.message)}finally{save.disabled=false}});box.appendChild(form);
  if(Number(g.progress)>=100){var submit=el("button","eg-secondary","إرسال الإنجاز للمراجعة");submit.type="button";submit.addEventListener("click",async function(){submit.disabled=true;try{await api("/api/employee-goals/"+encodeURIComponent(id)+"/submit","POST",{});await load();showDetail(id)}catch(error){alert(error.message)}finally{submit.disabled=false}});var actions=el("div","eg-detail-actions");actions.appendChild(submit);box.appendChild(actions)}
 }
 if(canReview||canArchive){
  var actionsBox=el("div","eg-detail-actions");
  if(canReview){
   var reviewNote=document.createElement("textarea");reviewNote.rows=2;reviewNote.maxLength=1000;reviewNote.placeholder="ملاحظة الاعتماد أو سبب الإعادة";
   var approve=el("button","eg-primary","اعتماد الإنجاز");approve.type="button";approve.addEventListener("click",async function(){approve.disabled=true;try{await api("/api/employee-goals/"+encodeURIComponent(id)+"/review","POST",{decision:"approve",note:reviewNote.value});await load();showDetail(id)}catch(error){alert(error.message)}finally{approve.disabled=false}});
   var returned=el("button","eg-secondary","إعادة للتحديث");returned.type="button";returned.addEventListener("click",async function(){if(!reviewNote.value.trim()){alert("اكتب سبب إعادة الهدف.");return}returned.disabled=true;try{await api("/api/employee-goals/"+encodeURIComponent(id)+"/review","POST",{decision:"return",note:reviewNote.value});await load();showDetail(id)}catch(error){alert(error.message)}finally{returned.disabled=false}});
   actionsBox.appendChild(reviewNote);actionsBox.appendChild(approve);actionsBox.appendChild(returned)
  }
  if(canArchive){var archive=el("button","eg-secondary","أرشفة الهدف");archive.type="button";archive.addEventListener("click",async function(){if(!confirm("سيتم أرشفة الهدف مع الاحتفاظ بسجل إجراءاته. متابعة؟"))return;archive.disabled=true;try{await api("/api/employee-goals/"+encodeURIComponent(id)+"/delete","POST",{});await load();box.hidden=true}catch(error){alert(error.message)}finally{archive.disabled=false}});actionsBox.appendChild(archive)}
  box.appendChild(actionsBox)
 }
 var history=el("div","eg-history");history.appendChild(el("h3","","سجل التحديثات والمراجعة"));var list=el("ol","");
 (g.events||[]).slice().reverse().forEach(function(event){var line=el("li",""),name=event.actor&&event.actor.displayName||"مستخدم",action={created:"أنشأ الهدف",progress_updated:"حدّث الإنجاز",submitted:"أرسل للمراجعة",approved:"اعتمد الإنجاز",returned:"أعاد الهدف للتحديث",archived:"أرشف الهدف"}[event.action]||event.action;var time=event.at?new Date(event.at).toLocaleString("ar"):"";line.appendChild(el("b","",name+" — "+action));line.appendChild(el("span","", " · "+time+" · "+(event.progress||0)+"% · "+(event.note||"")));list.appendChild(line)});
 history.appendChild(list);box.appendChild(history);box.scrollIntoView({behavior:"smooth",block:"start"})
}
function populatePeople(){
 var select=$("eg-assignee");select.textContent="";var defaultOption=el("option","","المسؤول الحالي");defaultOption.value="";select.appendChild(defaultOption);
 people.forEach(function(person){var option=el("option","",person.displayName+(person.department?" — "+person.department:""));option.value=person.key;select.appendChild(option)});
 $("eg-assignee-wrap").hidden=!manager
}
async function load(){
 var data=await api("/api/employee-goals");goals=Array.isArray(data.goals)?data.goals:[];manager=!!(data.permissions&&data.permissions.manager);globalManager=!!(data.permissions&&data.permissions.globalManager);scopeDepartment=String(data.permissions&&data.permissions.scopeDepartment||"");actor=data.permissions&&data.permissions.actor||actor;people=Array.isArray(data.people)?data.people:[];
 populatePeople();$("eg-reports").hidden=!manager;renderStats();renderList();renderReports();
 $("eg-create-level").disabled=!manager;
 var companyOption=$("eg-create-level").querySelector('option[value="company"]');
 if(companyOption)companyOption.disabled=!!(manager&&!globalManager);
 if(!manager){$("eg-create-level").value="personal";$("eg-create-level").closest("label").hidden=true;$("eg-department-wrap").hidden=true}
 else{$("eg-create-level").closest("label").hidden=false;$("eg-department-wrap").hidden=false}
 if(!manager){$("eg-create-form").elements.department.value=actor&&actor.department||""}
 else if(!globalManager){$("eg-create-form").elements.department.value=scopeDepartment;$("eg-create-form").elements.department.readOnly=true}
 else{$("eg-create-form").elements.department.readOnly=false}
 if(selectedId&&!$("eg-detail").hidden)showDetail(selectedId)
}
async function authorize(){
 var gate=$("eg-gate"),config=window.TG&&window.TG.C||window.TGC||{};
 worker=String(config["رابط خادم الأدوات"]||config["رابط خادم الذكاء الاصطناعي"]||"").trim().replace(/\/+$/,"");
 if(!worker||!window.TG||typeof window.TG.getIdToken!=="function"){gate.textContent="تعذر تهيئة الدخول. ارجع إلى مركز الأدوات وحدّث الصفحة.";return}
 token=await window.TG.getIdToken().catch(function(){return null});if(!token){gate.textContent="سجّل الدخول أولاً ثم افتح منظومة الأهداف والإنجازات.";return}
 try{
  var permission=await api("/api/permissions");if(!permission.tools||permission.tools.employee_goals!==true)throw new Error("لم تُمنح حسابك صلاحية استخدام منظومة الأهداف.");
  actor={key:permission.profile&&permission.profile.username?"i:"+permission.profile.username:"",displayName:permission.profile&&permission.profile.displayName||"",department:""};
  $("eg-app").hidden=false;gate.hidden=true;await load()
 }catch(error){gate.textContent=error.message}
}
$("eg-create-form").addEventListener("submit",async function(event){
 event.preventDefault();var form=event.currentTarget,fd=new FormData(form),data={title:fd.get("title"),description:fd.get("description"),level:manager?fd.get("level"):"personal",category:fd.get("category"),department:manager?(fd.get("department")||scopeDepartment):scopeDepartment,startDate:fd.get("startDate"),endDate:fd.get("endDate"),targetValue:fd.get("targetValue"),unit:fd.get("unit"),weight:fd.get("weight"),assigneeKey:manager?fd.get("assigneeKey"):""};
 var button=$("eg-create-submit");button.disabled=true;setMessage("eg-create-status","جارٍ حفظ الهدف...");
 try{await api("/api/employee-goals","POST",data);form.reset();form.elements.weight.value="10";if(!manager){form.elements.level.value="personal";form.elements.department.value=actor&&actor.department||""}setMessage("eg-create-status","تم حفظ الهدف.");selectedId="";await load()}catch(error){setMessage("eg-create-status",error.message,true)}finally{button.disabled=false}
});
["eg-search","eg-level","eg-status"].forEach(function(id){$(id).addEventListener(id==="eg-search"?"input":"change",renderList)});
["eg-from","eg-to"].forEach(function(id){$(id).addEventListener("change",renderReports)});
$("eg-export").addEventListener("click",exportReport);
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",authorize,{once:true});else authorize();
})();