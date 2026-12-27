/* Page architect and passive security review — read-only, no form values or mutations. */
(function(root,factory){
 'use strict';
 var api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.SIPageArchitect=api;
})(typeof window!=='undefined'?window:null,function(){
 'use strict';
 var TYPES={
  dashboard:{label:'لوحة معلومات',zones:['رأس الصفحة','التنقل الرئيسي','عنوان الصفحة ووصفها','الإجراءات السياقية','بطاقات المؤشرات','الرسوم والملخصات','المحتوى التفصيلي']},
  listing:{label:'قائمة وإدارة سجلات',zones:['رأس الصفحة','التنقل الرئيسي','عنوان الصفحة','البحث والتصفية','إجراءات إنشاء سجل','الجدول أو قائمة السجلات','إجراءات كل سجل']},
  form:{label:'إدخال أو تعديل بيانات',zones:['رأس الصفحة','التنقل الرئيسي','عنوان النموذج','شرح وتعليمات','مجموعات الحقول','التحقق من المدخلات','شريط الحفظ والإلغاء']},
  report:{label:'تقارير وتحليلات',zones:['رأس الصفحة','عنوان التقرير','فلاتر الفترة والمعايير','ملخص النتائج','الجدول أو الرسم البياني','التصدير والطباعة']},
  settings:{label:'إعدادات وتهيئة',zones:['رأس الصفحة','التنقل أو تصنيفات الإعدادات','عنوان القسم','مجموعات الإعدادات','حالة الإعدادات','الحفظ أو التطبيق']},
  tool:{label:'أداة تنفيذ مهمة',zones:['رأس الصفحة','عنوان الأداة وشرحها','مدخلات المهمة','إعدادات الاختيار','إجراء التنفيذ','منطقة النتائج','إعادة الضبط أو التصدير']},
  academy:{label:'تعلم وتدريب',zones:['رأس الصفحة','عنوان المسار أو الدورة','محتوى التعلم','مؤشر التقدم','الاختبارات والتطبيق','النتيجة والخطوة التالية']},
  communication:{label:'تواصل ومحادثات',zones:['رأس الصفحة','قائمة المحادثات','مساحة الرسائل','معلومات الطرف أو المجموعة','محرر الرسالة','الإرسال والمرفقات']},
  content:{label:'إنشاء وتحرير محتوى',zones:['رأس الصفحة','عنوان العمل','محرر المحتوى','الأدوات والخيارات','المعاينة','الحفظ أو النشر']},
  auth:{label:'تسجيل دخول أو استرداد',zones:['هوية النظام','عنوان الإجراء','حقول الاعتماد','تعليمات الأمان','إجراء الدخول أو الاسترداد','المساعدة والاسترداد']},
  diagnostics:{label:'تشخيص ومراقبة النظام',zones:['رأس الصفحة','عنوان مركز التشخيص','نطاق الفحص ومعاييره','مؤشرات صحة الخدمات','نتائج الفحص والتصنيف','الملاحظات الأمنية والتوصيات','التصدير والطباعة']},
  generic:{label:'صفحة عامة',zones:['رأس الصفحة','التنقل','عنوان الصفحة','المحتوى الرئيسي','الإجراءات المرتبطة']}
 };
 var RULES=[
  {type:'diagnostics',path:/system-intelligence|diagnostic|system-health|مركز.?ذكاء.?النظام|تشخيص.?النظام/,words:/مركز ذكاء النظام|الفحص الشامل|نتائج الفحص|مراجعة أمنية/},
  {type:'auth',path:/login|auth|sign.?in|recovery|recover|reset|تسجيل.?الدخول|استرداد|استعادة.?كلمة/,words:/تسجيل الدخول|استرداد كلمة المرور|رمز التحقق|كلمة المرور/},
  {type:'communication',path:/chat|message|conversation|communication|محادث|تواصل|رسائل/,words:/المحادثات|الرسائل|إرسال رسالة|مركز التواصل/},
  {type:'academy',path:/academy|course|training|learning|quiz|lesson|أكاديمية|تدريب|تعلم|اختبار/,words:/الدورات التعليمية|المسارات التعليمية|اختبار تحديد المستوى|خطة التطوير/},
  {type:'settings',path:/settings|preferences|configuration|config|تهيئة|إعدادات|ضبط النظام/,words:/إعدادات النظام|إعدادات الحساب|الصلاحيات|تهيئة النظام/},
  {type:'report',path:/report|analytics|statistics|statement|dashboard-report|تقارير|تقرير|كشف حساب|تحليل/,words:/تقرير|التقارير|الفترة من|تصدير التقرير|مؤشرات الأداء/},
  {type:'content',path:/editor|studio|designer|whiteboard|memo|certificate|محرر|استوديو|مصمم|تصميم|مذكرة|شهادة|سبورة/,words:/محرر المحتوى|تصميم الشهادة|المعاينة|مسودة|نشر المحتوى/},
  {type:'tool',path:/convert|converter|extract|ocr|calculator|reconcile|account-tree|pdf|تحويل|استخراج|مطابقة|حاسبة|منشئ/,words:/اختر الملف|تنفيذ العملية|بدء التحويل|نتيجة العملية|احسب الآن/},
  {type:'listing',path:/users|members|employees|directory|list|records|departments|المستخدمين|الأعضاء|الموظفين|دليل|قائمة|السجلات|الأقسام/,words:/قائمة الموظفين|إدارة المستخدمين|سجل العمليات|البحث عن موظف|إضافة مستخدم/},
  {type:'form',path:/create|new|edit|add|form|entry|إضافة|إنشاء|تعديل|نموذج|إدخال/,words:/إضافة سجل|تعديل البيانات|بيانات أساسية|حفظ البيانات|نموذج الإدخال/},
  {type:'dashboard',path:/^\/?$|index|home|overview|dashboard|الرئيسية|لوحة/,words:/مرحباً بك|ملخص الأداء|المؤشرات الرئيسية|نظرة عامة/}
 ];
 function clean(value,max){
  var s=String(value==null?'':value).replace(/\s+/g,' ').trim();
  s=s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[بريد محجوب]');
  s=s.replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g,'[رقم محجوب]');
  return s.slice(0,max||120);
 }
 function count(doc,selector){try{return doc.querySelectorAll(selector).length}catch(ignore){return 0}}
 function visibleCount(doc,selector){try{return Array.prototype.slice.call(doc.querySelectorAll(selector)).filter(isVisible).length}catch(ignore){return 0}}
 function has(doc,selector){return visibleCount(doc,selector)>0}
 function labelOf(node){
  if(!node)return '';
  return clean(node.getAttribute('aria-label')||node.getAttribute('title')||node.textContent||'',80);
 }
 function isVisible(node){
  if(!node)return false;
  if(node.closest&&node.closest('[hidden],[aria-hidden="true"]'))return false;
  var current=node;
  while(current&&current.nodeType===1){
   if(current.hasAttribute&&current.hasAttribute('hidden'))return false;
   if(current.getAttribute&&String(current.getAttribute('aria-hidden')||'').toLowerCase()==='true')return false;
   var inlineStyle=String(current.getAttribute&&current.getAttribute('style')||'');
   if(/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)(?:\s*!important)?\s*(?:;|$)/i.test(inlineStyle))return false;
   current=current.parentElement;
  }
  var owner=node.ownerDocument;
  // Detached DOMParser documents do not have reliable layout metrics.
  if(typeof document==='undefined'||(owner&&owner!==document))return true;
  var view=owner&&owner.defaultView;
  if(!view||!node.getBoundingClientRect)return true;
  var style=view.getComputedStyle(node),rect=node.getBoundingClientRect();
  return style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)!==0&&rect.width>0&&rect.height>0;
 }
 function classifyPage(info){
  info=info||{};
  var path=String(info.path||''),title=String(info.title||''),heading=String(info.headings||info.headingText||''),body=String(info.bodyText||'');
  var search=(path+' '+title+' '+heading+' '+body).toLowerCase();
  var scores=Object.create(null),matched=Object.create(null);
  RULES.forEach(function(rule){
   var score=0,signals=[];
   if(rule.path.test(path)){score+=rule.type==='diagnostics'?8:5;signals.push('مسار الصفحة')}
   if(rule.words.test(title)){score+=4;signals.push('عنوان الصفحة')}
   if(rule.words.test(heading)){score+=3;signals.push('العناوين')}
   if(rule.words.test(body)){score+=1;signals.push('مؤشرات المحتوى')}
   var s=info.signals||{};
   if(rule.type==='diagnostics'&&s.hasDiagnostics)score+=3;
    if(rule.type==='diagnostics'&&s.hasSecurityReview)score+=1;
    if(rule.type==='report'&&s.hasExport&&s.hasDateFilter&&s.hasResultArea)score+=2;
   if(rule.type==='listing'&&s.hasSearch&&s.hasRecordList)score+=2;
   if(rule.type==='form'&&s.hasForm&&s.hasSaveAction)score+=2;
   if(rule.type==='settings'&&s.hasForm&&s.hasSaveAction&&s.hasTabs)score+=2;
   if(rule.type==='dashboard'&&s.cardCount>=2)score+=2;
   if(rule.type==='tool'&&s.hasInputArea&&s.hasRunAction)score+=2;
   if(rule.type==='academy'&&s.hasProgress&&s.hasAssessment)score+=2;
   if(rule.type==='communication'&&s.hasMessageArea&&s.hasComposer)score+=2;
   scores[rule.type]=score;matched[rule.type]=signals;
  });
  var ranked=Object.keys(scores).map(function(type){return{type:type,score:scores[type],signals:matched[type]}}).filter(function(x){return x.score>0}).sort(function(a,b){return b.score-a.score});
  var best=ranked[0],second=ranked[1],type=best&&best.score>=3?best.type:'generic';
  var confidence=type==='generic'?Math.max(.35,best?Math.min(.58,best.score/10):.35):Math.min(.98,best.score/(best.score+(second?second.score:0)+2));
  var result={type:type,label:TYPES[type].label,confidence:Math.round(confidence*100),signals:best&&type!=='generic'?best.signals:[],alternatives:ranked.slice(1,3).map(function(x){return{type:x.type,label:TYPES[x.type].label,score:x.score}}),classificationNote:confidence<.62?'التصنيف مبدئي؛ يلزم تأكيد وظيفة الصفحة قبل اعتماد قائمة المتطلبات.':'التصنيف مدعوم بإشارات من المسار والعناوين وبنية الصفحة.'};
  return result;
 }
 function getSignalSet(doc){
  var buttons=Array.prototype.slice.call(doc.querySelectorAll('button,[role="button"],input[type="submit"],input[type="button"]')).filter(isVisible);
  var buttonLabels=buttons.map(labelOf).filter(Boolean);
  var allLabels=buttonLabels.join(' ');
  var inputs=Array.prototype.slice.call(doc.querySelectorAll('input:not([type="hidden"]),select,textarea')).filter(isVisible);
  var hasDate=has(doc,'input[type="date"],input[type="month"],input[type="week"]')||/تاريخ|الفترة|من تاريخ|إلى تاريخ/.test(allLabels);
  var hasSearch=has(doc,'input[type="search"]')||inputs.some(function(n){return /search|بحث/i.test((n.getAttribute('type')||'')+' '+(n.getAttribute('name')||'')+' '+(n.getAttribute('id')||''))})||/بحث|تصفية|فلترة/.test(allLabels);
  var hasExport=/تصدير|excel|csv|pdf|تحميل التقرير|تنزيل التقرير/i.test(allLabels);
  var hasPrint=/طباعة|print/i.test(allLabels);
  var hasSave=/حفظ|اعتماد|إرسال|تسجيل|تطبيق|إنشاء|submit|save/i.test(allLabels);
  var hasCancel=/إلغاء|رجوع|عودة|إغلاق|cancel|back/i.test(allLabels);
  var hasCreate=/إضافة|جديد|إنشاء|add new|create/i.test(allLabels);
  var hasRun=/تنفيذ|ابدأ|بدء|تحويل|استخراج|احسب|مطابقة|تشغيل|run|convert|calculate/i.test(allLabels);
  var hasAssessment=has(doc,'form')||/اختبار|تقييم|quiz|assessment/i.test(allLabels);
  var hasMessageArea=has(doc,'[role="log"],[role="feed"],.messages,.chat-messages,[class*="message-list"]');
  var hasComposer=has(doc,'textarea,input[type="text"],[contenteditable="true"]');
  var cardCount=visibleCount(doc,'article,.card,[class*="card"],[class*="stat"],[class*="panel"]');
  var formCount=visibleCount(doc,'form'),tableCount=visibleCount(doc,'table,[role="grid"]');
  var listCount=visibleCount(doc,'ul,ol,[role="list"]'),mainCount=visibleCount(doc,'main');
  var bodyText=clean(doc.body&&(doc.body.innerText||doc.body.textContent)||'',4000);
  var contextText=bodyText+' '+allLabels;
  var hasDiagnostics=/مركز ذكاء النظام|الفحص الشامل|نتائج الفحص|تشخيص النظام|فحص الخدمات/.test(contextText);
  var hasSecurityReview=/الأمن السيبراني|مؤشرات أمنية|ترويسات HTTP|مراجعة أمنية|الثغرات/.test(contextText);
  return{
   buttonCount:buttons.length,buttonLabels:buttonLabels.slice(0,30),
   fieldCount:inputs.length,formCount:formCount,tableCount:tableCount,
   listCount:listCount,cardCount:cardCount,mainCount:mainCount,
   hasForm:formCount>0,hasInputArea:inputs.length>0||has(doc,'[contenteditable="true"]'),
   hasHeading:visibleCount(doc,'h1,h2')>0,hasMain:mainCount>0,
   hasSearch:hasSearch,hasDateFilter:hasDate,hasFilter:has(doc,'select')||/تصفية|فلترة/.test(allLabels),
   hasExport:hasExport,hasPrint:hasPrint,hasSaveAction:hasSave,hasCancelAction:hasCancel,hasCreateAction:hasCreate,
   hasRunAction:hasRun||/فحص|مراجعة|تحليل/.test(allLabels),hasRecordList:visibleCount(doc,'table tbody tr,[role="row"],ul li,ol li')>0||cardCount>1,
   hasResultArea:has(doc,'table,[role="grid"],canvas,svg,[class*="result"],[class*="report"]'),
   hasTabs:has(doc,'[role="tab"],[role="tablist"],.tab,.tabs,[class*="tab-"]'),
   hasProgress:has(doc,'progress,[role="progressbar"],[class*="progress"]'),
   hasAssessment:hasAssessment,hasMessageArea:hasMessageArea,hasComposer:hasComposer,
   hasPreview:/معاينة|preview/i.test(allLabels)||has(doc,'[class*="preview"]'),
   hasDiagnostics:hasDiagnostics,hasSecurityReview:hasSecurityReview
  };
 }
 function capabilityReview(type,signals){
  var checks=[];
  function expect(key,label,ok,importance,why){
   checks.push({key:key,label:label,present:!!ok,importance:importance||'مهم',status:ok?'موجود':'يحتاج تحقق',note:ok?'تم العثور على مؤشر لهذه الوظيفة.':(why||'لم يظهر مؤشر واضح في مصدر الصفحة المفحوص.')});
  }
  if(type==='dashboard'){
   expect('mainTitle','عنوان واضح للوحة',signals.hasHeading,'أساسي');
   expect('overview','بطاقات أو مؤشرات ملخصة',signals.cardCount>=2,'مهم','لم يظهر عدد كافٍ من البطاقات أو المؤشرات؛ قد تكون الصفحة تعتمد عرضاً آخر.');
  }else if(type==='diagnostics'){
   expect('scope','نطاق أو معايير الفحص',signals.hasFilter||signals.hasTabs||signals.hasForm||signals.hasRunAction,'أساسي');
   expect('results','منطقة نتائج الفحص',signals.hasResultArea||signals.cardCount>=2||signals.hasRecordList,'أساسي');
   expect('security','مؤشرات المراجعة الأمنية',signals.hasSecurityReview,'مهم','تحقق من أن نتائج الأمن السيبراني تشمل الدليل وحالة التأكيد.');
   expect('export','تصدير التقرير أو طباعته',signals.hasExport||signals.hasPrint,'مهم');
  }else if(type==='listing'){
   expect('list','جدول أو قائمة سجلات',signals.hasRecordList||signals.tableCount>0||signals.listCount>0,'أساسي');
   expect('search','بحث أو تصفية',signals.hasSearch||signals.hasFilter,'مهم','تحقق من وجود طريقة للعثور على سجل محدد.');
   expect('create','إجراء إضافة أو إنشاء',signals.hasCreateAction,'حسب الصلاحية','قد تكون الإضافة متاحة من مسار أو صلاحية أخرى.');
   expect('recordActions','إجراءات السجل',signals.buttonLabels.some(function(x){return /عرض|تفاصيل|تعديل|حذف|view|edit/i.test(x)}),'مهم');
  }else if(type==='form'){
   expect('form','نموذج إدخال',signals.hasForm&&signals.fieldCount>0,'أساسي');
   expect('save','حفظ أو اعتماد أو إرسال',signals.hasSaveAction,'أساسي','قد يكون الحفظ تلقائياً أو ضمن زر أيقوني.');
   expect('cancel','إلغاء أو عودة آمنة',signals.hasCancelAction,'مهم');
  }else if(type==='report'){
   expect('results','منطقة نتائج',signals.hasResultArea||signals.tableCount>0||signals.listCount>0,'أساسي');
   expect('filters','فلاتر أو معايير',signals.hasSearch||signals.hasFilter||signals.hasDateFilter,'مهم');
   expect('export','تصدير أو طباعة',signals.hasExport||signals.hasPrint,'مهم');
  }else if(type==='settings'){
   expect('groups','مجموعات أو تبويبات إعدادات',signals.hasTabs||signals.cardCount>1,'مهم');
   expect('save','حفظ أو تطبيق الإعدادات',signals.hasSaveAction,'أساسي','تحقق مما إذا كانت الإعدادات تحفظ تلقائياً.');
   expect('feedback','رسالة حالة بعد الحفظ',false,'مهم','تحقق يدوياً من وجود رسالة نجاح أو فشل بعد تغيير الإعدادات.');
  }else if(type==='tool'){
   expect('inputs','منطقة إدخال أو اختيار',signals.hasInputArea,'أساسي');
   expect('run','زر تنفيذ واضح',signals.hasRunAction,'أساسي');
   expect('output','منطقة نتائج',signals.hasResultArea,'أساسي');
   expect('resetExport','إعادة ضبط أو تصدير نتيجة',signals.hasCancelAction||signals.hasExport,'اختياري');
  }else if(type==='academy'){
   expect('learningContent','محتوى أو قائمة تعلم',signals.hasRecordList||signals.cardCount>1||signals.hasForm,'أساسي');
   expect('progress','مؤشر تقدم',signals.hasProgress,'مهم');
   expect('assessment','اختبار أو تقييم',signals.hasAssessment,'مهم');
  }else if(type==='communication'){
   expect('messages','منطقة عرض الرسائل',signals.hasMessageArea,'أساسي');
   expect('composer','محرر رسالة',signals.hasComposer,'أساسي');
   expect('send','زر إرسال',signals.buttonLabels.some(function(x){return /إرسال|send/i.test(x)}),'أساسي');
  }else if(type==='content'){
   expect('editor','محرر أو حقول محتوى',signals.hasInputArea||signals.hasForm,'أساسي');
   expect('preview','معاينة',signals.hasPreview,'مهم');
   expect('save','حفظ أو نشر',signals.hasSaveAction,'أساسي');
  }else if(type==='auth'){
   expect('credentials','حقول اعتماد',signals.fieldCount>0,'أساسي');
   expect('submit','إجراء دخول أو استرداد',signals.hasSaveAction||signals.hasRunAction,'أساسي');
  }else{
   expect('heading','عنوان رئيسي واضح',signals.hasHeading,'أساسي');
   expect('main','منطقة محتوى رئيسية',signals.hasMain,'أساسي');
  }
  var missing=checks.filter(function(x){return !x.present});
  return{checks:checks,possibleGaps:missing.map(function(x){return{key:x.key,label:x.label,importance:x.importance,note:x.note,confirmationRequired:true}}),disclaimer:'هذه مؤشرات استدلالية من بنية الصفحة الحالية أو مصدر HTML؛ لا تعتبر الوظيفة مفقودة قبل التأكد من المحتوى الديناميكي والصلاحيات.'};
 }
 function geometry(node){
  if(!node||!node.getBoundingClientRect)return null;
  var r=node.getBoundingClientRect();
  return{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)};
 }
 function profileDocument(doc,options){
  options=options||{};
  var headings=Array.prototype.slice.call(doc.querySelectorAll('h1,h2,h3')).filter(isVisible).slice(0,35).map(labelOf).filter(Boolean);
  var title=options.title||doc.title||'';
  var signals=getSignalSet(doc);
  var bodyText=clean(doc.body&&(doc.body.innerText||doc.body.textContent)||'',4000);
  var classification=classifyPage({path:options.path||'',title:title,headings:headings.join(' '),bodyText:bodyText,signals:signals});
  var landmarkSelectors=['header','nav','aside','main','footer'];
  var landmarks={};landmarkSelectors.forEach(function(sel){landmarks[sel]=visibleCount(doc,sel)});
  var buttons=Array.prototype.slice.call(doc.querySelectorAll('button,[role="button"],input[type="submit"],input[type="button"]')).filter(isVisible);
  var actionGroupNodes=[];
  var actionSelector='[class*="action"],[class*="toolbar"],[class*="button-group"],[class*="form-footer"],[class*="actions"]';
  buttons.forEach(function(n){
   var parent=n.closest(actionSelector);
   if(!parent)return;
   var group=actionGroupNodes.find(function(item){return item.node===parent});
   if(!group){
    var className=String(parent.className||'').split(/\s+/).filter(Boolean)[0]||parent.tagName.toLowerCase();
    group={node:parent,label:parent.id?'#'+parent.id:'.'+className,count:0,heights:[]};
    actionGroupNodes.push(group);
   }
   group.count++;
   var box=geometry(n);if(box&&box.height>0)group.heights.push(box.height);
  });
  var actionGroups=actionGroupNodes.map(function(group){
   var spread=group.heights.length>1?Math.max.apply(Math,group.heights)-Math.min.apply(Math,group.heights):0;
   return{group:group.label,count:group.count,buttonHeightSpread:spread};
  });
  var heightSpread=actionGroups.reduce(function(max,group){return Math.max(max,group.buttonHeightSpread||0)},0);
  var unevenGroup=actionGroups.find(function(group){return group.buttonHeightSpread>8});
  var zones=[];
  ['header','nav','aside','main','footer'].forEach(function(sel){Array.prototype.slice.call(doc.querySelectorAll(sel)).filter(isVisible).slice(0,5).forEach(function(n){zones.push({region:sel,label:labelOf(n.querySelector('h1,h2,h3')||n)||sel,selector:n.id?'#'+n.id:sel,geometry:geometry(n)})})});
  var componentInventory={landmarks:landmarks,forms:signals.formCount,fields:signals.fieldCount,buttons:signals.buttonCount,buttonLabels:signals.buttonLabels,tables:signals.tableCount,lists:signals.listCount,cards:signals.cardCount,tabs:signals.hasTabs?1:0,progressIndicators:signals.hasProgress?1:0,images:visibleCount(doc,'img'),dialogs:visibleCount(doc,'[role="dialog"],dialog')};
  var layout={buttonCount:buttons.length,buttonHeightSpread:heightSpread,actionGroups:actionGroups,zones:zones,consistencyNotes:[]};
  if(unevenGroup)layout.consistencyNotes.push('توجد فروق في ارتفاع أزرار داخل مجموعة الإجراءات '+unevenGroup.group+' بمقدار '+unevenGroup.buttonHeightSpread+'px؛ راجع أزرار هذه المجموعة فقط.');
  if(buttons.length>=4&&actionGroupNodes.length===0)layout.consistencyNotes.push('توجد أزرار متعددة دون حاوية إجراء واضحة؛ تحقق من تجميع الإجراءات المرتبطة في شريط واحد.');
  if(landmarks.main>1)layout.consistencyNotes.push('تم العثور على أكثر من منطقة main؛ راجع العنصر الإضافي وتأكد من دلالة المناطق.');
  var caps=capabilityReview(classification.type,signals);
  return{
   path:options.path||'',title:clean(title,140),source:options.source||'static-html',
   classification:classification,components:componentInventory,signals:signals,
   capabilityReview:caps,layout:layout,
   note:options.source==='runtime'?'تحليل من DOM الصفحة بعد تشغيلها.':'تحليل مبدئي من HTML المصدر؛ قد لا تشمل النتائج الواجهات التي تظهر بعد تسجيل الدخول أو تحميل البيانات.'
  };
 }
 function buildLayoutPlan(profile){
  profile=profile||{};
  var type=profile.classification&&profile.classification.type||'generic';
  var data=TYPES[type]||TYPES.generic;
  var notes=(profile.layout&&profile.layout.consistencyNotes||[]).slice();
  var groups=[];
  if(type==='diagnostics'){groups.push('افصل حالة الخدمات عن نتائج الفحص الأمني والتصنيف الوظيفي حتى لا تختلط مؤشرات الجاهزية بالملاحظات.');groups.push('اعرض دليل كل ملاحظة ودرجة الثقة وحالة التحقق بجوار التوصية.')}
  if(profile.signals&&profile.signals.hasSaveAction)groups.push('ضع إجراء الحفظ أو الاعتماد في موضع ثابت وواضح أسفل مجموعة العمل.');
  if(profile.signals&&profile.signals.hasCancelAction)groups.push('اجمع الإلغاء والعودة مع الإجراءات الثانوية، وافصلها بصرياً عن الإجراء الأساسي.');
  if(profile.signals&&profile.signals.hasExport)groups.push('اجمع التصدير والطباعة في مجموعة إجراءات التقرير ولا تخلطها مع تعديل البيانات.');
  if(profile.signals&&profile.signals.hasSearch)groups.push('ضع البحث والتصفية قرب عنوان القائمة وقبل النتائج مباشرة.');
  if(profile.signals&&profile.signals.hasCreateAction)groups.push('ضع الإضافة أو الإنشاء ضمن شريط عنوان القائمة وبصلاحية المستخدم فقط.');
  if(!groups.length)groups.push('حدد الإجراء الأساسي للصفحة ثم اجمع الإجراءات الثانوية في شريط واحد.');
  return{type:type,typeLabel:data.label,orderedZones:data.zones.slice(),actionOrganization:groups,consistencyNotes:notes,mode:'proposal-only',disclaimer:'مخطط استرشادي لا ينقل العناصر ولا يغير CSS أو HTML. يجب اعتماد التخطيط بعد مراجعة طبيعة العمل والصلاحيات.'};
 }
 function headerValue(headers,name){
  if(!headers)return '';
  if(typeof headers.get==='function')return headers.get(name)||'';
  var key=Object.keys(headers).find(function(k){return k.toLowerCase()===name.toLowerCase()});
  return key?String(headers[key]||''):'';
 }
 function auditClientScript(source,filePath){
  source=String(source||'');
  var findings=[],lines=source.split(/\r?\n/),secretLines=[],dynamicLines=[],htmlLines=[],writeLines=[],htmlMatchCount=0;
  lines.forEach(function(line,index){
   var lineNumber=index+1;
   if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bAKIA[0-9A-Z]{16}\b|\b(?:gh[pousr]_[A-Za-z0-9]{25,}|sk_(?:live|test)_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]{20,})\b/.test(line))secretLines.push(lineNumber);
   if(/\b(?:eval\s*\(|new\s+Function\s*\()/.test(line))dynamicLines.push(lineNumber);
   var htmlPattern=/\b(?:innerHTML|outerHTML)\s*=|\binsertAdjacentHTML\s*\(/g,htmlMatch;
   while((htmlMatch=htmlPattern.exec(line))){htmlLines.push(lineNumber);htmlMatchCount++;}
   if(/\bdocument\.write\s*\(/.test(line))writeLines.push(lineNumber);
  });
  function add(id,severity,title,positions,evidence,recommendation,confidence,totalMatches){
   if(!positions.length)return;
   var uniqueLines=positions.filter(function(value,index,array){return array.indexOf(value)===index});
   var shownLines=uniqueLines.slice(0,20),total=Number.isFinite(totalMatches)?totalMatches:positions.length;
   findings.push({
    id:id,severity:severity,title:title,
    evidence:evidence+' · الملف: '+String(filePath||'غير محدد')+' · إجمالي المواضع: '+total+' · الأسطر: '+shownLines.join('، ')+(uniqueLines.length>shownLines.length?' · عُرضت أول '+shownLines.length+' أسطر من '+uniqueLines.length:''),
    recommendation:recommendation,confidence:confidence||'منخفضة',status:'مرشح مراجعة ساكنة',confirmed:false,
    matchCount:total,lineNumbers:shownLines,truncated:uniqueLines.length>shownLines.length,
    files:[{file:String(filePath||'غير محدد'),count:total,lines:shownLines,truncated:uniqueLines.length>shownLines.length}]
   });
  }
  add('SEC-HARDCODED-SECRET','high','نمط سر أو مفتاح خاص محتمل داخل ملف واجهة',secretLines,'تطابق نمطاً معروفاً لقيمة سرية محتملة؛ لم تُدرج القيمة في التقرير.','راجع السطر من مستودع خاص، وانقل الأسرار إلى متغيرات بيئة الخادم مع تدوير أي سر حقيقي تم كشفه.', 'متوسطة');
  add('SEC-DYNAMIC-CODE','medium','استدعاء تنفيذ شيفرة ديناميكية يحتاج مراجعة',dynamicLines,'تم رصد eval أو Function في موضع من الشيفرة؛ وجوده وحده لا يثبت قابلية الاستغلال.','تجنب تنفيذ نصوص ديناميكية غير موثوقة، واستبدلها بمسارات محددة وآمنة عند الإمكان.', 'متوسطة');
  add('SEC-HTML-SINK','info','مواضع إدراج HTML تحتاج مراجعة مصدر البيانات',htmlLines,'تم رصد واجهات إدراج HTML؛ الأعداد والأسطر أدناه تمثل مواضع الرصد الساكن لا ثغرات مؤكدة. لم يتم تتبع مصدر البيانات أو تنقيتها.','تحقق من ترميز أو تنقية أي بيانات غير موثوقة قبل إدراجها، واستخدم textContent عندما يكفي.','منخفضة',htmlMatchCount);
  add('SEC-DOCUMENT-WRITE','low','استخدام document.write يحتاج مراجعة',writeLines,'تم رصد document.write في ملف الواجهة.','استبدل document.write بإنشاء عناصر DOM عند الإمكان، وراجع توقيت التنفيذ ومصدر المحتوى.', 'منخفضة');
  return{file:String(filePath||''),findings:findings,scannedLines:lines.length,disclaimer:'تحليل أنماط ساكن فقط؛ لا يتتبع تدفق البيانات ولا يثبت وجود XSS أو كشف سر. لم تُنسخ القيم المطابقة إلى التقرير.'};
 }
 function auditSecurityDocument(doc,headers,pageUrl){
  var findings=[],url;
  try{url=new URL(pageUrl||'https://example.invalid')}catch(ignore){url={protocol:'https:',origin:''}}
  function issue(id,severity,title,evidence,recommendation,confidence){
   findings.push({id:id,severity:severity,title:title,evidence:evidence,recommendation:recommendation,confidence:confidence||'متوسطة',status:'مراجعة يدوية لازمة',confirmed:false});
  }
  var hasEnforcingCsp=!!headerValue(headers,'content-security-policy');
  var hasReportOnlyCsp=!!headerValue(headers,'content-security-policy-report-only');
  var headerRules=[
   ['x-content-type-options','low','رأس X-Content-Type-Options غير ظاهر','لم يظهر nosniff ضمن ترويسات الاستجابة.','أضف X-Content-Type-Options: nosniff بعد التأكد من أنواع المحتوى.'],
   ['referrer-policy','low','سياسة Referrer-Policy غير ظاهرة','لم يتم رصد سياسة واضحة للتحكم في بيانات Referrer.','حدد سياسة تقلل مشاركة عنوان الصفحة عند الانتقال إلى مواقع خارجية.'],
   ['permissions-policy','info','سياسة Permissions-Policy غير ظاهرة','لم يتم رصد سياسة لتقييد ميزات المتصفح غير المستخدمة.','راجع تقييد الكاميرا والميكروفون والموقع الجغرافي بحسب الحاجة.']
  ];
  headerRules.forEach(function(rule){if(!headerValue(headers,rule[0]))issue('SEC-HEADER-'+rule[0],rule[1],rule[2],rule[3],rule[4],'منخفضة')});
  if(!hasEnforcingCsp){
   if(hasReportOnlyCsp){
    issue('SEC-HEADER-content-security-policy-report-only','info','سياسة Content-Security-Policy في وضع المراقبة فقط',
     'تم رصد Content-Security-Policy-Report-Only؛ يرصد المتصفح المخالفات دون حظر الموارد أو السكربتات.',
     'راجع تقارير المخالفات واختبر تسجيل الدخول والأدوات، ثم قرر الانتقال إلى CSP إلزامية بعد معالجة التعارضات.',
     'مرتفعة');
   }else{
    issue('SEC-HEADER-content-security-policy','low','سياسة Content-Security-Policy غير ظاهرة في الاستجابة',
     'لم يظهر رأس CSP أو رأس CSP-Report-Only في الاستجابة التي أمكن للمتصفح قراءتها.',
     'راجع سياسة CSP في إعدادات Worker/الاستضافة، وابدأ بسياسة تقرير قبل فرضها على الإنتاج.',
     'منخفضة');
   }
  }
  if(url.protocol==='https:'&&!headerValue(headers,'strict-transport-security'))issue('SEC-HEADER-HSTS','low','رأس HSTS غير ظاهر','لم يتم رصد Strict-Transport-Security من استجابة HTTPS الحالية.','راجع إعداد HSTS في النطاق بعد التأكد من أن جميع المسارات الفرعية تعمل عبر HTTPS.','منخفضة');
  if(doc&&doc.querySelectorAll){
   var mixed=Array.prototype.slice.call(doc.querySelectorAll('[src],[href],[action]')).filter(function(n){
    var raw=n.getAttribute('src')||n.getAttribute('href')||n.getAttribute('action')||'';
    try{return /^http:/i.test(raw)&&url.protocol==='https:'}catch(ignore){return false}
   });
   if(mixed.length)issue('SEC-MIXED-CONTENT','high','موارد HTTP داخل صفحة HTTPS',mixed.length+' عنصر يشير إلى مورد غير مشفر عبر HTTP.','حوّل الموارد إلى HTTPS أو استضفها محلياً، ثم تحقق من سلامة المورد.', 'متوسطة');
   var unsafe=Array.prototype.slice.call(doc.querySelectorAll('a[href]')).filter(function(n){return /^\s*javascript:/i.test(n.getAttribute('href')||'')});
   if(unsafe.length)issue('SEC-JAVASCRIPT-URL','medium','رابط يستخدم javascript: URL',unsafe.length+' رابط يستخدم مخطط javascript:.','استبدل الرابط بزر حقيقي أو معالج حدث آمن، وتحقق من مصدر البيانات.', 'متوسطة');
   var blank=Array.prototype.slice.call(doc.querySelectorAll('a[target="_blank"]')).filter(function(n){return !/\bnoopener\b/i.test(n.getAttribute('rel')||'')});
   if(blank.length)issue('SEC-TARGET-BLANK','low','روابط تفتح نافذة جديدة دون noopener',blank.length+' رابط target=_blank لا يعلن rel=noopener.','أضف rel="noopener noreferrer" للروابط التي تفتح نافذة جديدة.', 'متوسطة');
   var passwordGet=Array.prototype.slice.call(doc.querySelectorAll('form')).filter(function(form){
    return form.querySelector('input[type="password"]')&&String(form.getAttribute('method')||'get').toLowerCase()==='get';
   });
   if(passwordGet.length)issue('SEC-PASSWORD-GET','high','نموذج كلمة مرور يستخدم GET',passwordGet.length+' نموذج يحتوي حقلاً لكلمة مرور ويستخدم طريقة GET، وقد يضع البيانات ضمن عنوان الطلب.','استخدم POST عبر HTTPS، وتأكد من عدم تسجيل كلمات المرور في العناوين أو السجلات.', 'مرتفعة');
   var externalForms=Array.prototype.slice.call(doc.querySelectorAll('form[action]')).filter(function(form){
    try{return new URL(form.getAttribute('action'),url.href).origin!==url.origin}catch(ignore){return true}
   });
   if(externalForms.length)issue('SEC-EXTERNAL-FORM','medium','نموذج يرسل البيانات إلى نطاق خارجي',externalForms.length+' نموذجاً يحدد وجهة إرسال خارج النطاق الحالي.','تحقق من أن الوجهة معتمدة، وأن البيانات المرسلة محدودة ومحمية.', 'متوسطة');
   var inlineHandlers=count(doc,'[onclick],[onchange],[onsubmit],[onload],[onerror]');
   if(inlineHandlers)issue('SEC-INLINE-HANDLERS','info','معالجات أحداث مضمّنة تحتاج مراجعة','تم رصد '+inlineHandlers+' عنصراً بمعالجات أحداث HTML مضمّنة؛ هذا مؤشر مراجعة وليس إثبات ثغرة.','فضّل addEventListener مع التحقق من المدخلات ومراجعة مصادر البيانات.', 'منخفضة');
   var inlineScripts=Array.prototype.slice.call(doc.querySelectorAll('script:not([src])')).map(function(n){return n.textContent||''}).join('\n');
   var sinks=(inlineScripts.match(/\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/g)||[]).length;
   if(sinks)issue('SEC-DOM-SINK-REVIEW','info','نقاط إدراج HTML ديناميكي تحتاج مراجعة','تم رصد '+sinks+' مرجعاً إلى واجهات إدراج HTML داخل السكربتات المضمنة. لا يثبت ذلك وجود XSS دون تتبع مصدر البيانات ومعالجتها.','راجع أن أي قيمة غير موثوقة تمر بترميز أو تنقية مناسبة قبل إدراجها في DOM.', 'منخفضة');
  }
  return{page:pageUrl||'',findings:findings,headers:{csp:hasEnforcingCsp,cspReportOnly:hasReportOnlyCsp,cspMode:hasEnforcingCsp?'enforced':hasReportOnlyCsp?'report-only':'absent',hsts:!!headerValue(headers,'strict-transport-security'),nosniff:!!headerValue(headers,'x-content-type-options'),referrerPolicy:!!headerValue(headers,'referrer-policy'),permissionsPolicy:!!headerValue(headers,'permissions-policy')},disclaimer:'هذه مؤشرات فحص ساكن غير تدخلي وليست إثباتاً نهائياً لوجود ثغرة أو خلو النظام منها؛ يلزم فحص الإعدادات وتدفق البيانات يدوياً.'};
 }
 return{
  version:1,types:TYPES,classifyPage:classifyPage,profileDocument:profileDocument,
  capabilityReview:capabilityReview,buildLayoutPlan:buildLayoutPlan,
  auditSecurityDocument:auditSecurityDocument,auditClientScript:auditClientScript
 };
});