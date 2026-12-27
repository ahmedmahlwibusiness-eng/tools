/* Vision analysis and human-reviewed repair proposals. Nothing is auto-applied or persisted. */
(function(){
'use strict';
var D=document,$=function(id){return D.getElementById(id)};
var proposals=[],report=null,selectedFile=null,previewUrl='',serial=0,layoutProposal=null,layoutDevice='desktop',pageCatalog=[];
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
 if(!layoutProposal){host.hidden=true;updateSandboxControls();return}host.hidden=false;updateSandboxControls();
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

var sandboxState={
 route:'',title:'',sourceHtml:'',beforeHtml:'',afterHtml:'',
 beforeFrame:null,afterFrame:null,layoutMatches:[],layoutApplied:false,tests:null,finalApproved:false
};
function sandboxStatus(message,bad){
 var node=$('si-ai-sandbox-status');if(!node)return;
 node.textContent=String(message||'');
 node.classList.toggle('is-error',!!bad);
}
function loadPageCatalog(){
 var select=$('si-ai-page-context');if(!select)return Promise.resolve([]);
 var status=$('si-ai-page-catalog-status');
 select.disabled=true;
 var catalogUrl=new URL('assets/system-intelligence-pages.json',location.href);
 if(catalogUrl.origin!==location.origin){
  if(status)status.textContent='تعذر تحميل قائمة الصفحات من مصدر محلي موثوق.';
  return Promise.resolve([]);
 }
 return fetch(catalogUrl.href,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}}).then(async function(response){
  if(!response.ok)throw new Error('استجابة ملف قائمة الصفحات: '+response.status);
  var data=await response.json();
  if(!data||!Array.isArray(data.pages))throw new Error('تنسيق قائمة الصفحات غير صالح.');
  var seen=Object.create(null),rows=[];
  data.pages.forEach(function(item){
   var path=safeText(item&&item.path,180);
   if(!/^[A-Za-z0-9][A-Za-z0-9._/-]*\.html$/i.test(path)||path.indexOf('\\')>=0||path.startsWith('tools-site/')||path.indexOf('/')>=0||/[?#:]/.test(path)||path.split('/').some(function(part){return !part||part==='.'||part==='..'})||seen[path])return;
   seen[path]=true;
   rows.push({path:path,title:safeText(item.title||path,120),group:safeText(item.group||'صفحات وأدوات أخرى',80)});
  });
  if(!rows.length)throw new Error('لا توجد صفحات HTML صالحة في القائمة.');
  pageCatalog=rows;
  select.textContent='';
  var placeholder=make('option','','اختر الصفحة أو الأداة التي تريد تحسينها');
  placeholder.value='';placeholder.disabled=true;placeholder.selected=true;
  select.appendChild(placeholder);
  var groups=Object.create(null);
  rows.forEach(function(item){
   var group=groups[item.group];
   if(!group){group=D.createElement('optgroup');group.label=item.group;groups[item.group]=group;select.appendChild(group)}
   var option=make('option','',item.title);
   option.value=item.path;
   option.textContent=item.title+(item.path.indexOf('/')>=0?' — '+item.path:'');
   group.appendChild(option);
  });
  select.disabled=false;
  if(status)status.textContent='تم تحميل '+rows.length+' صفحة وأداة من ملفات المشروع. اختر الصفحة مباشرة دون كتابة مسار.';
  updateSandboxControls();
  return rows;
 }).catch(function(error){
  pageCatalog=[];select.textContent='';
  var option=make('option','','تعذر تحميل القائمة — أعد تحميل الصفحة');
  option.value='';option.disabled=true;select.appendChild(option);select.disabled=true;
  if(status)status.textContent='تعذر تحميل قائمة الصفحات: '+safeText(error&&error.message||error,180);
  updateSandboxControls();
  return [];
 });
}
function sandboxRoute(){
 var field=$('si-ai-page-context'),raw=safeText(field&&field.value||'',180);
 if(!raw)throw new Error('اختر الصفحة أو الأداة من القائمة أولاً.');
 if(!pageCatalog.some(function(item){return item.path===raw}))throw new Error('الصفحة المختارة ليست ضمن قائمة صفحات المشروع المعتمدة.');
 if(raw.indexOf('\\')>=0||raw.indexOf('..')>=0||/[?#:]/.test(raw))throw new Error('اختيار الصفحة غير صالح؛ اختر عنصراً من القائمة فقط.');
 var url=new URL('./'+raw,location.href);
 var prefixMatch=location.pathname.match(/^(.*?\/tools\/)/);
 var allowedPrefix=prefixMatch?prefixMatch[1]:location.pathname.slice(0,location.pathname.lastIndexOf('/')+1);
 if(url.origin!==location.origin||!url.pathname.startsWith(allowedPrefix)||!url.pathname.toLowerCase().endsWith('.html')||url.username||url.password||url.search||url.hash){
  throw new Error('الصفحة المحددة ليست ضمن مجلد مركز الأدوات على نفس الموقع.');
 }
 return url;
}
function selectedCatalogItem(){
 var select=$('si-ai-page-context'),path=select&&select.value||'';
 return pageCatalog.find(function(item){return item.path===path})||null;
}
function updateSandboxControls(){
 var panel=$('si-ai-sandbox-panel'),create=$('si-ai-create-sandbox'),scan=$('si-ai-scan-selected-page');
 if(panel)panel.hidden=!layoutProposal;
 var selected=!!selectedCatalogItem();
 if(create)create.disabled=!layoutProposal||!selected;
 if(scan)scan.disabled=!selected||selectedScanBusy;
}

var selectedScanBusy=false,selectedScanFrame=null,selectedScanToken=0;
function clearSelectedPageScan(){
 selectedScanToken++;selectedScanFrame=null;
 var panel=$('si-ai-selected-scan-results'),stage=$('si-ai-selected-scan-frame-stage'),grid=$('si-ai-selected-scan-metrics'),status=$('si-ai-selected-scan-status');
 if(stage)stage.textContent='';if(grid)grid.textContent='';
 if(panel){panel.hidden=true;delete panel.dataset.scannedPath}
 if(status){status.textContent='اختر صفحة ثم اضغط «فحص الصفحة المختارة».';status.classList.remove('is-error')}
 selectedScanBusy=false;updateSandboxControls();
}
function selectedScanCard(title,value,detail,warning){
 var card=make('article','si-ai-selected-scan-card'+(warning?' is-warning':''));
 card.appendChild(make('strong','',title));card.appendChild(make('b','',value));card.appendChild(make('small','',detail));return card;
}
function waitForSelectedFrameLayout(){
 return new Promise(function(resolve){window.requestAnimationFrame(function(){window.requestAnimationFrame(resolve)})});
}
async function measureSelectedPageFrame(frame,width){
 frame.style.width=width+'px';await waitForSelectedFrameLayout();
 var doc=frame.contentDocument,win=frame.contentWindow;
 if(!doc||!doc.documentElement||!win)throw new Error('تعذر قراءة نسخة الصفحة داخل إطار الفحص.');
 var root=doc.documentElement,body=doc.body||root,viewport=Math.max(1,win.innerWidth||width),content=Math.max(root.scrollWidth,body.scrollWidth);
 var controls=Array.prototype.slice.call(doc.querySelectorAll('button,input,select,textarea,[role="button"]')).filter(function(node){
  if(node.closest('[hidden],[aria-hidden="true"]')||node.matches('input[type="hidden"]'))return false;
  var style=win.getComputedStyle(node),rect=node.getBoundingClientRect();
  if(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse')return false;
  return rect.width>0&&rect.height>0;
 });
 var unnamed=controls.filter(function(node){var textValue=String(node.textContent||'').replace(/\s+/g,'').trim(),labelled=node.labels&&node.labels.length;return !String(node.getAttribute('aria-label')||node.getAttribute('title')||'').trim()&&!textValue&&!labelled});
 var ids=Array.prototype.slice.call(doc.querySelectorAll('[id]')).map(function(node){return node.id});
 var duplicateIds=ids.filter(function(value,index){return ids.indexOf(value)!==index});
 var missingAlt=Array.prototype.slice.call(doc.querySelectorAll('img:not([alt])')).filter(function(img){return !img.closest('[aria-hidden="true"]')}).length;
 return{viewportWidth:viewport,contentWidth:content,horizontalOverflow:content>viewport+4,headings:doc.querySelectorAll('h1,h2,h3').length,h1:doc.querySelectorAll('h1').length,controls:controls.length,unnamedControls:unnamed.length,images:doc.querySelectorAll('img').length,missingAlt:missingAlt,tables:doc.querySelectorAll('table').length,forms:doc.querySelectorAll('form').length,duplicateIds:duplicateIds.length,activeScripts:doc.querySelectorAll('script').length,activeLinks:doc.querySelectorAll('a[href]').length};
}
async function scanSelectedPage(){
 if(selectedScanBusy)return;
 var item=selectedCatalogItem(),button=$('si-ai-scan-selected-page'),panel=$('si-ai-selected-scan-results');
 if(!item){selectedScanStatus('اختر صفحة معتمدة من القائمة أولاً.',true);return}
 var token=++selectedScanToken;selectedScanBusy=true;updateSandboxControls();
 if(button)button.textContent='جارٍ فحص الصفحة…';if(panel)panel.hidden=false;
 var status=$('si-ai-selected-scan-status');
 if(status){status.classList.remove('is-error');status.textContent='جارٍ تحميل نسخة ثابتة وآمنة من '+item.path+' ثم قياس العرض والبنية…'}
 try{
  var url=sandboxRoute();
  var response=await fetch(url.href,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'text/html'}});
  if(token!==selectedScanToken)return;
  if(!response.ok)throw new Error('تعذر تحميل الصفحة المطلوبة. رمز الاستجابة: '+response.status);
  if(response.url&&new URL(response.url).origin!==location.origin)throw new Error('تم تحويل الطلب إلى موقع آخر؛ أُوقف الفحص.');
  var type=response.headers.get('content-type')||'';if(type&&!/text\/html/i.test(type))throw new Error('الملف المحدد لا يعيد صفحة HTML.');
  var markup=await response.text();if(markup.length>2*1024*1024)throw new Error('حجم الصفحة يتجاوز حد الفحص الآمن (2 ميجابايت).');
  var docTitle=new DOMParser().parseFromString(markup,'text/html').title||item.title;
  var snapshot=sanitizeSandboxDocument(markup,url,{sections:[]});
  var stage=$('si-ai-selected-scan-frame-stage'),grid=$('si-ai-selected-scan-metrics');
  if(stage)stage.textContent='';if(grid)grid.textContent='';
  var frame=await buildSandboxFrame(stage,'فحص آمن للصفحة '+docTitle,snapshot,'selected-scan');
  if(token!==selectedScanToken){frame.remove();return}
  selectedScanFrame=frame;frame.style.height='520px';
  var desktop=await measureSelectedPageFrame(frame,1280),mobile=await measureSelectedPageFrame(frame,390);
  frame.style.width='100%';
  if(grid)[
   selectedScanCard('توافق الهاتف',mobile.horizontalOverflow?'يوجد تمدد أفقي':'لا يظهر تمدد أفقي',mobile.contentWidth+'px محتوى مقابل '+mobile.viewportWidth+'px إطار العرض.',mobile.horizontalOverflow),
   selectedScanCard('توافق الحاسوب',desktop.horizontalOverflow?'يوجد تمدد أفقي':'لا يظهر تمدد أفقي',desktop.contentWidth+'px محتوى مقابل '+desktop.viewportWidth+'px إطار العرض.',desktop.horizontalOverflow),
   selectedScanCard('العناوين الرئيسية',String(desktop.h1),desktop.headings+' عناوين H1/H2/H3 في الصفحة.',desktop.h1===0),
   selectedScanCard('تسميات عناصر التحكم',mobile.unnamedControls+' بلا تسمية',mobile.controls+' عنصر تحكم في النسخة الثابتة.',mobile.unnamedControls>0),
   selectedScanCard('وصف الصور',mobile.missingAlt+' صورة بلا وصف',mobile.images+' صورة في الصفحة.',mobile.missingAlt>0),
   selectedScanCard('سلامة البنية',mobile.duplicateIds+' معرف مكرر',mobile.tables+' جدول · '+mobile.forms+' نموذج · دون تشغيل البرامج النصية.',mobile.duplicateIds>0)
  ].forEach(function(card){grid.appendChild(card)});
  if(status)status.textContent='اكتمل الفحص البنيوي والاستجابي للصفحة: '+item.title+' ('+item.path+'). هذه نسخة ثابتة معطّلة التفاعل؛ لم تُشغّل JavaScript أو تُرسل نماذج أو تُغيّر بيانات الصفحة.';
  if(panel)panel.dataset.scannedPath=item.path;
 }catch(error){if(status){status.textContent='تعذر فحص الصفحة المختارة: '+safeText(error&&error.message||error,320);status.classList.add('is-error')}}
 finally{if(token===selectedScanToken){selectedScanBusy=false;if(button)button.textContent='فحص الصفحة المختارة';updateSandboxControls()}}
}
function selectedScanStatus(message,bad){
 var status=$('si-ai-selected-scan-status');if(!status)return;status.textContent=String(message||'');status.classList.toggle('is-error',!!bad);
}

function sandboxImageUrl(value,baseUrl){
 var raw=String(value||'').trim();
 if(!raw||/^\s*javascript:/i.test(raw))return '';
 if(/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(raw))return raw;
 try{var url=new URL(raw,baseUrl);return url.origin===baseUrl.origin&&/^https?:$/.test(url.protocol)?url.href:''}catch(ignore){return ''}
}
function sanitizeSandboxDocument(markup,baseUrl,layout){
 var doc=new DOMParser().parseFromString(String(markup||''),'text/html');
 if(!doc.documentElement||!doc.body||!doc.head)throw new Error('تعذر قراءة بنية صفحة HTML المحددة.');
 Array.prototype.slice.call(doc.querySelectorAll('script,iframe,frame,frameset,object,embed,portal,video,audio,source,track')).forEach(function(node){node.remove()});
 Array.prototype.slice.call(doc.querySelectorAll('base,meta[http-equiv]')).forEach(function(node){node.remove()});
 Array.prototype.slice.call(doc.querySelectorAll('link')).forEach(function(node){
  var rel=String(node.getAttribute('rel')||'').toLowerCase().split(/\s+/);
  if(rel.indexOf('stylesheet')<0){node.remove();return}
  var href=sandboxImageUrl(node.getAttribute('href'),baseUrl);
  if(!href&&!/^https:\/\/fonts\.googleapis\.com\//i.test(String(node.getAttribute('href')||''))){node.remove();return}
  node.setAttribute('href',href||node.getAttribute('href'));
 });
 Array.prototype.slice.call(doc.querySelectorAll('*')).forEach(function(node){
  Array.prototype.slice.call(node.attributes||[]).forEach(function(attr){
   var name=attr.name.toLowerCase(),value=attr.value||'';
   if(/^on/.test(name)||name==='srcdoc'||name==='formaction'||name==='action'){node.removeAttribute(attr.name);return}
   if(name==='href'&&node.tagName.toLowerCase()!=='link'){node.removeAttribute(attr.name);return}
   if(name==='src'){
    var safe=sandboxImageUrl(value,baseUrl);
    if(node.tagName.toLowerCase()==='img'&&safe)node.setAttribute('src',safe);
    else node.removeAttribute(attr.name);
   }
   if(name==='srcset'||name==='xlink:href')node.removeAttribute(attr.name);
   if(name==='contenteditable')node.removeAttribute(attr.name);
  });
 });
 Array.prototype.slice.call(doc.querySelectorAll('form')).forEach(function(form){
  form.removeAttribute('action');form.removeAttribute('method');form.setAttribute('novalidate','');
 });
 Array.prototype.slice.call(doc.querySelectorAll('button,input,select,textarea,[role="button"],[contenteditable="true"]')).forEach(function(node){
  node.setAttribute('disabled','disabled');node.setAttribute('aria-disabled','true');node.setAttribute('tabindex','-1');
 });
 Array.prototype.slice.call(doc.querySelectorAll('a')).forEach(function(node){node.removeAttribute('href');node.setAttribute('aria-disabled','true');node.setAttribute('tabindex','-1')});
 var base=doc.createElement('base');base.href=baseUrl.href;doc.head.insertBefore(base,doc.head.firstChild);
 var csp=doc.createElement('meta');csp.httpEquiv='Content-Security-Policy';
 csp.content="default-src 'none'; base-uri 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; media-src 'none'; form-action 'none'";
 doc.head.insertBefore(csp,base.nextSibling);
 var viewport=doc.querySelector('meta[name="viewport"]');
 if(!viewport){viewport=doc.createElement('meta');viewport.name='viewport';viewport.content='width=device-width,initial-scale=1';doc.head.appendChild(viewport)}
 var staticApp=doc.querySelector('#si-app');
 if(staticApp){staticApp.removeAttribute('hidden');var accessGate=doc.querySelector('#si-gate');if(accessGate)accessGate.remove()}
 var style=doc.createElement('style');
 style.textContent=[
  '.si-sandbox-review-banner{position:relative!important;z-index:99999!important;display:block!important;margin:12px!important;padding:12px 14px!important;border:2px dashed #18788a!important;border-radius:12px!important;background:#eff8fa!important;color:#16354a!important;font:700 13px/1.8 Arial,sans-serif!important}',
  '.si-sandbox-review-banner strong{display:block!important;margin-bottom:4px!important}',
  '.si-sandbox-review-banner small{display:block!important;font-weight:500!important}',
  '.si-sandbox-layout-root{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:14px!important}',
  '.si-sandbox-layout-zone{order:var(--si-sandbox-order,999)!important;min-width:0!important;border:1px solid #c8dce3!important;border-radius:13px!important;padding:12px!important;box-shadow:0 4px 14px rgba(20,55,75,.07)!important}',
  '.si-sandbox-proposed-order{margin:10px 0!important;padding:14px!important;border:1px solid #bdd4dd!important;border-radius:13px!important;background:#f7fbfc!important;color:#17374b!important;direction:rtl!important;font:13px/1.8 Arial,sans-serif!important}',
  '.si-sandbox-proposed-order ol{margin:8px 0 0!important;padding-inline-start:24px!important}',
  '.si-sandbox-proposed-order li{margin:4px 0!important}'
 ].join('\n');
 doc.head.appendChild(style);
 var banner=doc.createElement('div');banner.className='si-sandbox-review-banner';
 var strong=doc.createElement('strong');strong.textContent='هذه نسخة تجريبية مؤقتة — ليست الصفحة الأصلية';
 var note=doc.createElement('small');note.textContent='تم تعطيل JavaScript والتنقل والنماذج وأي عمليات حفظ أو إرسال داخل هذه المعاينة.';
 banner.append(strong,note);doc.body.insertBefore(banner,doc.body.firstChild);
 return '<!doctype html>\n'+doc.documentElement.outerHTML;
}
function normalizedWords(value){
 return String(value||'').toLowerCase().replace(/[\u064B-\u065F\u0670]/g,'').replace(/[^\u0600-\u06FFa-z0-9]+/g,' ').trim().split(/\s+/).filter(function(word){return word.length>2});
}
function textScore(text,section){
 var haystack=' '+normalizedWords(text).join(' ')+' ';
 var title=normalizedWords(section.title),items=(section.items||[]).reduce(function(all,item){return all.concat(normalizedWords(item))},[]);
 var titleHits=title.filter(function(word){return haystack.indexOf(' '+word+' ')>=0}).length;
 var itemHits=items.filter(function(word){return haystack.indexOf(' '+word+' ')>=0}).length;
 return {score:(titleHits*2+itemHits)/Math.max(1,title.length*2+items.length),titleHits:titleHits,itemHits:itemHits};
}
function applyLayoutToSandbox(doc,layout){
 var main=doc.querySelector('main,[role="main"]')||doc.body;
 var candidates=Array.prototype.slice.call(main.querySelectorAll('section,article,fieldset,[role="tabpanel"],.panel,.card,.tab-panel,.budget-panel,.tool-panel'));
 var seen=[];
 candidates=candidates.filter(function(node){
  if(node.closest('nav,header,footer,aside,.si-sandbox-review-banner'))return false;
  var text=String(node.textContent||'').trim();
  if(text.length<18)return false;
  if(seen.some(function(parent){return parent.contains(node)}))return false;
  seen.push(node);return true;
 });
 var matches=[],used=[];
 (layout.sections||[]).forEach(function(section,index){
  var choices=candidates.filter(function(node){return used.indexOf(node)<0}).map(function(node){
   var result=textScore(node.textContent,section);
   return {node:node,score:result.score,titleHits:result.titleHits,itemHits:result.itemHits};
  }).sort(function(a,b){return b.score-a.score});
  var best=choices[0];
  if(best&&(best.score>=0.14||best.titleHits>0||best.itemHits>=2)){
   used.push(best.node);
   best.node.classList.add('si-sandbox-layout-zone');
   best.node.style.setProperty('--si-sandbox-order',String(index+1));
   best.node.dataset.siSandboxSection=safeText(section.title,120);
   matches.push({section:section.title,matched:true,score:Number(best.score.toFixed(3)),tag:best.node.tagName.toLowerCase()});
  }else matches.push({section:section.title,matched:false,score:best?Number(best.score.toFixed(3)):0});
 });
 var layoutRoot=used.length?used[0].parentElement:null;
 var canReorder=!!layoutRoot&&used.every(function(node){return node.parentElement===layoutRoot});
 if(canReorder){
  Array.prototype.slice.call(layoutRoot.children).forEach(function(node,index){node.style.setProperty('order',String(100+index),'important')});
  layoutRoot.classList.add('si-sandbox-layout-root');
  used.forEach(function(node){node.style.setProperty('order',node.style.getPropertyValue('--si-sandbox-order'),'important')});
 }
 matches.applied=canReorder;
 var unmatched=matches.filter(function(item){return !item.matched});
 if(!canReorder||unmatched.length){
  var guide=doc.createElement('section');guide.className='si-sandbox-proposed-order';
  var heading=doc.createElement('strong');heading.textContent=canReorder?'أقسام مقترحة لم تُطابق تلقائياً — بقي محتواها الأصلي دون حذف':'مخطط الترتيب المقترح — يحتاج مطابقة يدوية مع أقسام الصفحة';
  guide.appendChild(heading);
  var list=doc.createElement('ol');
  (canReorder?unmatched:(layout.sections||[])).forEach(function(section){var item=doc.createElement('li');item.textContent=section.section||section.title;list.appendChild(item)});
  guide.appendChild(list);doc.body.insertBefore(guide,bannerNext(doc));
 }
 return matches;
}
function bannerNext(doc){
 var banner=doc.querySelector('.si-sandbox-review-banner');
 return banner?banner.nextSibling:doc.body.firstChild;
}
function buildSandboxFrame(host,title,html,role){
 var frame=make('iframe','si-ai-sandbox-frame');
 frame.title=title;frame.setAttribute('sandbox','allow-same-origin');
 frame.setAttribute('referrerpolicy','no-referrer');frame.setAttribute('loading','eager');
 frame.dataset.siSandboxFrame=role;frame.style.width='1280px';frame.style.height='600px';
 host.appendChild(frame);
 return new Promise(function(resolve,reject){
  var timer=window.setTimeout(function(){reject(new Error('انتهت مهلة تحميل نسخة المعاينة.'))},12000);
  frame.addEventListener('load',function(){window.clearTimeout(timer);resolve(frame)},{once:true});
  frame.srcdoc=html;
 });
}
function clearSandbox(){
 sandboxState={route:'',title:'',sourceHtml:'',beforeHtml:'',afterHtml:'',beforeFrame:null,afterFrame:null,layoutMatches:[],layoutApplied:false,tests:null,finalApproved:false};
 var workspace=$('si-ai-sandbox-workspace');if(workspace){workspace.textContent='';workspace.hidden=true}
 var clear=$('si-ai-clear-sandbox');if(clear)clear.disabled=true;
 var create=$('si-ai-create-sandbox');if(create)create.disabled=!layoutProposal||!($('si-ai-page-context')&&$('si-ai-page-context').value.trim());
 sandboxStatus('حلّل الصورة، ثم اختر الصفحة أو الأداة من القائمة لإنشاء نسخة مؤقتة.',false);
}
function setSandboxDevice(device){
 var widths={desktop:1280,tablet:768,mobile:390},width=widths[device]||1280;
 ['before','after'].forEach(function(key){
  var frame=sandboxState[key+'Frame'];if(frame)frame.style.width=width+'px';
 });
 var label=$('si-ai-sandbox-device-label');if(label)label.textContent=device==='mobile'?'عرض الهاتف · 390px':device==='tablet'?'عرض الجهاز اللوحي · 768px':'عرض الحاسوب · 1280px';
}
function downloadSandboxHtml(){
 if(!sandboxState.afterFrame||!sandboxState.afterFrame.contentDocument){sandboxStatus('لا توجد نسخة تجريبية جاهزة للتنزيل.',true);return}
 var html='<!doctype html>\n'+sandboxState.afterFrame.contentDocument.documentElement.outerHTML;
 var blob=new Blob([html],{type:'text/html;charset=utf-8'}),url=URL.createObjectURL(blob),link=make('a');
 link.href=url;link.download='isolated-page-preview-'+new Date().toISOString().slice(0,10)+'.html';
 D.body.appendChild(link);link.click();link.remove();window.setTimeout(function(){URL.revokeObjectURL(url)},1500);
}
function renderSandboxWorkspace(){
 var host=$('si-ai-sandbox-workspace');if(!host)return;
 host.textContent='';host.hidden=false;
 var toolbar=make('div','si-ai-sandbox-toolbar');
 toolbar.appendChild(make('strong','','مقارنة النسخة الأصلية والنسخة المعدلة'));
 var devices=make('div','si-ai-device-controls');
 [['desktop','حاسوب'],['tablet','لوحي'],['mobile','هاتف']].forEach(function(choice){
  var button=make('button','si-ai-device-button',choice[1]);button.type='button';
  button.addEventListener('click',function(){setSandboxDevice(choice[0])});devices.appendChild(button);
 });
 toolbar.appendChild(devices);host.appendChild(toolbar);
 var label=make('small','si-ai-sandbox-device-label','عرض الحاسوب · 1280px');label.id='si-ai-sandbox-device-label';host.appendChild(label);
 var panes=make('div','si-ai-sandbox-compare');
 var before=make('article','si-ai-sandbox-pane');before.appendChild(make('strong','','قبل — نسخة HTML كما وصلت من الخادم'));
 var beforeStage=make('div','si-ai-sandbox-frame-stage');beforeStage.id='si-ai-sandbox-before-stage';before.appendChild(beforeStage);
 var after=make('article','si-ai-sandbox-pane');after.appendChild(make('strong','','بعد — نسخة عمل بتخطيط مقترح'));
 var afterStage=make('div','si-ai-sandbox-frame-stage');afterStage.id='si-ai-sandbox-after-stage';after.appendChild(afterStage);
 panes.append(before,after);host.appendChild(panes);
 var checks=make('section','si-ai-sandbox-checks');checks.id='si-ai-sandbox-checks';
 checks.appendChild(make('strong','','اختبار النسخة التجريبية'));
 checks.appendChild(make('p','','لم تُختبر النسخة بعد. شغّل الاختبار للتحقق من العزل، تعطيل العمليات، واتساع العرض.'));
 host.appendChild(checks);
 var actions=make('div','si-ai-sandbox-actions');
 var test=make('button','si-btn primary','اختبار النسخة التجريبية');test.id='si-ai-sandbox-test';test.type='button';
 test.addEventListener('click',runSandboxTests);
 var download=make('button','si-btn secondary','تنزيل نسخة العرض المعزولة');download.type='button';download.addEventListener('click',downloadSandboxHtml);
 actions.append(test,download);host.appendChild(actions);
 var approval=make('section','si-ai-sandbox-approval');approval.id='si-ai-sandbox-approval';
 var check=make('input','');check.type='checkbox';check.id='si-ai-final-approval-check';
 var labelNode=make('label','','راجعت النسخة المعزولة ونتيجة الاختبار وأوافق على إعداد طلب نقل التصميم إلى الصفحة الأصلية بعد مراجعة الملفات.');
 labelNode.htmlFor=check.id;approval.append(check,labelNode);
 var approve=make('button','si-btn primary','اعتماد نهائي وإصدار حزمة التطبيق');approve.id='si-ai-final-approval';approve.type='button';approve.disabled=true;
 check.addEventListener('change',function(){approve.disabled=!check.checked||!sandboxState.tests||!sandboxState.tests.safeForReview});
 approve.addEventListener('click',exportFinalApproval);
 approval.appendChild(approve);host.appendChild(approval);
 var warning=make('p','si-ai-sandbox-warning','الاعتماد النهائي هنا يصدر حزمة مراجعة فقط. لا يكتب في GitHub ولا يغيّر الملف الأصلي أو ينشره. نقل التصميم إلى الإنتاج خطوة منفصلة بعد مراجعة الحزمة.');host.appendChild(warning);
}
async function createSandbox(){
 if(!layoutProposal){sandboxStatus('حلّل الصفحة واحصل على ترتيب مقترح أولاً.',true);return}
 var button=$('si-ai-create-sandbox');button.disabled=true;button.textContent='جارٍ إنشاء النسخة المعزولة…';
 clearSandbox();button.disabled=true;
 try{
  var url=sandboxRoute();
  var response=await fetch(url.href,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'text/html'}});
  if(!response.ok)throw new Error('تعذر تحميل الصفحة المطلوبة. رمز الاستجابة: '+response.status);
  if(response.url&&new URL(response.url).origin!==location.origin)throw new Error('تم تحويل الطلب إلى موقع آخر؛ أُوقفت العملية لحماية الصفحة.');
  var type=response.headers.get('content-type')||'';
  if(type&&!/text\/html/i.test(type))throw new Error('المسار المحدد لا يعيد صفحة HTML.');
  var source=await response.text();
  if(source.length>2*1024*1024)throw new Error('حجم الصفحة يتجاوز حد المعاينة الآمنة (2 ميجابايت).');
  var docTitle=(new DOMParser().parseFromString(source,'text/html').title||url.pathname.split('/').pop());
  var beforeHtml=sanitizeSandboxDocument(source,url,{sections:[]});
  var parsed=new DOMParser().parseFromString(beforeHtml,'text/html');
  var layoutMatches=applyLayoutToSandbox(parsed,layoutProposal);
  var afterHtml='<!doctype html>\n'+parsed.documentElement.outerHTML;
  sandboxState.route=url.pathname;sandboxState.title=docTitle;sandboxState.sourceHtml=source;
  sandboxState.beforeHtml=beforeHtml;sandboxState.afterHtml=afterHtml;sandboxState.layoutMatches=layoutMatches;sandboxState.layoutApplied=layoutMatches.applied===true;
  renderSandboxWorkspace();
  sandboxState.beforeFrame=await buildSandboxFrame($('si-ai-sandbox-before-stage'),'الصفحة قبل التعديل',beforeHtml,'before');
  sandboxState.afterFrame=await buildSandboxFrame($('si-ai-sandbox-after-stage'),'الصفحة بعد التعديل التجريبي',afterHtml,'after');
  $('si-ai-clear-sandbox').disabled=false;
  setSandboxDevice('desktop');
  var matched=layoutMatches.filter(function(x){return x.matched}).length;
  sandboxStatus('أُنشئت نسخة مؤقتة من '+url.pathname+' بنجاح. طابقت '+matched+' من '+layoutMatches.length+' أقسام مقترحة. '+(layoutMatches.applied?'تم ترتيب الأقسام المطابقة داخل النسخة.':'لم تتطابق المناطق بما يكفي لإعادة ترتيب آمن؛ يظهر مخطط الترتيب للمراجعة أعلى النسخة.')+' الصفحة الأصلية لم تتغير.',false);
  $('si-ai-sandbox-test').disabled=false;
 }catch(error){
  clearSandbox();sandboxStatus('تعذر إنشاء النسخة التجريبية: '+safeText(error&&error.message||error,360),true);
 }finally{
  button.textContent='إعادة إنشاء النسخة التجريبية';updateSandboxControls();
 }
}
function runSandboxTests(){
 var button=$('si-ai-sandbox-test');if(button){button.disabled=true;button.textContent='جارٍ الاختبار…'}
 try{
  var before=sandboxState.beforeFrame&&sandboxState.beforeFrame.contentDocument;
  var after=sandboxState.afterFrame&&sandboxState.afterFrame.contentDocument;
  if(!before||!after)throw new Error('إطارات المعاينة غير جاهزة.');
  var checks=[];
  function add(label,pass,detail,critical){checks.push({label:label,pass:!!pass,detail:detail,critical:critical===true})}
  add('تعطيل JavaScript',after.querySelectorAll('script').length===0,'عدد عناصر script داخل النسخة: '+after.querySelectorAll('script').length,true);
  add('تعطيل الإطارات المضمنة',after.querySelectorAll('iframe,frame,object,embed').length===0,'لا توجد إطارات أو كائنات مضمنة.',true);
  var controls=Array.prototype.slice.call(after.querySelectorAll('button,input,select,textarea,[role="button"]'));
  var enabled=controls.filter(function(node){return !node.disabled&&node.getAttribute('aria-disabled')!=='true'}).length;
  add('قفل أدوات الإدخال والأزرار',enabled===0,'عناصر تحكم مقفلة: '+(controls.length-enabled)+' من '+controls.length,true);
  var activeLinks=Array.prototype.slice.call(after.querySelectorAll('a[href]')).length;
  add('تعطيل التنقل',activeLinks===0,'روابط قابلة للتنقل: '+activeLinks,true);
  var activeForms=Array.prototype.slice.call(after.querySelectorAll('form[action],form[method]')).length;
  add('منع إرسال النماذج',activeForms===0,'نماذج ذات وجهة أو طريقة إرسال: '+activeForms,true);
  add('الحفاظ على اتجاه الصفحة',String(after.documentElement.getAttribute('dir')||'').toLowerCase()==='rtl','اتجاه المستند: '+(after.documentElement.getAttribute('dir')||'غير محدد'),false);
  var ids=Array.prototype.slice.call(after.querySelectorAll('[id]')).map(function(node){return node.id});
  var duplicateIds=ids.filter(function(value,index){return ids.indexOf(value)!==index});
  add('تفرد معرفات العناصر',duplicateIds.length===0,'المعرفات المكررة: '+duplicateIds.length,false);
  var matched=sandboxState.layoutMatches.filter(function(x){return x.matched}).length;
  add('مطابقة أقسام التخطيط',matched>0||sandboxState.layoutMatches.length===0,'تمت مطابقة '+matched+' قسم من '+sandboxState.layoutMatches.length+'.',false);
  sandboxState.afterFrame.style.width='1280px';sandboxState.beforeFrame.style.width='1280px';
  var desktopOverflow=after.documentElement.scrollWidth>1288;
  sandboxState.afterFrame.style.width='390px';sandboxState.beforeFrame.style.width='390px';
  var mobileOverflow=after.documentElement.scrollWidth>398;
  add('اختبار العرض المكتبي',!desktopOverflow,desktopOverflow?'يوجد تمدد أفقي في عرض الحاسوب.':'لا يوجد تمدد أفقي ملحوظ في عرض الحاسوب.',false);
  add('اختبار عرض الهاتف',!mobileOverflow,mobileOverflow?'يوجد تمدد أفقي في عرض الهاتف؛ راجع عناصر الصفحة.':'لا يوجد تمدد أفقي ملحوظ في عرض الهاتف.',false);
  var critical=checks.filter(function(x){return x.critical});
  var matchedCoverage=sandboxState.layoutMatches.length?matched/sandboxState.layoutMatches.length:0;
  var layoutReady=sandboxState.layoutApplied&&matched>=Math.max(1,Math.ceil(sandboxState.layoutMatches.length*0.5));
  add('تطبيق ترتيب مقترح على عناصر فعلية',layoutReady,'أُعيد ترتيب '+matched+' من '+sandboxState.layoutMatches.length+' أقسام؛ التغطية '+Math.round(matchedCoverage*100)+'%.',false);
  var safeForReview=critical.every(function(x){return x.pass})&&layoutReady;
  sandboxState.tests={generatedAt:new Date().toISOString(),checks:checks,safeForReview:safeForReview,passed:checks.filter(function(x){return x.pass}).length,total:checks.length,desktopOverflow:desktopOverflow,mobileOverflow:mobileOverflow,layoutCoverage:matchedCoverage,layoutApplied:sandboxState.layoutApplied};
  var panel=$('si-ai-sandbox-checks');panel.textContent='';
  panel.appendChild(make('strong','','نتيجة الاختبار: '+sandboxState.tests.passed+' / '+sandboxState.tests.total+' فحوصات ناجحة'));
  checks.forEach(function(item){
   var row=make('div','si-ai-sandbox-check');row.dataset.pass=String(item.pass);
   row.appendChild(make('span','',item.pass?'✓':'!'));row.appendChild(make('strong','',item.label));row.appendChild(make('small','',item.detail));panel.appendChild(row);
  });
  var approval=$('si-ai-final-approval'),check=$('si-ai-final-approval-check');
  if(approval)approval.disabled=!safeForReview||!check||!check.checked;
  sandboxStatus(safeForReview?'اجتازت النسخة شروط العزل الأساسية وطُبّق الترتيب على أقسام فعلية. راجع ملاحظات العرض ثم اعتمدها عند رضاك.':'لم تكتمل شروط العزل أو لم تتم مطابقة أقسام كافية لتطبيق الترتيب؛ حسّن وصف الأقسام أو أعد التحليل قبل الاعتماد.',!safeForReview);
  setSandboxDevice('desktop');
 }catch(error){sandboxStatus('تعذر إكمال الاختبار: '+safeText(error&&error.message||error,300),true)}
 finally{if(button){button.disabled=false;button.textContent='إعادة اختبار النسخة التجريبية'}}
}
function exportFinalApproval(){
 var check=$('si-ai-final-approval-check');
 if(!check||!check.checked||!sandboxState.tests||!sandboxState.tests.safeForReview){
  sandboxStatus('أكمل الاختبار وعلّم مربع الموافقة قبل إصدار حزمة التطبيق.',true);return
 }
 sandboxState.finalApproved=true;
 var payload={
  schemaVersion:1,generatedAt:new Date().toISOString(),finalApproval:true,
  approvalText:'موافقة المستخدم على إعداد طلب نقل التخطيط بعد المراجعة البرمجية.',
  source:{path:sandboxState.route,title:sandboxState.title},
  proposedLayout:layoutProposal,
  matchedSections:sandboxState.layoutMatches,
  layoutApplied:sandboxState.layoutApplied,
  tests:sandboxState.tests,
  production:{changed:false,committed:false,deployed:false,requiresSeparateCodeReview:true}
 };
 var blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'});
 var objectUrl=URL.createObjectURL(blob),link=make('a');
 link.href=objectUrl;link.download='approved-page-layout-'+new Date().toISOString().slice(0,10)+'.json';
 D.body.appendChild(link);link.click();link.remove();window.setTimeout(function(){URL.revokeObjectURL(objectUrl)},1500);
 sandboxStatus('تم تسجيل اعتمادك النهائي وإصدار حزمة التطبيق. لم يتم تعديل الصفحة الأصلية؛ الحزمة جاهزة للمراجعة البرمجية والنقل المنفصل.',false);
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
 clearSandbox();
 var rawLayout=data.proposedLayout||data.proposed_layout||data.layoutPlan||data.layout;
 layoutProposal=normalizeLayout(rawLayout,data);layoutDevice='desktop';
 renderLayoutPreview();render();
}
function selectFile(file){
 selectedFile=null;clearSandbox();layoutProposal=null;renderLayoutPreview();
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
 $('si-ai-page-context').addEventListener('change',function(){clearSandbox();clearSelectedPageScan();updateSandboxControls()});
 $('si-ai-scan-selected-page').addEventListener('click',scanSelectedPage);
 loadPageCatalog();
 $('si-ai-create-sandbox').addEventListener('click',createSandbox);
 $('si-ai-clear-sandbox').addEventListener('click',clearSandbox);
 $('si-export-repair-plan').addEventListener('click',function(){exportPlan(true)});
 $('si-export-all-proposals').addEventListener('click',function(){exportPlan(false)});
 window.addEventListener('si:report-ready',function(event){addFindingProposals(event.detail)});
 render();
}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();