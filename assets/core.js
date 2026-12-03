/* ============================================================
   core.js — الأساسيات المشتركة لكل صفحات أدوات الأعضاء
   (مساعدات الواجهة + تسجيل الدخول عبر Firebase + بوابة الأعضاء)
   الكود هنا منقول من قالب المدونة مع تعديلات بسيطة للعمل باستقلال.
   ============================================================ */
(function(){
'use strict';
var D=document,H=D.documentElement,B=D.body;
var $=function(s,c){return(c||D).querySelector(s)},$$=function(s,c){return[].slice.call((c||D).querySelectorAll(s))};
var store={get:function(k,d){try{var v=localStorage.getItem('tg:'+k);return v===null?d:JSON.parse(v)}catch(e){return d}},set:function(k,v){try{localStorage.setItem('tg:'+k,JSON.stringify(v))}catch(e){}}};
var C=window.TGC||{};
function el(tag,attrs,kids){var n=D.createElement(tag);for(var a in attrs||{}){if(a==='text')n.textContent=attrs[a];else if(a.slice(0,2)==='on')n.addEventListener(a.slice(2),attrs[a]);else if(attrs[a]!==null&&attrs[a]!==false)n.setAttribute(a,attrs[a])}[].concat(kids||[]).forEach(function(k){if(k!==null&&k!==undefined)n.appendChild(typeof k==='string'?D.createTextNode(k):k)});return n}
function icon(id){var s=D.createElementNS('http://www.w3.org/2000/svg','svg'),u=D.createElementNS('http://www.w3.org/2000/svg','use');s.setAttribute('class','ic');s.setAttribute('aria-hidden','true');u.setAttribute('href','#i-'+id);s.appendChild(u);return s}
function btn(label,ic,fn,cls){return el('button',{type:'button','class':'btn '+(cls||''),onclick:fn},[ic?icon(ic):null,label])}
function today(d){d=d||new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()}
function on(key,def){var v=C[key]===undefined?def:C[key];return !/^(لا|no|false|0|إخفاء|اخفاء)$/i.test(v)}
var toastEl,toastT;
function toast(msg,action,fn){if(toastEl)toastEl.remove();clearTimeout(toastT);toastEl=el('div',{'class':'toast',role:'status'},[msg,action?el('button',{type:'button',text:action,onclick:function(){fn();toastEl.remove()}}):null]);($('dialog[open]:last-of-type')||B).appendChild(toastEl);toastT=setTimeout(function(){toastEl.remove()},action?9000:2800)}
function copy(t){var done=function(){toast('تم النسخ ✓')};var old=function(){var a=el('textarea',{});a.value=t;B.appendChild(a);a.select();try{D.execCommand('copy');done()}catch(e){toast('تعذر النسخ')}a.remove()};if(navigator.clipboard)navigator.clipboard.writeText(t).then(done,old);else old()}

/* ---------- الإعدادات (من config.js) ---------- */
var AUTH_KEY=(C['مفتاح Firebase']||'').trim(),LOGIN_URL='login.html';
var session=store.get('auth',null),authSubs=[];
function loggedIn(){return !!(session&&session.refresh)}
function saveSession(s){var was=loggedIn();session=s;store.set('auth',s);paintAuth();if(was!==loggedIn())authSubs.slice().forEach(function(f){try{f()}catch(e){}})}
function authMsg(code){code=String(code||'').split(' ')[0];if(/^WEAK_PASSWORD/.test(code))return'كلمة المرور ضعيفة (6 أحرف على الأقل).';return({EMAIL_EXISTS:'هذا البريد مسجّل مسبقاً، جرّب تسجيل الدخول.',INVALID_LOGIN_CREDENTIALS:'البريد أو كلمة المرور غير صحيحة.',EMAIL_NOT_FOUND:'لا يوجد حساب بهذا البريد.',INVALID_PASSWORD:'كلمة المرور غير صحيحة.',USER_DISABLED:'تم تعطيل هذا الحساب.',INVALID_EMAIL:'صيغة البريد الإلكتروني غير صحيحة.',MISSING_PASSWORD:'اكتب كلمة المرور.',TOO_MANY_ATTEMPTS_TRY_LATER:'محاولات كثيرة، حاول لاحقاً.',OPERATION_NOT_ALLOWED:'تسجيل الدخول بالبريد غير مفعّل في Firebase.'})[code]||'تعذر إكمال العملية، حاول مرة أخرى.'}
function authPost(url,body,form){return fetch(url,{method:'POST',headers:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json'},body:form?body:JSON.stringify(body)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error((j.error&&j.error.message)||'ERR');return j},function(){throw new Error('ERR')})})}
function authApi(m,body){return authPost('https://identitytoolkit.googleapis.com/v1/accounts:'+m+'?key='+encodeURIComponent(AUTH_KEY),body)}
function fromTokens(j){return{email:j.email,uid:j.localId||j.user_id,id:j.idToken||j.id_token,refresh:j.refreshToken||j.refresh_token,exp:Date.now()+(+(j.expiresIn||j.expires_in)||3600)*1000-60000}}
function getToken(){if(!loggedIn())return Promise.resolve(null);if(session.exp>Date.now())return Promise.resolve(session.id);return authPost('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(AUTH_KEY),'grant_type=refresh_token&refresh_token='+encodeURIComponent(session.refresh),true).then(function(j){var s=fromTokens(j);s.email=session.email;saveSession(s);return s.id}).catch(function(){saveSession(null);return null})}

/* ---------- التنقل بين الدخول والصفحات ---------- */
function onLoginPage(){return /(^|\/)login(\.html)?$/.test(location.pathname.replace(/\/$/,''))}
function goLogin(){if(!onLoginPage())store.set('next',location.href);location.href=LOGIN_URL}
function goNext(){var n=store.get('next','');store.set('next','');location.href=n&&n.indexOf(location.origin+'/')===0?n:'./'}
function signOut(){saveSession(null);loginPage();toast('تم تسجيل الخروج')}
function toolLinks(){return[{t:'تحويل PDF إلى Excel',u:'pdf-to-excel.html'},{t:'استخراج النص من الصور',u:'image-to-text.html'},{t:'مطابقة الملفات',u:'reconcile.html'}]}

/* ---------- بوابة الأعضاء ---------- */
function lockCard(){return el('div',{'class':'members-lock tgt-lock'},[el('b',{text:AUTH_KEY?'هذه الأداة لأعضاء الموقع فقط':'خدمة الحسابات غير مفعّلة'}),el('span',{text:AUTH_KEY?'سجّل الدخول أو أنشئ حساباً مجانياً لاستخدامها.':'تواصل مع مدير الموقع.'}),AUTH_KEY?btn('تسجيل الدخول','user',goLogin,'primary'):el('span')])}
function verify(){return getToken().then(function(t){if(!t)return false;return authApi('lookup',{idToken:t}).then(function(){return true},function(e){if(/INVALID_ID_TOKEN|USER_NOT_FOUND|TOKEN_EXPIRED|CREDENTIAL_TOO_OLD|USER_DISABLED/.test(e.message))saveSession(null);return false})})}
function gate(node,render){var tk=0;
 function run(){var my=++tk;node.textContent='';
  if(!AUTH_KEY||!loggedIn()){node.appendChild(lockCard());return}
  node.appendChild(el('div',{'class':'auth-card',role:'status',text:'جارٍ التحقق من حسابك…'}));
  verify().then(function(ok){if(my!==tk)return;node.textContent='';
   if(ok)render(node);
   else if(!loggedIn())node.appendChild(lockCard());
   else node.appendChild(el('div',{'class':'auth-card'},[el('p',{text:'تعذّر التحقق من الحساب الآن. تحقق من الاتصال ثم أعد المحاولة.'}),btn('إعادة المحاولة',null,run)]))})}
 authSubs.push(run);run()}

/* ---------- هيكل الصفحة: الرأس والتنقل والتذييل ---------- */
function blogUrl(){var u=(C['رابط المدونة']||'').trim();return /^https?:\/\//i.test(u)?u:''}
function paintAuth(){var is=loggedIn(),b=$('#acct-btn');
 if(b){var t=is?'خروج ('+(session.email||'')+')':'تسجيل الدخول';b.setAttribute('title',t);b.setAttribute('aria-label',t);b.lastChild.textContent=is?'خروج':'دخول'}}
function chrome(){
 var here=location.pathname.split('/').pop()||'index.html',host=$('#chrome');if(!host)return;
 var name=C['اسم الموقع']||'أدوات الأعضاء',bu=blogUrl();
 var nav=el('nav',{'class':'tools-nav','aria-label':'الأدوات'},[el('a',{href:'./',text:'الرئيسية'})].concat(toolLinks().map(function(x){var a=el('a',{href:x.u,text:x.t});if(x.u===here)a.setAttribute('aria-current','page');return a})));
 if(here==='index.html'||here==='')nav.firstChild.setAttribute('aria-current','page');
 var theme=el('button',{type:'button','class':'btn icon',title:'تبديل الوضع الليلي','aria-label':'تبديل الوضع الليلي',onclick:function(){var d=H.getAttribute('data-theme')==='dark'?'light':'dark';H.setAttribute('data-theme',d);store.set('mode',d)}},[icon('moon')]);
 var acct=el('button',{type:'button','class':'btn',id:'acct-btn',onclick:function(){loggedIn()?signOut():goLogin()}},[icon('user'),'دخول']);
 host.appendChild(el('header',{'class':'site-head'},[el('div',{'class':'wrap head-row'},[
  el('a',{'class':'site-name',href:'./',text:name}),
  el('div',{'class':'head-acts'},[bu?el('a',{'class':'btn',href:bu,text:'← المدونة'}):null,theme,acct])]),
  el('div',{'class':'wrap'},nav)]));
 var f=el('footer',{'class':'site-foot'},[el('div',{'class':'wrap'},[bu?el('a',{href:bu,text:'العودة إلى المدونة'}):null,el('span',{text:' تتم معالجة الملفات داخل متصفحك ولا تُرفع إلى أي خادم.'})])]);
 D.body.appendChild(f)}

/* ---------- صفحة تسجيل الدخول ---------- */
function loginPage(){
 var slot=$('#login-slot');if(!slot)return;slot.textContent='';
 if(!AUTH_KEY){slot.appendChild(el('div',{'class':'auth-card'},[el('h2',{text:'تسجيل الدخول'}),el('p',{text:'خدمة الحسابات غير مفعّلة حالياً.'})]));return}
 if(loggedIn()){slot.appendChild(el('div',{'class':'auth-card'},[el('h2',{text:'أهلاً بك 👋'}),el('p',{text:'أنت مسجّل الدخول باسم '+(session.email||'')}),btn('متابعة',null,goNext,'primary')].concat(toolLinks().map(function(x){return el('a',{'class':'btn',href:x.u,text:x.t})}),[btn('تسجيل الخروج',null,signOut)])));return}
 var mode='in',msg=el('div',{'class':'auth-msg',role:'status','aria-live':'polite'});
 function say(t,k){msg.textContent=t||'';msg.className='auth-msg'+(k?' '+k:'')}
 var em=el('input',{type:'email',required:'required',autocomplete:'email',placeholder:'name@example.com',dir:'ltr'}),pw=el('input',{type:'password',required:'required',autocomplete:'current-password',minlength:'6',dir:'ltr'});
 var submit=el('button',{type:'submit','class':'btn primary',text:'دخول'}),forgot=el('button',{type:'button','class':'auth-link',text:'نسيت كلمة المرور؟',onclick:function(){var e=em.value.trim();if(!e)return say('اكتب بريدك الإلكتروني أولاً.','err');say('جارٍ الإرسال…');authApi('sendOobCode',{requestType:'PASSWORD_RESET',email:e}).then(function(){say('أرسلنا رابط إعادة تعيين كلمة المرور إلى بريدك.','ok')}).catch(function(x){say(authMsg(x.message),'err')})}});
 var tabIn=btn('تسجيل الدخول',null,function(){setMode('in')}),tabUp=btn('حساب جديد',null,function(){setMode('up')});
 function setMode(m){mode=m;tabIn.setAttribute('aria-pressed',String(m==='in'));tabUp.setAttribute('aria-pressed',String(m==='up'));submit.textContent=m==='in'?'دخول':'إنشاء الحساب';pw.setAttribute('autocomplete',m==='in'?'current-password':'new-password');forgot.hidden=m!=='in';say('')}
 var form=el('form',{'class':'auth-card',novalidate:null,onsubmit:function(e){e.preventDefault();if(!em.value.trim()||!pw.value)return say('أكمل البريد وكلمة المرور.','err');submit.disabled=true;say('جارٍ المعالجة…');
  authApi(mode==='in'?'signInWithPassword':'signUp',{email:em.value.trim(),password:pw.value,returnSecureToken:true}).then(function(j){saveSession(fromTokens(j));say('تم بنجاح ✓','ok');setTimeout(goNext,500)}).catch(function(x){say(authMsg(x.message),'err');submit.disabled=false})}},[
  el('h2',{text:'مرحباً بك'}),el('div',{'class':'auth-tabs',role:'group'},[tabIn,tabUp]),
  el('label',null,['البريد الإلكتروني',em]),el('label',null,['كلمة المرور',pw]),msg,submit,forgot,
  el('p',{'class':'auth-note',text:'الحساب نفسه المستخدم في المدونة؛ لكن الدخول هنا منفصل لأن الأدوات على موقع مستقل.'})]);
 slot.appendChild(form);setMode('in');
}

/* ---------- المكتبات الخارجية ---------- */
var LIBS={pdf:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',pdfw:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',xlsx:'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',tess:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',exc:['https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js','https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js']},libP={};
function lib(k){return libP[k]||(libP[k]=new Promise(function(res,rej){var u=[].concat(LIBS[k]),n=0;(function next(){var s=document.createElement('script');s.src=u[n];s.onload=res;s.onerror=function(){s.remove();if(++n<u.length)next();else{delete libP[k];rej(new Error('تعذّر تحميل مكتبة الأداة، تحقق من الاتصال.'))}};document.head.appendChild(s)})()}))}
function ocrWorker(lang,logger){return lib('tess').then(function(){return Tesseract.createWorker(lang,1,{logger:function(m){if(logger)logger(m)}})})}

function init(){
 var m=store.get('mode',null);if(!m)m=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';H.setAttribute('data-theme',m);
 chrome();paintAuth();loginPage();if(loggedIn()&&session.exp<Date.now())getToken()}

window.TG={D:D,H:H,B:B,$:$,$$:$$,C:C,el:el,icon:icon,btn:btn,toast:toast,copy:copy,store:store,gate:gate,verify:verify,loggedIn:loggedIn,goLogin:goLogin,lib:lib,LIBS:LIBS,ocrWorker:ocrWorker,init:init};
})();
