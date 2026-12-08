/* ============================================================
   engine-ai.js — قراءة الصور وخط اليد والجداول الممسوحة بنموذج ذكاء اصطناعي (اختياري)
   - يعمل عبر خادم Gemini مشترك آمن (المفتاح محفوظ في الخادم)، أو بمفتاح شخصي اختياري يحفظ في متصفح العضو.
   - في وضع الخادم تُرسل الصور/ملفات PDF المطلوبة إلى Google Gemini بعد التحقق من جلسة Firebase.
   - مزوّدون: Google Gemini، Anthropic Claude، OpenAI. اسم النموذج قابل للتعديل.
   ============================================================ */
(function(g){'use strict';
var AI={};
AI.PROV={
  gemini:{name:'Google Gemini',model:'gemini-3.5-flash-lite',link:'https://aistudio.google.com/apikey',tip:'له باقة مجانية، ومناسب للبداية.'},
  anthropic:{name:'Anthropic Claude',model:'claude-sonnet-4-5',link:'https://console.anthropic.com/settings/keys',tip:'دقة عالية في الجداول والخط العربي.'},
  openai:{name:'OpenAI',model:'gpt-4o',link:'https://platform.openai.com/api-keys',tip:'يتطلب رصيداً في الحساب.'}};
AI.sharedUrl=function(){
  var c=g.TGC||{},u=String(c['رابط خادم الذكاء الاصطناعي']||'').trim();
  return /^https:\/\//i.test(u)?u.replace(/\/+$/,''):'';
};
function store(){return g.TG&&g.TG.store||{get:function(k,d){return d},set:function(){}}}
AI.cfg=function(){var c=store().get('ai',null)||{};c.p=c.p&&AI.PROV[c.p]?c.p:'gemini';c.k=c.k||{};c.m=c.m||{};return c};
AI.save=function(c){store().set('ai',c)};
AI.key=function(){var c=AI.cfg();return(c.k[c.p]||'').trim()};
AI.model=function(){if(AI.sharedUrl())return 'gemini-3.5-flash-lite';var c=AI.cfg();return(c.m[c.p]||'').trim()||AI.PROV[c.p].model};
AI.ready=function(){return !!AI.sharedUrl()||!!AI.key()};
AI.label=function(){return AI.sharedUrl()?'Google Gemini (الخادم المشترك)':AI.PROV[AI.cfg().p].name};

/* ---------- الاتصال ---------- */
function errMsg(status,body,prov){
  var m='';try{var j=JSON.parse(body);m=(j.error&&(j.error.message||j.error))||j.message||''}catch(e){m=String(body||'').slice(0,200)}
  m=String(m).slice(0,300);
  if(status===401||status===403||/API key|api_key|invalid x-api-key|permission/i.test(m)&&status<500)return 'مفتاح API غير صالح أو غير مصرّح له ('+status+'). تحقق من المفتاح في إعدادات الذكاء الاصطناعي.';
  if(status===429)return 'تجاوزتَ حد الطلبات أو الرصيد المتاح لدى '+AI.PROV[prov].name+'. انتظر قليلاً أو راجع باقتك.';
  if(status===404||/model/i.test(m)&&status===400)return 'النموذج «'+AI.model()+'» غير متاح لهذا المفتاح. غيّر اسم النموذج في الإعدادات. ('+m+')';
  if(status===413||/too large|payload/i.test(m))return 'الصورة كبيرة جداً على المزوّد.';
  if(status===503||/high demand|overloaded|unavailable/i.test(m))return 'خادم '+AI.PROV[prov].name+' مزدحم مؤقتاً (503). انتظر دقيقة ثم أعد المحاولة، أو استخدم القراءة المحلية للصفحات النصية.';
  return 'خطأ من '+AI.PROV[prov].name+' ('+status+'): '+m}
function sleep(ms){return new Promise(function(r){setTimeout(r,ms)})}
async function post(url,headers,body,prov,signal){
  var last;
  for(var t=0;t<4;t++){
    var ctl=new AbortController(),to=setTimeout(function(){ctl.abort()},150000),res;
    try{res=await fetch(url,{method:'POST',headers:headers,body:JSON.stringify(body),signal:ctl.signal})}
    catch(e){clearTimeout(to);last=new Error(e&&e.name==='AbortError'?'انتهت مهلة الاتصال بالنموذج.':'تعذّر الاتصال بالمزوّد. تحقق من الإنترنت أو من حاجب الإعلانات/الشبكة.');if(t<3){await sleep(1500*(t+1));continue}throw last}
    clearTimeout(to);
    var txt=await res.text();
    if(res.ok){try{return JSON.parse(txt)}catch(e){throw new Error('ردّ غير مفهوم من المزوّد.')}}
    if((res.status===429||res.status>=500)&&t<3){await sleep(2000*Math.pow(2,t)+Math.floor(Math.random()*600));continue}
    throw new Error(errMsg(res.status,txt,prov))}
  throw last}
/* يعيد {text, truncated} */
async function sharedAsk(prompt,images,opt){
  var tg=g.TG,token=tg&&tg.getIdToken?await tg.getIdToken():null;
  if(!token)throw new Error('انتهت جلسة الدخول. سجّل الدخول إلى الموقع ثم أعد المحاولة.');
  var url=AI.sharedUrl()+'/api/ai';
  var res;
  try{
    res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
      body:JSON.stringify({prompt:String(prompt||''),images:(images||[]),json:!!opt.json,
        temperature:typeof opt.temperature==='number'?opt.temperature:0.2,
        maxOutputTokens:opt.maxOutputTokens||((images&&images.length)?8192:3072),toolId:String(opt.toolId||'')})});
  }catch(e){throw new Error('تعذّر الاتصال بخادم الذكاء الاصطناعي. تحقق من رابط الخادم وإعدادات النشر.')}
  var payload={};try{payload=await res.json()}catch(e){}
  if(!res.ok)throw new Error(payload&&payload.error&&payload.error.message||'فشل طلب الذكاء الاصطناعي ('+res.status+').');
  return{text:String(payload.text||''),truncated:!!payload.truncated};
}
AI.ask=async function(prompt,images,opt){
  opt=opt||{};images=images||[];
  /* عند إعداد خادم الموقع لا يُرسل مفتاح Gemini إلى المتصفح مطلقاً */
  if(AI.sharedUrl())return sharedAsk(prompt,images,opt);
  var c=AI.cfg(),p=c.p,key=AI.key(),model=AI.model();
  if(!key)throw new Error('لم تُدخل مفتاح API للذكاء الاصطناعي. افتح «إعدادات الذكاء الاصطناعي» وأدخله، أو اربط خادم الموقع المشترك.');
  var j,text='',trunc=false;
  if(p==='gemini'){
    var parts=[{text:prompt}].concat(images.map(function(i){return{inline_data:{mime_type:i.mime,data:i.b64}}}));
    var gc={temperature:typeof opt.temperature==='number'?opt.temperature:0,maxOutputTokens:opt.maxOutputTokens||65536};if(opt.json)gc.responseMimeType='application/json';
    j=await post('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{'Content-Type':'application/json','x-goog-api-key':key},{contents:[{role:'user',parts:parts}],generationConfig:gc},p);
    var cd=j.candidates&&j.candidates[0];
    if(!cd){var br=j.promptFeedback&&j.promptFeedback.blockReason;throw new Error(br?'رفض النموذج قراءة الصورة ('+br+').':'لم يُرجع النموذج نتيجة.')}
    text=((cd.content&&cd.content.parts)||[]).map(function(q){return q.text||''}).join('');trunc=cd.finishReason==='MAX_TOKENS'}
  else if(p==='anthropic'){
    var cont=images.map(function(i){return{type:'image',source:{type:'base64',media_type:i.mime,data:i.b64}}}).concat([{type:'text',text:prompt}]);
    j=await post('https://api.anthropic.com/v1/messages',{'Content-Type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},{model:model,max_tokens:8192,messages:[{role:'user',content:cont}]},p);
    text=(j.content||[]).filter(function(q){return q.type==='text'}).map(function(q){return q.text}).join('');trunc=j.stop_reason==='max_tokens'}
  else{
    var oc=[{type:'text',text:prompt}].concat(images.map(function(i){return{type:'image_url',image_url:{url:'data:'+i.mime+';base64,'+i.b64,detail:'high'}}}));
    var body={model:model,messages:[{role:'user',content:oc}]};if(opt.json)body.response_format={type:'json_object'};
    j=await post('https://api.openai.com/v1/chat/completions',{'Content-Type':'application/json','Authorization':'Bearer '+key},body,p);
    var ch=j.choices&&j.choices[0];text=(ch&&ch.message&&ch.message.content)||'';trunc=!!ch&&ch.finish_reason==='length'}
  return{text:text,truncated:trunc}};
/* ---------- استخراج JSON من ردّ النموذج (مع إصلاح القطع) ---------- */
AI.parseJSON=function(t){
  t=String(t||'').replace(/^\uFEFF/,'').trim();
  var f=/```(?:json)?\s*([\s\S]*?)```/i.exec(t);if(f)t=f[1].trim();
  var clean=function(x){return x.replace(/,\s*([}\]])/g,'$1')};
  var a=t.indexOf('{'),b=t.lastIndexOf('}');
  if(a>=0&&b>a){try{return JSON.parse(clean(t.slice(a,b+1)))}catch(e){}}
  /* إصلاح JSON مقطوع: نقتصّ عند آخر صف كامل ونغلق الأقواس */
  var s=a>=0?t.slice(a):t,cut=s.lastIndexOf('],');
  if(cut>0){try{return JSON.parse(clean(s.slice(0,cut+1)+']}'))}catch(e){}}
  cut=s.lastIndexOf(']');
  if(cut>0){
    var sub=s.slice(0,cut+1);
    if(sub.indexOf('"rows"')>=0){
      try{return JSON.parse(clean(sub+'}'))}catch(e){}
      try{return JSON.parse(clean(sub+']}'))}catch(e){}
    }
  }
  return null};

/* ---------- المهام ---------- */
var P_TABLE='You are a precise table-extraction engine. The image is one page of a document (account statement, invoice, ledger or any table).\n'
 +'Extract EVERY row exactly as printed or written. Do not correct, calculate, summarize, reorder or skip any row (include total and balance rows).\n'
 +'Rules:\n'
 +'- Copy numbers, dates and codes character by character, keeping separators (, . / -) exactly as they appear. Convert Eastern Arabic digits (٠-٩) to Western digits (0-9) and nothing else.\n'
 +'- An empty cell is an empty string "".\n'
 +'- Every row must have the same number of cells as the header/widest row; keep columns aligned.\n'
 +'- If the table is Arabic (right-to-left), list each row\'s cells from the RIGHT-most column to the LEFT-most (first cell = right-most column) and set "rtl": true. Otherwise left to right and "rtl": false.\n'
 +'- Text that wraps across several lines inside one cell goes in that one cell, joined by a space.\n'
 +'- Text before/after the table (account name, period, currency, notes) goes in separate rows with a single cell.\n'
 +'- If a word or digit is unreadable put "؟" in its place. NEVER guess a number.\n'
 +'Return ONLY JSON: {"rtl":true|false,"rows":[["cell","cell"],["cell","cell"]]}';
var P_TEXT='Transcribe all text in this image exactly as written (handwritten, printed or mixed; Arabic, English or both).\n'
 +'Keep the original line breaks and reading order. Do not translate, summarize, correct spelling, or add comments or headings.\n'
 +'Keep numbers exactly as they appear. If a word or digit is unreadable write [؟] in its place and never guess numbers.\n'
 +'Return only the transcribed text.';
var P_PDF_TABLE='You are a precise document-to-Excel table extraction engine. The attached PDF is a multi-page financial/data document.\n'
 +'Extract the COMPLETE unified table across ALL pages of the PDF into a single clean JSON table.\n'
 +'Rules:\n'
 +'- Include the main table column header row(s) ONCE at the top, and extract EVERY data row and final total row from page 1 through the last page in exact order.\n'
 +'- DO NOT repeat page-level headers/footers (such as Tele No, Fax No, P.O.Box, page numbers like 1 / 18, print timestamps, or repeated table headers on pages 2+).\n'
 +'- Every row must have the EXACT same number of cells and exact same column order from start to finish.\n'
 +'- If the table is Arabic (right-to-left), list each row\'s cells from the RIGHT-most column to the LEFT-most (first cell = right-most column) and set "rtl": true. Otherwise "rtl": false.\n'
 +'- Copy numbers, dates and codes character by character. Convert Eastern Arabic digits (٠-٩) to Western digits (0-9). Empty cell = "".\n'
 +'- Return ONLY valid JSON: {"rtl":true|false,"rows":[["cell","cell"],["cell","cell"]]}';
function normTableResp(r){
  var j=AI.parseJSON(r.text);
  if(!j||!Array.isArray(j.rows))throw new Error('لم يُرجع النموذج جدولاً مفهوماً. أعد المحاولة أو جرّب صورة أوضح.');
  var w=0;j.rows=j.rows.map(function(x){return(Array.isArray(x)?x:[x]).map(function(c){return c==null?'':String(c).trim()})});
  j.rows.forEach(function(x){w=Math.max(w,x.length)});j.rows.forEach(function(x){while(x.length<w)x.push('')});
  return{rows:j.rows,rtl:!!j.rtl,truncated:r.truncated}}
AI.table=async function(img,hint,toolId){
  var r=await AI.ask(P_TABLE+(hint?'\nUser instructions (follow strictly while keeping valid JSON output): '+hint:''),[img],{json:true,toolId:toolId||'ocr'});
  return normTableResp(r)};
AI.pdf=async function(pdfB64,hint,toolId){
  var r=await AI.ask(P_PDF_TABLE+(hint?'\nUser instructions (follow strictly while keeping valid JSON output): '+hint:''),[{mime:'application/pdf',b64:pdfB64}],{json:true,toolId:toolId||'pdf'});
  return normTableResp(r)};
AI.text=async function(img,hint,toolId){
  var r=await AI.ask(P_TEXT+(hint?'\nUser instructions (follow strictly): '+hint:''),[img],{toolId:toolId||'ocr'}),t=String(r.text||'').trim().replace(/^```[a-z]*\n?|```$/g,'').trim();
  return{text:t,truncated:r.truncated}};
AI.test=async function(toolId){var r=await AI.ask('Reply with the single word: OK',[],{toolId:toolId||'ai_assistant'});return r.text.trim()};

/* ---------- لوحة الإعدادات ---------- */
AI.panel=function(onChange,toolId){
  var G=g.TG,el=G.el,c=AI.cfg();
  if(AI.sharedUrl()){
    var summary=el('summary',{text:'الذكاء الاصطناعي: خادم Gemini المشترك مهيّأ ✓'}),
      message=el('small',{'class':'ai-msg',role:'status'}),
      testShared=G.btn('اختبار اتصال الخادم',null,function(){
        message.textContent='جارٍ اختبار الاتصال…';
        AI.test(toolId).then(function(){message.textContent='✓ الخادم يعمل ('+AI.model()+')'},function(e){message.textContent='✗ '+e.message});
      });
    return el('details',{'class':'ai-box'},[summary,el('div',{'class':'ai-body'},[
      el('p',{'class':'ai-note',text:'يستخدم هذا الموقع خادم Gemini مشتركاً. مفتاح الخدمة محفوظ في الخادم ولا يُحفظ في متصفحك. تُرسل الصورة أو المستند إلى Google Gemini عند اختيار القراءة بالذكاء الاصطناعي؛ لا ترسل مستندات سرية أو بيانات مالية حساسة عبر الحصة المجانية.'}),
      el('div',{'class':'tgt-row'},[testShared]),message])]);
  }
  var sel=el('select',{},Object.keys(AI.PROV).map(function(k){return el('option',{value:k,text:AI.PROV[k].name})}));sel.value=c.p;
  var key=el('input',{type:'password',autocomplete:'off',dir:'ltr',placeholder:'الصق مفتاح API هنا'}),mdl=el('input',{type:'text',dir:'ltr',autocomplete:'off'});
  var tip=el('small',{'class':'ai-tip'}),msg=el('small',{'class':'ai-msg',role:'status'}),sum=el('summary',{});
  function paint(){var cc=AI.cfg();sel.value=cc.p;key.value=cc.k[cc.p]||'';mdl.value=cc.m[cc.p]||'';mdl.placeholder=AI.PROV[cc.p].model;
    tip.textContent='';tip.appendChild(document.createTextNode(AI.PROV[cc.p].tip+' '));tip.appendChild(el('a',{href:AI.PROV[cc.p].link,target:'_blank',rel:'noopener',text:'احصل على مفتاح'}));
    sum.textContent='الذكاء الاصطناعي لخط اليد والممسوحات: '+(AI.ready()?'مفعّل ✓ ('+AI.label()+')':'غير مفعّل')}
  function commit(){var cc=AI.cfg();cc.p=sel.value;cc.k[cc.p]=key.value.trim();cc.m[cc.p]=mdl.value.trim();AI.save(cc);paint();if(onChange)onChange()}
  sel.addEventListener('change',function(){var cc=AI.cfg();cc.p=sel.value;AI.save(cc);paint();if(onChange)onChange()});
  key.addEventListener('change',commit);mdl.addEventListener('change',commit);
  var test=G.btn('اختبار الاتصال',null,function(){commit();if(!AI.ready()){msg.textContent='أدخل المفتاح أولاً.';return}msg.textContent='جارٍ الاختبار…';
    AI.test().then(function(t){msg.textContent='✓ الاتصال يعمل ('+AI.model()+')'},function(e){msg.textContent='✗ '+e.message})});
  var clear=G.btn('مسح المفتاح',null,function(){var cc=AI.cfg();delete cc.k[cc.p];AI.save(cc);paint();msg.textContent='تم مسح المفتاح من هذا المتصفح.';if(onChange)onChange()});
  var box=el('details',{'class':'ai-box'},[sum,
    el('div',{'class':'ai-body'},[
      el('p',{'class':'ai-note',text:'التعرف على خط اليد والمستندات الممسوحة المعقدة يحتاج نموذجاً بصرياً. عند الاستخدام تُرسل صورة الصفحة إلى المزوّد الذي تختاره (وليس إلى هذا الموقع). المفتاح يُحفظ في متصفحك فقط. لا تستخدم هذا الخيار مع مستندات لا يجوز إرسالها إلى جهة خارجية.'}),
      el('div',{'class':'tgt-opts'},[el('label',{},['المزوّد',sel]),el('label',{},['مفتاح API',key]),el('label',{},['اسم النموذج (اختياري)',mdl])]),
      tip,el('div',{'class':'tgt-row'},[test,clear]),msg])]);
  paint();return box};
g.AI=AI;
if(typeof module!=='undefined'&&module.exports)module.exports=AI;
})(typeof window!=='undefined'?window:globalThis);
