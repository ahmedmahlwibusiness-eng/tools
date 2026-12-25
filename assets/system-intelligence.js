/* System Intelligence Center — safe diagnostics and reporting only. */
(function(){
'use strict';
var D=document,$=function(id){return D.getElementById(id)};
var TG=window.TG||{},C=TG.C||window.TGC||{};
var base=String(C['رابط خادم الذكاء الاصطناعي']||C['رابط خادم الأدوات']||'').trim().replace(/\/+$/,'');
var PAGE_PATHS=[
 ['index.html','الرئيسية'],['system-intelligence.html','مركز ذكاء النظام'],['about.html','حول المركز'],['account-tree.html','منشئ الأشجار'],
 ['admin.html','لوحة الإدارة'],
 ['platform-admin.html','المجموعات ومساحات العمل — Preview'],['academy.html','أكاديمية الموظفين'],['academy-verify.html','التحقق من الشهادات'],
 ['budget.html','الموازنة التقديرية'],['budget-reports.html','تقارير الموازنة'],['pdf-to-excel.html','تحويل PDF إلى Excel'],
 ['image-to-text.html','استخراج النص من الصور'],['reconcile.html','مطابقة الملفات'],['transfer-memos.html','مذكرات التحويل'],['forms-center.html','مركز النماذج والمستندات'],['team-tasks.html','إدارة التكليفات المشتركة'],
 ['overtime.html','الأجر الإضافي'],['overtime-beta.html','معاينة الأجر الإضافي — بيتا'],['org-chart.html','الهيكل التنظيمي'],['member-status.html','حالة العضوية'],['custody.html','إدارة عهد الموظفين'],
 ['ai-studio.html','استوديو الذكاء الاصطناعي'],['ai-tool.html','أدوات الذكاء الاصطناعي'],['chat.html','مركز التواصل'],['ai-chat.html','المساعد الذكي الموحد'],
 ['whiteboard.html','السبورة الذكية'],['certificate-designer.html','مصمم الشهادات'],['privacy.html','الخصوصية'],
 ['login.html','تسجيل الدخول'],['admin-recovery.html','استرداد الإدارة'],['owner-password-recovery.html','استرداد المالك']
];
var Architect=window.SIPageArchitect||null;
var state={context:null,owner:false,findings:[],services:[],pages:[],visual:[],pageProfiles:[],security:[],securityHeaders:null,securityHeadersChecked:false,currentArchitecture:null,layoutPlan:null,lastReport:null,filter:'all',busy:false,passed:0,tests:0};
var severityText={high:'مرتفع',medium:'متوسط',low:'منخفض',info:'معلومة'};
function findingId(area,title,page){
 var source=String(area||'')+'|'+String(title||'')+'|'+String(page||''),hash=2166136261;
 for(var i=0;i<source.length;i++){hash^=source.charCodeAt(i);hash=Math.imul(hash,16777619)}
 return 'SI-'+('00000000'+(hash>>>0).toString(16).toUpperCase()).slice(-8);
}
function text(el,value){if(el)el.textContent=String(value==null?'':value)}
function gate(message,bad){
 var box=$('si-gate');box.textContent='';
 var mark=D.createElement('div');mark.className='si-gate-mark';mark.textContent=bad?'!':'✦';
 var title=D.createElement('strong');title.textContent=bad?'تعذر فتح مركز ذكاء النظام':'مركز ذكاء النظام';
 var note=D.createElement('span');note.textContent=message;
 box.append(mark,title,note);
}
function setProgress(percent,title,detail){
 var panel=$('si-progress-panel');panel.hidden=false;
 text($('si-progress-title'),title||'جارٍ تنفيذ الفحص');
 text($('si-progress-count'),Math.max(0,Math.min(100,Math.round(percent)))+'%');
 $('si-progress-bar').style.width=Math.max(0,Math.min(100,percent))+'%';
 text($('si-progress-detail'),detail||'');
}
function finishProgress(message){
 $('si-progress-bar').style.width='100%';
 text($('si-progress-count'),'100%');
 text($('si-progress-detail'),message||'اكتمل الفحص.');
 window.setTimeout(function(){if(!$('si-progress-panel').hidden)$('si-progress-panel').hidden=true},1200);
}
function addFinding(area,severity,title,message,recommendation,page,meta){
 var itemTitle=String(title||'ملاحظة'),itemPage=page?String(page):'';
 state.findings.push({
  id:findingId(area,itemTitle,itemPage),area:area,severity:severity,title:itemTitle,
  message:String(message||''),evidence:String(meta&&meta.evidence||message||''),
  recommendation:String(recommendation||''),page:itemPage,
  confidence:String(meta&&meta.confidence||'متوسطة'),
  verificationStatus:String(meta&&meta.verificationStatus||'يحتاج مراجعة')
 });
}
function api(path,method){
 return Promise.resolve().then(async function(){
  if(!base)throw new Error('عنوان خادم مركز الأدوات غير مضبوط.');
  var token=TG.getIdToken?await TG.getIdToken():'';
  if(!token)throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً.');
  var response=await fetch(base+path,{method:method||'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store'});
  var body=await response.json().catch(function(){return{}});
  if(!response.ok)throw new Error(body&&body.error&&body.error.message||'تعذر إكمال الفحص ('+response.status+').');
  return body;
 });
}
function requestWithTimeout(url,options,timeoutMs){
 var controller=window.AbortController?new AbortController():null;
 var timer=controller?window.setTimeout(function(){controller.abort()},timeoutMs||9000):0;
 var opts=Object.assign({},options||{});
 if(controller)opts.signal=controller.signal;
 return fetch(url,opts).finally(function(){if(timer)window.clearTimeout(timer)});
}
function stateClass(severity){
 return severity==='high'?'bad':severity==='medium'?'warn':severity==='low'?'info':'info';
}
function serviceItem(label,detail,severity,tag){
 var item=D.createElement('div');item.className='si-service-item';
 var mark=D.createElement('span');mark.className='si-service-mark';mark.textContent=severity==='high'?'!':severity==='medium'?'△':severity==='low'?'·':'✓';
 var body=D.createElement('div');var title=D.createElement('strong');title.textContent=label;
 var note=D.createElement('small');note.textContent=detail||'';body.append(title,note);
 var stateNode=D.createElement('span');stateNode.className='si-state '+stateClass(severity);stateNode.textContent=tag||severityText[severity]||'معلومات';
 item.append(mark,body,stateNode);return item;
}
function renderServices(){
 var box=$('si-service-list');box.textContent='';
 if(!state.services.length){box.appendChild(empty('لم تتوفر نتائج فحص الخدمات.'));return}
 state.services.forEach(function(item){
  box.appendChild(serviceItem(item.label,item.detail,item.severity,item.status));
 });
}
function empty(message){
 var box=D.createElement('div');box.className='si-empty';box.textContent=message;return box;
}
function renderVisual(){
 var box=$('si-visual-list');box.textContent='';
 if(!state.visual.length){box.appendChild(empty('لم يتم فحص مؤشرات العرض بعد.'));return}
 state.visual.forEach(function(item){box.appendChild(serviceItem(item.label,item.detail,item.severity,item.status))});
}
function renderArchitecture(){
 var summary=$('si-architecture-summary'),box=$('si-architecture-list'),plan=$('si-layout-plan');
 if(!summary||!box||!plan)return;
 summary.textContent='';box.textContent='';plan.textContent='';
 if(!state.pageProfiles.length&&!state.currentArchitecture){
  summary.appendChild(empty('ابدأ الفحص الشامل لتصنيف صفحات المركز وفهم مكوناتها.'));box.appendChild(empty('لم يتم تحليل الصفحات بعد.'));plan.appendChild(empty('سيظهر هنا مخطط ترتيب الصفحة الحالية.'));return;
 }
 var total=state.pageProfiles.length,types=Object.create(null);
 state.pageProfiles.forEach(function(p){var key=p.classification.type;types[key]=(types[key]||0)+1});
 var typeSummary=Object.keys(types).map(function(k){return Architect&&Architect.types[k]?Architect.types[k].label+' ('+types[k]+')':k+' ('+types[k]+')'}).join(' · ');
 summary.appendChild(serviceItem('الصفحات المصنفة',total+' صفحة مصدرية تمت مراجعتها.','info','تحليل بنيوي'));
 summary.appendChild(serviceItem('أنواع الصفحات',typeSummary||'لا توجد تصنيفات متاحة.','info','خريطة وظيفية'));
 state.pageProfiles.forEach(function(p){
  var card=D.createElement('article');card.className='si-page-item';
  var title=D.createElement('strong');title.textContent=p.label+' · '+p.classification.label;
  var note=D.createElement('small');note.textContent=p.path+' · ثقة التصنيف '+p.classification.confidence+'% · '+p.components.forms+' نماذج · '+p.components.buttons+' أزرار · '+p.components.tables+' جداول';
  var gaps=D.createElement('small');var missing=p.capabilityReview.possibleGaps||[];
  gaps.textContent=missing.length?'عناصر محتملة تحتاج تحقق: '+missing.slice(0,4).map(function(x){return x.label}).join('، '):'لم تظهر فجوات بنيوية أولية ضمن المؤشرات الحالية.';
  card.append(title,note,gaps);box.appendChild(card);
 });
 if(state.currentArchitecture){
  var current=state.currentArchitecture;
  var c=D.createElement('article');c.className='si-page-item si-architecture-current';
  var h=D.createElement('strong');h.textContent='الصفحة الحالية: '+current.classification.label;
  var n=D.createElement('small');n.textContent='ثقة '+current.classification.confidence+'% · '+current.note;
  var g=D.createElement('small');var gapsNow=(current.capabilityReview.possibleGaps||[]).map(function(x){return x.label}).join('، ');
  g.textContent='مقترحات للتحقق: '+(gapsNow||'لا توجد مؤشرات نقص أولية.');
  c.append(h,n,g);box.insertBefore(c,box.firstChild);
 }
 if(state.layoutPlan){
  var heading=D.createElement('strong');heading.textContent='ترتيب مقترح لصفحة '+state.layoutPlan.typeLabel;
  var ordered=D.createElement('ol');ordered.className='si-layout-order';
  state.layoutPlan.orderedZones.forEach(function(zone){var li=D.createElement('li');li.textContent=zone;ordered.appendChild(li)});
  var actions=D.createElement('ul');actions.className='si-layout-order';
  state.layoutPlan.actionOrganization.forEach(function(action){var li=D.createElement('li');li.textContent=action;actions.appendChild(li)});
  plan.append(heading,ordered);
  var actionTitle=D.createElement('strong');actionTitle.textContent='تنظيم الإجراءات';plan.append(actionTitle,actions);
  (state.layoutPlan.consistencyNotes||[]).forEach(function(note){var p=D.createElement('p');p.className='si-layout-note';p.textContent='ملاحظة: '+note;plan.appendChild(p)});
  var disclaimer=D.createElement('small');disclaimer.textContent=state.layoutPlan.disclaimer;plan.appendChild(disclaimer);
 }else plan.appendChild(empty('تعذر بناء مخطط الصفحة الحالية.'));
}
function renderSecurity(){
 var summary=$('si-security-summary'),box=$('si-security-list');
 if(!summary||!box)return;
 summary.textContent='';box.textContent='';
 if(!state.security.length){
  summary.appendChild(serviceItem('الفحص الأمني','لم تظهر مؤشرات أمنية للمراجعة ضمن النطاق الحالي، أو لم يكتمل الفحص الأمني.','info','غير حاسم'));
  box.appendChild(empty('لا توجد نتائج أمنية مسجلة بعد. تذكر أن الفحص الساكن لا يثبت خلو النظام من الثغرات.'));return;
 }
 var high=state.security.filter(function(x){return x.severity==='high'}).length,medium=state.security.filter(function(x){return x.severity==='medium'}).length,low=state.security.filter(function(x){return x.severity==='low'}).length,info=state.security.filter(function(x){return x.severity==='info'}).length;
 summary.appendChild(serviceItem('مؤشرات عالية الأولوية',high+' عالية · '+medium+' متوسطة · '+low+' منخفضة · '+info+' للمراجعة المعلوماتية',high?'high':medium?'medium':'info','ليست ثغرات مؤكدة'));
 state.security.forEach(function(item){
  var card=D.createElement('article');card.className='si-finding';card.dataset.severity=item.severity;
  var bar=D.createElement('i');bar.className='si-finding-bar';
  var body=D.createElement('div');body.className='si-finding-content';
  var title=D.createElement('strong');title.textContent=item.title+' · '+item.id;
  var evidence=D.createElement('p');evidence.textContent=item.evidence;
  var rec=D.createElement('small');rec.textContent='المراجعة المقترحة: '+item.recommendation;
  var status=D.createElement('small');status.textContent='الحالة: '+item.status+' · الثقة: '+item.confidence+' · الصفحات المتأثرة: '+(item.affectedPages||[]).slice(0,5).join('، ');
  body.append(title,evidence,rec,status);
  if(item.files&&item.files.length){
   var fileSummary=D.createElement('small');
   fileSummary.textContent='إجمالي المواضع المرصودة: '+item.totalMatches+' · '+item.files.map(function(file){return file.file+': '+file.count+' موضعاً (الأسطر '+file.lines.join('، ')+(file.truncated?'، أول 20 فقط':'')+')'}).join('؛ ');
   body.appendChild(fileSummary);
  }
  var badge=D.createElement('span');badge.className='si-severity';badge.textContent=severityText[item.severity]||'معلومة';
  card.append(bar,body,badge);box.appendChild(card);
 });
}
function renderPages(){
 var box=$('si-page-list');box.textContent='';
 text($('si-page-count'),state.pages.length?state.pages.length+' صفحة مفحوصة':'لم يبدأ الفحص');
 if(!state.pages.length){box.appendChild(empty('ستظهر هنا نتيجة فحص الصفحات والأصول المحلية.'));return}
 state.pages.forEach(function(page){
  var card=D.createElement('article');card.className='si-page-item';
  var title=D.createElement('strong');title.textContent=page.label;
  var note=D.createElement('small');note.textContent=page.path+' · '+(page.status?'HTTP '+page.status:'تعذر الاتصال');
  var stateNode=D.createElement('span');stateNode.className='si-state '+(page.ok?'ok':'bad');stateNode.textContent=page.ok?'استجابة ناجحة':'تحتاج مراجعة';
  card.append(title,note,stateNode);box.appendChild(card);
 });
}
function renderFindings(){
 var box=$('si-findings-list');box.textContent='';
 var list=state.findings.filter(function(item){return state.filter==='all'||item.severity===state.filter});
 if(!list.length){box.appendChild(empty(state.findings.length?'لا توجد ملاحظات ضمن مستوى التصفية المحدد.':'لم يتم رصد ملاحظات بعد.'));return}
 list.forEach(function(item){
  var card=D.createElement('article');card.className='si-finding';card.dataset.severity=item.severity;
  var bar=D.createElement('i');bar.className='si-finding-bar';
  var body=D.createElement('div');body.className='si-finding-content';
  var title=D.createElement('strong');title.textContent=item.title;
  var id=D.createElement('small');id.textContent='معرّف الملاحظة: '+(item.id||'غير محدد')+' · الثقة: '+(item.confidence||'غير محددة')+' · '+(item.verificationStatus||'تحتاج مراجعة');
  var msg=D.createElement('p');msg.textContent=item.message;
  body.append(title,id,msg);
  if(item.evidence){var evidence=D.createElement('small');evidence.textContent='الدليل: '+item.evidence;body.appendChild(evidence)}
  if(item.recommendation){var rec=D.createElement('small');rec.textContent='التوصية: '+item.recommendation;body.appendChild(rec)}
  if(item.page){var page=D.createElement('small');page.textContent='المصدر: '+item.page;body.appendChild(page)}
  var badge=D.createElement('span');badge.className='si-severity';badge.textContent=severityText[item.severity]||'معلومة';
  card.append(bar,body,badge);box.appendChild(card);
 });
}
function updateKpis(){
 var high=state.findings.filter(function(f){return f.severity==='high'}).length;
 var medium=state.findings.filter(function(f){return f.severity==='medium'}).length;
 var low=state.findings.filter(function(f){return f.severity==='low'}).length;
 text($('si-kpi-pages'),state.pages.length?String(state.pages.length):'—');
 text($('si-kpi-findings'),String(state.findings.length));
 text($('si-kpi-severity'),high+' مرتفع · '+medium+' متوسط · '+low+' منخفض');
 text($('si-kpi-passed'),String(state.passed)+' / '+String(state.tests));
 var health=high?'يحتاج معالجة':medium?'مستقر مع ملاحظات':state.findings.length?'جيد':'سليم ضمن نطاق الفحص';
 text($('si-kpi-health'),health);
 text($('si-kpi-health-note'),high?'توجد ملاحظات مرتفعة الأولوية':medium?'راجع الملاحظات المتوسطة':'لا توجد ملاحظات مرتفعة');
}
function runBrowserChecks(){
 var entries=[];
 function push(label,ok,detail,severityIfBad){
  state.tests++;
  if(ok)state.passed++;
  else addFinding('بيئة المتصفح',severityIfBad||'low',label,detail,'تأكد من استخدام متصفح حديث وتحديثه عند الحاجة.');
  entries.push({label:label,detail:detail,severity:ok?'info':(severityIfBad||'low'),status:ok?'متاح':'غير متاح'});
 }
 push('اتصال المتصفح',navigator.onLine!==false,navigator.onLine===false?'المتصفح يبلغ أنه غير متصل بالإنترنت.':'المتصفح متصل بالشبكة.','medium');
 push('واجهة Fetch',typeof window.fetch==='function','تُستخدم لطلب صفحات المركز والخدمات.','high');
 push('التشفير الآمن Web Crypto',!!(window.crypto&&window.crypto.subtle),'مطلوب لبعض عمليات التحقق والتشفير داخل المتصفح.','medium');
 push('التخزين المحلي IndexedDB',!!window.indexedDB,'تحتاج بعض أدوات المركز إلى تخزين محلي داخل المتصفح.','low');
 push('اتصال WebSocket',typeof window.WebSocket==='function','يدعم ميزات الاتصال المباشر عند استخدامها.','low');
 push('قارئ الصوت العربي',!!(window.speechSynthesis&&window.SpeechSynthesisUtterance),'ميزة اختيارية لقراءة تعليمات المساعد بصوت مسموع.','info');
 state.services=state.services.concat(entries);
}
function analyzeSystemHealth(data){
 var checks=Array.isArray(data&&data.checks)?data.checks:[];
 state.services=state.services.concat(checks.map(function(check){
  var pythonConnected=check.id==='python'&&check.connected===true;
  var severity=check.ready||pythonConnected?'info':(['storage','assets','firebase'].includes(check.id)?'high':(['firebase-admin','ai','python'].includes(check.id)?'medium':'low'));
  state.tests++;if(check.ready||pythonConnected)state.passed++;
  if(!check.ready&&!pythonConnected){
   var recommendation={
    storage:'راجع ربط ACCESS_KV في إعدادات Worker قبل الاعتماد على عمليات التخزين.',
    assets:'راجع ربط ملفات ASSETS ومسار نشر مجلد الأدوات.',
    firebase:'تحقق من FIREBASE_PROJECT_ID ومطابقته لمشروع Firebase المستخدم.',
    'firebase-admin':'أكمل إعداد حساب خدمة Firebase إذا كنت تحتاج إدارة هويات الحسابات.',
    push:'راجع إعداد مفاتيح VAPID إذا كانت إشعارات الأجهزة مطلوبة.',
    ai:'تحقق من إعداد GEMINI_API_KEY إذا كانت أدوات الذكاء الاصطناعي مفعلة.',
    python:'أضف عنوان خدمة Python إذا كانت الوظائف التي تعتمد عليها تتطلبها.'
   }[check.id]||'راجع إعداد الخدمة من لوحة الاستضافة.';
   addFinding('الخدمات والبنية',severity,'إعداد غير مكتمل: '+check.label,check.detail||'الخدمة غير مهيأة حسب إعداد الخادم.',recommendation);
  }
  return {label:check.label,detail:check.detail,severity:severity,status:check.ready?'جاهز':pythonConnected?'متصل — وضع أولي':'راجع الإعداد'};
 }));
 if(!checks.length)addFinding('الخدمات والبنية','high','لم يرجع الخادم قائمة فحوصات الخدمات','استجاب الخادم دون بيانات فحص صالحة.','تحقق من إصدار Worker والمسار /api/admin/system-health.');
}
function analyzeSystemSettings(payload,health){
 var settings=payload&&payload.settings;
 if(!settings||typeof settings!=='object'){
  addFinding('توافق الإعدادات','medium','لم يتم تحميل إعدادات النظام','لم تتوفر بنية الإعدادات المتوقعة.','تحقق من مسار إعدادات النظام وإذن مالك النظام.');
  return;
 }
 var modules=settings.modules||{},security=settings.security||{},backup=settings.backup||{},appearance=settings.appearance||{};
 var known=['ai_assistant','ai_writer','ai_report','ai_translate','ai_summarize','ai_self','ai_ideas','ai_proofread','pdf','ocr','rec','account_tree','budget','whiteboard','certificates','transfer_memos','overtime','employee_academy'];
 var missing=known.filter(function(id){return typeof modules[id]!=='boolean'});
 if(missing.length)addFinding('توافق الإعدادات','medium','بعض الوحدات تفتقد حالة تشغيل صريحة','الوحدات التالية غير محددة: '+missing.join('، '),'راجع إعدادات الوحدات وحدد حالة واضحة لكل وحدة.');
 var aiEnabled=['ai_assistant','ai_writer','ai_report','ai_translate','ai_summarize','ai_self','ai_ideas','ai_proofread'].some(function(id){return modules[id]===true});
 var aiReady=(health.checks||[]).some(function(item){return item.id==='ai'&&item.ready===true});
 if(aiEnabled&&!aiReady)addFinding('توافق الإعدادات','high','أدوات الذكاء الاصطناعي مفعلة لكن الخدمة غير مهيأة','هناك أداة ذكاء اصطناعي واحدة على الأقل مفعلة بينما إعداد خدمة الذكاء الاصطناعي غير جاهز.','راجع مفتاح خدمة الذكاء الاصطناعي أو أوقف الأدوات التي لا تريد إتاحتها مؤقتاً.');
 if(modules.overtime===false)addFinding('توافق الإعدادات','info','وحدة الأجر الإضافي متوقفة','الوحدة مضبوطة على الإيقاف في إعدادات النظام.','اتركها متوقفة حتى اكتمال إعادة بنائها واختبارها.');
 var session=Number(security.sessionMinutes),retention=Number(security.auditRetentionDays),reminder=Number(backup.reminderDays),size=Number(appearance.defaultSize);
 if(!Number.isFinite(session)||session<30||session>1440)addFinding('توافق الإعدادات','medium','مدة الجلسة خارج النطاق الآمن المتوقع','القيمة الحالية لا تقع بين 30 و1440 دقيقة.','اضبط مدة الجلسة بين 30 و1440 دقيقة.');
 if(!Number.isFinite(retention)||retention<30||retention>365)addFinding('توافق الإعدادات','medium','مدة الاحتفاظ بسجل التدقيق غير متوافقة','القيمة الحالية لا تقع بين 30 و365 يوماً.','اضبط مدة الاحتفاظ بسجل التدقيق بين 30 و365 يوماً.');
 if(!Number.isFinite(reminder)||reminder<1||reminder>365)addFinding('توافق الإعدادات','low','تكرار تذكير النسخ الاحتياطي غير متوافق','القيمة الحالية لا تقع بين يوم واحد و365 يوماً.','حدد مدة تذكير صحيحة للنسخ الاحتياطي.');
 if(!Number.isFinite(size)||size<85||size>150)addFinding('توافق الإعدادات','low','حجم الخط الافتراضي خارج النطاق','حجم الخط الافتراضي المتوقع من 85% إلى 150%.','اختر حجماً بين 85% و150%.');
 if(!backup.lastExportAt)addFinding('النسخ الاحتياطي','info','لا يوجد سجل لعملية نسخة احتياطية مشفرة','لم يسجل مركز الأدوات عملية تنزيل مشفرة عبر لوحة الأمان. هذا لا يثبت عدم وجود نسخة محفوظة خارج المركز.','إذا لم تكن تحتفظ بنسخة حديثة، أنشئها من لوحة الأمان واختبر إمكانية فتحها بكلمة المرور.');
 else{
  var lastBackupAt=Date.parse(backup.lastExportAt),ageDays=(Date.now()-lastBackupAt)/86400000;
  if(!Number.isFinite(lastBackupAt))addFinding('النسخ الاحتياطي','info','تاريخ سجل النسخ الاحتياطي غير صالح','القيمة المسجلة لا يمكن تفسيرها كتاريخ صحيح؛ لا يمكن تقدير حداثة النسخة من السجل.','راجع سجل النسخ من لوحة الأمان، ثم أنشئ نسخة جديدة وتحقق من إمكانية فتحها.');
  else if(Number.isFinite(ageDays)&&ageDays>reminder)addFinding('النسخ الاحتياطي','medium','قد تكون النسخة الاحتياطية بحاجة إلى تحديث','مر على آخر تنزيل مسجل '+Math.floor(ageDays)+' يوماً.','أنشئ نسخة احتياطية جديدة قبل تغييرات التطوير الكبيرة.');
 }
 state.services.push({label:'اختبار استعادة النسخ الاحتياطي',detail:'لم تُنفذ استعادة تلقائية لتجنب الكتابة على بيانات الإنتاج. يتطلب الاختبار ملفاً مشفراً وبيئة معزولة.',severity:'info',status:'غير مختبر'});
 state.services.push({label:'توافق إعدادات النظام',detail:'تم فحص حالات الوحدات والمظهر والسياسات والنسخ الاحتياطي.',severity:'info',status:'تم الفحص'});
 state.tests++;state.passed++;
}
function visualAudit(){
 state.visual=[];var findingStart=state.findings.length;
 analyzeCurrentArchitecture();
 var width=D.documentElement.scrollWidth,viewport=window.innerWidth||D.documentElement.clientWidth;
 var overflow=width>viewport+4;
 function record(label,ok,detail,severity,title,recommendation){
  state.tests++;if(ok)state.passed++;
  state.visual.push({label:label,detail:detail,severity:ok?'info':severity,status:ok?'سليم':'مراجعة'});
  if(!ok)addFinding('الفحص البصري',severity,title||label,detail,recommendation||'راجع تخطيط الصفحة والعنصر المشار إليه.');
 }
 record('التمدد الأفقي للصفحة',!overflow,'عرض المحتوى '+width+'px مقابل عرض الشاشة '+viewport+'px.', 'medium','يوجد تمدد أفقي يتجاوز عرض الشاشة','راجع العناصر العريضة والجداول والقوائم الثابتة، وتحقق من قواعد overflow على الشاشات الصغيرة.');
 var clipped=Array.prototype.slice.call(D.querySelectorAll('body *')).filter(function(node){
  if(node.closest('[hidden]')||node.getAttribute('aria-hidden')==='true')return false;
  var style=window.getComputedStyle(node);if(style.display==='none'||style.visibility==='hidden'||style.position!=='fixed')return false;
  var r=node.getBoundingClientRect();return r.width>0&&r.height>0&&(r.left<-3||r.top<-3||r.right>viewport+3||r.bottom>(window.innerHeight||0)+3);
 });
 record('العناصر الثابتة خارج إطار الشاشة',clipped.length===0,clipped.length?clipped.length+' عنصر ثابت يتجاوز حدود إطار العرض.':'لم يتم رصد عنصر ثابت مقصوص خارج إطار العرض.','medium','قد توجد عناصر ثابتة مقصوصة','راجع موضع القائمة الجانبية والرؤوس والنوافذ العائمة، خصوصاً على الشاشات الصغيرة.');
 var controls=Array.prototype.slice.call(D.querySelectorAll('button,a[href],input,select,textarea,[role="button"]')).filter(function(node){
  if(node.closest('[hidden]')||node.disabled||node.getAttribute('aria-hidden')==='true')return false;
  var r=node.getBoundingClientRect(),style=window.getComputedStyle(node);
  return r.width>0&&r.height>0&&style.display!=='none'&&style.visibility!=='hidden';
 });
 var unlabeled=controls.filter(function(node){
  var aria=node.getAttribute('aria-label')||node.getAttribute('title')||'';
  var content=(node.textContent||'').replace(/\s+/g,'').trim();
  var labelled=node.labels&&node.labels.length;
  return !aria&&!content&&!labelled;
 });
 record('تسمية عناصر التحكم',unlabeled.length===0,unlabeled.length?unlabeled.length+' عنصر تحكم ظاهر دون اسم أو تسمية وصول واضحة.':'عناصر التحكم الظاهرة تحمل تسميات أو نصوصاً مفهومة.','low','بعض عناصر التحكم بلا تسمية واضحة','أضف aria-label للأزرار الأيقونية واربط كل حقل إدخال بعنصر label.');
 var missingAlt=Array.prototype.slice.call(D.querySelectorAll('img:not([alt])')).filter(function(img){return !img.closest('[aria-hidden="true"]')&&img.getBoundingClientRect().width>0});
 record('النص البديل للصور',missingAlt.length===0,missingAlt.length?missingAlt.length+' صورة ظاهرة دون خاصية alt.':'كل الصور المرئية لها خاصية alt أو تم إخفاؤها عن قارئ الشاشة.','low','صور بلا وصف بديل','أضف نصاً بديلاً موجزاً للصور المهمة، واستخدم alt فارغاً للصور الزخرفية.');
 function accessibleName(node){
  if(String(node.getAttribute('aria-label')||'').trim())return true;
  var ids=String(node.getAttribute('aria-labelledby')||'').trim().split(/\s+/).filter(Boolean);
  if(ids.some(function(id){var target=D.getElementById(id);return target&&String(target.textContent||'').trim()}))return true;
  if(node.labels&&node.labels.length)return true;
  if(node.closest('label'))return true;
  return false;
 }
 var formFields=Array.prototype.slice.call(D.querySelectorAll('form input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]),form select,form textarea')).filter(function(node){
  if(node.closest('[hidden]')||node.getAttribute('aria-hidden')==='true'||node.disabled)return false;
  var style=window.getComputedStyle(node),rect=node.getBoundingClientRect();
  return style.display!=='none'&&style.visibility!=='hidden'&&rect.width>0&&rect.height>0;
 });
 var unnamedFields=formFields.filter(function(node){return !accessibleName(node)});
 record('تسمية حقول النماذج',unnamedFields.length===0,unnamedFields.length?unnamedFields.length+' حقل ظاهر داخل النماذج بلا تسمية وصول واضحة؛ لا تُحتسب placeholder كتسمية.':'حقول النماذج الظاهرة تحمل أسماء وصول صريحة أو تسميات مرتبطة.','low','حقول نماذج بلا تسمية وصول','اربط كل حقل بعنصر label أو أضف aria-label أو aria-labelledby مناسباً.');
 if(!D.querySelector('meta[name="viewport"]'))record('إعداد عرض الجوال',false,'صفحة الفحص الحالية لا تحتوي على إعداد viewport.','medium','إعداد عرض الجوال غير موجود','أضف meta viewport ليتم ضبط عرض الصفحة على الأجهزة المحمولة.');
 if(state.findings.length===findingStart)state.visual.push({label:'فحص هندسة العرض',detail:'لم يتم رصد اختلالات ضمن القياسات الحالية.',severity:'info',status:'سليم'});
 return state.visual;
}
function registerSecurityAudit(audit,pagePath,includeHeaders){
 if(!audit)return;
 (audit.findings||[]).forEach(function(item){
  var id=item.id||'SEC-UNKNOWN',existing=state.security.find(function(x){return x.id===id});
  var incomingFiles=Array.isArray(item.files)?item.files.map(function(file){return{file:String(file.file||''),count:Number(file.count)||0,lines:Array.isArray(file.lines)?file.lines.slice(0,20):[],truncated:file.truncated===true}}):[];
  if(!incomingFiles.length&&item.file)incomingFiles.push({file:String(item.file),count:Number(item.matchCount)||0,lines:Array.isArray(item.lineNumbers)?item.lineNumbers.slice(0,20):[],truncated:item.truncated===true});
  if(existing){
   if(pagePath&&existing.affectedPages.indexOf(pagePath)<0)existing.affectedPages.push(pagePath);
   incomingFiles.forEach(function(file){
    var known=existing.files.find(function(old){return old.file===file.file});
    if(known){known.count=Math.max(known.count,file.count);known.lines=file.lines.length?file.lines:known.lines;known.truncated=known.truncated||file.truncated}
    else existing.files.push(file);
   });
   existing.totalMatches=existing.files.reduce(function(sum,file){return sum+file.count},0);
   return;
  }
  var entry={id:id,severity:item.severity||'info',title:item.title||'مؤشر أمني',evidence:String(item.evidence||'')+(pagePath?' · الصفحة: '+pagePath:''),recommendation:item.recommendation||'راجع إعدادات الأمان ذات الصلة.',confidence:item.confidence||'منخفضة',status:item.status||'مراجعة يدوية لازمة',confirmed:false,affectedPages:pagePath?[pagePath]:[],files:incomingFiles,totalMatches:incomingFiles.reduce(function(sum,file){return sum+file.count},0)};
  state.security.push(entry);
  addFinding('الأمن السيبراني',entry.severity,entry.title,entry.evidence,entry.recommendation,pagePath,{evidence:entry.evidence,confidence:entry.confidence,verificationStatus:'مؤشر غير مؤكد؛ يتطلب مراجعة'});
 });
 if(includeHeaders)state.securityHeaders=audit.headers||null;
}
function addPageArchitecture(doc,page){
 if(!Architect||!doc)return null;
 var profile=Architect.profileDocument(doc,{path:page[0],title:doc.title||page[1],source:'static-html'});
 profile.path=page[0];profile.label=page[1];
 profile.layoutPlan=Architect.buildLayoutPlan(profile);
 state.pageProfiles.push(profile);
 return profile;
}
function analyzeCurrentArchitecture(){
 if(!Architect)return;
 state.currentArchitecture=Architect.profileDocument(D,{path:location.pathname,title:D.title,source:'runtime'});
 state.layoutPlan=Architect.buildLayoutPlan(state.currentArchitecture);
 (state.currentArchitecture.layout.consistencyNotes||[]).forEach(function(note){
  addFinding('تخطيط الواجهة','low','ملاحظة اتساق في تخطيط الصفحة الحالية',note,'راجع مجموعة العناصر المرتبطة ووحّد قواعد التباعد والأحجام.',location.pathname,{evidence:note,confidence:'مرتفعة',verificationStatus:'ملاحظة هندسية مرصودة'});
 });
}
function uniqueLocalAssets(pages){
 var map=Object.create(null);
 pages.forEach(function(page){(page.assets||[]).forEach(function(asset){map[asset.url]=asset})});
 return Object.keys(map).map(function(key){return map[key]});
}
async function scanPage(page){
 var url=new URL(page[0],location.href);
 var result={path:page[0],label:page[1],status:0,ok:false,title:'',assets:[],issues:[]};
 try{
  var response=await requestWithTimeout(url.href,{method:'GET',cache:'no-store',credentials:'same-origin'},10000);
  result.status=response.status;
  if(!response.ok){
   result.issues.push('HTTP '+response.status);
   addFinding('صفحات المركز','high','تعذر تحميل صفحة '+page[1],'الصفحة '+page[0]+' أعادت HTTP '+response.status+'.','تحقق من الملف ومسار النشر وقواعد Worker/Assets.',page[0]);
   state.tests++;return result;
  }
  var markup=await response.text();
  var doc=new DOMParser().parseFromString(markup,'text/html');
  result.title=doc.title||'';
  var profile=addPageArchitecture(doc,page);
  result.architecture=profile?{type:profile.classification.type,label:profile.classification.label,confidence:profile.classification.confidence,possibleGaps:profile.capabilityReview.possibleGaps.map(function(x){return x.label})}:null;
  if(Architect){
   var firstSecurityPage=!state.securityHeadersChecked;
   var headerSource=firstSecurityPage?response.headers:{
    'content-security-policy':'checked-on-first-page','strict-transport-security':'checked-on-first-page',
    'x-content-type-options':'checked-on-first-page','referrer-policy':'checked-on-first-page','permissions-policy':'checked-on-first-page'
   };
   var securityAudit=Architect.auditSecurityDocument(doc,headerSource,url.href);
   if(firstSecurityPage)state.securityHeadersChecked=true;
   registerSecurityAudit(securityAudit,page[0],firstSecurityPage);
  }
  if(!doc.title.trim()){
   result.issues.push('العنوان مفقود');
   addFinding('صفحات المركز','low','صفحة بلا عنوان واضح',page[0]+' لا تحتوي على عنوان document.title.','أضف title يصف الصفحة باللغة المناسبة.',page[0]);
  }
  if(!doc.querySelector('meta[name="viewport"]')){
   result.issues.push('viewport مفقود');
   addFinding('توافق الأجهزة','medium','إعداد viewport مفقود','قد لا تعرض الصفحة '+page[1]+' عرضاً مناسباً على الجوال.','أضف meta viewport مع width=device-width.',page[0]);
  }
  if(!doc.querySelector('main')&&!['login.html','admin-recovery.html','owner-password-recovery.html'].includes(page[0])){
   result.issues.push('main مفقود');
   addFinding('بنية الصفحة','low','عنصر المحتوى الرئيسي غير موجود','لم يتم العثور على عنصر main في '+page[0]+'.','استخدم عنصر main واحداً لاحتواء المحتوى الرئيسي.',page[0]);
  }
  var runtimeHeading=!!doc.querySelector('[data-si-runtime-heading]');
  if(!doc.querySelector('h1')&&!runtimeHeading&&!['academy.html','login.html','admin-recovery.html','owner-password-recovery.html'].includes(page[0])){
   result.issues.push('h1 مفقود');
   addFinding('إمكانية الوصول','low','عنوان الصفحة الرئيسي غير موجود في مصدر HTML أو موضع العرض الديناميكي','لم يتم العثور على h1 أو موضع معلن ينشئ العنوان بعد تهيئة الصفحة في '+page[0]+'.','أضف عنواناً رئيسياً واضحاً، أو علّم موضع العنوان الديناميكي بعد التحقق من إنشائه فعلياً.',page[0]);
  }
  var htmlNode=doc.documentElement;
  if((htmlNode.getAttribute('dir')||'').toLowerCase()!=='rtl'){
   result.issues.push('اتجاه RTL غير محدد');
   addFinding('اللغة والاتجاه','low','اتجاه RTL غير محدد على عنصر HTML','الصفحة '+page[0]+' لا تحدد dir="rtl" على مستوى المستند.','اضبط dir="rtl" إذا كانت الصفحة عربية.',page[0]);
  }
  if((htmlNode.getAttribute('lang')||'').toLowerCase().indexOf('ar')!==0){
   result.issues.push('لغة العربية غير محددة');
   addFinding('اللغة والاتجاه','low','وسم اللغة العربية غير مضبوط','الصفحة '+page[0]+' لا تعلن lang="ar".','حدد lang="ar" حتى تعمل أدوات القراءة واللغة بصورة صحيحة.',page[0]);
  }
  var refs=Array.prototype.slice.call(doc.querySelectorAll('script[src],link[rel~="stylesheet"][href]'));
  refs.forEach(function(node){
   var raw=node.getAttribute('src')||node.getAttribute('href');if(!raw)return;
   try{
    var assetUrl=new URL(raw,url.href);
    if(assetUrl.origin!==location.origin)return;
    if(!/\.(?:css|js|mjs)$/i.test(assetUrl.pathname))return;
    result.assets.push({url:assetUrl.href,label:assetUrl.pathname.split('/').pop()});
   }catch(ignore){}
  });
  result.ok=result.issues.length===0;
  state.tests++;if(result.ok)state.passed++;
 }catch(error){
  result.issues.push(String(error&&error.name==='AbortError'?'انتهت مهلة الاتصال':error&&error.message||'فشل الاتصال').slice(0,140));
  addFinding('صفحات المركز','high','فشل فحص صفحة '+page[1],page[0]+': '+result.issues[0],'تحقق من اتصال الصفحة ومسارها، ثم أعد الفحص.',page[0]);
  state.tests++;
 }
 return result;
}
async function checkAsset(asset){
 try{
  var response=await requestWithTimeout(asset.url,{method:'HEAD',cache:'no-store',credentials:'same-origin'},7000);
  if(response.status===405||response.status===501){
   response=await requestWithTimeout(asset.url,{method:'GET',cache:'no-store',credentials:'same-origin'},7000);
   if(response.body&&response.body.cancel)response.body.cancel().catch(function(){});
  }
  return {asset:asset,ok:response.ok,status:response.status};
 }catch(error){return{asset:asset,ok:false,status:0,error:String(error&&error.message||'تعذر الاتصال').slice(0,120)}}
}
async function scanClientScript(asset){
 try{
  var response=await requestWithTimeout(asset.url,{method:'GET',cache:'no-store',credentials:'same-origin'},9000);
  if(!response.ok)return{asset:asset,ok:false,status:response.status};
  var announced=Number(response.headers&&response.headers.get('content-length')||0);
  if(announced>500000)return{asset:asset,ok:false,skipped:'حجم الملف يتجاوز حد الفحص الساكن'};
  var source=await response.text();
  if(source.length>500000)return{asset:asset,ok:false,skipped:'حجم الملف يتجاوز حد الفحص الساكن'};
  var result=Architect.auditClientScript(source,new URL(asset.url).pathname);
  registerSecurityAudit(result,asset.url,false);
  state.tests++;state.passed++;
  return{asset:asset,ok:true,findings:result.findings.length,lines:result.scannedLines};
 }catch(error){return{asset:asset,ok:false,error:String(error&&error.message||'تعذر قراءة الملف').slice(0,120)}}
}
function setPageProgress(done,total){
 var pct=35+(done/Math.max(1,total))*50;
 setProgress(pct,'فحص الصفحات والملفات','تم فحص '+done+' من '+total+' صفحات.');
}
async function mapLimit(items,limit,handler,onProgress){
 var results=new Array(items.length),cursor=0,done=0;
 var workers=Array.from({length:Math.min(limit,items.length)},async function(){
  while(true){
   var index=cursor++;if(index>=items.length)return;
   results[index]=await handler(items[index],index);
   done++;if(onProgress)onProgress(done,items.length);
  }
 });
 await Promise.all(workers);return results;
}
function analyzePageAssetResults(results){
 var bad=results.filter(function(item){return !item.ok});
 state.tests+=results.length;state.passed+=results.length-bad.length;
 bad.forEach(function(item){
  addFinding('ملفات الواجهة','high','ملف واجهة غير متاح',item.asset.label+' أعاد '+(item.status||item.error||'فشل الاتصال')+'.','راجع مسار الملف وحالة النشر وإصدار التخزين المؤقت.',item.asset.url);
 });
 if(results.length>0&&bad.length===0)addFinding('ملفات الواجهة','info','الملفات المحلية المفحوصة متاحة','تم اختبار '+results.length+' ملف CSS/JavaScript محلياً دون أخطاء HTTP.','لا يلزم إجراء حالياً.');
}
function analyzeSystemSettingsDisabled(data){
 if(!state.owner)return;
 var settings=data&&data.settings,modules=settings&&settings.modules;
 if(!modules)return;
 var modulesList=Object.keys(modules);
 text($('si-access-label'),'مالك النظام · فحص الإعدادات والخدمات والتوافق');
 var enabled=modulesList.filter(function(k){return modules[k]===true}).length;
 var disabled=modulesList.filter(function(k){return modules[k]===false}).length;
 state.services.push({label:'الوحدات المفعلة',detail:enabled+' مفعلة · '+disabled+' متوقفة. حالة الأجر الإضافي المتوقفة لا تعتبر خطأ تلقائياً.',severity:'info',status:'تمت المراجعة'});
 state.tests++;state.passed++;
}
async function runFullAudit(){
 if(state.busy)return;state.busy=true;toggleButtons(true);
 state.findings=[];state.services=[];state.pages=[];state.visual=[];state.pageProfiles=[];state.security=[];state.securityHeaders=null;state.securityHeadersChecked=false;state.currentArchitecture=null;state.layoutPlan=null;state.passed=0;state.tests=0;state.lastReport=null;
 renderFindings();renderServices();renderPages();renderVisual();updateKpis();
 try{
  setProgress(3,'تهيئة الفحص','يتم التحقق من إعدادات الخدمات والصلاحيات.');
  var health;
  try{
   health=await api('/api/admin/system-health','GET');
   analyzeSystemHealth(health);
  }catch(error){
   addFinding('الخدمات والبنية','high','تعذر قراءة حالة خدمات الخادم',error.message,'تحقق من تفويض ذكاء النظام واتصال Worker، ثم أعد الفحص.');
   state.tests++;
  }
  setProgress(18,'مراجعة إعدادات النظام','تتم قراءة الإعدادات العامة للمالك فقط دون إرسال أو تغيير أي قيمة.');
  if(state.owner){
   try{
    var settings=await api('/api/admin/system-settings','GET');
    analyzeSystemSettings(settings,health||{checks:[]});analyzeSystemSettingsDisabled(settings);
   }catch(error){
    addFinding('توافق الإعدادات','medium','تعذر قراءة الإعدادات العامة',error.message,'راجع صلاحيات مالك النظام وربط ACCESS_KV.');
    state.tests++;
   }
  }else{
   state.services.push({label:'خصوصية إعدادات المالك',detail:'المساعد المفوض لا يقرأ إعدادات النظام الحساسة؛ يستطيع فحص الخدمات والصفحات فقط.',severity:'info',status:'مقيد'});
  }
  setProgress(24,'فحص المتصفح والواجهة','يتم تحليل أبعاد الصفحة الحالية وعناصر التحكم الظاهرة.');
  runBrowserChecks();
  visualAudit();
  renderServices();renderVisual();
  setProgress(30,'جرد صفحات المركز','يتم فحص صفحات الواجهة دون تنفيذ أي عملية عمل داخلها.');
  state.pages=await mapLimit(PAGE_PATHS,4,scanPage,setPageProgress);
  var assets=uniqueLocalAssets(state.pages);
  var assetCap=120;
  if(assets.length>assetCap)addFinding('ملفات الواجهة','info','تم تقنين عدد ملفات الأصول المفحوصة','تم العثور على '+assets.length+' مرجعاً محلياً؛ سيتم اختبار أول '+assetCap+' فقط في هذه الجولة.','يمكن تقسيم الفحص إلى مجموعات عند زيادة عدد الصفحات.');
  assets=assets.slice(0,assetCap);
  if(assets.length){
   setProgress(78,'اختبار ملفات CSS وJavaScript','يتم التحقق من استجابة الملفات المحلية.');
   var assetResults=await mapLimit(assets,8,checkAsset);
   analyzePageAssetResults(assetResults);
   var securityAssets=assets.filter(function(asset){
    var pathname='';try{pathname=new URL(asset.url).pathname}catch(ignore){}
    return /\.(?:js|mjs)$/i.test(pathname)&&!/\/config\.js$/i.test(pathname);
   }).slice(0,40);
   if(securityAssets.length&&Architect){
    setProgress(88,'مراجعة أنماط الأمان في الشيفرة','يتم تحليل ملفات JavaScript المحلية دون تشغيلها أو إرسال محتواها.');
    var sourceResults=await mapLimit(securityAssets,4,scanClientScript);
    var skipped=sourceResults.filter(function(x){return !x.ok});
    if(skipped.length)addFinding('الأمن السيبراني','info','بعض ملفات الشيفرة لم تدخل المراجعة الساكنة',skipped.length+' ملفاً تعذر قراءته أو تجاوز حد الحجم.','راجع قائمة الملفات يدوياً؛ عدم فحصها لا يعني أنها آمنة.',null,{evidence:skipped.map(function(x){return x.asset.label}).join('، '),confidence:'مرتفعة',verificationStatus:'نطاق فحص غير مكتمل'});
   }
  }
  if(!state.findings.length)addFinding('نتيجة عامة','info','لم يتم رصد اختلالات ضمن الفحوصات الحالية','اجتازت الصفحات والخدمات والمؤشرات التي شملها هذا الفحص الاختبارات الآمنة.','يمكن الانتقال لاحقاً إلى اختبارات تفاعلية معزولة لكل أداة.');
  finishProgress('اكتمل الفحص الشامل.');
  finalizeReport();
 }catch(error){
  addFinding('الفحص العام','high','توقف الفحص قبل اكتماله',String(error&&error.message||error),'أعد الفحص؛ وإذا تكرر الخطأ فتحقق من سجل Worker.');
  finishProgress('توقف الفحص مع وجود خطأ.');
  finalizeReport();
 }finally{
  state.busy=false;toggleButtons(false);renderAll();
 }
}
function toggleButtons(disabled){
 ['si-run-all','si-run-visual'].forEach(function(id){if($(id))$(id).disabled=disabled});
}
function runVisualOnly(){
 if(state.busy)return;
 state.findings=[];state.visual=[];state.services=[];state.pages=[];state.pageProfiles=[];state.security=[];state.securityHeaders=null;state.securityHeadersChecked=false;state.currentArchitecture=null;state.layoutPlan=null;state.passed=0;state.tests=0;state.lastReport=null;
 setProgress(100,'اكتمل الفحص البصري','تم تحليل هندسة العرض والعناصر الظاهرة للصفحة الحالية.');
 visualAudit();finishProgress('اكتمل الفحص البصري للصفحة الحالية.');finalizeReport();renderAll();
}
function renderAll(){
 renderServices();renderVisual();renderPages();renderArchitecture();renderSecurity();renderFindings();updateKpis();
}
function finalizeReport(){
 var high=state.findings.filter(function(f){return f.severity==='high'}).length;
 var medium=state.findings.filter(function(f){return f.severity==='medium'}).length;
 var low=state.findings.filter(function(f){return f.severity==='low'}).length;
 var info=state.findings.filter(function(f){return f.severity==='info'}).length;
 var report={
  schemaVersion:2,generatedAt:new Date().toISOString(),
  environment:{page:location.pathname,screenWidth:window.innerWidth,screenHeight:window.innerHeight,role:state.owner?'owner':'delegated-assistant'},
  scope:['فحص صحة إعدادات الخدمات','مراجعة إعدادات عامة للمالك فقط','تصنيف الصفحات حسب وظيفتها','جرد مكونات الصفحات ومراجعة الوظائف المتوقعة','إعداد مخططات ترتيب استرشادية','تحليل بنية العرض للصفحة الحالية','مراجعة أمنية ساكنة لترويسات HTTP ومؤشرات HTML','فحص قدرات المتصفح'],
  summary:{pages:state.pages.length,findings:state.findings.length,high:high,medium:medium,low:low,info:info,passed:state.passed,tests:state.tests,securityIndicators:state.security.length,classifiedPages:state.pageProfiles.length},
  architecture:{
   current:state.currentArchitecture,layoutPlan:state.layoutPlan,
   pages:state.pageProfiles.map(function(p){return{path:p.path,label:p.label,classification:p.classification,components:p.components,capabilityReview:p.capabilityReview,layout:p.layout,layoutPlan:p.layoutPlan,note:p.note}})
  },
  security:{headers:state.securityHeaders,indicators:state.security.map(function(x){return{id:x.id,severity:x.severity,title:x.title,evidence:x.evidence,recommendation:x.recommendation,confidence:x.confidence,status:x.status,confirmed:false,affectedPages:x.affectedPages,totalMatches:x.totalMatches,files:x.files}}),disclaimer:'النتائج مؤشرات فحص ساكن غير تدخلي، وليست إثباتاً نهائياً لوجود ثغرة أو خلو النظام منها.'},
  services:state.services.map(function(x){return{label:x.label,detail:x.detail,severity:x.severity,status:x.status}}),
  visual:state.visual.map(function(x){return{label:x.label,detail:x.detail,severity:x.severity,status:x.status}}),
  pages:state.pages.map(function(x){return{path:x.path,label:x.label,status:x.status,ok:x.ok,title:x.title,issues:x.issues}}),
  findings:state.findings
 };
 state.lastReport=report;
 try{window.dispatchEvent(new CustomEvent('si:report-ready',{detail:report}))}catch(ignore){}
 var title=high?'التقرير يوصي بمعالجة ملاحظات مرتفعة':medium?'التقرير يتضمن ملاحظات تحتاج مراجعة':'التقرير لا يظهر عوائق مرتفعة ضمن النطاق المفحوص';
 text($('si-report-summary').querySelector('strong'),title);
 text($('si-report-summary').querySelector('span'),'تاريخ التقرير: '+new Intl.DateTimeFormat('ar',{dateStyle:'medium',timeStyle:'short'}).format(new Date(report.generatedAt))+' · '+report.summary.tests+' اختباراً · '+report.summary.pages+' صفحة.');
 ['si-export-json','si-export-csv','si-print-report'].forEach(function(id){$(id).disabled=false});
 renderAll();
}
function downloadFile(filename,content,mime){
 var blob=new Blob([content],{type:mime+';charset=utf-8'});
 var url=URL.createObjectURL(blob),link=D.createElement('a');
 link.href=url;link.download=filename;D.body.appendChild(link);link.click();link.remove();
 window.setTimeout(function(){URL.revokeObjectURL(url)},1200);
}
function exportJson(){
 if(!state.lastReport)return;
 downloadFile('system-intelligence-report-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(state.lastReport,null,2),'application/json');
}
function exportCsv(){
 if(!state.lastReport)return;
 var rows=[['المعرّف','المجال','الخطورة','العنوان','التفاصيل','الدليل','الثقة','حالة التحقق','التوصية','الصفحة']];
 state.lastReport.findings.forEach(function(item){rows.push([item.id||'',item.area,severityText[item.severity]||item.severity,item.title,item.message,item.evidence||'',item.confidence||'',item.verificationStatus||'',item.recommendation,item.page||''])});
 var csv='\uFEFF'+rows.map(function(row){return row.map(function(value){return '"'+String(value==null?'':value).replace(/"/g,'""')+'"'}).join(',')}).join('\r\n');
 downloadFile('system-intelligence-findings-'+new Date().toISOString().slice(0,10)+'.csv',csv,'text/csv');
}
function bindFilters(){
 Array.prototype.forEach.call(D.querySelectorAll('[data-si-filter]'),function(button){
  button.addEventListener('click',function(){
   D.querySelectorAll('[data-si-filter]').forEach(function(item){item.classList.toggle('active',item===button)});
   state.filter=button.getAttribute('data-si-filter');renderFindings();
  });
 });
}
async function initialize(){
 if(!base){gate('عنوان خادم مركز الأدوات غير مضبوط في config.js.',true);return}
 if(!TG.loggedIn||!TG.loggedIn()){gate('سجّل الدخول بحساب إداري مفوض لفتح مركز ذكاء النظام.',true);return}
 try{
  var context=await api('/api/admin/context','GET');
  state.context=context;
  state.owner=context.canManageMemberPermissions===true;
  if(!context.canManageSystemIntelligence){gate('ليس لديك تفويض فحص ذكاء النظام. اطلب من مالك النظام تفعيل «فحص النظام وإعداد تقارير التشخيص» ضمن تفويضات المساعد.',true);return}
  $('si-gate').hidden=true;$('si-app').hidden=false;
  text($('si-access-label'),state.owner?'مالك النظام · صلاحيات تشخيص كاملة':'مساعد مفوض · تشخيص وقراءة فقط');
  $('si-run-all').addEventListener('click',runFullAudit);
  $('si-run-visual').addEventListener('click',runVisualOnly);
  $('si-export-json').addEventListener('click',exportJson);
  $('si-export-csv').addEventListener('click',exportCsv);
  $('si-print-report').addEventListener('click',function(){if(state.lastReport)window.print()});
  bindFilters();
 }catch(error){gate(error.message||'تعذر التحقق من التفويض الإداري.',true)}
}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',initialize,{once:true});else initialize();
})();