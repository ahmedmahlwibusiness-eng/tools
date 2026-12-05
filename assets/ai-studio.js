/* مركز أدوات الذكاء الاصطناعي المستقلة */
(function(){
'use strict';
var G=window.TG,D=document;
var MODES={
 assistant:{id:'ai_assistant',title:'المساعد الذكي',icon:'💬',desc:'اسأل واستوضح واحصل على إجابات عملية باللغة العربية.',label:'ما السؤال أو المهمة التي تحتاج مساعدة فيها؟',placeholder:'مثال: ضع لي خطة عملية لتحسين مهارة إدارة الوقت...',temperature:0.45},
 writer:{id:'ai_writer',title:'كاتب المقالات',icon:'✍️',desc:'أنشئ مقالات احترافية بعناوين ومقدمة وخاتمة.',label:'ما موضوع المقال أو النص الذي تريد كتابته؟',placeholder:'اكتب الموضوع والفكرة الأساسية والنقاط التي تريد تناولها...',temperature:0.7},
 translate:{id:'ai_translate',title:'المترجم الذكي',icon:'🌐',desc:'ترجم النصوص مع الحفاظ على المعنى والسياق والتنسيق.',label:'أدخل النص المراد ترجمته',placeholder:'ألصق النص المراد ترجمته هنا...',temperature:0.15},
 summarize:{id:'ai_summarize',title:'التلخيص الذكي',icon:'📝',desc:'اختصر النصوص الطويلة واستخرج أهم أفكارها.',label:'أدخل النص الذي تريد تلخيصه',placeholder:'ألصق المقال أو النص الطويل هنا...',temperature:0.2},
 self:{id:'ai_self',title:'مدرب تطوير الذات',icon:'🎯',desc:'حوّل أهدافك إلى خطة تطوير عملية قابلة للمتابعة.',label:'ما المهارة أو الهدف الذي تريد تطويره؟',placeholder:'مثال: أريد تحسين مهاراتي في التواصل أو Excel أو إدارة الوقت...',temperature:0.45},
 ideas:{id:'ai_ideas',title:'مولّد الأفكار',icon:'💡',desc:'ولّد أفكاراً متنوعة وقابلة للتنفيذ للكتابة والمشروعات.',label:'اكتب المجال أو الموضوع الذي تريد أفكاراً حوله',placeholder:'مثال: أفكار مقالات عملية عن تطوير الذات وتنمية المهارات...',temperature:0.8},
 proofread:{id:'ai_proofread',title:'المدقق اللغوي',icon:'🔎',desc:'راجع النصوص لغوياً وحسّن وضوحها مع الحفاظ على معناها.',label:'أدخل النص الذي تريد مراجعته',placeholder:'ألصق النص هنا وسأراجع اللغة والإملاء والأسلوب...',temperature:0.15}
};
var ORDER=['assistant','writer','translate','summarize','self','ideas','proofread'];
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
 var detail=G.el('input',{'class':'ai-text-input',type:'text',maxlength:'500',placeholder:'الجمهور المستهدف أو تفاصيل إضافية (اختياري)'});
 var detailLabel=G.el('label',{'class':'ai-field-label'},['تفاصيل إضافية (اختياري)',detail]);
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
 var go=G.btn('تشغيل الأداة','target',run,'primary');go.classList.add('ai-run');
 var clear=G.btn('مسح المدخلات',null,function(){
  input.value='';detail.value='';output.textContent='';outputBox.hidden=true;status.textContent='';history=[];chat.textContent='';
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
  if(key==='assistant')task='أنت مساعد ذكي باللغة العربية. أجب بدقة ووضوح وبطريقة عملية. إذا لم تكن متأكداً فاذكر ذلك ولا تخترع معلومات.';
  if(key==='writer')task='اكتب مقالاً عربياً أصلياً ومنظماً حول الموضوع أدناه. ضع عنواناً جذاباً ومقدمة وعناوين فرعية وخاتمة، وتجنب الحشو والادعاءات غير الموثقة. الأسلوب: '+style+'.';
  if(key==='translate')task='ترجم النص التالي إلى '+(LANGS.find(function(x){return x[0]===lang.value})||LANGS[0])[1]+'. حافظ على المعنى والسياق والتنسيق، ولا تضف شرحاً إلا عند الضرورة.';
  if(key==='summarize')task='لخّص النص التالي تلخيصاً أميناً يحافظ على الأفكار الأساسية والتفاصيل المهمة، واحذف التكرار دون تغيير المعنى. استخدم نقاطاً وعناوين عند الحاجة.';
  if(key==='self')task='أنت مدرب عملي لتطوير الذات وتنمية المهارات. أنشئ خطة قابلة للتنفيذ لمدة 30 يوماً، بأهداف قابلة للقياس وخطوات أسبوعية وتمارين يومية ومؤشرات متابعة. لا تقدم وعوداً مبالغاً فيها.';
  if(key==='ideas')task='اقترح 15 فكرة متنوعة وقابلة للتنفيذ حول الموضوع أدناه. اشرح كل فكرة باختصار، وميّز الأفكار الأكثر سهولة للبدء.';
  if(key==='proofread')task='راجع النص التالي لغوياً وإملائياً ونحوياً، وحسّن الوضوح والأسلوب مع الحفاظ على المعنى والمعلومات والأسماء والأرقام. اعرض النص المنقح أولاً، ثم اذكر أهم التعديلات باختصار.';
  var context=extra?'\n\nتفاصيل إضافية من المستخدم: '+extra:'';
  if(key==='assistant'&&history.length)context+='\n\nسياق الحوار السابق:\n'+history.slice(-6).map(function(h){return'المستخدم: '+h.q+'\nالمساعد: '+h.a}).join('\n\n');
  var label=key==='assistant'?'سؤال المستخدم: ':key==='writer'?'الموضوع: ':key==='translate'?'النص: ':key==='summarize'?'النص: ':key==='self'?'الهدف: ':key==='ideas'?'المجال: ':'النص المطلوب تدقيقه: ';
  return task+context+'\n\n'+label+content;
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
 wrap.appendChild(G.el('div',{'class':'ai-form-grid'},[toneLabel,langLabel,detailLabel]));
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
   else aiStudio(n,key);
  });
 });
}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',start);else start();
})();