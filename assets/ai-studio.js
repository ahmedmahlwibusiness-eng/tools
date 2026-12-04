/* مركز الذكاء الاصطناعي — يعتمد على engine-ai.js وFirebase Auth الموجودين في المشروع */
(function(){
'use strict';
var G=window.TG,D=document;
var MODES={
 assistant:{title:'المساعد الذكي',label:'اكتب سؤالك أو اشرح ما تحتاج المساعدة فيه',placeholder:'مثال: ضع لي خطة عملية لتحسين مهارة إدارة الوقت...',temperature:0.45},
 writer:{title:'كاتب المقالات',label:'ما موضوع المقال أو النص الذي تريد كتابته؟',placeholder:'اكتب الموضوع والفكرة الأساسية والنقاط التي تريد تناولها...',temperature:0.7},
 translate:{title:'الترجمة',label:'النص المراد ترجمته',placeholder:'ألصق النص المراد ترجمته هنا...',temperature:0.15},
 summarize:{title:'التلخيص',label:'النص المراد تلخيصه',placeholder:'ألصق المقال أو النص الطويل هنا...',temperature:0.2},
 self:{title:'مساعد تطوير الذات',label:'ما المهارة أو الهدف الذي تريد تطويره؟',placeholder:'مثال: أريد تحسين مهاراتي في التواصل أو Excel أو إدارة الوقت...',temperature:0.45},
 ideas:{title:'توليد الأفكار',label:'اكتب المجال أو الموضوع الذي تريد أفكاراً حوله',placeholder:'مثال: أفكار مقالات عملية عن تطوير الذات وتنمية المهارات...',temperature:0.8},
 proofread:{title:'التدقيق والتحرير',label:'النص الذي تريد مراجعته',placeholder:'ألصق النص هنا وسأراجع اللغة والإملاء والأسلوب...',temperature:0.15}
};
var LANGS=[['ar','العربية'],['en','الإنجليزية'],['fr','الفرنسية'],['tr','التركية'],['es','الإسبانية'],['de','الألمانية']];
function aiStudio(slot){
  var wrap=G.el('section',{'class':'ai-studio'});
  var top=G.el('div',{'class':'ai-studio-head'},[
    G.el('h2',{text:'اختر الأداة المناسبة'}),
    G.el('p',{text:'اكتب طلبك، وحدد الخيارات، ثم اضغط تشغيل الأداة.'})
  ]);
  var mode=G.el('select',{'class':'ai-select','aria-label':'نوع الأداة'},Object.keys(MODES).map(function(k){return G.el('option',{value:k,text:MODES[k].title})}));
  var modeLabel=G.el('label',{'class':'ai-field-label'},['الأداة',mode]);
  var input=G.el('textarea',{'class':'ai-textarea',rows:'8',maxlength:'16000',placeholder:MODES.assistant.placeholder,'aria-label':MODES.assistant.label});
  var inputLabel=G.el('label',{'class':'ai-field-label'},[MODES.assistant.label,input]);
  var detail=G.el('input',{'class':'ai-text-input',type:'text',maxlength:'500',placeholder:'تفاصيل إضافية أو الجمهور المستهدف (اختياري)'});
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
  var go=G.btn('تشغيل الأداة','target',run,'primary');
  go.classList.add('ai-run');
  var clear=G.btn('مسح المدخلات',null,function(){input.value='';detail.value='';output.textContent='';outputBox.hidden=true;status.textContent='';history=[];chat.textContent=''});
  var controls=G.el('div',{'class':'ai-controls'},[go,clear]);
  var status=G.el('p',{'class':'ai-status',role:'status','aria-live':'polite'});
  var output=G.el('pre',{'class':'ai-output-text'});
  var outputBox=G.el('section',{'class':'ai-output-box',hidden:'hidden'},[
    G.el('div',{'class':'ai-output-head'},[
      G.el('h3',{text:'النتيجة'}),
      G.el('div',{'class':'ai-output-actions'},[
        G.btn('نسخ',null,function(){G.copy(output.textContent)}),
        G.btn('تنزيل TXT',null,function(){G.dl(new Blob(['\ufeff'+output.textContent],{type:'text/plain;charset=utf-8'}),'ai-result.txt')})
      ])
    ]),output
  ]);
  var chat=G.el('div',{'class':'ai-chat-history','aria-live':'polite'});
  var history=[];
  var note=G.el('p',{'class':'ai-privacy-note',text:'تنبيه الخصوصية: عند استخدام الخدمة المشتركة، يُرسل النص إلى Google Gemini. في الحصة المجانية قد تُستخدم الطلبات لتحسين منتجات Google؛ لا تدخل كلمات مرور أو بيانات شخصية أو مستندات مالية وسرية.'});
  function updateMode(){
    var m=MODES[mode.value];
    inputLabel.firstChild.textContent=m.label;
    input.placeholder=m.placeholder;
    input.setAttribute('aria-label',m.label);
    langLabel.hidden=mode.value!=='translate';
    detailLabel.hidden=mode.value==='translate'||mode.value==='summarize'||mode.value==='proofread';
    toneLabel.hidden=mode.value==='translate';
    if(mode.value!=='assistant'){history=[];chat.textContent=''}
    outputBox.hidden=true;status.textContent='';
  }
  function promptFor(m,content,extra){
    var style=tone.value==='formal'?'رسمي ومهني':tone.value==='simple'?'مبسط وسهل':tone.value==='detailed'?'مفصل ومنظم':'واضح ومباشر';
    var task='';
    if(m==='assistant')task='أنت مساعد ذكي باللغة العربية. أجب بدقة ووضوح وبطريقة عملية. إذا لم تكن متأكداً فاذكر ذلك ولا تخترع معلومات.';
    if(m==='writer')task='اكتب مقالاً عربياً أصلياً ومنظماً حول الموضوع أدناه. ضع عنواناً جذاباً ومقدمة وعناوين فرعية وخاتمة، وتجنب الحشو والادعاءات غير الموثقة. الأسلوب: '+style+'.';
    if(m==='translate')task='ترجم النص التالي إلى '+(LANGS.find(function(x){return x[0]===lang.value})||LANGS[0])[1]+'. حافظ على المعنى والسياق والتنسيق، ولا تضف شرحاً إلا عند الضرورة.';
    if(m==='summarize')task='لخّص النص التالي تلخيصاً أميناً يحافظ على الأفكار الأساسية والتفاصيل المهمة، واحذف التكرار دون تغيير المعنى. استخدم نقاطاً وعناوين عند الحاجة.';
    if(m==='self')task='أنت مدرب عملي لتطوير الذات وتنمية المهارات. أنشئ خطة قابلة للتنفيذ لمدة 30 يوماً، بأهداف قابلة للقياس وخطوات أسبوعية وتمارين يومية ومؤشرات متابعة. لا تقدم وعوداً مبالغاً فيها.';
    if(m==='ideas')task='اقترح 15 فكرة متنوعة وقابلة للتنفيذ حول الموضوع أدناه. اشرح كل فكرة باختصار، وميّز الأفكار الأكثر سهولة للبدء.';
    if(m==='proofread')task='راجع النص التالي لغوياً وإملائياً ونحوياً، وحسّن الوضوح والأسلوب مع الحفاظ على المعنى والمعلومات والأسماء والأرقام. اعرض النص المنقح أولاً، ثم اذكر أهم التعديلات باختصار.';
    var context=extra?'\n\nتفاصيل إضافية من المستخدم: '+extra:'';
    if(m==='assistant'&&history.length){
      context+='\n\nسياق الحوار السابق:\n'+history.slice(-6).map(function(h){return'المستخدم: '+h.q+'\nالمساعد: '+h.a}).join('\n\n');
    }
    return task+context+'\n\n'+(m==='assistant'?'سؤال المستخدم: ':m==='writer'?'الموضوع: ':m==='translate'?'النص: ':m==='summarize'?'النص: ':m==='self'?'الهدف: ':m==='ideas'?'المجال: ':'النص المطلوب تدقيقه: ')+content;
  }
  async function run(){
    var m=mode.value,content=input.value.trim(),extra=detail.value.trim();
    if(!content){status.textContent='اكتب الموضوع أو النص أولاً.';input.focus();return}
    if(content.length>16000){status.textContent='النص طويل جداً؛ اختصره إلى 16000 حرف أو أقل.';return}
    if(!window.AI||!AI.ready()){status.textContent='خدمة الذكاء الاصطناعي غير مفعّلة. على مدير الموقع ربط خادم Gemini أو إدخال مفتاح محلي.';return}
    go.disabled=true;go.textContent='جارٍ التنفيذ…';status.textContent='جارٍ إرسال الطلب إلى النموذج…';
    try{
      var p=promptFor(m,content,extra);
      var r=await AI.ask(p,[],{temperature:MODES[m].temperature,maxOutputTokens:4096});
      var answer=String(r.text||'').trim();
      if(!answer)throw new Error('لم يرجع النموذج نصاً. أعد المحاولة.');
      output.textContent=answer;outputBox.hidden=false;
      if(m==='assistant'){
        history.push({q:content,a:answer});
        chat.appendChild(G.el('article',{'class':'ai-chat-turn'},[
          G.el('p',{'class':'ai-chat-question',text:'سؤالك: '+content}),
          G.el('pre',{'class':'ai-chat-answer',text:answer})
        ]));
        chat.scrollTop=chat.scrollHeight;
      }
      status.textContent=r.truncated?'اكتملت النتيجة، لكن الرد قد يكون مختصراً بسبب حد الإخراج.':'اكتمل التنفيذ بنجاح.';
    }catch(e){status.textContent='تعذّر التنفيذ: '+(e&&e.message||'خطأ غير معروف')}
    finally{go.disabled=false;go.textContent='تشغيل الأداة'}
  }
  mode.addEventListener('change',updateMode);
  wrap.appendChild(top);
  wrap.appendChild(G.el('div',{'class':'ai-form-grid'},[modeLabel,toneLabel,langLabel,detailLabel]));
  wrap.appendChild(inputLabel);
  wrap.appendChild(controls);
  wrap.appendChild(status);
  wrap.appendChild(chat);
  wrap.appendChild(outputBox);
  wrap.appendChild(AI.panel());
  wrap.appendChild(note);
  slot.appendChild(wrap);
  updateMode();
}
function start(){
  G.init();
  G.$$('.tgt[data-tool="ai"]').forEach(function(slot){
    G.gate(slot,function(n){
      G.allowedIds().then(function(ids){
        n.textContent='';
        if(ids.indexOf('ai')<0)n.appendChild(G.deniedCard());
        else aiStudio(n);
      });
    });
  });
}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',start);else start();
})();
