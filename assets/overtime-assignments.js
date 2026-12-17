(function(){
"use strict";
var $=function(id){return document.getElementById(id);},api=window.TGOT;if(!api)return;
function setDisabled(id,value){
 var element=$(id);
 if(!element){
  if(window.console&&console.warn)console.warn("عنصر واجهة غير موجود عند ضبط حالة التعطيل:",id);
  return false;
 }
 element.disabled=!!value;
 return true;
}
var CENTERS=["ادارة العامة","ادارة الحسابات","ادارة الموارد البشرية","ادارة المبيعات","ادارة المخازن","ادارة المشتريات","ادارة انتاج","ادارة المشاريع","ادارة الصيانة","مخازن الحوش","إدارة الأمن والسلامة","إدارة الحركة","إدارة الحراسة","IT إدارة الاي تي"];
var TYPE_LABELS={ordinary:"يوم عادي",night:"عمل ليلي",rest:"الجمعة / الراحة الأسبوعية",holiday:"يوم مميز"};
var activeGroupId="",activeAssignmentId="",printGroupId="",missedEmployeeId="",batch=[],lastDate="",reviewTabSelection={},changesTabSelection={},editingGroupId="",masterEditSnapshot=null;
var assignmentRecordIndex=null,assignmentSearchTimer=0,matrixSearchTimer=0,assignmentReloadContextRestored=false;
function restoreAssignmentReloadContext(s){
 if(assignmentReloadContextRestored||!s)return;
 var context=null;
 try{context=JSON.parse(sessionStorage.getItem("ot-operation-reload-context")||"null");}catch(_){}
 if(!context||context.panel!=="assignments")return;
 assignmentReloadContextRestored=true;
 var group=s.assignmentGroups.find(function(item){return String(item.id)===String(context.groupId||"");});
 activeGroupId=group?group.id:"";
 var tab=s.assignments.find(function(item){return String(item.id)===String(context.assignmentId||"")&&(!group||item.masterAssignmentId===group.id||item.id===group.id);});
 activeAssignmentId=tab?tab.id:"";
 if(context.date&&group&&context.date>=group.fromDate&&context.date<=group.toDate){
  var dateInput=$("ot-assignment-date");if(dateInput)dateInput.value=context.date;
  lastDate=context.date;
 }
}
function assignmentOperationContext(){
 var dateInput=$("ot-assignment-date");
 return {panel:"assignments",groupId:activeGroupId,assignmentId:activeAssignmentId,date:dateInput&&dateInput.value||lastDate||""};
}
function data(){var s=api.getWorkspace();if(!s)return null;s.assignments=Array.isArray(s.assignments)?s.assignments:[];s.assignmentGroups=Array.isArray(s.assignmentGroups)?s.assignmentGroups:[];s.entries=Array.isArray(s.entries)?s.entries:[];s.employees=Array.isArray(s.employees)?s.employees:[];return s;}
function norm(x){return String(x||"").normalize("NFKC").replace(/[\u064B-\u065F\u0670]/g,"").replace(/\u0640/g,"").replace(/[إأآٱ]/g,"ا").replace(/ى/g,"ي").replace(/\s+/g,"").toLowerCase();}
function same(a,b){return norm(a)===norm(b);}
function employeeCenter(e){return String(e&&(e.costCenter||e.department)||"غير محدد").trim();}
function groupById(id){
 var s=data();if(!s||!id)return null;
 return s.assignmentGroups.find(function(g){return String(g.id)===String(id);})||null;
}
function currentGroup(){
 var s=data(),selector=$("ot-assignment-master-select");
 if(selector&&selector.value&&s&&s.assignmentGroups.some(function(g){return String(g.id)===String(selector.value);}))activeGroupId=selector.value;
 return groupById(activeGroupId);
}
function groupTabs(g){var s=data();return s&&g?(g.tabIds||[]).map(function(id){return s.assignments.find(function(a){return a.id===id;});}).filter(Boolean):[];}
function groupRecords(g,includeVoided){var tabs=groupTabs(g),rows=[];tabs.forEach(function(a){rows=rows.concat(assignmentRecords(a,!!includeVoided));});return rows;}
function allGroupTabsApproved(g){var tabs=groupTabs(g);return tabs.length>0&&tabs.every(function(a){return a.workflowStatus==="approved";});}
function originalTabsApproved(g){var tabs=groupTabs(g).filter(function(a){return !a.isSupplement;});return tabs.length>0&&tabs.every(function(a){return a.workflowStatus==="approved";});}
function groupStats(g){
 var tabs=groupTabs(g),emp=Object.create(null),approved=Object.create(null),pending=Object.create(null),returned=Object.create(null),done=0;
 tabs.forEach(function(a){
  if(a.workflowStatus==="approved")done++;
  assignmentRecords(a).forEach(function(entry){emp[entry.employeeId]=1;});
  (a.employeeReviews||[]).forEach(function(r){
   emp[r.employeeId]=1;
   if(r.status==="approved")approved[r.employeeId]=1;
   else if(r.status==="pending_review")pending[r.employeeId]=1;
   else if(r.status==="changes_requested")returned[r.employeeId]=1;
  });
 });
 return{tabs:tabs,total:tabs.length,done:done,employees:Object.keys(emp).length,approved:Object.keys(approved).length,pending:Object.keys(pending).length,returned:Object.keys(returned).length,complete:tabs.length>0&&done===tabs.length};
}
function duplicateMasterSets(){
 var s=data(),map=new Map();if(!s)return[];
 s.assignmentGroups.forEach(function(g){var date=String(g.fromDate||"");if(!map.has(date))map.set(date,[]);map.get(date).push(g);});
 return Array.from(map.entries()).filter(function(item){return item[1].length>1;}).map(function(item){return{date:item[0],groups:item[1]};}).sort(function(a,b){return a.date.localeCompare(b.date);});
}
function mergeHistoricalDuplicateGroups(){
 var sets=duplicateMasterSets();
 if(!sets.length){api.say("لا توجد تكليفات رئيسية مكررة تحتاج إلى معالجة.");return;}
 if(!api.can("overtime_edit")||!api.can("overtime_record")){api.say("تحتاج معالجة التكرارات إلى صلاحية تعديل التكليفات وتسجيلها.",true);return;}
 var details=sets.map(function(set){return set.date+": "+set.groups.map(function(g){return g.number||g.id;}).join(" + ");}).join("؛ ");
 var message="سيتم ضم تبويبات الإدارات التابعة للتكليفات التي تحمل تاريخ بداية واحداً تحت التكليف الأقدم. "+details+
  " — سيُحفظ رقم التكليف الأقدم، وتبقى أرقام التبويبات والسجلات وتواريخ المراجعة والاعتمادات كما هي. لن تُحذف ساعات أو مبالغ أو سجلات عمليات. هل تريد تنفيذ المعالجة؟";
 if(!window.confirm(message))return;
 if(!api.beginOperation("معالجة التكليفات المكررة","يجري ضم التبويبات والسجلات مع الاحتفاظ بالأرقام والاعتمادات وسجل التدقيق.",$("ot-assignment-merge-duplicates")))return;
 api.workflow("assignment-groups/merge-duplicates",{}).then(function(result){
  var count=Array.isArray(result.merged)?result.merged.length:0;
  api.completeOperation("تمت معالجة "+count+" تاريخ مكرر، وحُفظت التبويبات والسجلات والاعتمادات تحت التكليفات الرئيسية.",assignmentOperationContext());
 }).catch(function(error){api.failOperation(error,"تعذّرت معالجة التكليفات المكررة.");});
}
function renderCreateAvailability(){
 var from=$("ot-assignment-from").value,button=$("ot-assignment-create"),message=$("ot-assignment-create-lock-message");
 if(!button||!message)return;
 var current=currentGroup(),sameOpenedTask=!!current&&!editingGroupId&&String(current.fromDate)===String(from);
 var sameDateAsEditedTask=!!editingGroupId&&!!masterEditSnapshot&&from===masterEditSnapshot.fromDate;
 var duplicate=!!from&&!sameOpenedTask&&!sameDateAsEditedTask&&data().assignmentGroups.some(function(g){return g.fromDate===from&&String(g.id)!==String(editingGroupId);});
 var sets=duplicateMasterSets(),hasLegacyDuplicates=sets.length>0;
 button.disabled=!api.can(editingGroupId?"overtime_edit":"overtime_record")||duplicate||sameOpenedTask;
 message.textContent=sameOpenedTask
  ?"التكليف "+(current.number||"المحفوظ")+" مفتوح الآن. لا تنشئ تكليفاً آخر؛ أضف الإدارات من القسم التالي."
  :duplicate
   ?"تاريخ البداية "+from+" محجوز بتكليف محفوظ. افتح التكليف من القائمة أو اضغط تحديث القائمة."
   :hasLegacyDuplicates
    ?"تم العثور على "+sets.length+" تاريخ/تواريخ قديمة مكررة. يمكنك ضم التبويبات القديمة مع الاحتفاظ بالسجلات والاعتمادات."
    :"يُحجز تاريخ البداية لتكليف رئيسي واحد فقط. اختيار الإدارات لا يدخل في حجز التاريخ، ويمكن إضافتها بعد الإنشاء.";
 var mergeButton=$("ot-assignment-merge-duplicates");
 if(mergeButton){mergeButton.hidden=!hasLegacyDuplicates||!api.can("overtime_edit")||!api.can("overtime_record");mergeButton.disabled=!hasLegacyDuplicates;mergeButton.textContent="معالجة "+sets.length+" تاريخ مكرر وضم التبويبات";}
 if(editingGroupId){button.disabled=!api.can("overtime_edit")||!!duplicate;button.textContent="حفظ تعديلات التكليف";}
 else if(sameOpenedTask){button.textContent="التكليف محفوظ — أضف الإدارات أدناه";}
 else button.textContent=duplicate?"التاريخ محجوز — افتح التكليف المحفوظ":"الخطوة 1: حجز تاريخ وإنشاء التكليف الرئيسي";
}
function renderAssignmentSteps(){
 var host=$("ot-assignment-steps"),guide=$("ot-assignment-guidance");
 if(!host||!guide)return;
 var panel=activeAssignmentPanel(),g=currentGroup(),tabs=groupTabs(g),hasDepartments=!!g&&tabs.length>0;
 var hasEntries=hasDepartments&&tabs.every(function(a){return assignmentRecords(a).length>0;});
 var allSubmitted=hasDepartments&&tabs.every(function(a){return !["draft","needs_changes"].includes(a.workflowStatus||"draft");});
 var approved=!!g&&allGroupTabsApproved(g);
 var needsChanges=hasDepartments&&tabs.some(function(a){return (a.workflowStatus||"draft")==="needs_changes";});
 var pending=hasDepartments&&tabs.some(function(a){return (a.workflowStatus||"draft")==="pending_review";});
 var steps=[
  {name:"حجز التاريخ",detail:g?"تم حجز "+g.number:"أدخل الموضوع والفترة واحفظ",done:!!g,tab:"assignments"},
  {name:"إضافة الإدارات",detail:hasDepartments?"تم ربط "+tabs.length+" إدارة":"اختر إدارة واحدة وأضفها",done:hasDepartments,tab:"assignments"},
  {name:"تسجيل الأيام",detail:hasEntries?"سُجل يوم عمل لكل إدارة على الأقل":"أدخل الموظفين وساعاتهم يوماً بيوم",done:hasEntries,tab:"assignments"},
  {name:"المراجعة",detail:approved?"اكتملت مراجعة جميع الإدارات":allSubmitted?"تم إرسال الإدارات للمراجعة":needsChanges?"هناك تعديلات مطلوبة":"أرسل تبويب كل إدارة بعد استكمال أيامه",done:allSubmitted,tab:needsChanges?"assignment-changes":"assignment-review"},
  {name:"التقرير النهائي",detail:approved?"التكليف مكتمل وجاهز للطباعة":"يظهر بعد اعتماد جميع الإدارات والملحقات",done:approved,tab:"assignment-print"}
 ];
 var current=!g?0:!hasDepartments?1:!hasEntries?2:!allSubmitted?3:!approved?3:4;
 host.innerHTML=steps.map(function(step,i){
  var state=step.done?"done":i===current?"current":"waiting",label=step.done?"مكتملة":i===current?"الخطوة الحالية":"لاحقاً";
  return "<button type='button' class='ot-assignment-step is-"+state+"' data-assignment-step='"+step.tab+"'><span class='ot-assignment-step-number'>"+(step.done?"✓":i+1)+"</span><span class='ot-assignment-step-copy'><strong>"+api.esc(step.name)+"</strong><small>"+api.esc(step.detail)+"</small></span><span class='ot-assignment-step-status'>"+label+"</span></button>";
 }).join("");

 var visible=["assignments","assignment-review","assignment-changes","assignment-print","assignment-missed"].indexOf(panel)>=0;
 guide.hidden=!visible;
 if(!visible)return;
 var a=currentAssignment(),heading="الخطوة التالية",message="",target="",targetLabel="",nextAssignment=null;
 if(!g){
  message="أدخل موضوع التكليف، وتاريخ البداية والنهاية، وسبب التكليف، ثم اضغط «حفظ بيانات التكليف وحجز التاريخ».";
 }else if(panel==="assignment-review"){
  if(approved){
   message="اكتملت مراجعة جميع الإدارات والملحقات. انتقل الآن إلى التقرير النهائي لمراجعة الكشف وطباعته أو تصديره.";
   target="assignment-print";targetLabel="فتح التقرير النهائي";
  }else if(needsChanges){
   message="أعاد المراجع بعض السجلات للتعديل. افتح قائمة التعديلات المطلوبة، وصحح الأيام المحددة، ثم أعد إرسالها.";
   target="assignment-changes";targetLabel="فتح التعديلات المطلوبة";
  }else if(pending){
   message="التكليف مرسل للمراجعة. اختر الإدارة والموظف من قائمة المراجعة، ثم اعتمد الأيام أو أعدها للتعديل مع كتابة الملاحظة.";
  }else{
   message="لم تُرسل جميع الإدارات بعد. ارجع إلى بيان التكليف، وافتح كل إدارة مكتملة، ثم اضغط «إرسال التكليف للمراجعة».";
   target="assignments";targetLabel="العودة إلى بيان التكليف";
  }
 }else if(panel==="assignment-changes"){
  message="راجع ملاحظة المراجع لكل موظف، وافتح سجل اليوم المطلوب تعديله من تبويب بيان التكليف. بعد التصحيح أعد إرسال الموظف أو اليوم للمراجعة.";
  target="assignments";targetLabel="العودة إلى بيان التكليف";
 }else if(panel==="assignment-print"){
  if(approved){
   message="تم اعتماد جميع الإدارات. راجع إجماليات الموظفين والعملات ومراكز التكلفة، ثم اطبع كشف المستحقات أو صدّره إلى Excel.";
  }else{
   message="لن يظهر الكشف النهائي حتى اعتماد جميع أيام الموظفين في جميع الإدارات والملحقات.";
   target="assignment-review";targetLabel="متابعة المراجعة";
  }
 }else if(panel==="assignment-missed"){
  message=approved?"بعد الاعتماد، أضف الإدارة أو الموظف المنسي كملحق تابع للتكليف الأصلي، ثم سجّل أيامه ومرره للمراجعة.":"استكمل تسجيل الإدارات وإرسالها واعتمادها أولاً؛ تظهر الملحقات بعد اكتمال الاعتماد.";
  target=approved?"assignment-missed":"assignments";targetLabel=approved?"البقاء في الملحقات":"العودة إلى بيان التكليف";
 }else if(!hasDepartments){
  message="تم حجز التاريخ للتكليف "+g.number+". اختر إدارة واحدة من قائمة «الإدارة المراد إضافتها» ثم اضغط «إضافة الإدارة». كرر ذلك لكل إدارة مشاركة.";
 }else if(!a){
  message="تم ربط الإدارات. اختر تبويب الإدارة الذي تريد بدء تسجيل ساعات موظفيه.";
 }else if(approved){
  message="اكتملت مراجعة جميع الإدارات والملحقات. انتقل الآن إلى التقرير النهائي لمراجعة الكشف وطباعته أو تصديره.";
  target="assignment-print";targetLabel="فتح التقرير النهائي";
 }else if((a.workflowStatus||"draft")==="needs_changes"){
  message="أعاد المراجع إدارة "+a.department+" للتعديل. افتح التعديلات المطلوبة، اقرأ ملاحظة المراجع، وصحح الأيام المحددة ثم أعد إرسالها.";
  target="assignment-changes";targetLabel="فتح التعديلات المطلوبة";
 }else if((a.workflowStatus||"draft")==="pending_review"){
  message="تم إرسال إدارة "+a.department+" للمراجعة. لا تعدّل سجلاتها أثناء المراجعة. تابع حالة الاعتماد من قائمة مراجعة التكليفات.";
  target="assignment-review";targetLabel="متابعة المراجعة";
 }else if((a.workflowStatus||"draft")==="approved"){
  nextAssignment=tabs.find(function(tab){return tab.workflowStatus==="draft"||tab.workflowStatus==="needs_changes";});
  message=nextAssignment?"تم اعتماد إدارة "+a.department+". افتح تبويب الإدارة التالية («"+nextAssignment.department+"») لاستكمال العمل.":"تم اعتماد هذه الإدارة. راجع بقية الإدارات حتى يكتمل التكليف بالكامل.";
 }else{
  var rows=assignmentRecords(a),selectedDate=$("ot-assignment-date").value,dayCount=rows.filter(function(row){return row.date===selectedDate;}).length;
  if(!rows.length){
   message="افتح يوم العمل داخل فترة التكليف، ثم ابحث بالرقم الوظيفي أو اسم الموظف، وأضف المشاركين في هذا اليوم. بعد مراجعة الساعات اضغط «حفظ يوم العمل لجميع الموظفين».";
  }else if(dayCount){
   message="تم حفظ "+dayCount+" موظفاً في يوم "+selectedDate+" ضمن إدارة "+a.department+". اختر اليوم التالي وسجّل الموظفين وساعاتهم. بعد إكمال أيام هذه الإدارة اضغط «إرسال التكليف للمراجعة».";
  }else{
   var dates=Array.from(new Set(rows.map(function(row){return row.date;}))).sort();
   message="تم تسجيل "+rows.length+" سجلاً في "+dates.length+" يوم عمل لهذه الإدارة. اختر اليوم التالي لإضافة المشاركين فيه، أو أرسل الإدارة للمراجعة بعد اكتمال أيامها.";
  }
 }
 var actionButton=target?"<button type='button' class='btn primary' data-guidance-step='"+target+"'>"+api.esc(targetLabel)+"</button>":"";
 if(nextAssignment)actionButton="<button type='button' class='btn primary' data-guidance-assignment='"+api.esc(nextAssignment.id)+"'>فتح تبويب "+api.esc(nextAssignment.department)+"</button>";
 guide.innerHTML="<div class='ot-assignment-guidance-copy'><strong>"+api.esc(heading)+"</strong><p>"+api.esc(message)+"</p></div>"+actionButton;
}
function beginEditMaster(){
 var g=currentGroup(),tabs=groupTabs(g);
 if(!api.can("overtime_edit")||!g||tabs.some(function(a){return (a.workflowStatus||"draft")!=="draft";})){
  api.say("تعديل بيانات التكليف متاح قبل إرسال أي تبويب للمراجعة فقط.",true);return;
 }
 editingGroupId=g.id;masterEditSnapshot={id:g.id,title:g.title,description:g.description,fromDate:g.fromDate,toDate:g.toDate};
 $("ot-assignment-title").value=g.title;$("ot-assignment-description").value=g.description||"";
 $("ot-assignment-from").value=g.fromDate;$("ot-assignment-to").value=g.toDate;
 $("ot-assignment-cancel-edit").hidden=false;
 $("ot-assignment-edit-master").disabled=true;
 renderDepartmentChecks();renderCreateAvailability();
 $("ot-assignment-form").scrollIntoView({behavior:"smooth",block:"center"});
 api.say("أنت تعدل بيانات التكليف. اضغط «تراجع عن تعديل التكليف» لإلغاء التغييرات غير المحفوظة.");
}
function cancelEditMaster(){
 if(!editingGroupId)return;
 var g=groupById(editingGroupId),snapshot=masterEditSnapshot;
 editingGroupId="";masterEditSnapshot=null;
 if(g){
  $("ot-assignment-title").value=snapshot&&snapshot.title||g.title;
  $("ot-assignment-description").value=snapshot&&snapshot.description||g.description||"";
  $("ot-assignment-from").value=snapshot&&snapshot.fromDate||g.fromDate;
  $("ot-assignment-to").value=snapshot&&snapshot.toDate||g.toDate;
 }
 $("ot-assignment-cancel-edit").hidden=true;
 renderDepartmentChecks();renderCreateAvailability();renderAssignmentSelect();
 api.say("تم التراجع عن التعديل واستعادة بيانات التكليف المحفوظة كما كانت.");
}
function departmentOptions(s){
 var names=CENTERS.slice(),seen=new Set();
 (s&&s.employees||[]).forEach(function(employee){var name=String(employee.costCenter||employee.department||"").trim();if(name)names.push(name);});
 return names.filter(function(name){var key=norm(name);if(!key||seen.has(key))return false;seen.add(key);return true;});
}
function renderDepartmentChecks(){
 var select=$("ot-assignment-department-choice"),button=$("ot-assignment-add-departments"),message=$("ot-assignment-department-linker-status");
 if(!select||!button||!message)return;
 var previous=select.value,s=data(),g=currentGroup(),tabs=groupTabs(g);
 if(!g){
  select.innerHTML='<option value="">اختر التكليف الرئيسي أولاً</option>';
  select.disabled=true;setDisabled("ot-assignment-add-departments",true);
  message.textContent="احجز بيانات التكليف الرئيسي أولاً، ثم اختر الإدارة.";
  return;
 }
 var used=new Set(tabs.map(function(a){return norm(a.department);}));
 var allDraft=tabs.every(function(a){return (a.workflowStatus||"draft")==="draft";});
 var allApproved=tabs.length>0&&tabs.every(function(a){return a.workflowStatus==="approved";});
 var canAdd=api.can("overtime_record")&&(allDraft||allApproved);
 var available=departmentOptions(s).filter(function(name){return !used.has(norm(name));});
 select.innerHTML='<option value="">اختر الإدارة</option>'+available.map(function(name){return option(name,name);}).join("");
 select.disabled=!canAdd||!available.length;
 if(available.some(function(name){return name===previous;}))select.value=previous;
 setDisabled("ot-assignment-add-departments",!canAdd||!select.value);
 if(!available.length&&tabs.length)message.textContent="جميع الإدارات المتاحة مضافة إلى هذا التكليف.";
 else if(!tabs.length)message.textContent="تم حجز التاريخ. أضف إدارة واحدة لبدء تسجيل الموظفين والأيام.";
 else if(allDraft)message.textContent="يمكن إضافة إدارة أخرى الآن. ستنشأ لها علامة تبويب مستقلة تحت رقم التكليف نفسه.";
 else if(allApproved)message.textContent="التكليف معتمد بالكامل؛ ستُضاف الإدارة الجديدة كملحق تحت الرقم الرئيسي نفسه.";
 else message.textContent="أكمل مراجعة الإدارات الحالية أو اعتمادها قبل إضافة إدارة أخرى.";
}
function selectedDepartment(){return $("ot-assignment-department-choice").value;}
function addSelectedDepartments(){
 var s=data(),g=currentGroup(),department=selectedDepartment();
 if(!api.can("overtime_record")){api.say("لا تملك صلاحية إضافة إدارة إلى التكليف.",true);return;}
 if(!g){api.say("احجز بيانات التكليف الرئيسي أولاً.",true);return;}
 if(batch.length){api.say("لديك موظفون محددون لم تحفظ ساعاتهم بعد. احفظ يوم العمل أو أفرغ القائمة قبل إضافة إدارة أخرى.",true);return;}
 if(!department){api.say("اختر الإدارة المراد إضافتها.",true);return;}
 var tabs=groupTabs(g);
 var allDraft=tabs.every(function(a){return (a.workflowStatus||"draft")==="draft";});
 var allApproved=tabs.length>0&&tabs.every(function(a){return a.workflowStatus==="approved";});
 if(!allDraft&&!allApproved){api.say("أكمل مراجعة الإدارات الحالية أو اعتمادها قبل إضافة إدارة أخرى.",true);return;}
 if(tabs.some(function(a){return norm(a.department)===norm(department);})){api.say("الإدارة مضافة مسبقاً إلى هذا التكليف.",true);return;}
 var snapshotGroup=JSON.parse(JSON.stringify(g)),isSupplement=allApproved;
 var supplementSequence=tabs.filter(function(a){return a.isSupplement&&a.supplementType==="department";}).length+1;
 var sequence=tabs.length+1;
 var number=isSupplement?g.number+"-إ"+String(supplementSequence).padStart(2,"0"):g.number+"-"+String(sequence).padStart(2,"0");
 var child={
  id:api.uid("asg_"),number:number,department:department,fromDate:g.fromDate,toDate:g.toDate,
  title:isSupplement?g.title+" · إدارة ملحقة":g.title,
  description:isSupplement?"إدارة مضافة كملحق إلى التكليف الرئيسي "+g.number+".":g.description||"",
  status:"open",workflowStatus:"draft",createdAt:new Date().toISOString(),
  createdBy:api.getState().ownerName||"مستخدم",masterAssignmentId:g.id,masterNumber:g.number,
  isSupplement:isSupplement,supplementType:isSupplement?"department":"",supplementSequence:isSupplement?supplementSequence:0
 };
 if(!api.beginOperation("إضافة إدارة إلى التكليف","يجري إنشاء تبويب الإدارة وربطه بالتكليف الرئيسي.",$("ot-assignment-add-departments")))return;
 s.assignments.push(child);g.tabIds.push(child.id);
 if(!Array.isArray(g.departments))g.departments=[];
 if(!g.departments.some(function(name){return norm(name)===norm(department);}))g.departments.push(department);
 activeGroupId=g.id;activeAssignmentId=child.id;
 api.save().then(function(){
  $("ot-assignment-date").value=g.fromDate;lastDate=g.fromDate;batch=[];
  api.completeOperation("تمت إضافة إدارة "+department+" إلى التكليف "+g.number+". ستظهر في قائمة الإدارات بعد التحديث.",assignmentOperationContext());
 }).catch(function(error){
  s.assignments=s.assignments.filter(function(a){return a.id!==child.id;});
  Object.keys(g).forEach(function(key){delete g[key];});Object.assign(g,snapshotGroup);
  render();api.failOperation(error,"تعذرت إضافة الإدارة؛ لم تُحفظ التغييرات.");
 });
}
function removeDepartmentTab(assignmentId){
 var s=data(),g=currentGroup(),tab=s&&s.assignments.find(function(a){return a.id===assignmentId;});
 if(!api.can("overtime_delete")){api.say("إزالة إدارة من التكليف تتطلب صلاحية الحذف.",true);return;}
 if(!g||!tab||tab.masterAssignmentId!==g.id){api.say("تعذّر تحديد تبويب الإدارة.",true);return;}
 if((tab.workflowStatus||"draft")!=="draft"){api.say("لا يمكن إزالة إدارة بعد بدء المراجعة أو الاعتماد.",true);return;}
 if(assignmentRecords(tab,true).length||(Array.isArray(s.deletedEntries)&&s.deletedEntries.some(function(record){return record.assignmentId===tab.id;}))||(tab.employeeReviews||[]).length||(tab.reviewHistory||[]).length||
    (tab.id===activeAssignmentId&&batch.length)){
  api.say("لا يمكن إزالة هذه الإدارة لأنها مرتبطة بموظف محدد أو بسجل ساعات أو بمراجعة. تبقى محفوظة ضمن التكليف.",true);return;
 }
 if(!window.confirm("إزالة إدارة "+tab.department+" من التكليف "+g.number+"؟ لن تُحذف بيانات الموظفين أو أي سجل محفوظ."))return;
 var groupSnapshot=JSON.parse(JSON.stringify(g)),index=s.assignments.indexOf(tab),tabSnapshot=JSON.parse(JSON.stringify(tab));
 var removedId=tab.id;
 if(!api.beginOperation("إزالة الإدارة","يجري تحديث ارتباطات الإدارات والتكليف الرئيسي.",null))return;
 g.tabIds=g.tabIds.filter(function(id){return id!==removedId;});
 var remainingTabs=groupTabs(g);
 if(!remainingTabs.some(function(a){return norm(a.department)===norm(tab.department);})){
  g.departments=(g.departments||[]).filter(function(name){return norm(name)!==norm(tab.department);});
 }
 s.assignments=s.assignments.filter(function(a){return a.id!==removedId;});
 if(activeAssignmentId===removedId){var next=remainingTabs.find(function(a){return editable(a);})||remainingTabs[0];activeAssignmentId=next?next.id:"";}
 api.save().then(function(){
  batch=[];
  var remaining=groupTabs(g),next=remaining.find(function(item){return editable(item);})||remaining[0]||null;
  activeAssignmentId=next?next.id:"";
  api.completeOperation("تمت إزالة الإدارة الفارغة من التكليف. بقي رقم التكليف الرئيسي وتاريخه محفوظين.",assignmentOperationContext());
 }).catch(function(error){
  Object.keys(g).forEach(function(key){delete g[key];});Object.assign(g,groupSnapshot);
  s.assignments.splice(Math.max(0,index),0,tabSnapshot);
  render();api.failOperation(error,"تعذرت إزالة الإدارة.");
 });
}
function confirmDiscardPendingBatch(action){
 if(!batch.length)return true;
 var message="لديك "+batch.length+" موظف/موظفين محددين ولم تحفظ ساعاتهم. "+(action||"متابعة")+" سيؤدي إلى إفراغ القائمة الحالية. هل تريد المتابعة؟";
 if(!window.confirm(message))return false;
 batch=[];return true;
}
function option(v,label){return '<option value="'+api.esc(v)+'">'+api.esc(label||v)+'</option>';}
function fillCenters(id,selected,empty){var node=$(id);if(!node)return;node.innerHTML=(empty?'<option value="">اختر الإدارة / المركز</option>':"")+CENTERS.map(function(c){return option(c);}).join("");if(selected&&Array.prototype.some.call(node.options,function(o){return o.value===selected;}))node.value=selected;}
function currentAssignment(){var s=data();return s&&s.assignments.find(function(a){return a.id===activeAssignmentId;})||null;}
function assignmentRecords(a,includeVoided){
 var s=data();if(!s||!a||!a.id)return[];
 if(!assignmentRecordIndex){
  assignmentRecordIndex=Object.create(null);
  s.entries.forEach(function(record){(assignmentRecordIndex[record.assignmentId]||(assignmentRecordIndex[record.assignmentId]=[])).push(record);});
 }
 var rows=assignmentRecordIndex[a.id]||[];
 return includeVoided?rows:rows.filter(function(r){return !r.voidedAt&&r.status!=="voided";});
}
function workflowLabel(a){var labels={draft:"مسودة · قيد الإدخال",pending_review:"بانتظار المراجعة",needs_changes:"توجد تعديلات مطلوبة",approved:"معتمد وجاهز للطباعة"};return labels[a&&a.workflowStatus]||"مسودة · قيد الإدخال";}
function reviewFor(a,id){return (a&&Array.isArray(a.employeeReviews)?a.employeeReviews:[]).find(function(r){return r.employeeId===id;})||null;}
function editable(a){return !!a&&((a.workflowStatus||"draft")==="draft"||((a.workflowStatus||"draft")==="needs_changes"&&(a.employeeReviews||[]).some(function(r){return r.status==="changes_requested";})));}
function renderAssignmentSelect(){
 var s=data(),sel=$("ot-assignment-select"),master=$("ot-assignment-master-select"),tabs=$("ot-assignment-department-tabs");
 if(!s||!sel||!master)return;
 var groups=s.assignmentGroups.slice().sort(function(a,b){
  return String(b.createdAt||"").localeCompare(String(a.createdAt||""))||String(b.number||"").localeCompare(String(a.number||""));
 });
 master.innerHTML='<option value="">'+(groups.length?"اختر تكليفاً محفوظاً":"لا توجد تكليفات محفوظة في هذه الشركة")+'</option>'+groups.map(function(g){
  var st=groupStats(g),label=st.total?st.done+"/"+st.total+" إدارات مكتملة":"بانتظار إضافة الإدارات";
  return option(String(g.id),(g.number||"تكليف")+" · "+g.title+" · "+g.fromDate+" · "+label);
 }).join("");
 if(!groups.some(function(g){return String(g.id)===String(activeGroupId);}))activeGroupId=groups.length?String(groups[groups.length-1].id):"";
 master.value=activeGroupId;
 var countLabel=$("ot-assignment-master-list-status");
 if(countLabel)countLabel.textContent=groups.length
  ?"تم تحميل "+groups.length+" تكليف محفوظ من قاعدة البيانات المركزية."
  :"لا توجد تكليفات محفوظة في مساحة الشركة الحالية. اضغط «تحديث القائمة» لإعادة التحميل.";
 var g=currentGroup(),items=groupTabs(g);
 var deleteButton=$("ot-assignment-delete-master"),editButton=$("ot-assignment-edit-master");
 var canManageGroup=!!g&&items.every(function(a){return (a.workflowStatus||"draft")==="draft";});
 if(deleteButton){deleteButton.hidden=!api.can("overtime_delete")||!g;deleteButton.disabled=!api.can("overtime_delete")||!canManageGroup;deleteButton.title=canManageGroup?"حذف التكليف الرئيسي وتبويباته ومسودات سجلاته":"لا يمكن الحذف بعد إرسال أحد تبويبات التكليف للمراجعة أو اعتماده";}
 if(editButton){editButton.hidden=!api.can("overtime_edit")||!g;editButton.disabled=!api.can("overtime_edit")||!canManageGroup||!!editingGroupId;editButton.title=canManageGroup?"تعديل بيانات التكليف قبل إرسال التبويبات":"لا يمكن تعديل بيانات التكليف بعد بدء المراجعة";}
 if(!items.some(function(a){return a.id===activeAssignmentId;})){var pick=items.find(function(a){return editable(a);})||items[0];activeAssignmentId=pick?pick.id:"";}
 sel.innerHTML='<option value="">اختر الإدارة</option>'+items.map(function(a){return option(a.id,a.department);}).join("");sel.value=activeAssignmentId;
 if(tabs)tabs.innerHTML=items.length?items.map(function(a){
  var count=Object.create(null);assignmentRecords(a).forEach(function(r){count[r.employeeId]=true;});
  var supplementLabel=a.supplementType==="department"?" · إدارة ملحقة":a.isSupplement?" · ملحق":"";
  var hasEmployees=assignmentRecords(a,true).length>0||(Array.isArray(s.deletedEntries)&&s.deletedEntries.some(function(record){return record.assignmentId===a.id;}))||(a.employeeReviews||[]).length>0||(a.reviewHistory||[]).length>0||(a.id===activeAssignmentId&&batch.length>0);
  var removable=api.can("overtime_delete")&&(a.workflowStatus||"draft")==="draft"&&!hasEmployees;
  var reason=hasEmployees?"الإدارة مرتبطة بموظف أو بسجل ساعات":(a.workflowStatus||"draft")!=="draft"?"بدأت مراجعة الإدارة":"إزالة الإدارة الفارغة";
  return "<div class='ot-department-tab-item'><button type='button' class='ot-department-tab "+(a.id===activeAssignmentId?"is-active":"")+"' data-assignment-tab='"+api.esc(a.id)+"'><strong>"+api.esc(a.department)+supplementLabel+"</strong><small>"+workflowLabel(a)+" · "+Object.keys(count).length+" موظف</small></button>"+
   (api.can("overtime_delete")?"<button type='button' class='ot-department-remove' data-remove-assignment='"+api.esc(a.id)+"' "+(removable?"":"disabled")+" title='"+api.esc(reason)+"'>"+(removable?"إزالة":"مستخدمة")+"</button>":"")+"</div>";
 }).join(""):"<div class='ot-muted'>لا توجد إدارات مضافة بعد. اختر إدارة من قائمة «إضافة إدارة إلى التكليف».</div>";
 var st=g?groupStats(g):null;
 $("ot-assignment-active-label").textContent=g?(g.number||"تكليف")+" · "+g.title+" · "+g.fromDate+" إلى "+g.toDate:"لا يوجد تكليف محدد";
 $("ot-assignment-status").textContent=currentAssignment()?workflowLabel(currentAssignment()):(g?"تم حجز التاريخ. أضف إدارة لبدء تسجيل الأيام.":"اختر تكليفاً رئيسياً أولاً.");
 var dash=$("ot-assignment-master-dashboard");
 if(dash)dash.innerHTML=g?
  "<div class='ot-master-stats'><div class='ot-master-stat'><small>التبويبات</small><strong>"+st.total+"</strong></div><div class='ot-master-stat'><small>المكتملة</small><strong>"+st.done+"</strong></div><div class='ot-master-stat'><small>الموظفون</small><strong>"+st.employees+"</strong></div><div class='ot-master-stat'><small>تمت مراجعتهم</small><strong>"+st.approved+"</strong></div><div class='ot-master-stat'><small>بانتظار المراجعة</small><strong>"+st.pending+"</strong></div><div class='ot-master-stat'><small>تعديلات مطلوبة</small><strong>"+st.returned+"</strong></div></div><div class='ot-master-progress'><div><strong>"+api.esc(g.number)+" · "+api.esc(g.title)+"</strong><span>"+(st.total?Math.round(st.done/st.total*100):0)+"% مكتمل</span></div><div class='ot-progress-track'><span style='width:"+(st.total?Math.round(st.done/st.total*100):0)+"%'></span></div><small>"+(!st.total?"تم حجز تاريخ التكليف وينتظر إضافة الإدارات":st.complete?"اكتملت جميع الإدارات والملحقات":"التكليف قيد التنفيذ")+"</small></div>":"";
}
function employeeAlreadyOnDay(a,id,date){return assignmentRecords(a).some(function(r){return r.employeeId===id&&r.date===date;});}
function updateClassification(){
 var special=$("ot-assignment-special-day").checked,label=$("ot-assignment-special-label").value.trim();
 $("ot-assignment-special-label-wrap").hidden=!special;
 var c=api.classifyWorkday($("ot-assignment-date").value,$("ot-assignment-start").value,$("ot-assignment-end").value,special,label);
 $("ot-assignment-type").value=c.type;
 var p=api.getWorkspace().policy||{},factor=p.factors&&p.factors[c.type]||0;
 $("ot-assignment-classification").textContent=c.label+(special&&label?" · "+label:"")+" · معامل "+factor+"×";
 return c;
}
function renderSearch(){
 var s=data(),a=currentAssignment(),box=$("ot-assignment-search-results");if(!box)return;box.textContent="";
 var q=norm($("ot-assignment-search").value),date=$("ot-assignment-date").value;
 if(!a||!q||!editable(a)){box.hidden=true;return;}
 var all=$("ot-assignment-search-all-centers").checked;
 var results=s.employees.filter(function(e){
  if(e.isActive===false)return false;
  if(!all&&!same(employeeCenter(e),a.department))return false;
  return norm(e.code).includes(q)||norm(e.name).includes(q);
 }).slice(0,20);
 if(!results.length){var empty=document.createElement("div");empty.className="ot-muted";empty.textContent="لا توجد نتائج مطابقة في المركز المحدد.";box.appendChild(empty);}
 results.forEach(function(e){
  var added=employeeAlreadyOnDay(a,e.id,date)||batch.some(function(x){return x.employeeId===e.id;});
  var b=document.createElement("button"),main=document.createElement("span"),strong=document.createElement("strong"),small=document.createElement("small"),action=document.createElement("span");
  b.type="button";b.className="ot-assignment-result";b.dataset.addEmployee=e.id;b.disabled=added;
  strong.textContent=e.name;
  small.textContent=(e.kind==="daily"?"عامل يومي دون رقم":"الرقم "+(e.code||"—"))+" · "+(e.job||"دون مسمى")+" · "+employeeCenter(e);
  main.appendChild(strong);main.appendChild(small);action.textContent=added?"مضاف":"إضافة";action.className="ot-muted";
  b.appendChild(main);b.appendChild(action);box.appendChild(b);
 });box.hidden=false;
}
function transportAlreadyInMaster(a,id){var g=a&&a.masterAssignmentId?groupById(a.masterAssignmentId):currentGroup();var records=g?groupRecords(g):assignmentRecords(a);return records.some(function(r){return r.employeeId===id&&Number(r.transportAmount)>0;});}
function addEmployee(id){
 var e=api.employee(id),a=currentAssignment(),date=$("ot-assignment-date").value;if(!e||!a)return;
 if(employeeAlreadyOnDay(a,id,date)){api.say("هذا الموظف مسجل مسبقاً في اليوم المحدد.",true);return;}
 if(batch.some(function(x){return x.employeeId===id;}))return;
 var transportLocked=transportAlreadyInMaster(a,id),original=employeeCenter(e);
 batch.push({
  employeeId:e.id,code:e.code||"",name:e.name,job:e.job||"",original:original,
  beneficiary:a.department,start:$("ot-assignment-start").value,end:$("ot-assignment-end").value,
  breakMinutes:Number($("ot-assignment-break").value)||0,
  regularHours:Number(e.dailyHours)||Number(api.getWorkspace().policy.dailyHours)||8,
  transport:0,transportLocked:transportLocked
 });
 renderBatch();renderSearch();
}
function renderBatch(){
 var body=$("ot-assignment-batch-body"),empty=$("ot-assignment-batch-empty");
 body.innerHTML=batch.map(function(x,i){
  return "<tr data-batch-row='"+api.esc(x.employeeId)+"'><td>"+(i+1)+"</td>"+
   "<td><strong>"+api.esc(x.name)+"</strong><small>"+api.esc(x.code||"عامل يومي دون رقم")+" · "+api.esc(x.job)+"</small></td>"+
   "<td>"+api.esc(x.original)+(same(x.original,x.beneficiary)?"":"<small>مستدعى من مركز آخر</small>")+"</td>"+
   "<td><input type='time' data-batch-field='start' value='"+api.esc(x.start)+"' required></td>"+
   "<td><input type='time' data-batch-field='end' value='"+api.esc(x.end)+"' required></td>"+
   "<td><input type='number' data-batch-field='breakMinutes' min='0' max='720' value='"+x.breakMinutes+"' aria-label='الاستراحة'></td>"+
   "<td><input type='number' data-batch-field='regularHours' min='0' max='12' step='0.25' value='"+x.regularHours+"' aria-label='ساعات الدوام المعتادة'></td>"+
   "<td><input type='number' data-batch-field='transport' min='0' step='0.01' value='"+x.transport+"' "+(x.transportLocked?"disabled":"")+"><small>"+(x.transportLocked?"مسجلة سابقاً":"مرة واحدة للموظف")+"</small></td>"+
   "<td><button class='btn' data-remove-batch='"+api.esc(x.employeeId)+"' type='button'>إزالة</button></td></tr>";
 }).join("");
 empty.classList.toggle("show",!batch.length);
 $("ot-assignment-batch-count").textContent=String(batch.length);
 var totals={};
 batch.forEach(function(x){
  var e=api.employee(x.employeeId),c=api.classifyWorkday($("ot-assignment-date").value,x.start,x.end,$("ot-assignment-special-day").checked,$("ot-assignment-special-label").value);
  var calc=api.calculate(e,$("ot-assignment-date").value,x.start,x.end,x.breakMinutes,x.regularHours,c.type);
  if(calc)totals[calc.currency]=(totals[calc.currency]||0)+calc.amount;
 });
 $("ot-assignment-batch-amount").textContent=Object.keys(totals).sort().map(function(k){return api.money(totals[k])+" "+k;}).join(" · ")||"0.00";
}
function handleBatchChange(ev){
 var field=ev.target.dataset.batchField,row=ev.target.closest("[data-batch-row]");if(!field||!row)return;
 var item=batch.find(function(x){return x.employeeId===row.dataset.batchRow;});if(!item)return;
 item[field]=["breakMinutes","transport","regularHours"].includes(field)?Math.max(0,Number(ev.target.value)||0):ev.target.value;
 if(field==="start"||field==="end"||field==="breakMinutes")item.type=api.classifyWorkday($("ot-assignment-date").value,item.start,item.end,$("ot-assignment-special-day").checked,$("ot-assignment-special-label").value).type;
 renderBatch();
}
function applyCommon(){
 batch.forEach(function(x){x.start=$("ot-assignment-start").value;x.end=$("ot-assignment-end").value;x.breakMinutes=Number($("ot-assignment-break").value)||0;x.regularHours=Number($("ot-assignment-regular").value)||0;});
 renderBatch();
}
function interval(date,start,end){
 var from=new Date(date+"T"+start+":00").getTime(),to=new Date(date+"T"+end+":00").getTime();
 if(to<=from)to+=86400000;return{from:from,to:to};
}
function saveDay(){
 var s=data(),a=currentAssignment(),g=currentGroup(),date=$("ot-assignment-date").value;
 if(!api.can("overtime_record")){api.say("لا تملك صلاحية تسجيل أيام التكليف.",true);return;}
 if(!a||!editable(a)){api.say("التكليف غير مفتوح للإدخال أو التعديل.",true);return;}
 if(!date||!g||date<g.fromDate||date>g.toDate){api.say("تاريخ اليوم يجب أن يقع داخل فترة التكليف الرئيسي.",true);return;}
 if(!batch.length){api.say("أضف موظفاً واحداً على الأقل لهذا اليوم.",true);return;}
 var specialDay=$("ot-assignment-special-day").checked,specialLabel=$("ot-assignment-special-label").value.trim();
 if(specialDay&&!specialLabel){api.say("اكتب اسم المناسبة أو وصف اليوم المميز.",true);$("ot-assignment-special-label").focus();return;}
 var candidate=[],exceeded=false;
 for(var i=0;i<batch.length;i++){
  var x=batch[i],emp=api.employee(x.employeeId);
  if(!emp){api.say("تعذّر العثور على أحد الموظفين المحددين.",true);return;}
  if(employeeAlreadyOnDay(a,emp.id,date)){api.say("الموظف "+emp.name+" مسجل مسبقاً في هذا اليوم.",true);return;}
  if(!x.start||!x.end||!String(x.beneficiary||"").trim()){api.say("أكمل فترة العمل ومركز التكلفة لكل موظف.",true);return;}
  if(emp.kind==="daily"&&Number(emp.dailyWage||0)<=0){api.say("أدخل الأجر اليومي للعامل "+emp.name+" أولاً.",true);return;}
  if(emp.kind!=="daily"&&Number(emp.salary||0)<=0){api.say("أدخل الراتب الأساسي للموظف "+emp.name+" قبل الاحتساب.",true);return;}
  var classification=api.classifyWorkday(date,x.start,x.end,specialDay,specialLabel);
  var calc=api.calculate(emp,date,x.start,x.end,x.breakMinutes,x.regularHours,classification.type);
  if(!calc){api.say("تحقق من وقت البداية والنهاية والاستراحة للموظف "+emp.name+".",true);return;}
  exceeded=exceeded||calc.limitExceeded;
  var overlap=s.entries.some(function(r){
   if(r.employeeId!==emp.id||r.voidedAt||r.status==="voided")return false;
   try{var old=interval(r.date,r.start,r.end),fresh=interval(date,x.start,x.end);return fresh.from<old.to&&fresh.to>old.from;}catch(_){return false;}
  });
  if(overlap){api.say("يوجد تداخل زمني مسجل للموظف "+emp.name+".",true);return;}
  var transportAlready=transportAlreadyInMaster(a,emp.id);
  var original=employeeCenter(emp),transport=transportAlready?0:Math.max(0,Number(x.transport)||0),summoned=!same(original,x.beneficiary);
  candidate.push({
   id:api.uid("entry_"),employeeId:emp.id,employeeCode:emp.code||"",employeeName:emp.name,
   employeeJob:emp.job||"",employeeKind:emp.kind||"official",employeeDailyWage:Number(emp.dailyWage)||0,
   department:emp.department||"",date:date,start:x.start,end:x.end,breakMinutes:x.breakMinutes,
   hours:calc.duration.hours,minutes:calc.duration.minutes,type:classification.type,typeLabel:classification.label,
   specialDay:specialDay,specialLabel:specialDay?specialLabel:"",regularHours:calc.regularHours,
   hourlyRate:calc.hourlyRate,factor:calc.factor,amount:calc.amount,currency:emp.currency||"YER",
   limitExceeded:calc.limitExceeded,limit:calc.limit,note:$("ot-assignment-day-note").value.trim().slice(0,500),
   createdAt:new Date().toISOString(),createdBy:api.getState().ownerName,
   assignmentId:a.id,assignmentNumber:a.number,assignmentDepartment:a.department,
   originalCostCenter:original,assignedCostCenter:x.beneficiary,isSummoned:summoned,
   summonFromCostCenter:summoned?original:"",transportAmount:transport,transportCurrency:emp.currency||"YER"
  });
 }
 if(exceeded&&!window.confirm("بعض الموظفين يتجاوزون حد ساعات اليوم المعتمد. سيُحفظ كل سجل مع علامة مراجعة. هل تريد المتابعة؟"))return;
 if(!api.beginOperation("حفظ يوم العمل","يجري حفظ "+candidate.length+" سجلات لهذا اليوم فقط، دون إعادة إرسال قاعدة الموظفين أو الأيام السابقة.",$("ot-assignment-save-day")))return;
 api.appendAssignmentDay(a.id,date,candidate).then(function(){
  batch=[];$("ot-assignment-day-note").value="";
  api.render();
  api.finishOperation("تم حفظ "+candidate.length+" موظفاً ليوم "+date+". بقيت في الإدارة واليوم نفسيهما، وتم تحديث السجل التراكمي مباشرة.");
 }).catch(function(err){api.failOperation(err,"تعذّر حفظ يوم العمل. لم تُضف سجلات جديدة.");});
}
function summariesFromRecords(records){
 var map=Object.create(null);
 records.filter(function(r){return !r.voidedAt&&r.status!=="voided";}).forEach(function(r){
  var key=r.employeeId+"|"+(r.currency||"YER");
  if(!map[key])map[key]={employeeId:r.employeeId,code:r.employeeCode||"",name:r.employeeName,job:r.employeeJob||"",department:r.department||r.originalCostCenter||"—",original:r.originalCostCenter||r.department||"غير محدد",currency:r.currency||"YER",hours:0,normalHours:0,fridayHours:0,exceptionalHours:0,labor:0,transport:0,days:Object.create(null),specialDays:[],departments:[]};
  var x=map[key];x.hours+=Number(r.hours)||0;if(r.type==="rest")x.fridayHours+=Number(r.hours)||0;else if(r.type==="holiday")x.exceptionalHours+=Number(r.hours)||0;else x.normalHours+=Number(r.hours)||0;
  x.labor+=Number(r.amount)||0;x.transport+=Number(r.transportAmount)||0;x.days[r.date]=true;
  var dep=String(r.department||r.originalCostCenter||"—");if(x.departments.indexOf(dep)<0)x.departments.push(dep);
  if(r.specialDay&&r.specialLabel){var label=r.date+" — "+r.specialLabel;if(x.specialDays.indexOf(label)<0)x.specialDays.push(label);}
 });
 return Object.keys(map).map(function(k){var x=map[k];x.department=x.departments.join("، ");x.total=x.labor+x.transport;return x;}).sort(function(a,b){return String(a.name).localeCompare(String(b.name),"ar");});
}
function summaries(a){return summariesFromRecords(assignmentRecords(a));}
function centerSummaries(a){
 var map=Object.create(null);
 assignmentRecords(a).forEach(function(r){
  var center=r.assignedCostCenter||r.assignmentDepartment||a.department,currency=r.currency||"YER",key=center+"|"+currency;
  if(!map[key])map[key]={center:center,currency:currency,people:Object.create(null),hours:0,labor:0,transport:0,total:0};
  var x=map[key];x.people[r.employeeId]=true;x.hours+=Number(r.hours)||0;x.labor+=Number(r.amount)||0;
  x.transport+=Number(r.transportAmount)||0;x.total+=Number(r.amount||0)+Number(r.transportAmount||0);
 });
 return Object.keys(map).map(function(k){var x=map[k];x.peopleCount=Object.keys(x.people).length;return x;}).sort(function(a,b){return String(a.center).localeCompare(String(b.center),"ar");});
}
function renderMatrix(a){
 var rows=assignmentRecords(a),dates=[],dateCounts=Object.create(null),cellIndex=Object.create(null),allPeople=summaries(a);
 rows.forEach(function(record){
  var date=String(record.date||""),employeeId=String(record.employeeId||"");
  if(!dateCounts[date]){dateCounts[date]=0;dates.push(date);}
  dateCounts[date]++;
  var employeeDays=cellIndex[employeeId]||(cellIndex[employeeId]=Object.create(null));
  (employeeDays[date]||(employeeDays[date]=[])).push(record);
 });
 dates.sort();
 var query=norm($("ot-assignment-matrix-search").value);
 var people=allPeople.filter(function(p){return !query||norm([p.name,p.code,p.department,p.original].join(" ")).includes(query);});
 $("ot-assignment-matrix-head").innerHTML="<tr><th>م</th><th>الرقم الوظيفي</th><th>اسم الموظف</th><th>القسم</th><th>مركز التكلفة الأصلي</th>"+dates.map(function(d){return"<th>"+api.esc(d)+"</th>";}).join("")+"<th>إجمالي الساعات</th></tr>";
 $("ot-assignment-matrix-body").innerHTML=people.map(function(p,i){
  var employeeDays=cellIndex[String(p.employeeId)]||Object.create(null);
  var cells=dates.map(function(date){
   var day=employeeDays[date]||[];
   return"<td>"+(day.length?day.map(function(r){return"<div class='ot-matrix-day-entry'><strong>"+api.fmtHours(r.hours)+" س</strong><small>"+api.esc(r.start)+"–"+api.esc(r.end)+" · "+api.esc(r.typeLabel||TYPE_LABELS[r.type])+"</small>"+(r.specialDay?"<small>"+api.esc(r.specialLabel)+"</small>":"")+"</div>";}).join(""):"—")+"</td>";
  }).join("");
  return"<tr><td>"+(i+1)+"</td><td>"+api.esc(p.code||"عامل يومي")+"</td><td><strong>"+api.esc(p.name)+"</strong><small style='display:block;color:var(--muted)'>"+api.esc(p.job)+"</small></td><td>"+api.esc(p.department)+"</td><td>"+api.esc(p.original)+"</td>"+cells+"<td><strong>"+api.fmtHours(p.hours)+"</strong></td></tr>";
 }).join("");
 $("ot-assignment-matrix-foot").innerHTML=people.length?"<tr><td colspan='"+(6+dates.length)+"'>الموظفون المعروضون: "+people.length+" من "+allPeople.length+" · مجموع ساعات المعروضين: "+api.fmtHours(people.reduce(function(n,p){return n+p.hours;},0))+"</td></tr>":"";
 $("ot-assignment-matrix-empty").textContent=query?"لا توجد نتائج مطابقة للبحث داخل السجل التراكمي.":"لم يتم تسجيل أيام عمل في هذا التكليف بعد.";
 $("ot-assignment-matrix-empty").classList.toggle("show",!people.length);
 $("ot-assignment-day-chips").innerHTML=dates.map(function(d){return"<button type='button' class='ot-day-chip' data-select-day='"+api.esc(d)+"'>"+api.esc(d)+" · "+dateCounts[d]+" موظف</button>";}).join("");
}
function renderCenters(a){
 var rows=centerSummaries(a);
 $("ot-assignment-centers-body").innerHTML=rows.map(function(c){return"<tr><td><strong>"+api.esc(c.center)+"</strong></td><td>"+c.peopleCount+"</td><td>"+api.fmtHours(c.hours)+"</td><td>"+api.money(c.labor)+"</td><td>"+api.money(c.transport)+"</td><td><strong>"+api.money(c.total)+"</strong></td><td>"+api.esc(c.currency)+"</td></tr>";}).join("");
 $("ot-assignment-centers-empty").classList.toggle("show",!rows.length);
}
function renderAssignmentPanel(){
 var a=currentAssignment();
 if(!a){
  var reserved=currentGroup();
  $("ot-assignment-status").textContent=reserved?"تم حجز تاريخ التكليف "+reserved.number+". أضف إدارة من القسم أعلاه لبدء تسجيل الأيام.":"أنشئ التكليف الرئيسي أولاً.";
  ["ot-assignment-date","ot-assignment-start","ot-assignment-end","ot-assignment-break","ot-assignment-regular","ot-assignment-search","ot-assignment-search-all-centers","ot-assignment-apply-common","ot-assignment-clear-batch","ot-assignment-save-day","ot-assignment-special-day","ot-assignment-special-label","ot-assignment-day-note"].forEach(function(id){setDisabled(id,true);});
  var submitButton=$("ot-assignment-submit");if(submitButton){submitButton.hidden=true;setDisabled("ot-assignment-submit",true);}
  setDisabled("ot-assignment-print-current-tab",true);
  renderBatch();renderMatrix(null);renderCenters(null);return;
 }
 var canEdit=editable(a),date=$("ot-assignment-date").value;
 $("ot-assignment-date").min=a.fromDate;$("ot-assignment-date").max=a.toDate;
 if(!date||date<a.fromDate||date>a.toDate)$("ot-assignment-date").value=a.fromDate;
 lastDate=$("ot-assignment-date").value;
 var routingNote=$("ot-assignment-beneficiary-note");if(routingNote)routingNote.textContent="الإدارة المستفيدة من التكليف: "+a.department+". تُحمّل جميع ساعات ومبالغ الموظفين في هذا التبويب على هذه الإدارة تلقائياً، مع حفظ المركز الأصلي للموظف المستدعى. فعّل خيار البحث في جميع الإدارات عند الحاجة إلى إضافة موظف من خارجها.";
 ["ot-assignment-date","ot-assignment-start","ot-assignment-end","ot-assignment-break","ot-assignment-regular","ot-assignment-search","ot-assignment-search-all-centers","ot-assignment-apply-common","ot-assignment-clear-batch","ot-assignment-save-day","ot-assignment-special-day","ot-assignment-special-label","ot-assignment-day-note"].forEach(function(id){setDisabled(id,!canEdit);});
 setDisabled("ot-assignment-create",!api.can("overtime_record"));
 setDisabled("ot-assignment-save-day",!canEdit||!api.can("overtime_record"));
 var submitButton=$("ot-assignment-submit");if(submitButton)submitButton.hidden=!canEdit||!api.can("overtime_record");
 setDisabled("ot-assignment-submit",!assignmentRecords(a).length);
 updateClassification();renderBatch();renderMatrix(a);renderCenters(a);
}
function reviewHistoryHtml(review){
 var hist=Array.isArray(review.history)?review.history:[];
 if(!hist.length)return"<small class='ot-muted'>لا توجد ملاحظات سابقة.</small>";
 return"<div class='ot-review-history'>"+hist.map(function(x){return"<div class='ot-review-note'><strong>"+api.esc(x.actionLabel||x.action)+" · "+api.esc(x.actorName||"مستخدم")+"</strong><small>"+api.esc(x.at||"")+"</small><p>"+api.esc(x.comment||"لا توجد ملاحظة")+"</p></div>";}).join("")+"</div>";
}
function reviewCard(a,r){
 var rows=assignmentRecords(a,true).filter(function(x){return x.employeeId===r.employeeId&&!x.voidedAt;}).sort(function(x,y){return x.date.localeCompare(y.date)||x.start.localeCompare(y.start);}),first=rows[0]||{};
 var days=rows.map(function(x){
  var status=x.status||"pending_hours",statusText=status==="pending_hours"?"بانتظار الاعتماد":status==="pending_payroll"||status==="approved"?"اعتمدت الساعات":status==="rejected_hours"?"مطلوب تعديل":status==="voided"?"ملغى":status;
  var actions=status==="pending_hours"
   ?"<button class='btn primary' data-review-day-approve='"+api.esc(x.id)+"' data-review-day-assignment='"+api.esc(a.id)+"' type='button'>اعتماد اليوم</button><button class='btn' data-review-day-return='"+api.esc(x.id)+"' data-review-day-assignment='"+api.esc(a.id)+"' type='button'>طلب تعديل اليوم</button>"
   :"—";
  return"<tr><td>"+api.esc(x.date)+"</td><td>"+api.esc(x.start)+"–"+api.esc(x.end)+"</td><td>"+api.fmtHours(x.hours)+" ساعة</td><td>"+api.money(x.amount)+" "+api.esc(x.currency)+"</td><td><span class='ot-status'>"+api.esc(statusText)+"</span></td><td>"+actions+"</td></tr>";
 }).join("");
 var pending=rows.filter(function(x){return x.status==="pending_hours";}).length;
 var canApproveAll=rows.length>0&&rows.every(function(x){return ["pending_hours","pending_payroll","approved"].includes(x.status);});
 return"<article class='ot-card ot-review-employee'><div class='ot-card-heading'><div><h3>"+api.esc(first.employeeName||"موظف")+"</h3><p>"+api.esc(first.employeeCode||"عامل يومي")+" · "+api.esc(first.originalCostCenter||first.department||"—")+" · "+rows.length+" يوم عمل</p></div><span class='ot-status'>"+pending+" يوم بانتظار المراجعة</span></div>"+
  "<div class='ot-table-wrap'><table class='ot-table ot-review-day-table'><thead><tr><th>اليوم</th><th>الفترة</th><th>الساعات</th><th>المستحق</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>"+days+"</tbody></table></div>"+
  reviewHistoryHtml(r)+"<div class='ot-form-actions'><button class='btn primary' data-review-approve='"+api.esc(a.id)+"' data-review-employee='"+api.esc(r.employeeId)+"' type='button' "+(canApproveAll&&pending?"":"disabled")+">اعتماد جميع أيام الموظف</button><button class='btn' data-review-return='"+api.esc(a.id)+"' data-review-employee='"+api.esc(r.employeeId)+"' type='button'>إعادة جميع الأيام للتعديل</button></div></article>";
}
function assignmentGroupKey(a){return a.masterAssignmentId||a.id;}
function assignmentGroupLabel(a){
 var g=a.masterAssignmentId?groupById(a.masterAssignmentId):null;
 return g?(g.number||"تكليف")+" · "+g.title+" · "+g.fromDate+" إلى "+g.toDate:(a.number||"تكليف")+" · "+a.title;
}
function groupAssignments(items){
 var map=Object.create(null),order=[];
 items.forEach(function(a){var key=assignmentGroupKey(a);if(!map[key]){map[key]={key:key,group:groupById(key),items:[]};order.push(key);}map[key].items.push(a);});
 return order.map(function(key){return map[key];});
}
function renderAssignmentDeptTabs(items,activeId,attribute){
 return"<div class='ot-department-tabs ot-queue-department-tabs'>"+items.map(function(a){
  var count=attribute==="data-review-tab"
   ?(a.employeeReviews||[]).filter(function(r){return r.status==="pending_review";}).length
   :(a.employeeReviews||[]).filter(function(r){return r.status==="changes_requested";}).length+assignmentRecords(a,true).filter(function(r){return r.status==="rejected_hours"&&r.assignmentDayChangeRequested===true;}).length;
  return"<button type='button' class='ot-department-tab "+(a.id===activeId?"is-active":"")+"' "+attribute+"='"+api.esc(a.id)+"'><strong>"+api.esc(a.department)+(a.supplementType==="department"?" · إدارة ملحقة":a.isSupplement?" · ملحق":"")+"</strong><small>"+count+" "+(attribute==="data-review-tab"?"موظف للمراجعة":"ملاحظة / تعديل")+"</small></button>";
 }).join("")+"</div>";
}
function renderReviewQueue(){
 var s=data(),pendingItems=[];
 if(s)s.assignments.forEach(function(a){
  var pending=(a.employeeReviews||[]).filter(function(r){return r.status==="pending_review"&&assignmentRecords(a,true).some(function(x){return x.employeeId===r.employeeId&&x.status==="pending_hours"&&!x.voidedAt;});});
  if(pending.length)pendingItems.push(a);
 });
 var activeGroups=new Set(pendingItems.map(assignmentGroupKey));
 var items=s?s.assignments.filter(function(a){return activeGroups.has(assignmentGroupKey(a));}):[];
 var groups=groupAssignments(items);
 $("ot-assignment-review-list").innerHTML=groups.map(function(group){
  var selected=reviewTabSelection[group.key],pendingDefault=pendingItems.find(function(a){return assignmentGroupKey(a)===group.key;});
  if(!group.items.some(function(a){return a.id===selected;}))selected=pendingDefault?pendingDefault.id:group.items[0].id;
  reviewTabSelection[group.key]=selected;
  var a=group.items.find(function(x){return x.id===selected;});
  var pending=(a.employeeReviews||[]).filter(function(r){return r.status==="pending_review"&&assignmentRecords(a,true).some(function(x){return x.employeeId===r.employeeId&&x.status==="pending_hours"&&!x.voidedAt;});});
  var content=pending.length?pending.map(function(r){return reviewCard(a,r);}).join(""):"<div class='ot-empty show'>لا توجد أيام معلقة للمراجعة في هذه الإدارة. حالة التبويب: "+api.esc(workflowLabel(a))+"</div>";
  var hasPending=assignmentRecords(a,true).some(function(r){return r.status==="pending_hours"&&!r.voidedAt;});
  return"<section class='ot-review-assignment'><div class='ot-card-heading'><div><h3>"+api.esc(assignmentGroupLabel(a))+"</h3><p>اختر تبويب الإدارة لمراجعة أيام موظفيها. يظهر الموظف مرة واحدة وتظهر أيامه كسطور مستقلة.</p></div><span class='ot-status'>"+workflowLabel(a)+"</span></div>"+
   renderAssignmentDeptTabs(group.items,selected,"data-review-tab")+tabHistoryHtml(a)+content+
   (hasPending?"<div class='ot-tab-review-actions'><label>ملاحظة عامة على التبويب<textarea id='ot-tab-comment-"+api.esc(a.id)+"' rows='2' maxlength='600' placeholder='اكتب ملاحظة على بيانات التبويب ككل'></textarea></label><div class='ot-form-actions'><button class='btn primary' data-review-all='"+api.esc(a.id)+"' type='button'>اعتماد الأيام القابلة للاعتماد في الإدارة</button><button class='btn' data-tab-note='"+api.esc(a.id)+"' type='button'>حفظ ملاحظة على التبويب</button><button class='btn' data-tab-return='"+api.esc(a.id)+"' type='button'>إعادة الأيام المعلقة للتعديل</button></div></div>":"")+"</section>";
 }).join("");
 $("ot-assignment-review-empty").classList.toggle("show",!groups.length);
}
function reviewDay(assignmentId,entryId,decision){
 var reason="";
 if(decision==="return"){reason=window.prompt("اكتب سبب طلب تعديل هذا اليوم (إلزامي):","");if(reason===null)return;reason=reason.trim();if(!reason){api.say("سبب طلب التعديل إلزامي.",true);return;}}
 if(!window.confirm(decision==="approve"?"اعتماد ساعات هذا اليوم فقط؟":"إعادة هذا اليوم وحده للمدخل لتعديله؟"))return;
 api.workflow("assignments/"+encodeURIComponent(assignmentId)+"/entries/"+encodeURIComponent(entryId)+"/review",{decision:decision,reason:reason})
 .then(function(){api.say(decision==="approve"?"تم اعتماد اليوم المحدد.":"أعيد اليوم المحدد للتعديل.");}).catch(function(e){api.say(e.message,true);});
}
function approveAllInTab(id){
 if(!window.confirm("سيتم اعتماد جميع الأيام المعلقة لموظفي هذا التبويب فقط. لن تعتمد الأيام المعادة للتعديل. هل تريد المتابعة؟"))return;
 api.workflow("assignments/"+encodeURIComponent(id)+"/review-all",{}).then(function(result){api.say("تم اعتماد "+(result.approvedCount||"جميع")+" موظف في التبويب.");}).catch(function(e){api.say(e.message,true);});
}
function tabReviewAction(id,decision){
 var box=$("ot-tab-comment-"+id),comment=box?box.value.trim():"";
 if(!comment){api.say("اكتب الملاحظة العامة على التبويب أولاً.",true);return;}
 if(!window.confirm((decision==="return"?"سيعاد جميع الأيام المعلقة في هذا التبويب للتعديل.":"سيتم حفظ الملاحظة في سجل التبويب.")+" هل تريد المتابعة؟"))return;
 api.workflow("assignments/"+encodeURIComponent(id)+"/tab-review",{decision:decision,comment:comment}).then(function(){api.say(decision==="return"?"أعيدت الأيام المعلقة للتعديل.":"تم حفظ الملاحظة العامة.");}).catch(function(e){api.say(e.message,true);});
}
function renderChangesQueue(){
 var s=data(),changedItems=[];
 if(s)s.assignments.forEach(function(a){
  var hasEmployeeChanges=(a.employeeReviews||[]).some(function(r){return r.status==="changes_requested";});
  var hasDayChanges=assignmentRecords(a,true).some(function(r){return r.status==="rejected_hours"&&r.assignmentDayChangeRequested===true&&!r.voidedAt;});
  if(hasEmployeeChanges||hasDayChanges)changedItems.push(a);
 });
 var activeGroups=new Set(changedItems.map(assignmentGroupKey));
 var items=s?s.assignments.filter(function(a){return activeGroups.has(assignmentGroupKey(a));}):[];
 var groups=groupAssignments(items);
 $("ot-assignment-changes-list").innerHTML=groups.map(function(group){
  var selected=changesTabSelection[group.key],changedDefault=changedItems.find(function(a){return assignmentGroupKey(a)===group.key;});
  if(!group.items.some(function(a){return a.id===selected;}))selected=changedDefault?changedDefault.id:group.items[0].id;
  changesTabSelection[group.key]=selected;
  var a=group.items.find(function(x){return x.id===selected;}),reviews=(a.employeeReviews||[]).filter(function(r){return r.status==="changes_requested";});
  var dayIds=new Set(assignmentRecords(a,true).filter(function(r){return r.status==="rejected_hours"&&r.assignmentDayChangeRequested===true&&!r.voidedAt;}).map(function(r){return r.employeeId;}));
  var employees=Object.create(null);
  reviews.forEach(function(r){employees[r.employeeId]={review:r,allDays:true};});
  dayIds.forEach(function(id){if(!employees[id])employees[id]={review:(a.employeeReviews||[]).find(function(r){return r.employeeId===id;})||{employeeId:id,status:"pending_review",history:[]},allDays:false};});
  var cards=Object.keys(employees).map(function(id){
   var info=employees[id],r=info.review,rows=assignmentRecords(a,true).filter(function(y){return y.employeeId===id&&!y.voidedAt&&(info.allDays||y.assignmentDayChangeRequested===true&&y.status==="rejected_hours");}).sort(function(x,y){return x.date.localeCompare(y.date)||x.start.localeCompare(y.start);});
   var first=rows[0]||{},details=rows.map(function(y){
    var state=y.status==="rejected_hours"?"مطلوب تعديل":y.status==="pending_hours"?"بانتظار المراجعة":y.status==="pending_payroll"||y.status==="approved"?"معتمد":"—";
    var actions="<button class='btn' data-correction-edit='"+api.esc(y.id)+"' type='button'>تعديل اليوم</button>";
    if(y.status==="rejected_hours"&&!info.allDays)actions+="<button class='btn primary' data-correction-resubmit-day='"+api.esc(y.id)+"' type='button'>إعادة إرسال اليوم</button>";
    return"<tr><td>"+api.esc(y.date)+(y.rejectionReason?"<small class='ot-review-reason'>"+api.esc(y.rejectionReason)+"</small>":"")+"</td><td>"+api.esc(y.start)+"–"+api.esc(y.end)+"</td><td>"+api.fmtHours(y.hours)+"</td><td>"+api.money(y.amount)+" "+api.esc(y.currency)+"</td><td>"+api.esc(state)+"</td><td>"+actions+"</td></tr>";
   }).join("");
   var legacyAction=info.allDays?"<button class='btn primary' data-correction-resubmit='"+api.esc(a.id)+"' data-review-employee='"+api.esc(id)+"' type='button'>إعادة إرسال جميع أيام الموظف</button>":"";
   return"<article class='ot-card ot-correction-card'><div class='ot-card-heading'><div><h3>"+api.esc(first.employeeName||"موظف")+"</h3><p>"+api.esc(first.employeeCode||"عامل يومي")+" · "+rows.length+" يوم مطلوب تصحيحه</p></div><span class='ot-status ot-status-rejected_hours'>مطلوب تعديل</span></div>"+reviewHistoryHtml(r)+
    "<div class='ot-table-wrap'><table class='ot-table'><thead><tr><th>اليوم</th><th>الفترة</th><th>الساعات</th><th>المستحق</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>"+details+"</tbody></table></div><div class='ot-form-actions'>"+legacyAction+"</div></article>";
  }).join("");
  var content=cards||"<div class='ot-empty show'>لا توجد تعديلات مطلوبة في هذه الإدارة. حالة التبويب: "+api.esc(workflowLabel(a))+"</div>";
  return"<section class='ot-review-assignment'><div class='ot-card-heading'><div><h3>"+api.esc(assignmentGroupLabel(a))+"</h3><p>اختر الإدارة لمتابعة الأيام المطلوب تعديلها.</p></div><span class='ot-status ot-status-rejected_hours'>تعديلات مطلوبة</span></div>"+renderAssignmentDeptTabs(group.items,selected,"data-changes-tab")+tabHistoryHtml(a)+content+"</section>";
 }).join("");
 $("ot-assignment-changes-empty").classList.toggle("show",!groups.length);
}
function resubmitDay(entryId){
 if(!window.confirm("بعد حفظ تعديل هذا اليوم، سيتم إرساله وحده مرة أخرى للمراجعة. هل تريد المتابعة؟"))return;
 api.workflow("entries/"+encodeURIComponent(entryId)+"/submit",{}).then(function(){api.say("تمت إعادة إرسال اليوم للمراجعة.");}).catch(function(e){api.say(e.message,true);});
}
function renderPrintQueue(){
 var s=data(),sel=$("ot-assignment-print-select"),list=s?s.assignmentGroups.filter(allGroupTabsApproved):[];
 sel.innerHTML='<option value="">اختر التكليف الرئيسي المعتمد بالكامل</option>'+list.map(function(g){return option(g.id,(g.number||"تكليف")+" · "+g.title+" · "+g.fromDate+" إلى "+g.toDate);}).join("");
 if(!list.some(function(g){return g.id===printGroupId;}))printGroupId=list.length?list[0].id:"";
 sel.value=printGroupId;renderFinalPrint();
}
function renderVoidedRecords(g){
 var body=$("ot-assignment-voided-body"),empty=$("ot-assignment-voided-empty");if(!body)return;body.innerHTML="";
 var rows=g?groupRecords(g,true):[];
 rows.forEach(function(r){
  var a=data().assignments.find(function(x){return x.id===r.assignmentId;}),status=r.voidedAt?"ملغى: "+(r.voidReason||""):(["pending_payroll","approved"].includes(r.status)?"معتمد":"غير قابل للإلغاء بهذه الصلاحية");
  var action=r.voidedAt?"—":(api.can("overtime_delete_approved")&&["pending_payroll","approved"].includes(r.status)?"<button class='btn' data-void-approved='"+api.esc(r.id)+"' type='button'>إلغاء السجل</button>":"—");
  var tr=document.createElement("tr");tr.innerHTML="<td>"+api.esc(a?a.department:"—")+"</td><td>"+api.esc(r.date)+"</td><td>"+api.esc(r.employeeName)+" · "+api.esc(r.employeeCode||"عامل يومي")+"</td><td>"+api.esc(r.start)+"–"+api.esc(r.end)+"</td><td>"+api.money(r.amount)+" "+api.esc(r.currency)+"</td><td>"+api.esc(status)+"</td><td>"+action+"</td>";body.appendChild(tr);
 });
 empty.classList.toggle("show",!rows.length);
}
function renderFinalPrint(){
 var g=selectedPrintGroup(),body=$("ot-assignment-final-body"),foot=$("ot-assignment-final-foot");body.innerHTML="";foot.innerHTML="";
 $("ot-assignment-print-meta").textContent=g?(g.number||"تكليف")+" · "+g.title+" · "+g.fromDate+" إلى "+g.toDate:"اختر تكليفاً رئيسياً مكتملاً لعرض التقرير النهائي.";
 var people=g?summariesFromRecords(groupRecords(g)):[];
 people.forEach(function(p,i){var tr=document.createElement("tr");tr.innerHTML="<td>"+(i+1)+"</td><td>"+api.esc(p.code||"عامل يومي")+"</td><td><strong>"+api.esc(p.name)+"</strong></td><td>"+api.esc(p.department)+"</td><td>"+api.fmtHours(p.normalHours)+"</td><td>"+api.fmtHours(p.fridayHours)+"</td><td>"+api.fmtHours(p.exceptionalHours)+"</td><td>"+api.money(p.transport)+" "+api.esc(p.currency)+"</td><td><strong>"+api.money(p.total)+" "+api.esc(p.currency)+"</strong></td>";body.appendChild(tr);});
 var currencies=Array.from(new Set(people.map(function(p){return p.currency;})));
 foot.innerHTML=currencies.map(function(c){var group=people.filter(function(p){return p.currency===c;}),t=group.reduce(function(n,p){n.normal+=p.normalHours;n.friday+=p.fridayHours;n.exceptional+=p.exceptionalHours;n.transport+=p.transport;n.total+=p.total;return n;},{normal:0,friday:0,exceptional:0,transport:0,total:0});return"<tr><td colspan='4'>الإجمالي · "+api.esc(c)+"</td><td>"+api.fmtHours(t.normal)+"</td><td>"+api.fmtHours(t.friday)+"</td><td>"+api.fmtHours(t.exceptional)+"</td><td>"+api.money(t.transport)+"</td><td>"+api.money(t.total)+"</td></tr>";}).join("");
 $("ot-assignment-final-empty").classList.toggle("show",!people.length);
 ["ot-assignment-print-final","ot-assignment-print-export","ot-assignment-print-detailed"].forEach(function(id){$(id).disabled=!g||!api.can("overtime_export");});
 renderVoidedRecords(g);
}
function printFinal(){
 var g=selectedPrintGroup(),people=g?summariesFromRecords(groupRecords(g)):[];if(!g||!people.length)return;
 var rows=people.map(function(p,i){return[i+1,p.code||"عامل يومي",p.name,p.department,api.fmtHours(p.normalHours),api.fmtHours(p.fridayHours),api.fmtHours(p.exceptionalHours),api.money(p.transport)+" "+p.currency,api.money(p.total)+" "+p.currency];});
 var summary=Array.from(new Set(people.map(function(p){return p.currency;}))).map(function(c){return c+": "+api.money(people.filter(function(p){return p.currency===c;}).reduce(function(n,p){return n+p.total;},0));}).join(" · ");
 api.printDocument("التقرير النهائي لتكليف العمل الإضافي · "+g.title,g.fromDate+" إلى "+g.toDate,
  ["التسلسل","الرقم الوظيفي","اسم الموظف","القسم","إجمالي ساعات الأيام العادية","إجمالي ساعات الجمعة","إجمالي الساعات الاستثنائية","المواصلات","إجمالي المبلغ"],
  rows,"رقم التكليف: "+g.number+" · الإدارات: "+g.departments.join("، ")+" · "+summary,
  "يشمل التبويبات والملحقات المعتمدة فقط، والسجلات الملغاة مستبعدة من الإجمالي.","landscape");
}
function printDetailed(a){
 if(!a)a=currentAssignment();if(!a)return;
 var rows=assignmentRecords(a,true).slice().sort(function(x,y){return x.date.localeCompare(y.date)||x.employeeName.localeCompare(y.employeeName,"ar");});
 api.printDocument("تفاصيل تكليف العمل الإضافي · "+a.department,a.fromDate+" إلى "+a.toDate,
  ["التاريخ","الرقم الوظيفي","الموظف","القسم الأصلي","مركز التكلفة المستفيد","من","إلى","الاستراحة","التصنيف","المناسبة","الساعات","المعامل","المستحق","العملة","الحالة"],
  rows.map(function(r){return[r.date,r.employeeCode||"عامل يومي",r.employeeName,r.originalCostCenter,r.assignedCostCenter,r.start,r.end,r.breakMinutes,r.typeLabel||TYPE_LABELS[r.type],r.specialDay?r.specialLabel:"—",api.fmtHours(r.hours),r.factor+"×",api.money(r.amount),r.currency,r.voidedAt?"ملغى":"ساري"];}),
  "رقم التبويب: "+a.number+" · الإدارة: "+a.department,"كشف تفصيلي حسب أيام العمل. مقاس الورقة A4 أفقي لتوفير مساحة كافية للأعمدة.","landscape");
}
function printDetailedGroup(){
 var g=selectedPrintGroup();if(!g)return;var rows=groupRecords(g,true).slice().sort(function(x,y){return x.date.localeCompare(y.date)||x.employeeName.localeCompare(y.employeeName,"ar");});
 api.printDocument("التفاصيل اليومية لجميع إدارات التكليف · "+g.title,g.fromDate+" إلى "+g.toDate,
  ["الإدارة","التاريخ","الرقم","الموظف","القسم الأصلي","المركز المستفيد","من","إلى","الاستراحة","التصنيف","المناسبة","الساعات","المعامل","المبلغ","الحالة"],
  rows.map(function(r){var a=data().assignments.find(function(x){return x.id===r.assignmentId;});return[a?a.department:"—",r.date,r.employeeCode||"عامل يومي",r.employeeName,r.originalCostCenter,r.assignedCostCenter,r.start,r.end,r.breakMinutes,r.typeLabel||TYPE_LABELS[r.type],r.specialDay?r.specialLabel:"—",api.fmtHours(r.hours),r.factor+"×",api.money(r.amount)+" "+r.currency,r.voidedAt?"ملغى":"ساري"];}),
  "رقم التكليف: "+g.number,"يشمل جميع الإدارات والملحقات. السجلات الملغاة موضحة ولا تدخل في الإجماليات.","landscape");
}
function exportFinal(){
 var g=selectedPrintGroup(),people=g?summariesFromRecords(groupRecords(g)):[];if(!g||!people.length)return;
 api.exportXlsx("التقرير النهائي","التقرير-النهائي-"+g.number+".xlsx",["التسلسل","الرقم الوظيفي","اسم الموظف","القسم","ساعات الأيام العادية","ساعات الجمعة","ساعات الأيام الاستثنائية","المواصلات","إجمالي المبلغ","العملة"],people,function(p,i){return[i+1,p.code,p.name,p.department,p.normalHours,p.fridayHours,p.exceptionalHours,p.transport,p.total,p.currency];});
}
function voidApprovedEntry(id){
 if(!api.can("overtime_delete_approved")){api.say("لا تملك صلاحية إلغاء السجلات المعتمدة.",true);return;}
 var reason=window.prompt("اكتب سبب إلغاء هذا السجل المعتمد. سيبقى محفوظاً في سجل التدقيق:","");
 if(reason===null)return;reason=reason.trim();if(!reason){api.say("سبب الإلغاء إلزامي.",true);return;}
 if(!window.confirm("سيُستبعد السجل من التقرير الفعّال مع الاحتفاظ ببياناته وأثره. هل تريد المتابعة؟"))return;
 api.workflow("entries/"+encodeURIComponent(id)+"/void-approved",{reason:reason}).then(function(){api.say("تم إلغاء السجل مع الاحتفاظ بسجل التدقيق.");}).catch(function(e){api.say(e.message,true);});
}
function renderMissedOptions(){
 var s=data(),master=$("ot-missed-master-select"),dept=$("ot-missed-department-select"),employeeDept=$("ot-missed-employee-department");
 if(!s||!master||!dept||!employeeDept)return;
 var groups=s.assignmentGroups.filter(originalTabsApproved);
 master.innerHTML='<option value="">اختر التكليف الرئيسي المعتمد</option>'+groups.map(function(g){return option(g.id,g.number+" · "+g.title);}).join("");
 if(!groups.some(function(g){return g.id===master.value;}))master.value=groups.length?groups[0].id:"";
 var g=groupById(master.value),tabs=groupTabs(g),used=tabs.map(function(a){return a.department;});
 var missing=CENTERS.filter(function(name){return !used.some(function(value){return same(value,name);});});
 dept.innerHTML='<option value="">اختر الإدارة المنسية</option>'+missing.map(function(d){return option(d,d);}).join("");
 var departments=Array.from(new Set(tabs.map(function(a){return a.department;})));
 employeeDept.innerHTML='<option value="">اختر إدارة الموظف</option>'+departments.map(function(d){return option(d,d);}).join("");
 if(departments.length&&!departments.includes(employeeDept.value))employeeDept.value=departments[0];
 $("ot-missed-create-department").disabled=!g||!allGroupTabsApproved(g)||!api.can("overtime_record")||!dept.value;
 $("ot-missed-create-supplement").disabled=!g||!allGroupTabsApproved(g)||!api.can("overtime_record")||!missedEmployeeId||!employeeDept.value;
}
function renderMissedSearch(){
 var s=data(),box=$("ot-missed-employee-results"),q=norm($("ot-missed-employee-search").value);if(!box)return;box.textContent="";
 if(!q){box.hidden=true;return;}
 var matches=s.employees.filter(function(e){return e.isActive!==false&&(norm(e.code).includes(q)||norm(e.name).includes(q));}).slice(0,20);
 matches.forEach(function(e){var b=document.createElement("button");b.type="button";b.className="ot-assignment-result";b.dataset.missedEmployee=e.id;b.innerHTML="<span><strong>"+api.esc(e.name)+"</strong><small>"+api.esc(e.code||"عامل يومي دون رقم")+" · "+api.esc(employeeCenter(e))+"</small></span><span>اختيار</span>";box.appendChild(b);});
 if(!matches.length){var empty=document.createElement("div");empty.className="ot-muted";empty.textContent="لا توجد نتائج مطابقة.";box.appendChild(empty);}
 box.hidden=false;
}
function renderMissedSupplementList(){
 var g=groupById($("ot-missed-master-select").value),host=$("ot-missed-supplements-list");if(!host)return;
 var list=groupTabs(g).filter(function(a){return a.isSupplement;});
 host.innerHTML=list.map(function(a){var label=a.supplementType==="department"?"ملحق إدارة منسية":"ملحق موظف منسي";return"<article class='ot-card'><div class='ot-card-heading'><div><h3>"+api.esc(a.number)+" · "+api.esc(a.department)+"</h3><p>"+api.esc(label)+" · "+api.esc(a.title)+"</p></div><span class='ot-status'>"+api.esc(workflowLabel(a))+"</span></div></article>";}).join("");
}
function createMissedDepartmentSupplement(){
 var s=data(),g=groupById($("ot-missed-master-select").value),department=$("ot-missed-department-select").value;
 if(!api.can("overtime_record")){api.say("لا تملك صلاحية إضافة إدارة منسية.",true);return;}
 if(!g||!allGroupTabsApproved(g)){api.say("يجب اعتماد جميع تبويبات التكليف قبل إضافة الإدارة المنسية.",true);return;}
 if(!department||groupTabs(g).some(function(a){return same(a.department,department);})){api.say("الإدارة محددة مسبقاً في هذا التكليف أو لم يتم اختيارها.",true);return;}
 var sequence=groupTabs(g).filter(function(a){return a.isSupplement;}).length+1,number=g.number+"-إ"+String(sequence).padStart(2,"0");
 var child={id:api.uid("asg_"),number:number,department:department,fromDate:g.fromDate,toDate:g.toDate,title:g.title+" · إدارة منسية",description:"ملحق لإضافة الإدارة "+department+" إلى التكليف الرئيسي "+g.number+" دون إنشاء تكليف رئيسي جديد.",status:"open",workflowStatus:"draft",createdAt:new Date().toISOString(),createdBy:api.getState().ownerName||"مستخدم",masterAssignmentId:g.id,masterNumber:g.number,isSupplement:true,supplementType:"department",supplementSequence:sequence};
 if(!api.beginOperation("إضافة الإدارة المنسية","يجري إنشاء تبويب الإدارة الملحق وربطه بالتكليف المعتمد.",$("ot-missed-create-department")))return;
 s.assignments.push(child);g.tabIds.push(child.id);activeGroupId=g.id;activeAssignmentId=child.id;
 api.save().then(function(){$("ot-assignment-date").value=g.fromDate;lastDate=g.fromDate;batch=[];api.completeOperation("أضيف تبويب الإدارة "+department+" تحت التكليف الرئيسي "+g.number+".",assignmentOperationContext());})
 .catch(function(error){s.assignments=s.assignments.filter(function(a){return a.id!==child.id;});g.tabIds=g.tabIds.filter(function(id){return id!==child.id;});api.failOperation(error,"تعذرت إضافة الإدارة المنسية.");});
}
function createMissedSupplement(){
 var s=data(),g=groupById($("ot-missed-master-select").value),department=$("ot-missed-employee-department").value,emp=api.employee(missedEmployeeId);
 if(!api.can("overtime_record")){api.say("لا تملك صلاحية إضافة موظف منسي.",true);return;}
 if(!g||!allGroupTabsApproved(g)){api.say("يجب اعتماد جميع تبويبات التكليف الحالي قبل إضافة ملحق موظف منسي.",true);return;}
 if(!department||!groupTabs(g).some(function(a){return a.department===department;})||!emp){api.say("اختر الإدارة والموظف بصورة صحيحة.",true);return;}
 if(groupRecords(g,true).some(function(r){return r.employeeId===emp.id&&!r.voidedAt;})){api.say("الموظف لديه سجلات بالفعل في هذا التكليف. لا يمكن إنشاء ملحق مكرر له.",true);return;}
 var sequence=groupTabs(g).filter(function(a){return a.isSupplement;}).length+1,number=g.number+"-م"+String(sequence).padStart(2,"0");
 var child={id:api.uid("asg_"),number:number,department:department,fromDate:g.fromDate,toDate:g.toDate,title:g.title+" · ملحق موظف منسي",description:"ملحق مستقل لإضافة الموظف "+emp.name+" بعد اكتمال مراجعة التبويبات الأصلية.",status:"open",workflowStatus:"draft",createdAt:new Date().toISOString(),createdBy:api.getState().ownerName||"مستخدم",masterAssignmentId:g.id,masterNumber:g.number,isSupplement:true,supplementType:"employee",supplementSequence:sequence};
 if(!api.beginOperation("إضافة الموظف المنسي","يجري إنشاء ملحق الموظف وربطه بالإدارة والتكليف المعتمد.",$("ot-missed-create-supplement")))return;
 s.assignments.push(child);g.tabIds.push(child.id);activeGroupId=g.id;activeAssignmentId=child.id;
 api.save().then(function(){$("ot-assignment-date").value=g.fromDate;lastDate=g.fromDate;batch=[];api.completeOperation("تم إنشاء "+number+" للموظف "+emp.name+" تحت التكليف الرئيسي نفسه.",assignmentOperationContext());})
 .catch(function(e){s.assignments=s.assignments.filter(function(a){return a.id!==child.id;});g.tabIds=g.tabIds.filter(function(id){return id!==child.id;});api.failOperation(e,"تعذر إنشاء ملحق الموظف المنسي.");});
}
function activeAssignmentPanel(){var panel=document.querySelector(".ot-panel.is-active");return panel&&panel.dataset.panel||"";}
function render(){
 var s=data();if(!s)return;
 restoreAssignmentReloadContext(s);
 assignmentRecordIndex=null;
 var panel=activeAssignmentPanel();
 if(panel==="assignments"){
  renderAssignmentSelect();renderDepartmentChecks();renderAssignmentPanel();renderAssignmentSteps();renderCreateAvailability();
  var selected=currentAssignment(),canRecord=api.can("overtime_record"),editableTab=!!selected&&editable(selected);
  setDisabled("ot-assignment-create",!api.can(editingGroupId?"overtime_edit":"overtime_record"));
  setDisabled("ot-assignment-search",!editableTab);
  setDisabled("ot-assignment-search-all-centers",!editableTab);
  setDisabled("ot-assignment-apply-common",!editableTab||!batch.length);
  setDisabled("ot-assignment-clear-batch",!batch.length);
  setDisabled("ot-assignment-save-day",!editableTab||!canRecord);
  setDisabled("ot-assignment-print-current-tab",!selected||!api.can("overtime_export"));
  var submitButton=$("ot-assignment-submit");if(submitButton)submitButton.hidden=!canRecord;
  setDisabled("ot-assignment-submit",!selected||!assignmentRecords(selected).length||!editableTab);
  return;
 }
 if(panel==="assignment-review"){renderAssignmentSteps();renderReviewQueue();return;}
 if(panel==="assignment-changes"){renderAssignmentSteps();renderChangesQueue();return;}
 if(panel==="assignment-print"){renderAssignmentSteps();renderPrintQueue();return;}
 if(panel==="assignment-missed"){renderAssignmentSteps();renderMissedOptions();renderMissedSupplementList();return;}
}
function deleteMasterGroup(){
 var s=data(),g=currentGroup(),tabs=groupTabs(g);
 if(!api.can("overtime_delete")){api.say("حذف التكليفات الرئيسية متاح لمدير النظام فقط.",true);return;}
 if(!g){api.say("اختر تكليفاً رئيسياً أولاً.",true);return;}
 if(tabs.some(function(a){return (a.workflowStatus||"draft")!=="draft";})){
  api.say("لا يمكن حذف تكليف بدأ مسار مراجعته أو اعتماده؛ احتفظ بسجلاته لأغراض التدقيق.",true);return;
 }
 if(!window.confirm("حذف التكليف الرئيسي "+(g.number||"")+"؟ سيحذف تبويبات الإدارات ومسودات أيام العمل التابعة له. وستظل السجلات المحذوفة ظاهرة في سجل التدقيق."))return;

 var snapshot=JSON.parse(JSON.stringify(s)),deletedGroupId=g.id;
 var removedTabIds=new Set(tabs.map(function(a){return a.id;}));
 if(!api.beginOperation("حذف التكليف الرئيسي","يجري حذف التكليف وتبويبات الإدارات ومسودات سجلاتها من قاعدة البيانات.",$("ot-assignment-delete-master")))return;
 var oldActiveGroupId=activeGroupId,oldActiveAssignmentId=activeAssignmentId;
 s.entries=s.entries.filter(function(record){return !removedTabIds.has(record.assignmentId);});
 s.assignments=s.assignments.filter(function(tab){return !removedTabIds.has(tab.id);});
 s.assignmentGroups=s.assignmentGroups.filter(function(group){return group.id!==deletedGroupId;});

 api.save().then(function(saved){
  var fresh=data(),groups=fresh&&Array.isArray(fresh.assignmentGroups)?fresh.assignmentGroups:[];
  var nextGroup=groups.find(function(group){return group.id===oldActiveGroupId;})||groups[0]||null;
  activeGroupId=nextGroup?nextGroup.id:"";
  var nextTabs=groupTabs(nextGroup);
  var nextTab=nextTabs.find(function(tab){return editable(tab);})||nextTabs[0]||null;
  activeAssignmentId=nextTab?nextTab.id:"";
  batch=[];lastDate="";
  var masterSelect=$("ot-assignment-master-select");
  if(masterSelect)masterSelect.value=activeGroupId;
  var departmentSelect=$("ot-assignment-select");
  if(departmentSelect)departmentSelect.value=activeAssignmentId;
  api.completeOperation("تم حذف التكليف الرئيسي "+(g.number||"")+" وتبويباته بنجاح. بقيت قاعدة الموظفين والإعدادات وبقية التكليفات كما هي.",assignmentOperationContext());
 }).catch(function(error){
  var current=data();
  if(current){
   Object.keys(current).forEach(function(key){delete current[key];});
   Object.assign(current,snapshot);
  }
  activeGroupId=oldActiveGroupId;
  activeAssignmentId=oldActiveAssignmentId;
  batch=[];
  try{render();}catch(renderError){if(window.console&&console.error)console.error("تعذّر تحديث الشاشة بعد التراجع عن حذف التكليف:",renderError);}
  api.failOperation(error,"تعذّر حذف التكليف الرئيسي. لم تُعتمد عملية الحذف.");
 });
}
function createAssignment(ev){
 ev.preventDefault();var s=data();
 var canEditMaster=!!editingGroupId;
 if(!(canEditMaster?api.can("overtime_edit"):api.can("overtime_record"))){api.say("لا تملك الصلاحية اللازمة.",true);return;}
 var from=$("ot-assignment-from").value,to=$("ot-assignment-to").value,title=$("ot-assignment-title").value.trim();
 if(!from||!to||!title||from>to){api.say("حدد موضوع التكليف والفترة بصورة صحيحة.",true);return;}
 var duplicate=s.assignmentGroups.find(function(g){return g.fromDate===from&&String(g.id)!==String(editingGroupId);});
 if(duplicate){
  activeGroupId=String(duplicate.id);
  var existingTabs=groupTabs(duplicate),existingPick=existingTabs.find(function(a){return editable(a);})||existingTabs[0];
  activeAssignmentId=existingPick?existingPick.id:"";
  $("ot-assignment-master-select").value=activeGroupId;
  $("ot-assignment-title").value=duplicate.title||"";
  $("ot-assignment-from").value=duplicate.fromDate||"";
  $("ot-assignment-to").value=duplicate.toDate||"";
  $("ot-assignment-description").value=duplicate.description||"";
  $("ot-assignment-date").value=duplicate.fromDate||"";
  lastDate=duplicate.fromDate||"";
  render();
  api.say("هذا التاريخ محجوز بالتكليف "+(duplicate.number||"المحفوظ")+". تم فتح التكليف تلقائياً؛ أضف الإدارات من القسم التالي بدلاً من إنشاء تكليف جديد.");
  return;
 }
 if(canEditMaster){
  var g=groupById(editingGroupId),tabs=groupTabs(g);
  if(!g||tabs.some(function(a){return (a.workflowStatus||"draft")!=="draft";})){api.say("لا يمكن تعديل بيانات التكليف بعد إرسال أحد تبويباته للمراجعة.",true);return;}
  if(!masterEditSnapshot)masterEditSnapshot=JSON.parse(JSON.stringify(g));
  if(!api.beginOperation("حفظ تعديل التكليف","يجري تحديث بيانات التكليف الرئيسي وتبويبات الإدارات التابعة له.",$("ot-assignment-create")))return;
  g.title=title;g.description=$("ot-assignment-description").value.trim();g.fromDate=from;g.toDate=to;
  tabs.forEach(function(a){a.title=title;a.description=g.description;a.fromDate=from;a.toDate=to;});
  api.save().then(function(){
   editingGroupId="";masterEditSnapshot=null;
   api.completeOperation("تم حفظ تعديل التكليف الرئيسي وتحديث تبويباته.",assignmentOperationContext());
  }).catch(function(error){
   var saved=groupById(editingGroupId);
   if(saved&&masterEditSnapshot){Object.assign(saved,masterEditSnapshot);groupTabs(saved).forEach(function(a){a.title=saved.title;a.description=saved.description;a.fromDate=saved.fromDate;a.toDate=saved.toDate;});}
   $("ot-assignment-cancel-edit").hidden=false;render();api.failOperation(error,"تعذّر حفظ تعديل التكليف الرئيسي.");
  });
  return;
 }
 var seq=s.assignmentGroups.filter(function(g){return g.fromDate===from;}).length+1;
 var number="OT-"+from.replace(/-/g,"")+"-"+String(seq).padStart(3,"0"),groupId=api.uid("master_");
 var group={
  id:groupId,number:number,title:title,description:$("ot-assignment-description").value.trim(),
  fromDate:from,toDate:to,departments:[],tabIds:[],createdAt:new Date().toISOString(),
  createdBy:api.getState().ownerName||"مستخدم",reviewHistory:[]
 };
 if(!api.beginOperation("إنشاء التكليف الرئيسي","يجري حجز تاريخ التكليف وحفظ بياناته في قاعدة البيانات المركزية.",$("ot-assignment-create")))return;
 s.assignmentGroups.push(group);
 activeGroupId=groupId;activeAssignmentId="";batch=[];lastDate=from;
 api.save().then(function(){
  $("ot-assignment-date").value=from;
  api.completeOperation("تم إنشاء التكليف الرئيسي "+number+" وحجز تاريخ "+from+". ستعود إلى التكليف بعد تحديث الصفحة لإضافة الإدارات.",assignmentOperationContext());
 }).catch(function(err){
  s.assignmentGroups=s.assignmentGroups.filter(function(x){return x.id!==groupId;});
  activeGroupId="";activeAssignmentId="";render();
  api.failOperation(err,"تعذّر إنشاء التكليف الرئيسي وحجز تاريخه.");
 });
}
function submitAssignment(){
 var a=currentAssignment();if(!a||!assignmentRecords(a).length){api.say("أضف الموظفين وأيام عملهم قبل الإرسال.",true);return;}
 if(!window.confirm("سيتم إرسال التكليف "+a.number+" إلى قائمة المراجعة، ولن يمكن تعديل سجلاته أثناء المراجعة. هل تريد المتابعة؟"))return;
 api.workflow("assignments/"+encodeURIComponent(a.id)+"/submit",{}).then(function(){api.say("تم إرسال التكليف للمراجعة.");}).catch(function(e){api.say(e.message,true);});
}
function reviewEmployee(assignmentId,employeeId,decision){
 var reason="";
 if(decision==="return"){reason=window.prompt("اكتب ملاحظة المراجع والتعديل المطلوب (إلزامي):","");if(reason===null)return;reason=reason.trim();if(!reason){api.say("ملاحظة المراجع إلزامية عند إعادة السجل للتعديل.",true);return;}}
 api.workflow("assignments/"+encodeURIComponent(assignmentId)+"/employees/"+encodeURIComponent(employeeId)+"/review",{decision:decision,reason:reason})
 .then(function(){api.say(decision==="approve"?"تم اعتماد الموظف.":"أعيد الموظف إلى قائمة التعديلات مع حفظ الملاحظة.");}).catch(function(e){api.say(e.message,true);});
}
function resubmitEmployee(assignmentId,employeeId){
 if(!window.confirm("سيعاد إرسال سجلات هذا الموظف للمراجع مع الاحتفاظ بالملاحظات السابقة. هل تريد المتابعة؟"))return;
 api.workflow("assignments/"+encodeURIComponent(assignmentId)+"/employees/"+encodeURIComponent(employeeId)+"/resubmit",{})
 .then(function(){api.say("أعيد إرسال الموظف إلى قائمة المراجعة.");}).catch(function(e){api.say(e.message,true);});
}
function printFinal(){
 var a=selectedPrintAssignment(),people=a?summaries(a):[];if(!a||!people.length)return;
 var rows=people.map(function(p,i){return[i+1,p.code||"عامل يومي",p.name,p.department,api.fmtHours(p.normalHours),api.fmtHours(p.fridayHours),api.fmtHours(p.exceptionalHours),api.money(p.transport)+" "+p.currency,api.money(p.total)+" "+p.currency];});
 var summary=Array.from(new Set(people.map(function(p){return p.currency;}))).map(function(c){return c+": "+api.money(people.filter(function(p){return p.currency===c;}).reduce(function(n,p){return n+p.total;},0));}).join(" · ");
 api.printDocument("كشف مستحقات العمل الإضافي · "+a.department,a.fromDate+" إلى "+a.toDate,
  ["التسلسل","الرقم الوظيفي","اسم الموظف","القسم","ساعات الأيام العادية","ساعات الجمعة","ساعات الأيام الاستثنائية","المواصلات","إجمالي المبلغ"],
  rows,"رقم التكليف: "+a.number+" · عدد الموظفين: "+people.length+" · "+summary,
  "لا يتضمن هذا الكشف إلا الموظفين الذين اعتمد المراجع سجلاتهم. ساعات الليل في الأيام العادية ضمن عمود الأيام العادية، والجمعة والاستثنائي في عمودين مستقلين.");
}
function printDetailed(){
 var a=selectedPrintAssignment();if(!a)return;
 var rows=assignmentRecords(a).slice().sort(function(x,y){return x.date.localeCompare(y.date)||x.employeeName.localeCompare(y.employeeName,"ar");});
 api.printDocument("تفاصيل تكليف العمل الإضافي · "+a.department,a.fromDate+" إلى "+a.toDate,
  ["التاريخ","الرقم","الموظف","القسم الأصلي","المركز المستفيد","من","إلى","التصنيف","المناسبة","الساعات","المعامل","المستحق","العملة"],
  rows.map(function(r){return[r.date,r.employeeCode||"عامل يومي",r.employeeName,r.originalCostCenter,r.assignedCostCenter,r.start,r.end,r.typeLabel||TYPE_LABELS[r.type],r.specialDay?r.specialLabel:"—",api.fmtHours(r.hours),r.factor+"×",api.money(r.amount),r.currency];}),
  "رقم التكليف: "+a.number,"كشف تفصيلي للسجلات المعتمدة.");
}
function exportFinal(){
 var a=selectedPrintAssignment(),people=a?summaries(a):[];if(!a||!people.length)return;
 api.exportXlsx("كشف المستحقات","كشف-مستحقات-"+a.number+".xlsx",
  ["التسلسل","الرقم الوظيفي","اسم الموظف","القسم","ساعات الأيام العادية","ساعات الجمعة","ساعات الأيام الاستثنائية","المواصلات","إجمالي المبلغ","العملة"],
  people,function(p,i){return[i+1,p.code,p.name,p.department,p.normalHours,p.fridayHours,p.exceptionalHours,p.transport,p.total,p.currency];});
}
function bind(){
 $("ot-assignment-form").addEventListener("submit",createAssignment);
 $("ot-assignment-add-departments").addEventListener("click",addSelectedDepartments);
 $("ot-assignment-department-choice").addEventListener("change",renderDepartmentChecks);
 $("ot-assignment-master-select").addEventListener("change",function(){
  var previous=activeGroupId;
  if(!confirmDiscardPendingBatch("تغيير التكليف الرئيسي")){this.value=previous;return;}
  if(editingGroupId)cancelEditMaster();
  activeGroupId=this.value;
  var tabs=groupTabs(currentGroup()),pick=tabs.find(function(a){return editable(a);})||tabs[0];
  activeAssignmentId=pick?pick.id:"";
  var selected=currentGroup();
  if(selected){
   $("ot-assignment-status").textContent="تم فتح التكليف "+selected.number+". اختر تبويب الإدارة للمتابعة.";
   $("ot-assignment-date").value=selected.fromDate;lastDate=selected.fromDate;
  }else{lastDate="";activeAssignmentId="";}
  render();
 });
 $("ot-assignment-refresh-groups").addEventListener("click",function(){
  var button=this,original=button.textContent;
  button.disabled=true;button.textContent="جارٍ تحديث القائمة…";
  api.refreshWorkspace().then(function(saved){
   var groups=saved&&Array.isArray(saved.assignmentGroups)?saved.assignmentGroups:[];
   render();
   api.say(groups.length?"تم تحديث القائمة والعثور على "+groups.length+" تكليف محفوظ.":"تم الاتصال بالخادم؛ لا توجد تكليفات محفوظة في مساحة الشركة الحالية.");
  }).catch(function(error){api.say(error.message||"تعذر تحديث قائمة التكليفات.",true);})
   .finally(function(){button.disabled=false;button.textContent=original;});
 });
 $("ot-assignment-delete-master").addEventListener("click",deleteMasterGroup);
 $("ot-assignment-edit-master").addEventListener("click",beginEditMaster);
 $("ot-assignment-cancel-edit").addEventListener("click",cancelEditMaster);
 $("ot-assignment-merge-duplicates").addEventListener("click",mergeHistoricalDuplicateGroups);
 $("ot-assignment-from").addEventListener("input",renderCreateAvailability);
 $("ot-assignment-department-tabs").addEventListener("click",function(e){
  var remove=e.target.closest("[data-remove-assignment]");
  if(remove){if(!remove.disabled)removeDepartmentTab(remove.dataset.removeAssignment);return;}
  var b=e.target.closest("[data-assignment-tab]");
  if(b&&b.dataset.assignmentTab!==activeAssignmentId){
   if(!confirmDiscardPendingBatch("تغيير الإدارة المحددة"))return;
   activeAssignmentId=b.dataset.assignmentTab;render();
  }
 });
 $("ot-assignment-select").addEventListener("change",function(){activeAssignmentId=this.value;batch=[];render();});
 $("ot-assignment-search").addEventListener("input",function(){
  window.clearTimeout(assignmentSearchTimer);
  assignmentSearchTimer=window.setTimeout(renderSearch,120);
 });
 $("ot-assignment-search-all-centers").addEventListener("change",function(){window.clearTimeout(assignmentSearchTimer);renderSearch();});
 $("ot-assignment-search-results").addEventListener("click",function(e){var b=e.target.closest("[data-add-employee]");if(b&&!b.disabled)addEmployee(b.dataset.addEmployee);});
 $("ot-assignment-batch-body").addEventListener("change",handleBatchChange);
 $("ot-assignment-batch-body").addEventListener("click",function(e){var b=e.target.closest("[data-remove-batch]");if(b){batch=batch.filter(function(x){return x.employeeId!==b.dataset.removeBatch;});renderBatch();renderSearch();}});
 $("ot-assignment-apply-common").addEventListener("click",applyCommon);
 $("ot-assignment-clear-batch").addEventListener("click",function(){if(!batch.length)return;batch=[];renderBatch();renderSearch();renderDepartmentChecks();});
 $("ot-assignment-save-day").addEventListener("click",saveDay);
 $("ot-assignment-submit").addEventListener("click",submitAssignment);
 $("ot-assignment-print-current-tab").addEventListener("click",function(){printDetailed(currentAssignment());});
 $("ot-assignment-matrix-search").addEventListener("input",function(){
  window.clearTimeout(matrixSearchTimer);
  matrixSearchTimer=window.setTimeout(function(){renderMatrix(currentAssignment());},160);
 });
 $("ot-assignment-date").addEventListener("change",function(){
  if(this.value!==lastDate&&!confirmDiscardPendingBatch("تغيير يوم العمل")){this.value=lastDate;return;}
  lastDate=this.value;updateClassification();renderBatch();renderSearch();renderDepartmentChecks();
 });
 ["ot-assignment-start","ot-assignment-end","ot-assignment-break","ot-assignment-regular","ot-assignment-special-day","ot-assignment-special-label"].forEach(function(id){$(id).addEventListener("input",function(){updateClassification();renderBatch();renderSearch();});$(id).addEventListener("change",function(){updateClassification();renderSearch();});});
 $("ot-assignment-review-list").addEventListener("click",function(e){
  var yes=e.target.closest("[data-review-approve]"),no=e.target.closest("[data-review-return]"),all=e.target.closest("[data-review-all]"),note=e.target.closest("[data-tab-note]"),ret=e.target.closest("[data-tab-return]");
  var dayYes=e.target.closest("[data-review-day-approve]"),dayNo=e.target.closest("[data-review-day-return]"),tab=e.target.closest("[data-review-tab]");
  if(tab){var selected=data().assignments.find(function(a){return a.id===tab.dataset.reviewTab;});if(selected){reviewTabSelection[assignmentGroupKey(selected)]=selected.id;renderReviewQueue();}return;}
  if(dayYes)reviewDay(dayYes.dataset.reviewDayAssignment,dayYes.dataset.reviewDayApprove,"approve");
  if(dayNo)reviewDay(dayNo.dataset.reviewDayAssignment,dayNo.dataset.reviewDayReturn,"return");
  if(yes)reviewEmployee(yes.dataset.reviewApprove,yes.dataset.reviewEmployee,"approve");
  if(no)reviewEmployee(no.dataset.reviewReturn,no.dataset.reviewEmployee,"return");
  if(all)approveAllInTab(all.dataset.reviewAll);
  if(note)tabReviewAction(note.dataset.tabNote,"note");
  if(ret)tabReviewAction(ret.dataset.tabReturn,"return");
 });
 $("ot-assignment-changes-list").addEventListener("click",function(e){
  var edit=e.target.closest("[data-correction-edit]"),send=e.target.closest("[data-correction-resubmit]"),sendDay=e.target.closest("[data-correction-resubmit-day]"),tab=e.target.closest("[data-changes-tab]");
  if(tab){var selected=data().assignments.find(function(a){return a.id===tab.dataset.changesTab;});if(selected){changesTabSelection[assignmentGroupKey(selected)]=selected.id;renderChangesQueue();}return;}
  if(edit)api.editEntry(edit.dataset.correctionEdit);
  if(send)resubmitEmployee(send.dataset.correctionResubmit,send.dataset.reviewEmployee);
  if(sendDay)resubmitDay(sendDay.dataset.correctionResubmitDay);
 });
 $("ot-assignment-print-select").addEventListener("change",function(){printGroupId=this.value;renderFinalPrint();});
 $("ot-assignment-print-final").addEventListener("click",printFinal);
 $("ot-assignment-print-detailed").addEventListener("click",printDetailedGroup);
 $("ot-assignment-print-export").addEventListener("click",exportFinal);
 $("ot-assignment-voided-body").addEventListener("click",function(e){var b=e.target.closest("[data-void-approved]");if(b)voidApprovedEntry(b.dataset.voidApproved);});
 $("ot-assignment-matrix-body").addEventListener("click",function(e){
  var edit=e.target.closest("[data-edit-matrix-entry]"),remove=e.target.closest("[data-delete-matrix-entry]"),day=e.target.closest("[data-select-day]");
  if(edit){api.editEntry(edit.dataset.editMatrixEntry);return;}
  if(remove){api.deleteEntry(remove.dataset.deleteMatrixEntry);return;}
  if(day){
   if(!confirmDiscardPendingBatch("الانتقال إلى يوم آخر من السجل التراكمي"))return;
   $("ot-assignment-date").value=day.dataset.selectDay;lastDate=day.dataset.selectDay;
   updateClassification();renderBatch();renderSearch();renderDepartmentChecks();
  }
 });
 $("ot-missed-master-select").addEventListener("change",function(){missedEmployeeId="";$("ot-missed-selected-employee").textContent="لم يتم اختيار موظف.";renderMissedOptions();renderMissedSupplementList();});
 $("ot-missed-department-select").addEventListener("change",renderMissedOptions);
 $("ot-missed-employee-department").addEventListener("change",renderMissedOptions);
 $("ot-missed-create-department").addEventListener("click",createMissedDepartmentSupplement);
 $("ot-missed-employee-search").addEventListener("input",renderMissedSearch);
 $("ot-missed-employee-results").addEventListener("click",function(e){var b=e.target.closest("[data-missed-employee]");if(!b)return;var emp=api.employee(b.dataset.missedEmployee);missedEmployeeId=b.dataset.missedEmployee;$("ot-missed-selected-employee").textContent=emp.name+" · "+(emp.code||"عامل يومي")+" · "+employeeCenter(emp);$("ot-missed-create-supplement").disabled=!api.can("overtime_record");$("ot-missed-employee-results").hidden=true;});
 $("ot-missed-create-supplement").addEventListener("click",createMissedSupplement);
 $("ot-assignment-steps").addEventListener("click",function(e){var b=e.target.closest("[data-assignment-step]");if(b)api.selectTab(b.dataset.assignmentStep);});
 $("ot-assignment-guidance").addEventListener("click",function(e){
  var step=e.target.closest("[data-guidance-step]"),department=e.target.closest("[data-guidance-assignment]");
  if(step){api.selectTab(step.dataset.guidanceStep);return;}
  if(department){
   if(!confirmDiscardPendingBatch("فتح تبويب الإدارة التالية"))return;
   activeAssignmentId=department.dataset.guidanceAssignment;
   render();
  }
 });
 document.addEventListener("ot-workspace-ready",render);
}
bind();render();
})();