/* Vision analysis and human-reviewed repair proposals. Nothing is auto-applied or persisted. */
(function(){
'use strict';
var D=document,$=function(id){return D.getElementById(id)};
var proposals=[],report=null,selectedFile=null,previewUrl='',serial=0,layoutProposal=null,layoutDevice='desktop';
var labels={high:'مرتفع',medium:'متوسط',low:'منخفض',info:'معلومة'};
function setStatus(value,bad){var box=$('si-ai-status');if(!box)return;box.textContent=value;box.classList.toggle('is-error',!!bad)}
function make(tag,cls,value){var node=D.createElement(tag);if(cls)node.className=cls;if(value!==undefined)node.textContent=String(value);return node}
function safeText(value,max){return String(value==null?'':value).trim().slice(0,max||2000)}
function parseJson(value){
 var raw=String(value||'').trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'');
 try{return JSON.parse(raw)}catch(ignore){}
 var start=raw.indexOf('{'),end=raw.lastIndexOf('}');
 if(start>=0&&end>start){try{return JSON.parse(raw.slice(start,end+1))}catch(ignore){}}
 throw new Error('لم أستطع قراءة تقرير التحليل المنظم. أعد المحاولة بصورة أوضح.');
}
function createProposal(input,source){
 var item={
  id:'proposal-'+(++serial),
  source:source||'diagnostics',
  title:safeText(input.title||input.name||'مقترح تحسين',180),
  file:safeText(input.file||input.path||input.targetFile||'يحتاج تحديد الملف',240),
  reason:safeText(input.reason||input.rationale||input.description||'تحسين موصى به بناءً على نتيجة الفحص.',1400),
  change:safeText(input.change||input.proposedChange||input.action||input.recommendation||'راجع العنصر ونفذ التحسين بعد التحقق.',1800),
  risk:safeText(input.risk||'متوسط — اختبر التعديل على نسخة معزولة أولاً.',500),
  patch:safeText(input.patch||input.codePatch||'',9000),
  severity:['high','medium','low','info'].includes(input.severity)?input.severity:'medium',
  review:'pending'
 };
 proposals.push(item);return item;
}
function render(){
 var box=$('si-repair-list');if(!box)return;box.textContent='';
 var count=$('si-repair-count');
 var approved=proposals.filter(function(p){return p.review==='approved'}).length+(layoutProposal&&layoutProposal.review==='approved'?1:0);
 var total=proposals.length+(layoutProposal?1:0);
 if(count)count.textContent=total?total+' مقترح · '+approved+' معتمد للمراجعة':'لا توجد مقترحات';
 $('si-export-repair-plan').disabled=!approved;
 $('si-export-all-proposals').disabled=!total;
 if(!proposals.length){box.appendChild(make('div','si-empty','لم تظهر مقترحات بعد.'));return}
 proposals.forEach(function(item){
  var card=make('article','si-repair-card');card.dataset.review=item.review;
  var head=make('div','si-repair-card-head');
  head.appendChild(make('strong','',item.title));
  var meta=make('div','si-repair-meta');
  meta.appendChild(make('span','si-repair-tag',labels[item.severity]||'متوسط'));
  meta.appendChild(make('span','si-repair-tag',item.source==='vision'?'تحليل بصري':'تشخيص آلي'));
  meta.appendChild(make('span','si-repair-tag',item.review==='approved'?'معتمد للمراجعة':item.review==='rejected'?'مرفوض':'بانتظار المراجعة'));
  head.appendChild(meta);card.appendChild(head);
  card.appendChild(make('p','', 'الملف المقترح: '+item.file));
  card.appendChild(make('p','', 'سبب المقترح: '+item.reason));
  card.appendChild(make('p','', 'التغيير المقترح: '+item.change));
  card.appendChild(make('p','', 'تقييم المخاطر: '+item.risk));
  if(item.patch)card.appendChild(make('pre','si-repair-code',item.patch));
  var actions=make('div','si-repair-card-actions');
  if(item.review==='pending'){
   var approve=make('button','si-btn primary','اعتماد ضمن خطة المراجعة');
   approve.type='button';approve.addEventListener('click',function(){item.review='approved';render()});
   var reject=make('button','si-btn secondary','رفض المقترح');
   reject.type='button';reject.addEventListener('click',function(){item.review='rejected';render()});
   actions.append(approve,reject);
  }else{
   var reset=make('button','si-btn secondary','إعادة للمراجعة');reset.type='button';
   reset.addEventListener('click',function(){item.review='pending';render()});actions.appendChild(reset);
  }
  if(item.patch){
   var copy=make('button','si-btn secondary','نسخ التغيير المقترح');copy.type='button';
   copy.addEventListener('click',async function(){
    try{await navigator.clipboard.writeText(item.patch);setStatus('تم نسخ نص التغيير المقترح. لم يتم تطبيقه.',false)}
    catch(ignore){setStatus('تعذّر النسخ التلقائي. يمكنك تحديد النص ونسخه يدوياً.',true)}
   });actions.appendChild(copy);
  }
  card.appendChild(actions);box.appendChild(card);
 });
}
function addFindingProposals(value){
 report=value||null;
 if(!report||!Array.isArray(report.findings))return;
 proposals=proposals.filter(function(p){return p.source!=='diagnostics'});
 report.findings.forEach(function(item){
  if(item.severity==='info')return;
  createProposal({
   title:item.title,
   file:item.page||'يحتاج تحديد الملف من مصدر المشكلة',
   reason:item.message,
   change:item.recommendation||'افحص الجزء المرتبط بالملاحظة وأصلح السبب بعد إعادة إنتاجه في المختبر.',
   severity:item.severity,
   risk:item.severity==='high'?'مرتفع: راجع الصلاحيات والبيانات قبل أي تغيير.':'متوسط: اختبر التغيير في بيئة معزولة.'
  },'diagnostics');
 });
 render();
}
function normalizeLayout(raw,data){
 if(!raw||typeof raw!=='object')return null;
 var kinds=['summary','actions','filters','table','cards','form','details','activity','list'];
 var sections=Array.isArray(raw.sections)?raw.sections.slice(0,8).map(function(section,index){
  section=section&&typeof section==='object'?section:{};
  var kind=kinds.includes(section.kind)?section.kind:'cards';
  var items=Array.isArray(section.items)?section.items.slice(0,6).map(function(item){return safeText(typeof item==='object'?(item.label||item.name||item.title):item,100)}).filter(Boolean):[];
  return{kind:kind,title:safeText(section.title||('القسم '+(index+1)),120),description:safeText(section.description||'',300),items:items};
 }).filter(function(section){return section.title||section.items.length}):[];
 if(!sections.length)return null;
 var pageTypes=['dashboard','listing','form','report','tool','profile','other'];
 return{
  pageTitle:safeText(raw.pageTitle||raw.title||(data&&data.summary)||'تصميم الصفحة المقترح',140),
  pageType:pageTypes.includes(raw.pageType)?raw.pageType:'other',
  description:safeText(raw.description||raw.subtitle||'ترتيب حديث يحافظ على وظائف الصفحة وحقولها.',400),
  primaryAction:safeText(raw.primaryAction||'الإجراء الرئيسي',80),
  secondaryActions:Array.isArray(raw.secondaryActions)?raw.secondaryActions.slice(0,4).map(function(x){return safeText(x,70)}).filter(Boolean):[],
  sections:sections,review:'pending'
 };
}
function mockSection(section){
 var card=make('section','si-mock-section');
 card.appendChild(make('div','si-mock-section-head',section.title));
 if(section.description)card.appendChild(make('p','si-mock-description',section.description));
 var items=section.items.length?section.items:['محتوى هذا القسم'];
 if(section.kind==='summary'){
  var metrics=make('div','si-mock-metrics');
  items.slice(0,4).forEach(function(item){var metric=make('article','si-mock-metric');metric.appendChild(make('small','',item));metric.appendChild(make('strong','','—'));metric.appendChild(make('span','','قيمة تعرض من بيانات الصفحة'));metrics.appendChild(metric)});
  card.appendChild(metrics);
 }else if(section.kind==='filters'){
  var filters=make('div','si-mock-filter-list');items.forEach(function(item){filters.appendChild(make('span','si-mock-chip',item))});card.appendChild(filters);
 }else if(section.kind==='form'){
  var form=make('div','si-mock-form-grid');items.forEach(function(item){var field=make('div','si-mock-field');field.appendChild(make('small','',item));field.appendChild(make('i','',''));form.appendChild(field)});card.appendChild(form);
 }else if(section.kind==='table'){
  var table=make('div','si-mock-table');var heading=make('div','si-mock-table-row is-head');items.slice(0,4).forEach(function(item){heading.appendChild(make('span','',item))});table.appendChild(heading);
  for(var i=0;i<2;i++){var row=make('div','si-mock-table-row');items.slice(0,4).forEach(function(){row.appendChild(make('span','si-mock-cell-placeholder','—'))});table.appendChild(row)}card.appendChild(table);
 }else if(section.kind==='actions'){
  var actions=make('div','si-mock-action-list');items.forEach(function(item){actions.appendChild(make('span','si-mock-action-item',item))});card.appendChild(actions);
 }else{
  var list=make('div','si-mock-content-list');items.forEach(function(item){var line=make('div','si-mock-content-item');line.appendChild(make('i','si-mock-dot',''));line.appendChild(make('span','',item));line.appendChild(make('small','','—'));list.appendChild(line)});card.appendChild(list);
 }
 return card;
}
function drawMockLayout(parent,layout){
 var frame=make('div','si-mock-frame');frame.dataset.device=layoutDevice;
 var bar=make('div','si-mock-appbar');bar.appendChild(make('span','si-mock-brand-mark','م'));bar.appendChild(make('span','si-mock-app-name','مركز الأدوات'));
 bar.appendChild(make('span','si-mock-app-status','واجهة مقترحة · بيانات توضيحية'));
 var main=make('div','si-mock-main');
 var intro=make('div','si-mock-intro');var copy=make('div','');copy.appendChild(make('h3','',layout.pageTitle));copy.appendChild(make('p','',layout.description));intro.appendChild(copy);
 var actions=make('div','si-mock-primary-actions');actions.appendChild(make('span','si-mock-primary-action',layout.primaryAction));
 layout.secondaryActions.forEach(function(item){actions.appendChild(make('span','si-mock-secondary-action',item))});intro.appendChild(actions);main.appendChild(intro);
 var sideLayout=make('div','si-mock-workspace');var content=make('div','si-mock-sections');
 layout.sections.forEach(function(section){content.appendChild(mockSection(section))});
 sideLayout.appendChild(content);var side=make('aside','si-mock-side');side.appendChild(make('strong','','تنقل الصفحة'));
 ['نظرة عامة','البيانات الرئيسية','التفاصيل','التقارير'].forEach(function(item,index){side.appendChild(make('span',index===0?'is-active':'',item))});
 sideLayout.appendChild(side);main.appendChild(sideLayout);frame.append(bar,main);parent.appendChild(frame);
}
function renderLayoutPreview(){
 var host=$('si-ai-layout-preview');if(!host)return;host.textContent='';
 if(!layoutProposal){host.hidden=true;return}host.hidden=false;
 var heading=make('div','si-ai-layout-head');var title=make('div','');title.appendChild(make('span','si-section-kicker','VISUAL PAGE REDESIGN'));
 title.appendChild(make('h3','','معاينة التصميم قبل الاعتماد'));
 title.appendChild(make('p','','مقارنة مباشرة: الصورة الحالية مقابل ترتيب مقترح. هذه المعاينة لا تغيّر الصفحة الحقيقية.'));
 heading.appendChild(title);heading.appendChild(make('span','si-ai-review-state',layoutProposal.review==='approved'?'معتمد ضمن الخطة':layoutProposal.review==='rejected'?'مرفوض':'بانتظار قرارك'));
 host.appendChild(heading);
 var compare=make('div','si-ai-compare');
 var before=make('article','si-ai-compare-pane');before.appendChild(make('div','si-ai-pane-title','قبل · الصفحة الحالية'));
 if(previewUrl){var img=make('img');img.src=previewUrl;img.alt='لقطة الصفحة الأصلية للمقارنة';before.appendChild(img)}else before.appendChild(make('div','si-empty','لا توجد لقطة أصلية متاحة.'));
 compare.appendChild(before);
 var after=make('article','si-ai-compare-pane');after.appendChild(make('div','si-ai-pane-title','بعد · التصميم المقترح'));
 var controls=make('div','si-ai-device-controls');[['desktop','حاسوب'],['tablet','لوحي'],['mobile','هاتف']].forEach(function(choice){var button=make('button','si-ai-device-button',choice[1]);button.type='button';button.setAttribute('aria-pressed',String(layoutDevice===choice[0]));button.addEventListener('click',function(){layoutDevice=choice[0];renderLayoutPreview()});controls.appendChild(button)});
 after.appendChild(controls);var mock=make('div','si-mock-stage');drawMockLayout(mock,layoutProposal);after.appendChild(mock);compare.appendChild(after);
 host.appendChild(compare);
 var note=make('p','si-ai-layout-note','ملاحظة: العلامات والقيم داخل النموذج توضيحية فقط؛ لا تُنشأ سجلات أو بيانات فعلية، ولا تُنفذ الأزرار في المعاينة.');host.appendChild(note);
 var decision=make('div','si-ai-layout-decision');
 if(layoutProposal.review==='pending'){
  var approve=make('button','si-btn primary','اعتماد التصميم ضمن خطة المراجعة');approve.type='button';approve.addEventListener('click',function(){layoutProposal.review='approved';renderLayoutPreview();render()});
  var reject=make('button','si-btn secondary','رفض التصميم');reject.type='button';reject.addEventListener('click',function(){layoutProposal.review='rejected';renderLayoutPreview();render()});decision.append(approve,reject);
 }else{
  var reset=make('button','si-btn secondary','إعادة للمراجعة');reset.type='button';reset.addEventListener('click',function(){layoutProposal.review='pending';renderLayoutPreview();render()});decision.appendChild(reset);
 }
 host.appendChild(decision);
}
function renderAiResult(data){
 var box=$('si-ai-results');box.textContent='';box.hidden=false;
 var first=make('article','si-ai-result-card');
 first.appendChild(make('strong','',safeText(data.summary||data.overallAssessment||'اكتمل تحليل الصورة.',400)));
 first.appendChild(make('p','',safeText(data.visualAssessment||data.observationsSummary||'راجع المقترحات التالية قبل أي تنفيذ.',1200)));
 box.appendChild(first);
 var observations=Array.isArray(data.observations)?data.observations:Array.isArray(data.findings)?data.findings:[];
 observations.slice(0,12).forEach(function(item){
  var node=make('article','si-ai-result-card');
  node.appendChild(make('strong','',safeText(item.title||item.name||'ملاحظة بصرية',160)));
  node.appendChild(make('p','',safeText(item.details||item.description||item.message||'',1000)));
  box.appendChild(node);
 });
 var changes=Array.isArray(data.proposedChanges)?data.proposedChanges:Array.isArray(data.proposed_changes)?data.proposed_changes:Array.isArray(data.changes)?data.changes:[];
 changes.slice(0,12).forEach(function(item){createProposal(item,'vision')});
 var rawLayout=data.proposedLayout||data.proposed_layout||data.layoutPlan||data.layout;
 layoutProposal=normalizeLayout(rawLayout,data);layoutDevice='desktop';
 renderLayoutPreview();render();
}
function selectFile(file){
 selectedFile=null;layoutProposal=null;renderLayoutPreview();
 var previousResults=$('si-ai-results');if(previousResults){previousResults.hidden=true;previousResults.textContent=''}
 if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=''}
 $('si-ai-image-preview').hidden=true;$('si-ai-image-preview').textContent='';
 $('si-ai-analyze').disabled=true;
 if(!file){$('si-ai-image-name').textContent='لم يتم اختيار صورة';return}
 var allowed=['image/png','image/jpeg','image/webp'];
 if(!allowed.includes(file.type)){setStatus('نوع الملف غير مدعوم. اختر PNG أو JPG أو WebP.',true);return}
 if(file.size>5*1024*1024){setStatus('حجم الصورة يتجاوز 5 ميجابايت. اختر صورة أصغر.',true);return}
 selectedFile=file;$('si-ai-image-name').textContent=file.name+' · '+Math.ceil(file.size/1024)+' كيلوبايت';
 previewUrl=URL.createObjectURL(file);
 var img=make('img');img.src=previewUrl;img.alt='معاينة لقطة الشاشة المختارة';
 $('si-ai-image-preview').appendChild(img);$('si-ai-image-preview').hidden=false;
 $('si-ai-analyze').disabled=false;
 setStatus('الصورة جاهزة. لن تُرسل إلا بعد ضغط زر التحليل.',false);
}
function toBase64(file){
 return new Promise(function(resolve,reject){
  var reader=new FileReader();
  reader.onload=function(){var value=String(reader.result||'');var at=value.indexOf(',');if(at<0){reject(new Error('تعذر تجهيز الصورة للتحليل.'));return}resolve(value.slice(at+1))};
  reader.onerror=function(){reject(new Error('تعذر قراءة الصورة المحددة.'))};
  reader.readAsDataURL(file);
 });
}
async function analyzeImage(){
 if(!selectedFile)return;
 if(!window.AI||typeof window.AI.ask!=='function'){
  setStatus('محرك الذكاء الاصطناعي غير متاح حالياً. حدّث الصفحة ثم حاول مجدداً.',true);return;
 }
 var button=$('si-ai-analyze');button.disabled=true;button.textContent='جارٍ تحليل الصورة…';
 try{
  var imageData=await toBase64(selectedFile);
  var pageName=safeText($('si-ai-page-context')&&$('si-ai-page-context').value||report&&report.environment&&report.environment.page||location.pathname,240);
  var prompt=[
   'أنت مهندس جودة واجهات وخبير اختبار لتطبيق عربي RTL.',
   'حلل لقطة الشاشة المرفقة فقط. لا تفترض وجود بيانات أو أخطاء لا تظهر بالصورة.',
   'أخرج JSON صالحاً فقط باللغة العربية، بالبنية:',
   '{"summary":"ملخص","visualAssessment":"تقييم عام","observations":[{"title":"الملاحظة","details":"الدليل الظاهر","severity":"high|medium|low|info"}],"proposedLayout":{"pageTitle":"عنوان الصفحة","pageType":"dashboard|listing|form|report|tool|profile|other","description":"وصف مختصر","primaryAction":"الإجراء الرئيسي الموجود أو المقترح بعد التحقق","secondaryActions":["إجراء ثانوي"],"sections":[{"kind":"summary|actions|filters|table|cards|form|details|activity|list","title":"عنوان القسم","description":"وصف موجز","items":["عنصر أو حقل ظاهر في الصفحة"]}]},"proposedChanges":[{"title":"عنوان التغيير","file":"ملف مقترح أو يحتاج تحديد","reason":"الدليل والسبب","change":"وصف تغيير محدد","risk":"المخاطر","severity":"high|medium|low","patch":"اختياري: مقطع مقترح فقط وليس ملفاً كاملاً"}]}',
   'أنشئ proposedLayout إلزامياً. اقترح ترتيباً واقعياً ومهنياً ومريحاً بالعربية RTL، مع تقسيم واضح للملخص والإجراءات والبحث والمحتوى والنماذج حسب نوع الصفحة. حافظ على الوظائف والحقول والصلاحيات الظاهرة؛ لا تحذف وظيفة أو تخترع بيانات أو إجراءات غير موجودة. عند عدم وضوح وظيفة ما اذكر أنها تحتاج تحققاً.',
   'اقترح تغييرات صغيرة قابلة للمراجعة، لا تكتب أسراراً، ولا تدّع أن التغيير تم تنفيذه.',
   'مسار الصفحة المرتبط بالصورة: '+pageName,
   'ملاحظات الفحص الآلي الحالية: '+JSON.stringify((report&&report.findings||[]).slice(0,12))
  ].join('\n');
  setStatus('تم إرسال الصورة بطلب صريح للتحليل. لا تحفظ هذه الواجهة ملف الصورة.',false);
  var result=await window.AI.ask(prompt,[{mime:selectedFile.type,b64:imageData}],{
   json:true,temperature:0.1,maxOutputTokens:8192,toolId:'ai_assistant'
  });
  var data=parseJson(result&&result.text||'');
  renderAiResult(data);
  setStatus(layoutProposal?'اكتمل التحليل. راجع مقارنة قبل/بعد واعتمد أو ارفض التصميم؛ لم يتم تطبيق أي تغيير.':'اكتمل التحليل النصي، لكن المحلل لم يُرجع مخطط ترتيب صالحاً. أعد المحاولة بصورة أوضح.',!layoutProposal);
 }catch(error){
  setStatus('تعذّر تحليل الصورة: '+safeText(error&&error.message||error,500)+' — تحقق من صلاحية المساعد الذكي وإعداد الخدمة.',true);
 }finally{button.disabled=!selectedFile;button.textContent='تحليل الصورة واقتراح التحسينات'}
}
function exportPlan(approvedOnly){
 var rows=proposals.filter(function(p){return !approvedOnly||p.review==='approved'});
 var includeLayout=!!(layoutProposal&&(!approvedOnly||layoutProposal.review==='approved'));
 if(!rows.length&&!includeLayout){setStatus('لا توجد مقترحات معتمدة للتنزيل.',true);return}
 var payload={
  schemaVersion:2,generatedAt:new Date().toISOString(),
  approvalMeaning:'اعتماد ضمن خطة المراجعة فقط. لا يعني تعديل الملفات أو نشرها.',
  applied:false,approvedCount:rows.filter(function(p){return p.review==='approved'}).length+(includeLayout?1:0),
  proposedLayout:includeLayout?layoutProposal:null,proposals:rows
 };
 var blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'});
 var url=URL.createObjectURL(blob),link=make('a');
 link.href=url;link.download='system-repair-review-plan-'+new Date().toISOString().slice(0,10)+'.json';
 D.body.appendChild(link);link.click();link.remove();setTimeout(function(){URL.revokeObjectURL(url)},1000);
}
function init(){
 var file=$('si-ai-image-file');if(!file)return;
 file.addEventListener('change',function(){selectFile(file.files&&file.files[0])});
 $('si-ai-analyze').addEventListener('click',analyzeImage);
 $('si-export-repair-plan').addEventListener('click',function(){exportPlan(true)});
 $('si-export-all-proposals').addEventListener('click',function(){exportPlan(false)});
 window.addEventListener('si:report-ready',function(event){addFindingProposals(event.detail)});
 render();
}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();