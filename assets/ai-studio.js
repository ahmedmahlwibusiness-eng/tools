/* مركز أدوات الذكاء الاصطناعي المستقلة */
(function(){
'use strict';
var G=window.TG,D=document;
var MODES={
 report:{id:'ai_report',title:'مساعد صانع التقارير',icon:'📑',desc:'استمع إلى المشكلة، اقترح صيغاً دقيقة، واسأل لاستكمال المعلومات قبل إنشاء تقرير مهني.',label:'اشرح المشكلة كما حدثت',placeholder:'اشرح المشكلة بلغتك العادية...',temperature:0.18},
 assistant:{id:'ai_assistant',title:'المساعد الذكي',icon:'💬',desc:'اسأل واستوضح واحصل على إجابات عملية باللغة العربية.',label:'ما السؤال أو المهمة التي تحتاج مساعدة فيها؟',placeholder:'مثال: ضع لي خطة عملية لتحسين مهارة إدارة الوقت...',temperature:0.45},
 writer:{id:'ai_writer',title:'كاتب المقالات',icon:'✍️',desc:'أنشئ مقالات احترافية بعناوين ومقدمة وخاتمة.',label:'ما موضوع المقال أو النص الذي تريد كتابته؟',placeholder:'اكتب الموضوع والفكرة الأساسية والنقاط التي تريد تناولها...',temperature:0.7},
 translate:{id:'ai_translate',title:'المترجم الذكي',icon:'🌐',desc:'ترجم النصوص مع الحفاظ على المعنى والسياق والتنسيق.',label:'أدخل النص المراد ترجمته',placeholder:'ألصق النص المراد ترجمته هنا...',temperature:0.15},
 summarize:{id:'ai_summarize',title:'التلخيص الذكي',icon:'📝',desc:'اختصر النصوص الطويلة واستخرج أهم أفكارها.',label:'أدخل النص الذي تريد تلخيصه',placeholder:'ألصق المقال أو النص الطويل هنا...',temperature:0.2},
 self:{id:'ai_self',title:'مدرب تطوير الذات',icon:'🎯',desc:'حوّل أهدافك إلى خطة تطوير عملية قابلة للمتابعة.',label:'ما المهارة أو الهدف الذي تريد تطويره؟',placeholder:'مثال: أريد تحسين مهاراتي في التواصل أو Excel أو إدارة الوقت...',temperature:0.45},
 ideas:{id:'ai_ideas',title:'مولّد الأفكار',icon:'💡',desc:'ولّد أفكاراً متنوعة وقابلة للتنفيذ للكتابة والمشروعات.',label:'اكتب المجال أو الموضوع الذي تريد أفكاراً حوله',placeholder:'مثال: أفكار مقالات عملية عن تطوير الذات وتنمية المهارات...',temperature:0.8},
 proofread:{id:'ai_proofread',title:'المدقق اللغوي',icon:'🔎',desc:'راجع النصوص لغوياً وحسّن وضوحها مع الحفاظ على معناها.',label:'أدخل النص الذي تريد مراجعته',placeholder:'ألصق النص هنا وسأراجع اللغة والإملاء والأسلوب...',temperature:0.15}
};
var ORDER=['assistant','report','writer','translate','summarize','self','ideas','proofread'];
var LANGS=[['ar','العربية'],['en','الإنجليزية'],['fr','الفرنسية'],['tr','التركية'],['es','الإسبانية'],['de','الألمانية']];
function renderHub(slot){
 G.allowedIds().then(function(ids){
  slot.textContent='';
  var visible=ORDER.filter(function(k){return ids.indexOf(MODES[k].id)>=0});
  if(!visible.length){slot.appendChild(G.deniedCard());return}
  var grid=G.el('div',{'class':'tool-cards ai-hub-grid'});
  visible.forEach(function(k){
   var m=MODES[k],a=G.el('a',{'class':'tool-card ai-hub-card',href:'ai-tool.html?tool='+encodeURIComponent(k)},[
    G.el('span',{'class':'ai-hub-icon','aria-hidden':'true',text:m.icon}),
    G.el('h2',{text:m.title}),G.el('p',{text:m.desc}),
    G.el('span',{'class':'ai-hub-link',text:'فتح الأداة ←'})
   ]);
   grid.appendChild(a);
  });
  slot.appendChild(grid);
 }).catch(function(){slot.textContent='تعذّر تحميل الأدوات. حدّث الصفحة وحاول مجدداً.'});
}
function aiStudio(slot,key){
 var m=MODES[key];
 var wrap=G.el('section',{'class':'ai-studio'});
 var top=G.el('div',{'class':'ai-studio-head'},[
  G.el('h2',{text:m.title}),
  G.el('p',{text:m.desc+' اكتب طلبك، حدّد الخيارات، ثم شغّل الأداة.'})
 ]);
 var input=G.el('textarea',{'class':'ai-textarea',rows:'8',maxlength:'16000',placeholder:m.placeholder,'aria-label':m.label});
 var inputLabel=G.el('label',{'class':'ai-field-label'},[m.label,input]);
 var detail=G.el('input',{'class':'ai-text-input',type:'text',maxlength:'500',placeholder:'تفاصيل إضافية تساعد على تحسين النتيجة (اختياري)'});
 var detailNames={
  assistant:['سياق أو معلومات مساعدة (اختياري)','اذكر السياق أو القيود أو ما جربته سابقاً...'],
  writer:['الجمهور المستهدف أو نقاط يجب تضمينها','مثال: موظفون مبتدئون، مع تضمين أمثلة عملية...'],
  self:['مستواك الحالي والموارد المتاحة','مثال: مبتدئ، 20 دقيقة يومياً، وهاتفي فقط...'],
  ideas:['القيود أو الموارد أو المجال الفرعي','مثال: ميزانية محدودة، مشروع منزلي، جمهور الشباب...']
 };
 var detailMeta=detailNames[key]||['تفاصيل إضافية (اختياري)','أضف أي سياق يساعد على تحسين النتيجة...'];
 detail.placeholder=detailMeta[1];
 var detailLabel=G.el('label',{'class':'ai-field-label'},[detailMeta[0],detail]);
 var lang=G.el('select',{'class':'ai-select','aria-label':'لغة الترجمة'},LANGS.map(function(x){return G.el('option',{value:x[0],text:x[1]})}));
 lang.value='en';
 var langLabel=G.el('label',{'class':'ai-field-label ai-lang-field'},['الترجمة إلى',lang]);
 var tone=G.el('select',{'class':'ai-select','aria-label':'أسلوب الإجابة'},[
  G.el('option',{value:'clear',text:'واضح ومباشر'}),
  G.el('option',{value:'formal',text:'رسمي ومهني'}),
  G.el('option',{value:'simple',text:'مبسط وسهل'}),
  G.el('option',{value:'detailed',text:'مفصل ومنظم'})
 ]);
 var toneLabel=G.el('label',{'class':'ai-field-label'},['أسلوب الإجابة',tone]);
 function selectField(label,items,value){
  var control=G.el('select',{'class':'ai-select','aria-label':label},items.map(function(x){return G.el('option',{value:x[0],text:x[1]})}));
  if(value)control.value=value;
  var field=G.el('label',{'class':'ai-field-label'},[label,control]);
  return{field:field,control:control};
 }
 var taskFields=[],taskControls={};
 function addTaskField(id,label,items,value){
  var f=selectField(label,items,value);taskControls[id]=f.control;taskFields.push(f.field);
 }
 if(key==='assistant')addTaskField('answerFormat','تنسيق الإجابة',[['balanced','إجابة منظمة مع أمثلة عند الحاجة'],['brief','مختصرة ومباشرة'],['steps','خطوات تنفيذية مرتبة'],['compare','مقارنة بين الخيارات']],'balanced');
 if(key==='writer')addTaskField('wordCount','طول المقال التقريبي',[['500','نحو 500 كلمة'],['800','نحو 800 كلمة'],['1200','نحو 1200 كلمة'],['1800','نحو 1800 كلمة']],'800');
 if(key==='translate')addTaskField('sourceLang','لغة النص الأصلي',[['auto','تحديد تلقائي'],['ar','العربية'],['en','الإنجليزية'],['fr','الفرنسية'],['tr','التركية'],['es','الإسبانية'],['de','الألمانية']],'auto');
 if(key==='summarize'){
  addTaskField('summarySize','حجم الملخص',[['brief','موجز جداً'],['medium','متوسط'],['detailed','مفصل']],'medium');
  addTaskField('summaryFormat','طريقة العرض',[['bullets','نقاط رئيسية'],['paragraph','فقرات مترابطة'],['executive','ملخص تنفيذي مع توصيات واردة في النص']],'bullets');
 }
 if(key==='self'){
  addTaskField('planDays','مدة الخطة',[['7','7 أيام'],['30','30 يوماً'],['60','60 يوماً'],['90','90 يوماً']],'30');
  addTaskField('dailyMinutes','الوقت اليومي المتاح',[['15','15 دقيقة'],['30','30 دقيقة'],['45','45 دقيقة'],['60','ساعة']],'30');
 }
 if(key==='ideas'){
  addTaskField('ideaCount','عدد الأفكار',[['10','10 أفكار'],['15','15 فكرة'],['25','25 فكرة'],['30','30 فكرة']],'15');
  addTaskField('ideaType','نوع الأفكار',[['mixed','متنوعة'],['articles','مقالات ومحتوى'],['projects','مشروعات وخدمات'],['skills','مهارات وأنشطة عملية']],'mixed');
 }
 if(key==='proofread'){
  addTaskField('editLevel','درجة التحرير',[['light','تصحيح الأخطاء فقط'],['balanced','تصحيح وتحسين الأسلوب'],['deep','تحرير عميق مع الحفاظ على المعنى']],'balanced');
  addTaskField('proofFormat','شكل النتيجة',[['both','النص المنقح ثم أبرز التعديلات'],['clean','النص المنقح فقط'],['review','النص المنقح مع ملاحظات مواضع الالتباس']],'both');
 }
 var go=G.btn('تشغيل الأداة','target',run,'primary');go.classList.add('ai-run');
 var clear=G.btn('مسح المدخلات',null,function(){
  input.value='';detail.value='';output.textContent='';outputBox.hidden=true;status.textContent='';history=[];chat.textContent='';tone.value='clear';lang.value='en';taskFields.forEach(function(field){var control=field.querySelector('select');if(control)control.selectedIndex=0});
 });
 var controls=G.el('div',{'class':'ai-controls'},[
  go,clear,G.el('a',{'class':'btn',href:'ai-studio.html',text:'كل أدوات AI'})
 ]);
 var status=G.el('p',{'class':'ai-status',role:'status','aria-live':'polite'});
 var output=G.el('pre',{'class':'ai-output-text'});
 var outputBox=G.el('section',{'class':'ai-output-box',hidden:'hidden'},[
  G.el('div',{'class':'ai-output-head'},[
   G.el('h3',{text:'النتيجة'}),
   G.el('div',{'class':'ai-output-actions'},[
    G.btn('نسخ',null,function(){G.copy(output.textContent)}),
    G.btn('تنزيل TXT',null,function(){G.dl(new Blob(['\ufeff'+output.textContent],{type:'text/plain;charset=utf-8'}),'ai-result-'+key+'.txt')})
   ])
  ]),output
 ]);
 var chat=G.el('div',{'class':'ai-chat-history','aria-live':'polite'}),history=[];
 var note=G.el('p',{'class':'ai-privacy-note',text:'تنبيه الخصوصية: عند استخدام الخدمة المشتركة، يُرسل النص إلى Google Gemini. لا تدخل كلمات مرور أو بيانات شخصية أو مستندات مالية وسرية.'});
 if(key==='translate'){detailLabel.hidden=true;toneLabel.hidden=true}else{langLabel.hidden=true}
 if(key==='summarize'||key==='proofread')detailLabel.hidden=true;
 if(key!=='assistant')chat.hidden=true;
 function promptFor(content,extra){
  var style=tone.value==='formal'?'رسمي ومهني':tone.value==='simple'?'مبسط وسهل':tone.value==='detailed'?'مفصل ومنظم':'واضح ومباشر';
  var task='';
  if(key==='assistant'){
   var formats={brief:'أجب باختصار ومباشرة.',steps:'نظّم الإجابة في خطوات تنفيذية مرقمة.',compare:'إذا تعددت الخيارات فقارن بينها بجدول يوضح المزايا والقيود.'};
   task='أنت مساعد عملي باللغة العربية. أجب بدقة ووضوح، وافصل بين الحقائق والاستنتاجات. إذا كانت المعلومة غير مؤكدة فصرّح بذلك ولا تخترعها. '+(formats[taskControls.answerFormat&&taskControls.answerFormat.value]||'قدّم إجابة منظمة وأمثلة عند الحاجة.')+' أسلوب العرض: '+style+'.';
  }
  if(key==='writer')task='اكتب مقالاً عربياً أصلياً يقارب '+taskControls.wordCount.value+' كلمة. ابدأ بعنوان واضح ومقدمة جذابة، ثم عناوين فرعية متسلسلة، وأمثلة عملية، وخاتمة مفيدة. تجنب الحشو وتكرار الفكرة والادعاءات غير الموثقة. لا تختلق إحصاءات أو مصادر. الأسلوب: '+style+'.';
  if(key==='translate'){
   var src=taskControls.sourceLang.value==='auto'?'اللغة التي تحددها من النص':'اللغة '+(LANGS.find(function(x){return x[0]===taskControls.sourceLang.value})||LANGS[0])[1];
   task='ترجم من '+src+' إلى '+(LANGS.find(function(x){return x[0]===lang.value})||LANGS[0])[1]+'. حافظ على المعنى والسياق والنبرة والأسماء والأرقام والتواريخ وتنسيق الفقرات والقوائم والجداول. لا تلخص ولا تضف معلومات. إذا احتمل تعبير معنى غير واضح فحافظ عليه وأشر إليه باقتضاب.';
  }
  if(key==='summarize'){
   var sizes={brief:'في 5 إلى 7 نقاط قصيرة',medium:'في ملخص متوسط يلتقط الأفكار والتفاصيل المهمة',detailed:'في ملخص مفصل منظم يحافظ على الحجج والتفاصيل الجوهرية'};
   var formats={bullets:'اعرضه في نقاط رئيسية',paragraph:'اكتبه في فقرات مترابطة',executive:'ابدأ بخلاصة تنفيذية ثم القرارات أو التوصيات المذكورة صراحة في النص'};
   task='لخّص النص بأمانة '+sizes[taskControls.summarySize.value]+'. '+formats[taskControls.summaryFormat.value]+'. ميّز ما ورد صراحة عما تستنتجه، ولا تضف توصيات أو حقائق من خارج النص، ولا تحذف التحفظات أو الأرقام المهمة.';
  }
  if(key==='self')task='أنت مدرب عملي لتطوير الذات وتنمية المهارات. صمم خطة لمدة '+taskControls.planDays.value+' يوماً بوقت يومي متاح '+taskControls.dailyMinutes.value+' دقيقة. ابدأ بتحديد نقطة البداية والهدف القابل للقياس، ثم قسّم الخطة إلى مراحل أسبوعية، ومهام يومية قصيرة، وتمارين تطبيقية، ومؤشرات تقدم واضحة، ومراجعة أسبوعية وخطة للتعامل مع التعثر. اجعلها واقعية ومتدرجة ولا تعد بنتائج مضمونة.';
  if(key==='ideas'){
   var types={mixed:'متنوعة بين محتوى ومبادرات ومشروعات ومهارات',articles:'موضوعات مقالات وسلاسل محتوى',projects:'مشروعات وخدمات قابلة للتنفيذ',skills:'مهارات وأنشطة عملية قابلة للتعلم'};
   task='اقترح '+taskControls.ideaCount.value+' فكرة '+types[taskControls.ideaType.value]+' حول الموضوع. لكل فكرة اذكر: وصفاً موجزاً، الفئة المستفيدة، مستوى الجهد (منخفض/متوسط/مرتفع)، أول خطوة عملية، وما الذي يجعلها مختلفة. تجنب التكرار، ورتب الأفكار بحسب سهولة البدء والأثر المتوقع دون ادعاء ضمان النجاح.';
  }
  if(key==='proofread'){
   var levels={light:'صحح الأخطاء الإملائية والنحوية الواضحة فقط مع أقل تغيير ممكن',balanced:'صحح الأخطاء وحسّن سلاسة الجمل والوضوح مع الحفاظ على نبرة الكاتب',deep:'أعد تحرير الصياغة والبناء عند الحاجة مع عدم تغيير المعنى أو الوقائع'};
   var formats={both:'اعرض النص المنقح أولاً ثم أهم التعديلات',clean:'اعرض النص المنقح فقط دون مقدمة أو تعليق',review:'اعرض النص المنقح ثم الملاحظات والمواضع التي تحتاج تأكيداً من الكاتب'};
   task='راجع النص باللغة نفسها. '+levels[taskControls.editLevel.value]+'. حافظ حرفياً على الأسماء والأرقام والتواريخ والمبالغ والمصطلحات والوقائع، ولا تستكمل أي معلومة ناقصة من عندك. '+formats[taskControls.proofFormat.value]+'.';
  }
  var context=extra?'\n\nسياق أو قيود إضافية من المستخدم: '+extra:'';
  if(key==='assistant'&&history.length)context+='\n\nسياق الحوار السابق:\n'+history.slice(-6).map(function(h){return'المستخدم: '+h.q+'\nالمساعد: '+h.a}).join('\n\n');
  var label=key==='assistant'?'طلب المستخدم: ':key==='writer'?'موضوع المقال ونقاطه: ':key==='translate'?'النص المطلوب ترجمته: ':key==='summarize'?'النص المطلوب تلخيصه: ':key==='self'?'الهدف المراد تطويره: ':key==='ideas'?'المجال أو الموضوع: ':'النص المطلوب تدقيقه: ';
  return task+context+'\n\n'+label+'\n'+content;
 }
 async function run(){
  var content=input.value.trim(),extra=detail.value.trim();
  if(!content){status.textContent='اكتب الموضوع أو النص أولاً.';input.focus();return}
  if(content.length>16000){status.textContent='النص طويل جداً؛ اختصره إلى 16000 حرف أو أقل.';return}
  if(!window.AI||!AI.ready()){status.textContent='خدمة الذكاء الاصطناعي غير مفعّلة. راجع إعدادات الخدمة أو اتصل بالمدير.';return}
  go.disabled=true;go.textContent='جارٍ التنفيذ…';status.textContent='جارٍ إرسال الطلب إلى النموذج…';
  try{
   var result=await AI.ask(promptFor(content,extra),[],{toolId:m.id,temperature:m.temperature,maxOutputTokens:4096});
   var answer=String(result.text||'').trim();if(!answer)throw new Error('لم يرجع النموذج نصاً. أعد المحاولة.');
   output.textContent=answer;outputBox.hidden=false;
   if(key==='assistant'){
    history.push({q:content,a:answer});
    chat.appendChild(G.el('article',{'class':'ai-chat-turn'},[
     G.el('p',{'class':'ai-chat-question',text:'سؤالك: '+content}),
     G.el('pre',{'class':'ai-chat-answer',text:answer})
    ]));
    chat.scrollTop=chat.scrollHeight;
   }
   status.textContent=result.truncated?'اكتملت النتيجة، لكن الرد قد يكون مختصراً بسبب حد الإخراج.':'اكتمل التنفيذ بنجاح.';
  }catch(e){status.textContent='تعذّر التنفيذ: '+(e&&e.message||'خطأ غير معروف')}
  finally{go.disabled=false;go.textContent='تشغيل الأداة'}
 }
 wrap.appendChild(top);
 var visibleFields=[];
 [toneLabel,langLabel,detailLabel].concat(taskFields).forEach(function(field){if(!field.hidden)visibleFields.push(field)});
 wrap.appendChild(G.el('div',{'class':'ai-form-grid'},visibleFields));
 wrap.appendChild(inputLabel);wrap.appendChild(controls);wrap.appendChild(status);
 wrap.appendChild(chat);wrap.appendChild(outputBox);
 wrap.appendChild(AI.panel(null,m.id));wrap.appendChild(note);
 slot.appendChild(wrap);
}
function start(){
 G.init();
 var hub=G.$('#ai-hub');
 if(hub){G.gate(hub,renderHub);return}
 var slot=G.$('#ai-tool');
 if(!slot)return;
 var key=new URLSearchParams(location.search).get('tool')||'';
 if(!MODES[key]){slot.appendChild(G.deniedCard());return}
 G.gate(slot,function(n){
  G.allowedIds().then(function(ids){
   n.textContent='';
   if(ids.indexOf(MODES[key].id)<0)n.appendChild(G.deniedCard());
   else if(key==='report'&&typeof window.TGReportStudio==='function')window.TGReportStudio(n,MODES[key]);
   else aiStudio(n,key);
  });
 });
}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',start);else start();
})();