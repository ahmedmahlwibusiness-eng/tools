/* Vision analysis and human-reviewed repair proposals. Nothing is auto-applied or persisted. */
(function(){
'use strict';
var D=document,$=function(id){return D.getElementById(id)};
var proposals=[],report=null,selectedFile=null,previewUrl='',serial=0;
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
 var approved=proposals.filter(function(p){return p.review==='approved'}).length;
 if(count)count.textContent=proposals.length?proposals.length+' مقترح · '+approved+' معتمد للمراجعة':'لا توجد مقترحات';
 $('si-export-repair-plan').disabled=!approved;
 $('si-export-all-proposals').disabled=!proposals.length;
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
 render();
}
function selectFile(file){
 selectedFile=null;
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
  var pageName=report&&report.environment&&report.environment.page||location.pathname;
  var prompt=[
   'أنت مهندس جودة واجهات وخبير اختبار لتطبيق عربي RTL.',
   'حلل لقطة الشاشة المرفقة فقط. لا تفترض وجود بيانات أو أخطاء لا تظهر بالصورة.',
   'أخرج JSON صالحاً فقط باللغة العربية، بالبنية:',
   '{"summary":"ملخص","visualAssessment":"تقييم عام","observations":[{"title":"الملاحظة","details":"الدليل الظاهر","severity":"high|medium|low|info"}],"proposedChanges":[{"title":"عنوان التغيير","file":"ملف مقترح أو يحتاج تحديد","reason":"الدليل والسبب","change":"وصف تغيير محدد","risk":"المخاطر","severity":"high|medium|low","patch":"اختياري: مقطع مقترح فقط وليس ملفاً كاملاً"}]}',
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
  setStatus('اكتمل التحليل. راجع المقترحات أدناه؛ لم يتم تطبيق أي تغيير.',false);
 }catch(error){
  setStatus('تعذّر تحليل الصورة: '+safeText(error&&error.message||error,500)+' — تحقق من صلاحية المساعد الذكي وإعداد الخدمة.',true);
 }finally{button.disabled=!selectedFile;button.textContent='تحليل الصورة واقتراح التحسينات'}
}
function exportPlan(approvedOnly){
 var rows=proposals.filter(function(p){return !approvedOnly||p.review==='approved'});
 if(!rows.length){setStatus('لا توجد مقترحات معتمدة للتنزيل.',true);return}
 var payload={
  schemaVersion:1,generatedAt:new Date().toISOString(),
  approvalMeaning:'اعتماد ضمن خطة المراجعة فقط. لا يعني تعديل الملفات أو نشرها.',
  applied:false,approvedCount:rows.filter(function(p){return p.review==='approved'}).length,
  proposals:rows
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