(function(){
"use strict";
var $=function(id){return document.getElementById(id);},api=window.TGOT;if(!api)return;
var CENTERS=["ادارة العامة","ادارة الحسابات","ادارة الموارد البشرية","ادارة المبيعات","ادارة المخازن","ادارة المشتريات","ادارة انتاج","ادارة المشاريع","ادارة الصيانة","مخازن الحوش","إدارة الأمن والسلامة","إدارة الحركة","إدارة الحراسة","IT إدارة الاي تي"];
var TYPE_LABELS={ordinary:"يوم عادي",night:"عمل ليلي",rest:"راحة أسبوعية",holiday:"عطلة / استثنائي"};
var selectedEmployeeId="",activeAssignmentId="",draftImport=null;
function data(){var s=api.getWorkspace();if(!s)return null;s.assignments=Array.isArray(s.assignments)?s.assignments:[];s.entries=Array.isArray(s.entries)?s.entries:[];s.employees=Array.isArray(s.employees)?s.employees:[];return s;}
function norm(x){return String(x||"").normalize("NFKC").replace(/[\u064B-\u065F\u0670]/g,"").replace(/\u0640/g,"").replace(/[إأآٱ]/g,"ا").replace(/ى/g,"ي").replace(/\s+/g,"").toLowerCase();}
function same(a,b){return norm(a)===norm(b);}
function employeeCenter(e){return String(e&&(e.costCenter||e.department)||"غير محدد").trim();}
function option(v,label){return '<option value="'+api.esc(v)+'">'+api.esc(label||v)+'</option>';}
function fillCenters(id,selected,empty){var node=$(id);if(!node)return;node.innerHTML=(empty?'<option value="">اختر مركز التكلفة</option>':"")+CENTERS.map(function(c){return option(c);}).join("");if(selected&&Array.prototype.some.call(node.options,function(o){return o.value===selected;}))node.value=selected;}
function currentAssignment(){var s=data();return s&&s.assignments.find(function(a){return a.id===activeAssignmentId;})||null;}
function assignmentRecords(a){var s=data();return s&&a?s.entries.filter(function(r){return r.assignmentId===a.id;}):[];}
function renderAssignmentSelect(){
 var s=data(),sel=$("ot-assignment-select");if(!s||!sel)return;
 sel.innerHTML='<option value="">اختر بيان التكليف</option>'+s.assignments.slice().sort(function(a,b){return String(b.createdAt||"").localeCompare(String(a.createdAt||""));}).map(function(a){return option(a.id,(a.number||"تكليف")+" · "+a.department+" · "+a.fromDate);}).join("");
 if(!s.assignments.some(function(a){return a.id===activeAssignmentId;}))activeAssignmentId=s.assignments.length?s.assignments[s.assignments.length-1].id:"";
 sel.value=activeAssignmentId;var a=currentAssignment();
 $("ot-assignment-active-label").textContent=a?a.number+" · "+a.department+" · من "+a.fromDate+" إلى "+a.toDate:"لا يوجد بيان تكليف نشط";
 $("ot-assignment-status").textContent=a?"تسجيل الموظفين ضمن البيان المحدد.":"أنشئ بيان تكليف أولاً.";
 if(a&&Array.prototype.some.call($("ot-assignment-search-center").options,function(o){return norm(o.value)===norm(a.department);}))$("ot-assignment-search-center").value=a.department;
}
function searchEmployees(){
 var s=data(),a=currentAssignment(),box=$("ot-assignment-search-results"),q=norm($("ot-assignment-search").value);if(!box)return;box.textContent="";
 if(!a||!q){box.hidden=true;return;}
 var center=$("ot-assignment-search-center").value,all=$("ot-assignment-search-all-centers").checked;
 var results=s.employees.filter(function(e){if(e.isActive===false)return false;if(!all&&!same(employeeCenter(e),center))return false;return norm(e.code).includes(q)||norm(e.name).includes(q);}).slice(0,15);
 if(!results.length){var empty=document.createElement("div");empty.className="ot-muted";empty.textContent=all?"لا توجد نتائج مطابقة.":"لا توجد نتائج في مركز التكلفة المحدد. اختر مركزاً آخر أو فعّل البحث في جميع المراكز.";box.appendChild(empty);}
 results.forEach(function(e){var b=document.createElement("button");b.type="button";b.className="ot-assignment-result";b.dataset.assignmentEmployee=e.id;var main=document.createElement("span"),strong=document.createElement("strong"),small=document.createElement("small"),action=document.createElement("span");strong.textContent=e.name;small.textContent=(e.kind==="daily"?"عامل يومي":"الرقم "+(e.code||"—"))+" · "+(e.job||"دون مسمى")+" · "+employeeCenter(e);main.appendChild(strong);main.appendChild(small);action.textContent="اختيار";action.className="ot-muted";b.appendChild(main);b.appendChild(action);box.appendChild(b);});box.hidden=false;
}
function selectEmployee(id){
 var e=api.employee(id),a=currentAssignment();if(!e||!a)return;selectedEmployeeId=e.id;$("ot-assignment-search").value="";$("ot-assignment-search-results").hidden=true;
 var pay=e.kind==="daily"?"الأجر اليومي: "+api.money(e.dailyWage||0):"الراتب الشهري: "+api.money(e.salary||0),details=$("ot-assignment-employee-details");details.textContent="";
 [["الرقم الوظيفي",e.code||"عامل يومي — دون رقم"],["اسم الموظف",e.name],["الوظيفة",e.job||"—"],["القسم",e.department||"—"],["مركز التكلفة الأصلي",employeeCenter(e)],["الأجر",pay+" "+(e.currency||"YER")]].forEach(function(pair){var d=document.createElement("div"),k=document.createElement("span"),v=document.createElement("strong");k.textContent=pair[0];v.textContent=pair[1];d.appendChild(k);d.appendChild(v);details.appendChild(d);});
 $("ot-assignment-special-day").checked=false;$("ot-assignment-special-label").value="";$("ot-assignment-special-label-wrap").hidden=true;
 var beneficiary=$("ot-assignment-search-center").value||a.department,called=!same(employeeCenter(e),beneficiary);$("ot-assignment-summoned").checked=called;$("ot-assignment-summon-source").textContent="مركز الموظف الأصلي: "+employeeCenter(e)+(called?" · مستدعى إلى "+beneficiary:"");
 fillCenters("ot-assignment-beneficiary-center",beneficiary,false);$("ot-assignment-regular").value=e.dailyHours||api.getWorkspace().policy.dailyHours||8;$("ot-assignment-date").min=a.fromDate;$("ot-assignment-date").max=a.toDate;$("ot-assignment-date").value=a.fromDate;
 var previous=assignmentRecords(a).filter(function(r){return r.employeeId===e.id;});$("ot-assignment-transport").value=previous.reduce(function(n,r){return n+(Number(r.transportAmount)||0);},0);$("ot-assignment-transport").disabled=previous.length>0;
 $("ot-assignment-transport-note").textContent=previous.length?"تم تسجيل المواصلات لهذا الموظف مسبقاً ولا تتكرر مع بقية الأيام.":"تُسجل المواصلات مرة واحدة عند إضافة أول يوم لهذا الموظف.";
 $("ot-assignment-employee-card").hidden=false;$("ot-assignment-start").value="";$("ot-assignment-end").value="";$("ot-assignment-note").value="";livePreview();
}
function clearEmployee(){selectedEmployeeId="";$("ot-assignment-employee-card").hidden=true;$("ot-assignment-search").value="";$("ot-assignment-search-results").hidden=true;}
function updateAssignmentClassification(){
 var special=$("ot-assignment-special-day").checked;
 $("ot-assignment-special-label-wrap").hidden=!special;
 var c=api.classifyWorkday($("ot-assignment-date").value,$("ot-assignment-start").value,$("ot-assignment-end").value,special,$("ot-assignment-special-label").value);
 $("ot-assignment-type").value=c.type;
 var p=api.getWorkspace().policy||{},factor=p.factors&&p.factors[c.type]||0;
 $("ot-assignment-classification").textContent=c.label+(special&&c.specialLabel?" · "+c.specialLabel:"")+" · معامل "+factor+"×";
 return c;
}
function preview(){var c=updateAssignmentClassification(),e=api.employee(selectedEmployeeId);return e?api.calculate(e,$("ot-assignment-date").value,$("ot-assignment-start").value,$("ot-assignment-end").value,$("ot-assignment-break").value,$("ot-assignment-regular").value,c.type):null;}
function livePreview(){var c=preview();$("ot-assignment-live-hours").textContent=c?api.fmtHours(c.duration.hours)+" ساعة":"0.00";$("ot-assignment-live-amount").textContent=c?api.money(c.amount)+" "+c.currency:"0.00";}
function interval(date,start,end){var from=new Date(date+"T"+start+":00").getTime(),to=new Date(date+"T"+end+":00").getTime();if(to<=from)to+=86400000;return{from:from,to:to};}
function addDay(ev){
 ev.preventDefault();var s=data(),a=currentAssignment(),e=api.employee(selectedEmployeeId);
 if(!api.can("overtime_record")){api.say("لا تملك صلاحية تسجيل ساعات العمل الإضافي.",true);return;}
 if(!a||!e){api.say("اختر بيان التكليف والموظف أولاً.",true);return;}
 if(e.kind==="daily"&&Number(e.dailyWage||0)<=0){api.say("أدخل الأجر اليومي لهذا العامل أولاً.",true);return;}
 if(e.kind!=="daily"&&Number(e.salary||0)<=0){api.say("لا يمكن احتساب مستحقات هذا الموظف قبل إدخال راتبه الأساسي الصحيح في ملف الموظفين.",true);return;}
 var date=$("ot-assignment-date").value;if(!date||date<a.fromDate||date>a.toDate){api.say("تاريخ العمل يجب أن يقع داخل فترة بيان التكليف.",true);return;}
 var specialDay=$("ot-assignment-special-day").checked,specialLabel=$("ot-assignment-special-label").value.trim();
 if(specialDay&&!specialLabel){api.say("اكتب اسم المناسبة أو وصف اليوم المميز.",true);$("ot-assignment-special-label").focus();return;}
 var classification=api.classifyWorkday(date,$("ot-assignment-start").value,$("ot-assignment-end").value,specialDay,specialLabel),type=classification.type;
 $("ot-assignment-type").value=type;
 var c=api.calculate(e,date,$("ot-assignment-start").value,$("ot-assignment-end").value,$("ot-assignment-break").value,$("ot-assignment-regular").value,type);if(!c){api.say("تحقق من التاريخ والوقت والاستراحة.",true);return;}
 if(c.limitExceeded&&!window.confirm("يتجاوز مجموع الدوام المعتاد والإضافي الحد اليومي المحدد ("+c.limit+" ساعة). سيُحفظ السجل مع علامة مراجعة. هل تريد المتابعة؟"))return;
 var shift=interval(date,$("ot-assignment-start").value,$("ot-assignment-end").value),overlap=s.entries.some(function(r){if(r.employeeId!==e.id)return false;try{var old=interval(r.date,r.start,r.end);return shift.from<old.to&&shift.to>old.from;}catch(_){return false;}});
 if(overlap){api.say("يوجد تداخل زمني مسجل لهذا الموظف. راجع السجلات قبل الإضافة.",true);return;}
 var personRows=assignmentRecords(a).filter(function(r){return r.employeeId===e.id;}),transport=personRows.length?0:Math.max(0,Number($("ot-assignment-transport").value)||0);
 var original=employeeCenter(e),beneficiary=$("ot-assignment-beneficiary-center").value||a.department,summoned=$("ot-assignment-summoned").checked||!same(original,beneficiary);
 var rec={id:api.uid("entry_"),employeeId:e.id,employeeCode:e.code||"",employeeName:e.name,employeeJob:e.job||"",employeeKind:e.kind||"official",employeeDailyWage:Number(e.dailyWage)||0,department:e.department||"",date:date,start:$("ot-assignment-start").value,end:$("ot-assignment-end").value,breakMinutes:Number($("ot-assignment-break").value)||0,hours:c.duration.hours,minutes:c.duration.minutes,type:type,typeLabel:classification.label,specialDay:specialDay,specialLabel:specialDay?specialLabel:"",regularHours:c.regularHours,hourlyRate:c.hourlyRate,factor:c.factor,amount:c.amount,currency:e.currency||"YER",limitExceeded:c.limitExceeded,limit:c.limit,note:$("ot-assignment-note").value.trim().slice(0,600)||a.title,createdAt:new Date().toISOString(),createdBy:api.getState().ownerName,assignmentId:a.id,assignmentNumber:a.number,assignmentDepartment:a.department,originalCostCenter:original,assignedCostCenter:beneficiary,isSummoned:summoned,summonFromCostCenter:summoned?original:"",transportAmount:transport,transportCurrency:e.currency||"YER"};
 s.entries.push(rec);s.entries.sort(function(x,y){return x.date.localeCompare(y.date)||x.start.localeCompare(y.start);});
 api.save().then(function(){api.render();selectEmployee(e.id);api.say("تمت إضافة يوم العمل إلى بيان التكليف.");}).catch(function(err){s.entries=s.entries.filter(function(x){return x.id!==rec.id;});api.say(err.message,true);});
}
function summaries(){
 var a=currentAssignment(),rows=assignmentRecords(a),map=Object.create(null);
 rows.forEach(function(r){var center=r.assignedCostCenter||r.assignmentDepartment||a.department,key=r.employeeId+"|"+center+"|"+(r.currency||"YER");
  if(!map[key])map[key]={employeeId:r.employeeId,code:r.employeeCode||"",name:r.employeeName,job:r.employeeJob||"",kind:r.employeeKind||"official",original:r.originalCostCenter||r.department||"",center:center,currency:r.currency||"YER",hours:0,ordinary:0,night:0,rest:0,holiday:0,labor:0,transport:0,days:Object.create(null),specialDays:[],summoned:false};
  var x=map[key];x.hours+=Number(r.hours)||0;x[r.type]=(x[r.type]||0)+(Number(r.hours)||0);x.labor+=Number(r.amount)||0;x.transport+=Number(r.transportAmount)||0;x.days[r.date]=true;if(r.specialDay&&r.specialLabel){var specialItem=r.date+" — "+r.specialLabel;if(x.specialDays.indexOf(specialItem)<0)x.specialDays.push(specialItem);}x.summoned=x.summoned||r.isSummoned===true;
 });return Object.keys(map).map(function(k){return map[k];}).sort(function(a,b){return String(a.name).localeCompare(String(b.name),"ar");});
}
function centerSummaries(){
 var rows=assignmentRecords(currentAssignment()),map=Object.create(null);
 rows.forEach(function(r){var center=r.assignedCostCenter||r.assignmentDepartment||"غير محدد",currency=r.currency||"YER",key=center+"|"+currency;
  if(!map[key])map[key]={center:center,currency:currency,people:Object.create(null),hours:0,labor:0,transport:0,total:0};
  var x=map[key];x.people[r.employeeId]=true;x.hours+=Number(r.hours)||0;x.labor+=Number(r.amount)||0;x.transport+=Number(r.transportAmount)||0;x.total+=Number(r.amount||0)+Number(r.transportAmount||0);
 });return Object.keys(map).map(function(k){var x=map[k];x.peopleCount=Object.keys(x.people).length;return x;}).sort(function(a,b){return String(a.center).localeCompare(String(b.center),"ar");});
}
function renderSummary(){
 var people=summaries(),centerRows=centerSummaries(),body=$("ot-assignment-people-body"),centers=$("ot-assignment-centers-body");if(!body||!centers)return;
 body.innerHTML=people.map(function(p,i){return"<tr><td>"+(i+1)+"</td><td>"+api.esc(p.code||"عامل يومي")+"</td><td><strong>"+api.esc(p.name)+"</strong><small style='display:block;color:var(--muted)'>"+api.esc(p.job)+" · "+Object.keys(p.days).length+" يوم"+(p.summoned?" · مستدعى":"")+(p.kind==="daily"?" · أجر يومي":"")+"</small></td><td>"+api.esc(p.original)+"</td><td>"+api.esc(p.center)+"</td><td>"+api.fmtHours(p.hours)+"</td><td>"+api.fmtHours(p.ordinary)+"</td><td>"+api.fmtHours(p.night)+"</td><td>"+api.fmtHours(p.rest)+"</td><td>"+api.fmtHours(p.holiday)+"</td><td>"+api.esc(p.specialDays.join(" · ")||"—")+"</td><td>"+api.money(p.transport)+" "+api.esc(p.currency)+"</td><td><strong>"+api.money(p.labor+p.transport)+" "+api.esc(p.currency)+"</strong></td></tr>";}).join("");
 $("ot-assignment-people-empty").classList.toggle("show",!people.length);
 var currencies=Array.from(new Set(people.map(function(p){return p.currency;})));
 $("ot-assignment-people-foot").innerHTML=people.length?currencies.map(function(currency){
  var group=people.filter(function(p){return p.currency===currency;}),t={hours:0,ordinary:0,night:0,rest:0,holiday:0,transport:0,total:0};group.forEach(function(p){Object.keys(t).forEach(function(k){t[k]+=p[k]||0;});t.total+=p.labor;});
  return"<tr><td colspan='5'>الإجمالي · "+api.esc(currency)+"</td><td>"+api.fmtHours(t.hours)+"</td><td>"+api.fmtHours(t.ordinary)+"</td><td>"+api.fmtHours(t.night)+"</td><td>"+api.fmtHours(t.rest)+"</td><td>"+api.fmtHours(t.holiday)+"</td><td>—</td><td>"+api.money(t.transport)+"</td><td>"+api.money(t.total+t.transport)+"</td><td>"+api.esc(currency)+"</td></tr>";
 }).join(""):"";
 centers.innerHTML=centerRows.map(function(c){return"<tr><td><strong>"+api.esc(c.center)+"</strong></td><td>"+c.peopleCount+"</td><td>"+api.fmtHours(c.hours)+"</td><td>"+api.money(c.labor)+"</td><td>"+api.money(c.transport)+"</td><td><strong>"+api.money(c.total)+"</strong></td><td>"+api.esc(c.currency)+"</td></tr>";}).join("");
 $("ot-assignment-centers-empty").classList.toggle("show",!centerRows.length);
 $("ot-assignment-export").disabled=!api.can("overtime_export")||!people.length;$("ot-assignment-print").disabled=!api.can("overtime_export")||!people.length;
}
function render(){
 var s=data();if(!s)return;fillCenters("ot-assignment-department",null,true);fillCenters("ot-assignment-search-center",null,false);fillCenters("ot-assignment-beneficiary-center",null,false);renderAssignmentSelect();var a=currentAssignment();
 $("ot-assignment-create").disabled=!api.can("overtime_record");$("ot-assignment-day-save").disabled=!api.can("overtime_record")||!a;
 $("ot-assignment-search").disabled=!a;$("ot-assignment-search-center").disabled=!a;$("ot-assignment-search-all-centers").disabled=!a;
 if(!a)clearEmployee();if(a&&selectedEmployeeId&&!api.employee(selectedEmployeeId))clearEmployee();
 renderSummary();if(!$("ot-assignment-date").value&&a)$("ot-assignment-date").value=a.fromDate;updateAssignmentClassification();
}
function createAssignment(ev){
 ev.preventDefault();var s=data();if(!api.can("overtime_record")){api.say("لا تملك صلاحية إنشاء بيان تكليف.",true);return;}
 var department=$("ot-assignment-department").value,from=$("ot-assignment-from").value,to=$("ot-assignment-to").value,title=$("ot-assignment-title").value.trim();
 if(!department||!from||!to||!title||from>to){api.say("أدخل الإدارة وموضوع التكليف والفترة بصورة صحيحة.",true);return;}
 var seq=s.assignments.filter(function(x){return x.fromDate===from;}).length+1,number="OT-"+from.replace(/-/g,"")+"-"+String(seq).padStart(3,"0");
 var a={id:api.uid("asg_"),number:number,department:department,fromDate:from,toDate:to,title:title,description:$("ot-assignment-description").value.trim(),status:"open",createdAt:new Date().toISOString(),createdBy:api.getState().ownerName||"مستخدم"};
 s.assignments.push(a);activeAssignmentId=a.id;api.save().then(function(){api.render();render();api.say("تم إنشاء بيان التكليف "+number+".");}).catch(function(err){s.assignments=s.assignments.filter(function(x){return x.id!==a.id;});api.say(err.message,true);});
}
function exportAssignment(){
 var a=currentAssignment(),people=summaries();if(!a||!people.length)return;
 api.exportCsv(people,"بيان-تكليف-"+a.number+".csv",["الرقم الوظيفي","اسم الموظف","الوظيفة","المركز الأصلي","المركز المستفيد","إجمالي الساعات","عادي","ليلي","جمعة","استثنائي","الأيام المميزة","المواصلات","أجر إضافي","الإجمالي","العملة"],function(p){return[p.code,p.name,p.job,p.original,p.center,p.hours,p.ordinary,p.night,p.rest,p.holiday,p.specialDays.join(" · "),p.transport,p.labor,p.labor+p.transport,p.currency];});
}
function printAssignment(){
 var a=currentAssignment(),people=summaries();if(!a||!people.length)return;
 var rows=people.map(function(p,i){return[i+1,p.code||"عامل يومي",p.name,p.original,p.center,api.fmtHours(p.hours),api.fmtHours(p.ordinary),api.fmtHours(p.night),api.fmtHours(p.rest),api.fmtHours(p.holiday),p.specialDays.join(" · ")||"—",api.money(p.transport),api.money(p.labor+p.transport),p.currency];});
 api.printDocument("بيان تكليف عمل إضافي · "+a.department,a.fromDate+" إلى "+a.toDate,["م","الرقم","الموظف","المركز الأصلي","المركز المستفيد","الساعات","عادي","ليلي","جمعة","استثنائي","الأيام المميزة","المواصلات","الإجمالي","العملة"],rows,"رقم البيان: "+a.number+" · عدد الموظفين: "+people.length,"يحتسب أجر الساعات وفق قاعدة الاحتساب المعتمدة للشركة، وتضاف المواصلات مرة واحدة لكل موظف في البيان. أجر العامل اليومي يعتمد على أجره اليومي وساعات دوامه المحددة.");
}
function headerName(v){return norm(v).replace(/[^\u0600-\u06FFa-z0-9]/g,"");}
function parseNumber(v){var t=String(v==null?"":v).replace(/[٠-٩]/g,function(d){return String("٠١٢٣٤٥٦٧٨٩".indexOf(d));}).replace(/[٬,،\s]/g,"").replace(/٫/g,".");if(!t)return null;var n=Number(t);return Number.isFinite(n)&&n>=0?n:null;}
function columns(headers){var h=headers.map(headerName),find=function(fn){return h.findIndex(fn);};return{code:find(function(x){return x.includes("رقم")&&(x.includes("الي")||x.includes("وظيفي"));}),name:find(function(x){return x.includes("اسم");}),phone:find(function(x){return x.includes("جوال")||x.includes("هاتف");}),job:find(function(x){return x.includes("وظيف");}),department:find(function(x){return x.includes("قسم");}),center:find(function(x){return x.includes("مركز")&&x.includes("تكلف");}),salary:find(function(x){return x.includes("راتب")||x.includes("اجر");})};}
function parseImport(file){
 if(!file||!window.XLSX){api.say("تعذّرت قراءة Excel. تحقق من اتصال مكتبة Excel ثم أعد المحاولة.",true);return;}
 file.arrayBuffer().then(function(buffer){
  var book=window.XLSX.read(buffer,{type:"array"}),sheet=book.Sheets[book.SheetNames[0]],rows=window.XLSX.utils.sheet_to_json(sheet,{header:1,defval:"",raw:false}),head=-1,cols=null;
  for(var i=0;i<Math.min(rows.length,20);i++){var c=columns(rows[i].map(String));if(c.code>=0&&c.name>=0){head=i;cols=c;break;}}
  if(head<0)throw new Error("لم أجد عمودي «الرقم الآلي» و«الاسم» في الصفوف الأولى من الملف.");
  var parsed=[],seen=Object.create(null),duplicates=0,invalid=0;
  rows.slice(head+1).forEach(function(row){var code=String(row[cols.code]||"").trim().replace(/\.0$/,""),name=String(row[cols.name]||"").trim();if(!code&&!name)return;if(!code||!name){invalid++;return;}
   var key=code.toLowerCase();if(seen[key]){duplicates++;return;}seen[key]=true;
   parsed.push({code:code,name:name,phone:cols.phone>=0?String(row[cols.phone]||"").trim():"",job:cols.job>=0?String(row[cols.job]||"").trim():"",department:cols.department>=0?String(row[cols.department]||"").trim():"",costCenter:cols.center>=0?String(row[cols.center]||"").trim():"",salary:cols.salary>=0?parseNumber(row[cols.salary]):null});
  });
  if(!parsed.length)throw new Error("لم يتضمن الملف أي صفوف موظفين صالحة.");
  var s=data(),by=Object.create(null);s.employees.forEach(function(e){if(e.code)by[String(e.code).toLowerCase()]=e;});
  var add=0,update=0,unchanged=0,preview=[];parsed.forEach(function(p){var old=by[p.code.toLowerCase()];if(!old){add++;preview.push({code:p.code,name:p.name,center:p.costCenter,status:"إضافة"});return;}
   var changed=["name","phone","job","department","costCenter","salary"].some(function(k){var v=p[k];if(k!=="name"&&(v===null||v===""))return false;return String(old[k]||"")!==String(v==null?"":v);});
   if(changed){update++;preview.push({code:p.code,name:p.name,center:p.costCenter||old.costCenter,status:"تحديث"});}else unchanged++;
  });
  draftImport={fileName:file.name,items:parsed,duplicates:duplicates,invalid:invalid,add:add,update:update,unchanged:unchanged,preview:preview};showImportPreview();
 }).catch(function(err){api.say(err.message||"تعذّرت قراءة ملف الموظفين.",true);});
}
function showImportPreview(){
 var box=$("ot-employee-import-preview"),d=draftImport;if(!box||!d)return;
 box.innerHTML="<strong>مراجعة ملف: "+api.esc(d.fileName)+"</strong><div class='ot-import-stats'><span class='ot-import-stat'>إضافات: "+d.add+"</span><span class='ot-import-stat'>تحديثات: "+d.update+"</span><span class='ot-import-stat'>دون تغيير: "+d.unchanged+"</span><span class='ot-import-stat'>مكررة مستبعدة: "+d.duplicates+"</span><span class='ot-import-stat'>صفوف ناقصة مستبعدة: "+d.invalid+"</span></div><div class='ot-table-wrap'><table><thead><tr><th>الرقم</th><th>الموظف</th><th>مركز التكلفة</th><th>الإجراء</th></tr></thead><tbody>"+d.preview.slice(0,20).map(function(x){return"<tr><td>"+api.esc(x.code)+"</td><td>"+api.esc(x.name)+"</td><td>"+api.esc(x.center||"—")+"</td><td>"+api.esc(x.status)+"</td></tr>";}).join("")+"</tbody></table></div><p class='ot-muted'>سيُحتفظ بالموظفين الغائبين عن الملف، ولن تُمسح البيانات القديمة إذا كانت الخلايا المقابلة فارغة. صفوف الإجمالي والتوقيعات تُستبعد لأنها لا تحتوي على رقم موظف.</p><div class='ot-import-actions'><button class='btn primary' id='ot-employee-import-apply' type='button'>اعتماد التحديثات والإضافات</button><button class='btn' id='ot-employee-import-cancel' type='button'>إلغاء المعاينة</button></div>";
 box.hidden=false;$("ot-employee-import-apply").disabled=!api.can("overtime_manage_workspaces");$("ot-employee-import-apply").addEventListener("click",applyImport);$("ot-employee-import-cancel").addEventListener("click",clearImport);
}
function applyImport(){
 if(!draftImport||!api.can("overtime_manage_workspaces")){api.say("لا تملك صلاحية تحديث قاعدة الموظفين.",true);return;}
 var s=data(),d=draftImport,by=Object.create(null),added=0,updated=0;s.employees.forEach(function(e){if(e.code)by[String(e.code).toLowerCase()]=e;});
 d.items.forEach(function(p){var old=by[p.code.toLowerCase()];
  if(old){var next=Object.assign({},old),before=Object.assign({},old),fields=[];
   ["name","phone","job","department","costCenter","salary"].forEach(function(k){var v=p[k];if(k!=="name"&&(v===null||v===""))return;if(String(next[k]||"")!==String(v==null?"":v)){next[k]=v;fields.push(k);}});
   if(p.salary!==null)next.salaryMissing=p.salary<=0;
   if(fields.length){next.history=Array.isArray(next.history)?next.history:[];next.history.push({at:new Date().toISOString(),by:api.getState().ownerName,source:d.fileName,action:"excel-update",fields:fields,before:{name:before.name,phone:before.phone||"",job:before.job||"",department:before.department||"",costCenter:before.costCenter||"",salary:before.salary},after:{name:next.name,phone:next.phone||"",job:next.job||"",department:next.department||"",costCenter:next.costCenter||"",salary:next.salary}});next.history=next.history.slice(-50);next.lastImportedAt=new Date().toISOString();s.employees[s.employees.findIndex(function(e){return e.id===old.id;})]=next;updated++;}
  }else{var item={id:api.uid("emp_"),kind:"official",code:p.code.slice(0,40),name:p.name.slice(0,120),phone:p.phone.slice(0,30),job:p.job.slice(0,100),department:p.department.slice(0,100),costCenter:p.costCenter.slice(0,120),salary:p.salary===null?0:p.salary,salaryMissing:p.salary===null||p.salary<=0,dailyWage:0,dailyHours:Number(s.policy.dailyHours)||8,currency:s.company.currency||"YER",effectiveDate:api.today(),isActive:true,lastImportedAt:new Date().toISOString(),history:[{at:new Date().toISOString(),by:api.getState().ownerName,source:d.fileName,action:"excel-add",fields:["code","name","phone","job","department","costCenter","salary"]}]};s.employees.push(item);by[p.code.toLowerCase()]=item;added++;}
 });
 if(!added&&!updated){api.say("لم توجد تغييرات جديدة في الملف.");clearImport();return;}
 api.save().then(function(){clearImport();$("ot-employee-import-file").value="";$("ot-employee-import-filename").textContent="لم يتم اختيار ملف";api.render();api.say("اكتمل الاستيراد: "+added+" إضافة و"+updated+" تحديث. لم يُحذف أي موظف أو عامل يومي.");}).catch(function(err){api.say(err.message,true);});
}
function clearImport(){draftImport=null;$("ot-employee-import-preview").hidden=true;$("ot-employee-import-preview").textContent="";}
function bind(){
 fillCenters("ot-assignment-department",null,true);fillCenters("ot-assignment-search-center",null,false);fillCenters("ot-assignment-beneficiary-center",null,false);
 $("ot-assignment-form").addEventListener("submit",createAssignment);$("ot-assignment-select").addEventListener("change",function(){activeAssignmentId=this.value;clearEmployee();render();});
 $("ot-assignment-search").addEventListener("input",searchEmployees);$("ot-assignment-search-center").addEventListener("change",function(){searchEmployees();if(selectedEmployeeId){var e=api.employee(selectedEmployeeId),v=this.value;if(e){fillCenters("ot-assignment-beneficiary-center",v,false);$("ot-assignment-summoned").checked=!same(employeeCenter(e),v);$("ot-assignment-summon-source").textContent="مركز الموظف الأصلي: "+employeeCenter(e);}}});
 $("ot-assignment-search-all-centers").addEventListener("change",searchEmployees);$("ot-assignment-search-results").addEventListener("click",function(ev){var b=ev.target.closest("[data-assignment-employee]");if(b)selectEmployee(b.dataset.assignmentEmployee);});
 $("ot-assignment-clear-employee").addEventListener("click",clearEmployee);$("ot-assignment-finish-employee").addEventListener("click",clearEmployee);$("ot-assignment-day-form").addEventListener("submit",addDay);
 ["ot-assignment-date","ot-assignment-start","ot-assignment-end","ot-assignment-break","ot-assignment-regular"].forEach(function(id){$(id).addEventListener("input",livePreview);$(id).addEventListener("change",livePreview);});
 ["ot-assignment-special-day","ot-assignment-special-label"].forEach(function(id){$(id).addEventListener("input",livePreview);$(id).addEventListener("change",livePreview);});
 $("ot-assignment-export").addEventListener("click",exportAssignment);$("ot-assignment-print").addEventListener("click",printAssignment);
 $("ot-employee-import-file").addEventListener("change",function(){var file=this.files&&this.files[0];$("ot-employee-import-filename").textContent=file?file.name:"لم يتم اختيار ملف";if(file)parseImport(file);});
 document.addEventListener("ot-workspace-ready",render);
}
bind();
render();
})();