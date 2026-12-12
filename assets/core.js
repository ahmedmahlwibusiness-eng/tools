/* ============================================================
   core.js — الأساسيات المشتركة لكل صفحات أدوات الأعضاء
   (مساعدات الواجهة + تسجيل الدخول عبر Firebase + بوابة الأعضاء)
   الكود هنا منقول من قالب المدونة مع تعديلات بسيطة للعمل باستقلال.
   ============================================================ */
(function(){
'use strict';
var D=document,H=D.documentElement,B=D.body;
var CORE_SCRIPT_URL=(D.currentScript&&D.currentScript.src)||'';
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

/* تنتقل الجلسة من المدونة عبر تذكرة قصيرة أحادية الاستخدام، لا عبر عنوان الصفحة. */

/* ---------- الإعدادات (من config.js) ---------- */
var AUTH_KEY=(C['مفتاح Firebase']||'').trim(),LOGIN_URL='login.html';
var FIREBASE_PROJECT_ID=String(C['معرف مشروع Firebase']||'tatwir-aldhaat-cef26').trim();
var FIREBASE_AUTH_DOMAIN=String(C['نطاق Firebase']||FIREBASE_PROJECT_ID+'.firebaseapp.com').trim();
var SDK_SESSION='firebase-sdk',authInstance=null,authReadyPromise=null,pendingAuthCredential=null;
var session=store.get('auth',null),authSubs=[],loginFlowInProgress=false;
function loggedIn(){return !!(session&&((session.internal===true&&session.token)||session.refresh))}
function saveSession(s){var was=loggedIn();session=s;store.set('auth',s);paintAuth();if(was!==loggedIn())authSubs.slice().forEach(function(f){try{f()}catch(e){}})}
function authClient(){
 if(authInstance)return authInstance;
 if(!window.firebase||!firebase.auth)throw new Error('تعذّر تحميل مكتبة تسجيل الدخول الآمن. حدّث الصفحة أو تحقق من الاتصال.');
 if(!firebase.apps.length)firebase.initializeApp({apiKey:AUTH_KEY,authDomain:FIREBASE_AUTH_DOMAIN,projectId:FIREBASE_PROJECT_ID});
 authInstance=firebase.auth();
 authReadyPromise=authInstance.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(function(){});
 authInstance.onAuthStateChanged(function(user){
  if(user)saveSdkSession(user).then(function(){if($('#login-slot')&&!loginFlowInProgress)loginPage()}).catch(function(){});
  else if(session&&session.refresh===SDK_SESSION){saveSession(null);if($('#login-slot')&&!loginFlowInProgress)loginPage()}
 });
 return authInstance;
}
function authReady(){var a=authClient();return(authReadyPromise||Promise.resolve()).then(function(){return a})}
function saveSdkSession(user){if(session&&session.internal===true)return Promise.resolve(session.token);return user.getIdToken().then(function(id){var s={email:user.email||'',displayName:String(user.displayName||session&&session.displayName||'').trim(),uid:user.uid,refresh:SDK_SESSION,exp:Date.now()+50*60*1000};var was=loggedIn();session=s;store.set('auth',s);paintAuth();if(!was)authSubs.slice().forEach(function(f){try{f()}catch(e){}});return id})}
function completePendingLink(user){if(!pendingAuthCredential)return Promise.resolve(user);var credential=pendingAuthCredential;pendingAuthCredential=null;return user.linkWithCredential(credential).then(function(r){return r.user}).catch(function(e){pendingAuthCredential=credential;throw e})}
function authErrorText(error){var code=String(error&&error.code||'').replace(/^auth\//,'');var map={'popup-closed-by-user':'تم إغلاق نافذة تسجيل الدخول قبل اكتمال العملية.','cancelled-popup-request':'هناك محاولة تسجيل دخول أخرى قيد التنفيذ.','invalid-credential':'البريد الإلكتروني أو كلمة المرور غير صحيحة.','invalid-login-credentials':'البريد الإلكتروني أو كلمة المرور غير صحيحة.','user-disabled':'تم تعطيل هذا الحساب.','network-request-failed':'تعذّر الاتصال بخدمة تسجيل الدخول. تحقق من الإنترنت وحاول مجدداً.','account-exists-with-different-credential':'هذا البريد مرتبط بطريقة دخول أخرى. سجّل الدخول بالطريقة السابقة أولاً، ثم أعد محاولة ربط الطريقة الجديدة.','credential-already-in-use':'طريقة الدخول هذه مرتبطة بحساب Firebase آخر. لم ندمج الحسابات تلقائياً.','provider-already-linked':'طريقة الدخول هذه مرتبطة بحسابك بالفعل.','email-already-in-use':'هذا البريد مرتبط بحساب آخر.','invalid-email':'صيغة البريد الإلكتروني غير صحيحة.','wrong-password':'كلمة المرور غير صحيحة.','user-not-found':'لا يوجد حساب بهذه البيانات.','weak-password':'كلمة المرور ضعيفة (6 أحرف على الأقل).','too-many-requests':'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.','operation-not-allowed':'طريقة تسجيل الدخول غير مفعّلة في Firebase.'};return map[code]||'تعذّر إكمال تسجيل الدخول. تحقق من إعدادات Firebase وحاول مجدداً.'}
function providerLogin(){return authReady().then(function(a){var provider=new firebase.auth.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});var current=a.currentUser;var operation=current?current.linkWithPopup(provider):a.signInWithPopup(provider);return operation.then(function(result){return completePendingLink(result.user)}).catch(function(error){if(error.code==='auth/account-exists-with-different-credential'){pendingAuthCredential=firebase.auth.GoogleAuthProvider.credentialFromError(error)}throw error})})}
function memberProviderLogin(){return authReady().then(function(a){var provider=new firebase.auth.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});var begin=function(){return a.signInWithPopup(provider)};var operation=a.currentUser?a.signOut().then(begin):begin();return operation.then(function(result){return result.user}).catch(function(error){if(error.code==='auth/account-exists-with-different-credential'){pendingAuthCredential=firebase.auth.GoogleAuthProvider.credentialFromError(error)}throw error})})}
function socialButton(label,say,done){var b=btn(label,'user',function(){b.disabled=true;say('جارٍ الاتصال بخدمة Google…');providerLogin().then(function(user){return saveSdkSession(user).then(function(token){return recordMember(token)}).then(function(){say('مرحباً بك، '+(user.displayName||'عضو')+' 👋 تم تسجيل الدخول بنجاح.','ok');if(done)done()})}).catch(function(e){say(authErrorText(e),'err')}).finally(function(){b.disabled=false})});b.classList.add('auth-social');return b}
function linkGoogleButton(){var b=btn('ربط حساب Google','user',function(){b.disabled=true;providerLogin().then(function(user){return saveSdkSession(user)}).then(function(){toast('تم ربط حساب Google بالحساب نفسه ✓');loginPage()}).catch(function(e){toast(authErrorText(e))}).finally(function(){b.disabled=false})});b.classList.add('auth-social');return b}
function accountLinkPanel(){
 var a=authInstance&&authInstance.currentUser;if(!a)return el('div',{'class':'auth-note',text:'لإدارة طرق الدخول القديمة، سجّل الدخول من جديد على هذا المتصفح.'});
 var ids=(a.providerData||[]).map(function(p){return p.providerId}),box=el('div',{'class':'auth-card auth-account-links'},[el('b',{text:'طرق الدخول المرتبطة بهذا الحساب'}),el('p',{'class':'auth-note',text:a.emailVerified?'البريد الإلكتروني موثّق ✓':'البريد الإلكتروني غير موثّق بعد؛ يجب تأكيده لاستخدام الأدوات المحمية.'})]);
 if(!a.emailVerified)box.appendChild(btn('إعادة إرسال رسالة تأكيد البريد','mail',function(){a.sendEmailVerification().then(function(){toast('أرسلنا رسالة تأكيد جديدة إلى بريدك.')}).catch(function(e){toast(authErrorText(e))})}));
 if(ids.indexOf('google.com')<0)box.appendChild(linkGoogleButton());
  if(ids.indexOf('password')<0){
  var email=el('input',{type:'email',value:a.email||'',autocomplete:'email',dir:'ltr'}),password=el('input',{type:'password',minlength:'6',autocomplete:'new-password',placeholder:'كلمة مرور جديدة',dir:'ltr'}),status=el('p',{'class':'auth-msg',role:'status'}),form=el('form',{'class':'auth-link-fields',onsubmit:function(e){e.preventDefault();if(!email.value.trim()||password.value.length<6){status.textContent='أدخل البريد وكلمة مرور من 6 أحرف على الأقل.';return}if(String(a.email||'').trim().toLowerCase()!==email.value.trim().toLowerCase()){status.textContent='استخدم البريد الإلكتروني المرتبط بالحساب الحالي لربط طريقة الدخول.';return}var submit=form.querySelector('button[type=submit]');submit.disabled=true;var credential=firebase.auth.EmailAuthProvider.credential(email.value.trim(),password.value);authReady().then(function(){var current=authInstance.currentUser;if(!current)throw new Error('سجّل الدخول مرة أخرى قبل ربط البريد.');return current.linkWithCredential(credential)}).then(function(r){return saveSdkSession(r.user)}).then(function(){status.textContent='تم ربط البريد وكلمة المرور بالحساب نفسه ✓';password.value=''}).catch(function(e){status.textContent=authErrorText(e)}).finally(function(){submit.disabled=false})}},[
   el('label',null,['البريد الإلكتروني',email]),passwordField('كلمة مرور',password),status,el('button',{type:'submit','class':'btn primary',text:'ربط البريد وكلمة المرور'})]);
  box.appendChild(el('b',{text:'إضافة البريد وكلمة المرور لهذا الحساب'}));box.appendChild(form);
 }
 if(ids.indexOf('google.com')>=0&&ids.indexOf('password')>=0)box.appendChild(el('p',{'class':'auth-note',text:'طريقتا الدخول مرتبطتان بحساب Firebase واحد.'}));
 return box;
}
function authMsg(code){code=String(code||'').split(' ')[0];if(/^WEAK_PASSWORD/.test(code))return'كلمة المرور ضعيفة (6 أحرف على الأقل).';return({EMAIL_EXISTS:'هذا البريد مسجّل مسبقاً، جرّب تسجيل الدخول.',INVALID_LOGIN_CREDENTIALS:'البريد أو كلمة المرور غير صحيحة.',EMAIL_NOT_FOUND:'لا يوجد حساب بهذا البريد.',INVALID_PASSWORD:'كلمة المرور غير صحيحة.',USER_DISABLED:'تم تعطيل هذا الحساب.',INVALID_EMAIL:'صيغة البريد الإلكتروني غير صحيحة.',UNAUTHORIZED_DOMAIN:'النطاق غير مضاف إلى النطاقات المسموح بها في Firebase Authentication.',API_KEY_INVALID:'مفتاح Firebase API غير صالح أو لا يخص المشروع الصحيح.',INVALID_ID_TOKEN:'انتهت صلاحية جلسة الدخول؛ سجّل الدخول مجدداً.',MISSING_PASSWORD:'اكتب كلمة المرور.',TOO_MANY_ATTEMPTS_TRY_LATER:'محاولات كثيرة، حاول لاحقاً.',OPERATION_NOT_ALLOWED:'تسجيل الدخول بالبريد غير مفعّل في Firebase.'})[code]||'تعذر إكمال العملية، حاول مرة أخرى.'}
function authPost(url,body,form){return fetch(url,{method:'POST',headers:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json'},body:form?body:JSON.stringify(body)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error((j.error&&j.error.message)||'ERR');return j},function(){throw new Error('ERR')})})}
function authApi(m,body){return authPost('https://identitytoolkit.googleapis.com/v1/accounts:'+m+'?key='+encodeURIComponent(AUTH_KEY),body)}
function fromTokens(j){return{email:j.email,uid:j.localId||j.user_id,id:j.idToken||j.id_token,refresh:j.refreshToken||j.refresh_token,exp:Date.now()+(+(j.expiresIn||j.expires_in)||3600)*1000-60000}}
function canResetOwnerAccount(){return !(session&&session.internal===true&&session.role!=='owner')}
function getToken(){if(!loggedIn())return Promise.resolve(null);if(session.internal===true){if(session.exp>Date.now())return Promise.resolve(session.token);saveSession(null);return Promise.resolve(null)}if(session.refresh===SDK_SESSION)return authReady().then(function(a){function tokenFor(user){return user?user.getIdToken():Promise.resolve(null)}if(a.currentUser)return tokenFor(a.currentUser);return new Promise(function(resolve){var stop=a.onAuthStateChanged(function(user){stop();if(!user){saveSession(null);resolve(null)}else tokenFor(user).then(resolve,function(){resolve(null)})})})}).catch(function(){return null});if(session.exp>Date.now())return Promise.resolve(session.id);return authPost('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(AUTH_KEY),'grant_type=refresh_token&refresh_token='+encodeURIComponent(session.refresh),true).then(function(j){var s=fromTokens(j);s.email=session.email;s.displayName=session.displayName||'';saveSession(s);return s.id}).catch(function(){saveSession(null);return null})}
function recordMember(token){
 if(session&&session.internal===true)return Promise.resolve();
 var base=String(C['رابط خادم الذكاء الاصطناعي']||'').trim();while(base.charAt(base.length-1)==='/')base=base.slice(0,-1);
 if(!base||!token)return Promise.resolve();
 return fetch(base+'/api/member/track',{method:'POST',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:'{}'}).then(function(){return true}).catch(function(){return false});
}
function trackCurrentMember(){
 if(!loggedIn())return Promise.resolve();
 return getToken().then(function(token){return recordMember(token)}).catch(function(){});
}

/* ---------- التنقل بين الدخول والصفحات ---------- */
function onLoginPage(){return /(^|\/)login(\.html)?$/.test(location.pathname.replace(/\/$/,''))}
function goLogin(){if(!onLoginPage())store.set('next',location.href);location.href=LOGIN_URL}
function goNext(){var n=store.get('next','');store.set('next','');location.href=n&&n.indexOf(location.origin+'/')===0?n:'./'}
function signOut(){var finish=function(){saveSession(null);location.href=LOGIN_URL};try{if(session&&session.internal===true){var current=session,base=workerBase();fetch(base+'/api/auth/internal/logout',{method:'POST',headers:{'Authorization':'Bearer '+current.token}}).catch(function(){}).finally(function(){if(authInstance)authInstance.signOut().catch(function(){});finish()});return}if(session&&session.refresh===SDK_SESSION){authReady().then(function(a){return a.signOut()}).then(finish,finish)}else if(window.firebase&&firebase.auth&&authInstance){authInstance.signOut().then(finish,finish)}else finish()}catch(e){finish()}}
var TI={
 ai:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/></svg>',
 pdf:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
 ocr:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 9"/></svg>',
 rec:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>'};
var AI_TOOL_ICONS={ai_assistant:'💬',ai_writer:'✍️',ai_translate:'🌐',ai_summarize:'📝',ai_self:'🎯',ai_ideas:'💡',ai_proofread:'🔎'};
Object.keys(AI_TOOL_ICONS).forEach(function(id){TI[id]='<span class="ai-tool-emoji" aria-hidden="true">'+AI_TOOL_ICONS[id]+'</span>';});
/* سجل الأدوات: أضف أداة جديدة هنا ثم أنشئ صفحتها */
var TOOLS=[
 {id:'ai_assistant',t:'المساعد الذكي',u:'ai-tool.html?tool=assistant',d:'اسأل واستوضح واحصل على إجابات عملية باللغة العربية.'},
 {id:'ai_writer',t:'كاتب المقالات',u:'ai-tool.html?tool=writer',d:'اكتب مقالات احترافية بعناوين ومقدمات وخاتمة.'},
 {id:'ai_translate',t:'المترجم الذكي',u:'ai-tool.html?tool=translate',d:'ترجم النصوص مع الحفاظ على المعنى والسياق والتنسيق.'},
 {id:'ai_summarize',t:'التلخيص الذكي',u:'ai-tool.html?tool=summarize',d:'لخّص النصوص الطويلة واستخرج أفكارها الأساسية.'},
 {id:'ai_self',t:'مدرب تطوير الذات',u:'ai-tool.html?tool=self',d:'حوّل أهدافك إلى خطة تطوير عملية قابلة للمتابعة.'},
 {id:'ai_ideas',t:'مولّد الأفكار',u:'ai-tool.html?tool=ideas',d:'ولّد أفكاراً متنوعة وواقعية للكتابة والمشروعات.'},
 {id:'ai_proofread',t:'المدقق اللغوي',u:'ai-tool.html?tool=proofread',d:'راجع النصوص لغوياً وحسّن وضوحها مع حفظ المعنى.'},
 {id:'pdf',t:'تحويل PDF إلى Excel',u:'pdf-to-excel.html',d:'استخرج الجداول من PDF (نصي أو ممسوح) إلى Excel مع تحقق حسابي من الأرصدة والمجاميع.'},
 {id:'ocr',t:'استخراج النص من الصور',u:'image-to-text.html',d:'حوّل الصور وخط اليد إلى نص أو جدول، مع تحسين تلقائي للصورة.'},
 {id:'rec',t:'مطابقة الملفات',u:'reconcile.html',d:'طابق كشفين أو حساباً وسيطاً: تصفية جزئية أو متعددة، وتقرير بما لم يُصفَّ.'}];

/* ---------- صلاحيات الأدوات (من Cloudflare Worker؛ permissions.js ملف قديم غير معتمد) ---------- */
var permsP;
/* يُحمَّل ملف الصلاحيات بمعرّف زمني حتى لا يعلق التعديل في كاش GitHub أو المتصفح */
function loadPerms(){return permsP||(permsP=new Promise(function(res){var s=D.createElement('script');
 s.src='assets/permissions.js?v='+Date.now();
 s.onload=function(){if(!window.TGPERMS&&window.console)console.error('permissions.js: ملف التوافق القديم غير صالح؛ صلاحيات الاستخدام تُحمّل من Cloudflare Worker.');res()};
 s.onerror=function(){if(window.console)console.error('permissions.js: تعذّر تحميل الملف.');res()};D.head.appendChild(s)}))}
function sha256(s){return crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)).then(function(b){return [].map.call(new Uint8Array(b),function(x){return('0'+x.toString(16)).slice(-2)}).join('')})}
function allowedIds(){
 var base=String(C['رابط خادم الذكاء الاصطناعي']||'').trim();while(base.charAt(base.length-1)==='/')base=base.slice(0,-1);
 return getToken().then(function(token){
  if(!base||!token)return [];
  return fetch(base+'/api/permissions',{headers:{'Authorization':'Bearer '+token}}).then(function(r){
   if(r.status===401||r.status===403)return [];
   if(!r.ok)throw new Error('تعذّر تحميل صلاحيات الحساب');
   return r.json();
  }).then(function(j){
   if(!j||!j.tools)throw new Error('رد الصلاحيات غير صحيح');
   return TOOLS.filter(function(t){return j.tools[t.id]===true}).map(function(t){return t.id});
  });
 }).catch(function(){return []});
}
function deniedCard(){return el('div',{'class':'auth-card'},[el('h2',{text:'هذه الأداة غير متاحة لحسابك'}),el('p',{text:'تواصل مع مدير الموقع إن كنت تحتاج إليها.'}),el('a',{'class':'btn',href:'./',text:'العودة للرئيسية'})])}
function paintNav(){var n=$('#tools-nav');if(!n)return;
 var here=location.pathname.split('/').pop()||'index.html';
 allowedIds().then(function(ids){n.textContent='';
  var home=el('a',{href:'./',text:'الرئيسية'});if(here==='index.html'||here==='')home.setAttribute('aria-current','page');n.appendChild(home);
  TOOLS.forEach(function(t){if(ids.indexOf(t.id)<0)return;var a=el('a',{href:t.u,text:t.t});if(t.u===here)a.setAttribute('aria-current','page');n.appendChild(a)})})}
function paintCards(){var box=$('#tool-cards');if(!box)return;
 allowedIds().then(function(ids){box.textContent='';var any=0;
  TOOLS.forEach(function(t){if(ids.indexOf(t.id)<0)return;any=1;var a=el('a',{'class':'tool-card',href:t.u});a.innerHTML=TI[t.id];a.appendChild(el('h2',{text:t.t}));a.appendChild(el('p',{text:t.d}));box.appendChild(a)});
  if(!any)box.appendChild(el('p',{'class':'page-lead',text:'لا توجد أدوات متاحة لحسابك حالياً.'}))})}

/* ---------- بوابة الأعضاء ---------- */
function syncEmail(j){var u=j&&j.users&&j.users[0];if(u&&u.email&&session&&u.email!==session.email){session.email=u.email;store.set('auth',session);paintAuth();paintNav();paintCards()}}
function lockCard(){return el('div',{'class':'members-lock tgt-lock'},[el('b',{text:'هذه الأداة متاحة للحسابات المصرّح بها فقط'}),el('span',{text:'استخدم اسم المستخدم المخصص لك، أو تواصل مع مدير النظام لإنشاء حساب.'}),btn('تسجيل الدخول','user',goLogin,'primary')])}
function verify(){return getToken().then(function(t){if(!t)return false;if(session&&session.internal===true){var base=workerBase();return fetch(base+'/api/permissions',{headers:{'Authorization':'Bearer '+t}}).then(function(r){if(r.status===401){saveSession(null);return false}return r.ok}).catch(function(){return false})}return authApi('lookup',{idToken:t}).then(function(j){syncEmail(j);return true},function(e){if(/INVALID_ID_TOKEN|USER_NOT_FOUND|TOKEN_EXPIRED|CREDENTIAL_TOO_OLD|USER_DISABLED/.test(e.message))saveSession(null);return false})})}
function gate(node,render){var tk=0;
 function run(){var my=++tk;node.textContent='';
  if((!AUTH_KEY&&!(session&&session.internal===true))||!loggedIn()){node.appendChild(lockCard());return}
  node.appendChild(el('div',{'class':'auth-card',role:'status',text:'جارٍ التحقق من حسابك…'}));
  verify().then(function(ok){if(my!==tk)return;node.textContent='';
   if(ok)render(node);
   else if(!loggedIn())node.appendChild(lockCard());
   else node.appendChild(el('div',{'class':'auth-card'},[el('p',{text:'تعذّر التحقق من الحساب الآن. تحقق من الاتصال ثم أعد المحاولة.'}),btn('إعادة المحاولة',null,run)]))})}
 authSubs.push(run);run()}

/* ---------- هيكل الصفحة: الرأس والتنقل والتذييل ---------- */
function blogUrl(){var u=(C['رابط المدونة']||'').trim();return /^https?:\/\//i.test(u)?u:''}
var adminMenuBusy=false,adminMenuEmail='';
function syncAdminMenu(){
 var acts=$('.head-acts'),current=loggedIn()?String(session.email||'').trim().toLowerCase():'';
 if(!acts)return;
 var existing=$('#admin-nav-link');
 if(!current){if(existing)existing.remove();adminMenuEmail='';return}
 if(existing&&adminMenuEmail!==current){existing.remove();existing=null;adminMenuEmail=''}
 if(existing||adminMenuBusy)return;
 var base=String(C['رابط خادم الذكاء الاصطناعي']||'').trim();while(base.charAt(base.length-1)==='/')base=base.slice(0,-1);
 if(!base)return;
 adminMenuBusy=true;
 getToken().then(function(token){
  if(!token)return null;
  return fetch(base+'/api/permissions',{headers:{'Authorization':'Bearer '+token}}).then(function(r){
   if(!r.ok)return null;
   return r.json();
  });
 }).then(function(data){
  if(!data||data.isAdmin!==true||!loggedIn()||String(session.email||'').trim().toLowerCase()!==current)return;
  var link=el('a',{'class':'btn',id:'admin-nav-link',href:'admin.html',text:'⚙ الإعدادات'});
  var account=$('#acct-btn');
  if(account&&account.parentNode===acts)acts.insertBefore(link,account);else acts.appendChild(link);
  adminMenuEmail=current;
 }).catch(function(){}).finally(function(){adminMenuBusy=false});
}
function paintAuth(){var is=loggedIn(),b=$('#acct-btn');
 if(b){var t=is?'خروج ('+(session.displayName||session.username||'عضو')+')':'تسجيل الدخول';b.setAttribute('title',t);b.setAttribute('aria-label',t);b.lastChild.textContent=is?'خروج':'دخول'}
 syncAdminMenu()}
/* ---------- ثيم مركز الأدوات: مطابق لهوية قالب المدونة ---------- */
var APPEARANCE_FONTS={
 "بلكس":{family:"IBM Plex Sans Arabic",query:"IBM+Plex+Sans+Arabic:wght@400;500;600;700"},
 "تجوال":{family:"Tajawal",query:"Tajawal:wght@400;500;700;800"},
 "القاهرة":{family:"Cairo",query:"Cairo:wght@400;600;700;800"},
 "المراعي":{family:"Almarai",query:"Almarai:wght@400;700;800"},
 "كوفي":{family:"Noto Kufi Arabic",query:"Noto+Kufi+Arabic:wght@400;600;700"},
 "أميري":{family:"Amiri",query:"Amiri:wght@400;700"},
 "لاليزار":{family:"Lalezar",query:"Lalezar"},
 "الإسكندرية":{family:"Alexandria",query:"Alexandria:wght@400;600;700;800"},
 "ريم":{family:"Reem Kufi",query:"Reem+Kufi:wght@400;600;700"},
 "مركزي":{family:"Markazi Text",query:"Markazi+Text:wght@400;600;700"},
 "المسيري":{family:"El Messiri",query:"El+Messiri:wght@400;600;700"},
 "تشانغا":{family:"Changa",query:"Changa:wght@400;600;700"}
};
var APPEARANCE_PRESETS={
 growth:{name:"الأصلية",primary:"#4338ca",secondary:"#0d9488",warm:"#f59e0b",top:"#0f4c5c"},
 emerald:{name:"زمرد",primary:"#0f766e",secondary:"#0d9488",warm:"#f59e0b",top:"#0f4c5c"},
 sand:{name:"رمال",primary:"#8b5e34",secondary:"#b7791f",warm:"#d6a35b",top:"#78350f"},
 royal:{name:"ملكي",primary:"#4338ca",secondary:"#2563eb",warm:"#f59e0b",top:"#3b0764"},
 rose:{name:"ورد",primary:"#be185d",secondary:"#db2777",warm:"#f59e0b",top:"#831843"},
 ocean:{name:"محيط",primary:"#0369a1",secondary:"#0891b2",warm:"#22d3ee",top:"#0c4a6e"}
};
var appearancePrefs=null,appearanceMedia=window.matchMedia?window.matchMedia("(prefers-color-scheme: dark)"):null;
function readAppearancePrefs(){
 if(appearancePrefs)return appearancePrefs;
 var saved=store.get("prefs",null);
 if(saved&&typeof saved==="object")appearancePrefs=saved;
 else{
  var old=store.get("appearance",{})||{},oldMode=store.get("mode",null),oldFont=old.font||"IBM Plex Sans Arabic";
  var reverseFont={"IBM Plex Sans Arabic":"بلكس","Cairo":"القاهرة","Tajawal":"تجوال","Almarai":"المراعي","Noto Sans Arabic":"كوفي","Noto Kufi Arabic":"كوفي","Lalezar":"لاليزار"};
  appearancePrefs={
   mode:["light","dark","sepia","auto"].includes(oldMode)?oldMode:"auto",
   preset:"growth",font:reverseFont[oldFont]||"بلكس",headFont:"لاليزار",logoFont:"لاليزار",
   size:old.size?Math.min(150,Math.max(85,Math.round(Number(old.size)/16*100))):100,
   lh:"1.9",backgroundMode:"grad"
  };
  if(old.primary)appearancePrefs.color=old.primary;
  if(old.secondary)appearancePrefs.secondaryColor=old.secondary;
  if(old.background)appearancePrefs.lightBg=old.background;
  if(old.text)appearancePrefs.lightText=old.text;
  store.set("prefs",appearancePrefs);
 }
 if(!appearancePrefs.mode)appearancePrefs.mode="auto";
 if(!appearancePrefs.preset||!APPEARANCE_PRESETS[appearancePrefs.preset])appearancePrefs.preset="growth";
 return appearancePrefs;
}
function loadAppearanceFont(name,variable){
 var item=APPEARANCE_FONTS[name]||APPEARANCE_FONTS["بلكس"];
 var family=item.family,slug=family.toLowerCase().replace(/[^a-z0-9]+/g,"-"),id="tg-font-"+slug;
 if(!D.getElementById(id)){
  var link=el("link",{id:id,rel:"stylesheet"});
  link.href="https://fonts.googleapis.com/css2?family="+item.query+"&display=swap";
  D.head.appendChild(link);
 }
 H.style.setProperty(variable,"'"+family+"',Tahoma,Arial,sans-serif");
 if(variable==="--head"){
  var lightWeight=/^(Lalezar|Aref Ruqaa Ink|Rakkas|Marhey|Jomhuria|Katibeh)$/i.test(family);
  H.style.setProperty("--hw",lightWeight?"400":"700");
 }
}
function applyAppearance(){
 var a=readAppearancePrefs(),root=D.documentElement;
 var mode=["light","dark","sepia","auto"].includes(a.mode)?a.mode:"auto";
 var active=mode==="auto"?(appearanceMedia&&appearanceMedia.matches?"dark":"light"):mode;
 root.setAttribute("data-theme",active);
 root.setAttribute("data-preset",APPEARANCE_PRESETS[a.preset]?a.preset:"growth");
 root.setAttribute("data-bg",a.backgroundMode==="plain"?"plain":"grad");
 [["--c1",a.color],["--c2",a.secondaryColor],["--c3",a.warmColor]].forEach(function(x){
  if(x[1])root.style.setProperty(x[0],x[1]);else root.style.removeProperty(x[0]);
 });
 if(active==="light"&&a.lightBg)root.style.setProperty("--bg",a.lightBg);else root.style.removeProperty("--bg");
 if(active==="light"&&a.lightText)root.style.setProperty("--text",a.lightText);else root.style.removeProperty("--text");
 var size=Math.min(150,Math.max(85,Number(a.size)||100));
 root.style.fontSize=size+"%";
 loadAppearanceFont(a.font||"بلكس","--font");
 loadAppearanceFont(a.headFont||"لاليزار","--head");
 loadAppearanceFont(a.logoFont||a.headFont||"لاليزار","--logo");
 if(a.lh)root.style.setProperty("--lh",String(a.lh));else root.style.setProperty("--lh","1.9");
 var quickThemeButton=$("#quick-theme-btn");
 if(quickThemeButton)quickThemeButton.textContent=active==="dark"?"الوضع الفاتح":"الوضع الليلي";
 $$(".appearance-choice[data-pref=mode]").forEach(function(button){button.setAttribute("aria-pressed",String(button.getAttribute("data-value")===mode))});
}
function saveAppearancePrefs(){store.set("prefs",appearancePrefs);applyAppearance()}
function appearancePanel(){
 var saved=readAppearancePrefs(),panel=el("section",{"class":"appearance-panel",id:"appearance-panel",hidden:"hidden","aria-label":"إعدادات المظهر والثيم"});
 function field(title,control){return el("label",{"class":"appearance-field"},[el("span",{text:title}),control])}
 function group(title,items,key,choose,groupClass){
  var box=el("div",{"class":"appearance-option-group"});
  box.appendChild(el("b",{text:title}));
  var row=el("div",{"class":"appearance-options "+(groupClass||""),"role":"group","aria-label":title});
  items.forEach(function(item){
   var value=item[0],label=item[1],style=item[2]||null;
   row.appendChild(el("button",{type:"button","class":"appearance-choice","data-pref":key,"data-value":value,"aria-pressed":"false",style:style,title:label,onclick:function(){choose(value)}},label));
  });
  box.appendChild(row);return box;
 }
 function makeSelect(options,value,label,change){
  var select=el("select",{"aria-label":label},options.map(function(o){return el("option",{value:o[0],text:o[1]})}));
  select.value=value;select.addEventListener("change",function(){change(select.value)});return select;
 }
 function refreshChoices(){
  $$(".appearance-choice",panel).forEach(function(button){
   var key=button.getAttribute("data-pref"),value=button.getAttribute("data-value"),active="";
   if(key==="mode")active=saved.mode||"auto";
   else if(key==="font")active=saved.font||"بلكس";
   else if(key==="preset")active=saved.color?"":(saved.preset||"growth");
   else if(key==="color")active=saved.color||"";
   else if(key==="lh")active=saved.lh||"";
   button.setAttribute("aria-pressed",String(active===value));
  });
 }
 var customColors={};
 function choose(key,value){
  if(key==="preset"){
   saved.preset=value;delete saved.color;delete saved.secondaryColor;delete saved.warmColor;
   if(customColors.color)customColors.color.value=APPEARANCE_PRESETS[value].primary;
   if(customColors.secondaryColor)customColors.secondaryColor.value=APPEARANCE_PRESETS[value].secondary;
   if(customColors.warmColor)customColors.warmColor.value=APPEARANCE_PRESETS[value].warm;
  }else if(key==="color"){
   saved.preset="growth";
   if(value)saved.color=value;else delete saved.color;
   delete saved.secondaryColor;delete saved.warmColor;
   if(customColors.color)customColors.color.value=value||APPEARANCE_PRESETS.growth.primary;
   if(customColors.secondaryColor)customColors.secondaryColor.value=APPEARANCE_PRESETS.growth.secondary;
   if(customColors.warmColor)customColors.warmColor.value=APPEARANCE_PRESETS.growth.warm;
  }else if(key==="lh"){
   if(value)saved.lh=value;else delete saved.lh;
  }else saved[key]=value;
  saveAppearancePrefs();refreshChoices();
 }
 var modeItems=[["light","فاتح"],["dark","ليلي"],["sepia","ورقي مريح"],["auto","حسب الجهاز"]];
 var fontItems=["بلكس","تجوال","القاهرة","المراعي","كوفي","أميري"].map(function(name){return[name,name]});
 var paletteItems=Object.keys(APPEARANCE_PRESETS).map(function(key){
  var p=APPEARANCE_PRESETS[key];
  return[key,p.name,"--preset-a:"+p.primary+";--preset-b:"+p.secondary+";--preset-c:"+p.warm];
 });
 var colorItems=[["","الافتراضي"],["#0f766e","أخضر مزرق"],["#1d4ed8","أزرق"],["#7e22ce","بنفسجي"],["#be123c","قرمزي"],["#b45309","عسلي"],["#15803d","أخضر"]];
 panel.appendChild(el("div",{"class":"appearance-panel-head"},[
  el("strong",{text:"إعدادات المظهر"}),
  el("button",{type:"button","class":"btn icon","aria-label":"إغلاق",text:"×",onclick:function(){panel.hidden=true}})
 ]));
 panel.appendChild(el("p",{"class":"appearance-help",text:"تعمل هذه الإعدادات في جميع صفحات مركز الأدوات، وتُحفظ على هذا المتصفح."}));
 panel.appendChild(group("الوضع",modeItems,"mode",function(v){choose("mode",v)}));
 panel.appendChild(group("الثيمات اللونية",paletteItems,"preset",function(v){choose("preset",v)},"appearance-presets"));
 panel.appendChild(group("لون الموقع",colorItems,"color",function(v){choose("color",v)},"appearance-color-options"));
 panel.appendChild(group("خط النصوص",fontItems,"font",function(v){choose("font",v)}));
 var sizeValue=el("output",{"class":"appearance-size",text:(saved.size||100)+"%"});
 function setSize(next){saved.size=Math.min(150,Math.max(85,next));sizeValue.textContent=saved.size+"%";saveAppearancePrefs()}
 var sizeRow=el("div",{"class":"appearance-size-actions"},[
  btn("أ−",null,function(){setSize((Number(saved.size)||100)-5)}),
  sizeValue,
  btn("أ+",null,function(){setSize((Number(saved.size)||100)+5)}),
  btn("الأصلي",null,function(){setSize(100)})
 ]);
 panel.appendChild(el("div",{"class":"appearance-option-group"},[el("b",{text:"حجم الخط"}),sizeRow]));
 panel.appendChild(group("تباعد الأسطر",[["1.6","متقارب"],["1.9","عادي"],["2.3","واسع"]],"lh",function(v){choose("lh",v)}));

 var advanced=el("details",{"class":"appearance-advanced"},[el("summary",{text:"خيارات إضافية للخطوط والألوان والخلفية"})]);
 var fontOptions=Object.keys(APPEARANCE_FONTS).map(function(k){return[k,k+" — "+APPEARANCE_FONTS[k].family]});
 var headingOptions=[["same","مثل خط النصوص"]].concat(fontOptions);
 var headFont=makeSelect(headingOptions,saved.headFont||"لاليزار","خط العناوين",function(v){saved.headFont=v==="same"?(saved.font||"بلكس"):v;saveAppearancePrefs()});
 var logoFont=makeSelect(headingOptions,saved.logoFont||"لاليزار","خط اسم المركز",function(v){saved.logoFont=v==="same"?(saved.font||"بلكس"):v;saveAppearancePrefs()});
 var background=makeSelect([["grad","متدرجة مثل المدونة"],["plain","سادة"]],saved.backgroundMode||"grad","خلفية الصفحات",function(v){saved.backgroundMode=v;saveAppearancePrefs()});
 advanced.appendChild(field("خط العناوين",headFont));
 advanced.appendChild(field("خط اسم المركز",logoFont));
 advanced.appendChild(field("خلفية الصفحات",background));
 function customColor(key,title,fallback){
  var input=el("input",{type:"color",value:saved[key]||fallback,"aria-label":title});
  input.addEventListener("input",function(){saved[key]=input.value;saveAppearancePrefs();refreshChoices()});
  customColors[key]=input;return field(title,input);
 }
 advanced.appendChild(el("div",{"class":"appearance-colors"},[
  customColor("color","اللون الرئيسي",APPEARANCE_PRESETS[saved.preset||"growth"].primary),
  customColor("secondaryColor","اللون المساعد",APPEARANCE_PRESETS[saved.preset||"growth"].secondary),
  customColor("warmColor","لون التمييز",APPEARANCE_PRESETS[saved.preset||"growth"].warm)
 ]));
 panel.appendChild(advanced);
 var reset=btn("استعادة إعدادات المدونة الأصلية",null,function(){
  saved={mode:"auto",preset:"growth",font:"بلكس",headFont:"لاليزار",logoFont:"لاليزار",size:100,lh:"1.9",backgroundMode:"grad"};
  appearancePrefs=saved;store.set("prefs",saved);
  headFont.value="لاليزار";logoFont.value="لاليزار";background.value="grad";
  customColors.color.value=APPEARANCE_PRESETS.growth.primary;
  customColors.secondaryColor.value=APPEARANCE_PRESETS.growth.secondary;
  customColors.warmColor.value=APPEARANCE_PRESETS.growth.warm;
  sizeValue.textContent="100%";applyAppearance();refreshChoices();
 });
 panel.appendChild(el("div",{"class":"appearance-actions"},[reset]));
 D.body.appendChild(panel);refreshChoices();applyAppearance();return panel;
}
if(appearanceMedia&&appearanceMedia.addEventListener)appearanceMedia.addEventListener("change",function(){if(readAppearancePrefs().mode==="auto")applyAppearance()});
function chrome(){
 var here=location.pathname.split('/').pop()||'index.html',host=$('#chrome');if(!host)return;
 var name=C['اسم الموقع']||'أدوات الأعضاء',bu=blogUrl();
 var isHome=here==='index.html'||here==='',home=isHome?null:el('a',{'class':'btn',href:'./',text:'الرئيسية'});
 var quickTheme=el('button',{type:'button','class':'btn',id:'quick-theme-btn',text:H.getAttribute('data-theme')==='dark'?'الوضع الفاتح':'الوضع الليلي',title:'التبديل بين الوضع الفاتح والليلي',onclick:function(){
  var prefs=readAppearancePrefs(),active=H.getAttribute('data-theme')||'light';
  prefs.mode=active==='dark'?'light':'dark';saveAppearancePrefs();
 }});
 var theme=el('button',{type:'button','class':'btn',id:'appearance-btn',text:'المظهر',title:'تخصيص ألوان وخطوط الموقع',onclick:function(){var p=D.getElementById('appearance-panel')||appearancePanel();p.hidden=!p.hidden;}});
 var acct=el('button',{type:'button','class':'btn',id:'acct-btn',onclick:function(){loggedIn()?signOut():goLogin()}},[icon('user'),'دخول']);
 host.appendChild(el('header',{'class':'site-head'},[el('div',{'class':'wrap head-row'},[
  el('a',{'class':'site-name',href:'./',text:name}),
  el('div',{'class':'head-acts'},[home,el('a',{'class':'btn',href:'about.html',text:'من أنا','aria-current':here==='about.html'?'page':null}),bu?el('a',{'class':'btn',href:bu,text:'← المدونة'}):null,quickTheme,theme,acct])])]));
 var f=el('footer',{'class':'site-foot'},[el('div',{'class':'wrap'},[bu?el('a',{href:bu,text:'العودة إلى المدونة'}):null,el('span',{text:' تُعالج الملفات محلياً؛ وعند اختيار الذكاء الاصطناعي تُرسل البيانات المطلوبة إلى Google Gemini.'})])]);
 D.body.appendChild(f)}

/* ---------- صفحة تسجيل الدخول ---------- */
function loginPage(){
 var slot=$('#login-slot');if(!slot)return;slot.textContent='';
 if(loggedIn()&&session.refresh===SDK_SESSION){var welcomeName=session.displayName||'عضو';slot.appendChild(el('div',{'class':'auth-card'},[el('h2',{text:'مرحباً بك، '+welcomeName+' 👋'}),el('p',{'class':'auth-note',text:'تم تسجيل دخولك إلى مركز الأدوات باسم '+welcomeName+'.'}),btn('متابعة','arrow-left',goNext,'primary'),btn('تسجيل الخروج',null,signOut)]));return}
 function api(path,data,token){
  var base=workerBase();if(!base)return Promise.reject(new Error('رابط خادم الحسابات غير مضبوط.'));
  return fetch(base+path,{method:'POST',headers:Object.assign({'Content-Type':'application/json'},token?{'Authorization':'Bearer '+token}:{}),body:JSON.stringify(data||{})}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||'تعذّر إكمال الطلب ('+r.status+').');return j})}).catch(function(error){if(error&&error.name==='TypeError')throw new Error('تعذّر الاتصال بخادم تسجيل الدخول. تحقق من اتصال الإنترنت أو رابط الخادم ثم أعد المحاولة.');throw error});
 }
 function say(node,message,kind){node.textContent=message||'';node.className='auth-msg'+(kind?' '+kind:'')}
 function field(title,input){return el('label',null,[title,input])}
 function passwordEye(visible){
  var ns='http://www.w3.org/2000/svg',svg=D.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');
  svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');
  svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
  svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  var eye=D.createElementNS(ns,'path');eye.setAttribute('d','M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z');
  var pupil=D.createElementNS(ns,'circle');pupil.setAttribute('cx','12');pupil.setAttribute('cy','12');pupil.setAttribute('r','3');
  svg.appendChild(eye);svg.appendChild(pupil);
  if(!visible){var slash=D.createElementNS(ns,'path');slash.setAttribute('d','M3 3l18 18');svg.appendChild(slash)}
  return svg;
 }
 function passwordField(title,input){
  var wrap=el('span',{'class':'auth-password-wrap'},[input]),toggle;
  toggle=el('button',{type:'button','class':'auth-password-toggle','aria-label':'إظهار كلمة المرور',title:'إظهار كلمة المرور',onclick:function(){
   var visible=input.type==='password',label=visible?'إخفاء كلمة المرور':'إظهار كلمة المرور';
   input.type=visible?'text':'password';
   toggle.setAttribute('aria-label',label);toggle.setAttribute('title',label);
   toggle.textContent='';toggle.appendChild(passwordEye(!visible));
  }},[passwordEye(true)]);
  wrap.appendChild(toggle);
  return el('label',{'class':'auth-password-field'},[title,wrap]);
 }
 function renderChangePassword(){
  slot.textContent='';
  var msg=el('div',{'class':'auth-msg',role:'status','aria-live':'polite'});
  var password=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'new-password',placeholder:'كلمة مرور جديدة',dir:'auto'});
  var confirm=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'new-password',placeholder:'تأكيد كلمة المرور',dir:'auto'});
  var form=el('form',{'class':'auth-card',novalidate:true,onsubmit:function(e){
   e.preventDefault();if(password.value.length<10)return say(msg,'استخدم كلمة مرور لا تقل عن 10 أحرف.','err');
   if(password.value!==confirm.value)return say(msg,'كلمتا المرور غير متطابقتين.','err');
   var submit=form.querySelector('button[type=submit]');submit.disabled=true;say(msg,'جارٍ حفظ كلمة المرور الجديدة…');
   getToken().then(function(token){if(!token)throw new Error('انتهت الجلسة. سجّل الدخول مجدداً.');return api('/api/auth/internal/change-password',{newPassword:password.value},token)}).then(function(result){
    session.token=result.token;session.exp=result.expiresAt||Date.now()+(result.expiresIn||43200)*1000;session.mustChangePassword=false;store.set('auth',session);paintAuth();
    say(msg,'تم تغيير كلمة المرور بنجاح. لا يستطيع مدير النظام الاطلاع عليها.','ok');setTimeout(goNext,650);
   }).catch(function(error){say(msg,error.message,'err')}).finally(function(){submit.disabled=false});
  }},[el('h2',{text:'تغيير كلمة المرور مطلوب'}),el('p',{'class':'auth-note',text:'اختر كلمة مرور خاصة بك. تُحفظ بصيغة تجزئة آمنة ولا تُعرض في لوحة الإدارة.'}),passwordField('كلمة المرور الجديدة',password),passwordField('تأكيد كلمة المرور',confirm),msg,el('button',{type:'submit','class':'btn primary',text:'حفظ كلمة المرور والمتابعة'}),btn('تسجيل الخروج',null,signOut)]);
  slot.appendChild(form);
 }
 if(session&&session.internal===true&&session.mustChangePassword===true){renderChangePassword();return}
 if(session&&session.internal===true&&loggedIn()){
  var check=el('div',{'class':'auth-card',role:'status',text:'جارٍ التحقق من الجلسة…'});slot.appendChild(check);
  getToken().then(function(token){if(!token){loginPage();return}return fetch(workerBase()+'/api/permissions',{headers:{'Authorization':'Bearer '+token}})}).then(function(response){
   if(!response){loginPage();return}if(!response.ok){saveSession(null);loginPage();return}
   slot.textContent='';slot.appendChild(el('div',{'class':'auth-card'},[el('h2',{text:'أهلاً بك، '+(session.displayName||session.username||'')}),el('p',{text:'تم تسجيل الدخول باسم المستخدم '+session.username+'.'}),btn('متابعة',null,goNext,'primary'),btn('تسجيل الخروج',null,signOut)]));
  }).catch(function(){slot.textContent='';slot.appendChild(el('div',{'class':'auth-card'},[el('p',{text:'تعذّر التحقق من الجلسة. تحقق من الاتصال ثم أعد المحاولة.'}),btn('إعادة المحاولة',null,loginPage,'primary'),btn('تسجيل الخروج',null,signOut)]))});
  return;
 }
 var mode='login',msg=el('div',{'class':'auth-msg',role:'status','aria-live':'polite'});
  var username=el('input',{type:'text',required:'required',minlength:'3',maxlength:'32',autocomplete:'username',placeholder:'اسم المستخدم',dir:'auto'});
  var password=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'current-password',placeholder:'كلمة المرور',dir:'auto'});
  var recoveryUsername=el('input',{type:'text',required:'required',minlength:'3',maxlength:'32',autocomplete:'username',placeholder:'اسم المستخدم',dir:'auto'});
  var resetCode=el('input',{type:'text',required:'required',maxlength:'55',autocomplete:'one-time-code',placeholder:'رمز الاسترداد',dir:'ltr'});
  var newPassword=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'new-password',placeholder:'كلمة المرور الجديدة',dir:'auto'});
  var confirmPassword=el('input',{type:'password',required:'required',minlength:'10',maxlength:'128',autocomplete:'new-password',placeholder:'تأكيد كلمة المرور',dir:'auto'});
  var loginFields=el('div',{'class':'auth-login-fields'},[field('اسم المستخدم',username),passwordField('كلمة المرور',password)]);
  var resetPanel=el('div',{'class':'auth-login-fields',hidden:'hidden'},[el('p',{'class':'auth-note',text:'أدخل رمز الاسترداد الذي أصدره مدير النظام، ثم اختر كلمة مرور جديدة بنفسك.'}),field('اسم المستخدم',recoveryUsername),field('رمز الاسترداد',resetCode),passwordField('كلمة المرور الجديدة',newPassword),passwordField('تأكيد كلمة المرور',confirmPassword)]);
  var submit=el('button',{type:'submit','class':'btn primary',text:'دخول'});
  var toggle=btn('نسيت كلمة المرور؟',null,function(){mode=mode==='login'?'reset':'login';loginFields.hidden=mode==='reset';resetPanel.hidden=mode!=='reset';submit.textContent=mode==='login'?'دخول':'تعيين كلمة المرور';toggle.textContent=mode==='login'?'نسيت كلمة المرور؟':'العودة إلى تسجيل الدخول';say(msg,'')});
  var form=el('form',{'class':'auth-login-panel',novalidate:true,onsubmit:function(e){
   e.preventDefault();submit.disabled=true;
   if(mode==='login'){
    if(!username.value.trim()||!password.value){submit.disabled=false;return say(msg,'أدخل اسم المستخدم وكلمة المرور.','err')}
    say(msg,'جارٍ التحقق من بيانات الدخول…');
    api('/api/auth/internal/login',{username:username.value.trim(),password:password.value}).then(function(result){
     session={internal:true,token:result.token,exp:result.expiresAt||Date.now()+(result.expiresIn||43200)*1000,username:result.user.username,displayName:result.user.displayName,role:result.user.role,uid:'internal:'+result.user.username,email:result.user.username+'@internal.tools',mustChangePassword:result.user.mustChangePassword===true};
     store.set('auth',session);paintAuth();password.value='';
     if(session.mustChangePassword)renderChangePassword();else{say(msg,'تم تسجيل الدخول بنجاح ✓','ok');setTimeout(goNext,450)}
    }).catch(function(error){say(msg,error.message,'err')}).finally(function(){submit.disabled=false});
   }else{
    if(!recoveryUsername.value.trim()||!resetCode.value.trim()||newPassword.value.length<10){submit.disabled=false;return say(msg,'أكمل بيانات الاسترداد وكلمة مرور جديدة من 10 أحرف على الأقل.','err')}
    if(newPassword.value!==confirmPassword.value){submit.disabled=false;return say(msg,'كلمتا المرور غير متطابقتين.','err')}
    say(msg,'جارٍ التحقق من رمز الاسترداد…');
    api('/api/auth/internal/reset',{username:recoveryUsername.value.trim(),resetCode:resetCode.value.trim(),newPassword:newPassword.value}).then(function(){
     mode='login';loginFields.hidden=false;resetPanel.hidden=true;username.value=recoveryUsername.value;password.value='';resetCode.value='';newPassword.value='';confirmPassword.value='';
     submit.textContent='دخول';toggle.textContent='نسيت كلمة المرور؟';say(msg,'تم تعيين كلمة المرور. سجّل الدخول بها الآن.','ok');
    }).catch(function(error){say(msg,error.message,'err')}).finally(function(){submit.disabled=false});
   }
  }},[el('h2',{text:'دخول الإدارة'}),el('p',{'class':'auth-note',text:'هذا المسار مخصص لمدير النظام والمديرين الداخليين. استخدم اسم المستخدم وكلمة المرور.'}),loginFields,resetPanel,msg,submit,toggle]);

  var memberEmail=el('input',{type:'email',required:'required',autocomplete:'email',placeholder:'name@example.com',dir:'ltr',inputmode:'email'});
  var memberPassword=el('input',{type:'password',required:'required',autocomplete:'current-password',placeholder:'كلمة المرور',dir:'ltr'});
  var memberMsg=el('div',{'class':'auth-msg',role:'status','aria-live':'polite'});
  var memberSubmit=el('button',{type:'submit','class':'btn primary',text:'دخول الأعضاء'});
  function memberErrorText(error){return error&&error.code?authErrorText(error):(error&&error.message||'تعذّر إكمال تسجيل الدخول.');}
  function completeMemberSignIn(user){
   if(!user||!user.email)throw new Error('لم يرجع حساب الأعضاء بريداً إلكترونياً.');
   if(user.emailVerified!==true){
    return Promise.resolve().then(function(){return user.sendEmailVerification()}).then(function(){return true},function(){return false})
     .then(function(sent){
      return authReady().then(function(a){return a.signOut()}).catch(function(){})
       .then(function(){saveSession(null);throw new Error(sent?'البريد الإلكتروني غير مؤكد. أرسلنا رسالة تأكيد إلى بريدك؛ افتحها ثم ارجع لتسجيل الدخول.':'البريد الإلكتروني غير مؤكد، وتعذّر إرسال رسالة التأكيد. حاول مجدداً أو تواصل مع الإدارة.')});
     });
   }
   return saveSdkSession(user).then(function(token){return recordMember(token)}).then(function(){
    say(memberMsg,'مرحباً بك، '+(user.displayName||'عضو')+' 👋','ok');toast('مرحباً بك، '+(user.displayName||'عضو')+' 👋');setTimeout(goNext,450);
   });
  }
  var memberForm=el('form',{'class':'auth-login-panel',novalidate:true,onsubmit:function(e){
   e.preventDefault();
   var email=memberEmail.value.trim().toLowerCase();
   if(!email||!memberPassword.value){return say(memberMsg,'أدخل البريد الإلكتروني وكلمة المرور.','err')}
   memberSubmit.disabled=true;loginFlowInProgress=true;say(memberMsg,'جارٍ التحقق من حساب العضو…');
   authReady().then(function(a){return a.signInWithEmailAndPassword(email,memberPassword.value)})
    .then(function(result){return completeMemberSignIn(result.user)})
    .catch(function(error){say(memberMsg,memberErrorText(error),'err')})
    .finally(function(){memberSubmit.disabled=false;loginFlowInProgress=false});
  }},[
   field('البريد الإلكتروني',memberEmail),
   passwordField('كلمة المرور',memberPassword),
   memberMsg,memberSubmit
  ]);
  var resetMemberPassword=btn('نسيت كلمة مرور العضوية؟',null,function(){
   var email=memberEmail.value.trim().toLowerCase();
   if(!email){say(memberMsg,'أدخل بريدك الإلكتروني أولاً لإرسال رابط الاستعادة.','err');memberEmail.focus();return}
   resetMemberPassword.disabled=true;say(memberMsg,'جارٍ إرسال رابط استعادة كلمة المرور…');
   authReady().then(function(a){return a.sendPasswordResetEmail(email)})
    .then(function(){say(memberMsg,'أرسلنا رابط استعادة كلمة المرور إلى بريدك الإلكتروني.','ok')})
    .catch(function(error){say(memberMsg,authErrorText(error),'err')})
    .finally(function(){resetMemberPassword.disabled=false});
  });
  var googleMember=btn('المتابعة باستخدام حساب Google','user',function(){
   googleMember.disabled=true;loginFlowInProgress=true;say(memberMsg,'جارٍ فتح تسجيل الدخول باستخدام Google…');
   memberProviderLogin().then(function(user){return completeMemberSignIn(user)})
    .catch(function(error){say(memberMsg,authErrorText(error),'err')})
    .finally(function(){googleMember.disabled=false;loginFlowInProgress=false});
  });
  googleMember.classList.add('auth-social');
  var memberPanel=el('div',{'class':'auth-login-panel'},[
   el('p',{'class':'auth-note',text:'استخدم البريد الإلكتروني وكلمة المرور المسجلين سابقاً، أو ادخل بحساب Google المرتبط بعضويتك.'}),
   memberForm,resetMemberPassword,
   el('div',{'class':'auth-login-divider',text:'أو'}),
   googleMember,
   el('p',{'class':'auth-note auth-entry-note',text:'لا تحتاج إلى إنشاء حساب جديد. إذا لم تكن لديك عضوية، تواصل مع مدير النظام.'})
  ]);
  var memberTab=btn('دخول الأعضاء',null,function(){selectLoginMode('member')});
  var adminTab=btn('دخول الإدارة',null,function(){selectLoginMode('admin')});
  var modeTabs=el('div',{'class':'auth-tabs auth-entry-tabs','role':'group','aria-label':'نوع الحساب'},[memberTab,adminTab]);
  function selectLoginMode(which){
   var isMember=which==='member';
   memberPanel.hidden=!isMember;form.hidden=isMember;
   memberTab.setAttribute('aria-pressed',String(isMember));
   adminTab.setAttribute('aria-pressed',String(!isMember));
  }
  var loginShell=el('section',{'class':'auth-card auth-entry-card'},[
   el('h2',{text:'تسجيل الدخول إلى مركز الأدوات'}),
   el('p',{'class':'auth-note',text:'اختر نوع الحساب للمتابعة.'}),
   modeTabs,memberPanel,form
  ]);
  selectLoginMode('member');
  if(session&&session.refresh&&session.refresh!==SDK_SESSION){
   loginShell.insertBefore(el('div',{'class':'auth-legacy-notice'},[el('b',{text:'يوجد حساب قديم مسجل على هذا الجهاز'}),el('p',{'class':'auth-note',text:'يمكنك المتابعة بالحساب القديم أو تسجيل الدخول بحساب العضوية أو الإدارة.'}),btn('متابعة بالحساب القديم',null,goNext),btn('تسجيل الخروج من الحساب القديم',null,function(){saveSession(null);loginPage()})]),modeTabs);
  }else if(session&&session.refresh===SDK_SESSION){
   loginShell.insertBefore(el('div',{'class':'auth-legacy-notice'},[el('b',{text:'يوجد حساب عضو مسجل على هذا الجهاز'}),el('p',{'class':'auth-note',text:'يمكنك المتابعة بالحساب المسجل أو التبديل إلى الدخول الإداري.'}),btn('متابعة بالحساب القديم',null,goNext),btn('استخدام الدخول الإداري',null,function(){authReady().then(function(a){return a.signOut()}).then(function(){saveSession(null);loginPage()}).catch(function(){saveSession(null);loginPage()})})]),modeTabs);
  }
  slot.appendChild(loginShell);
}
/* ---------- استلام تذكرة انتقال آمنة من المدونة ---------- */
function workerBase(){var u=String(C['رابط خادم الذكاء الاصطناعي']||'').trim();return /^https:\/\//i.test(u)?u.replace(/\/$/,''):''}
function initTransferReceiver(){
 if(!window.opener)return;
 var blog=blogUrl(),blogOrigin='';try{blogOrigin=new URL(blog).origin}catch(e){return}
 var base=workerBase();if(!base)return;
 var accepted=false,finished=false,tries=0,timer=null;
 function ready(){if(!accepted&&window.opener){try{window.opener.postMessage({type:'TG_TRANSFER_READY'},blogOrigin)}catch(e){}}}
 function stop(){if(timer)clearInterval(timer);removeEventListener('message',receive)}
 function receive(event){
  if(event.origin!==blogOrigin||event.source!==window.opener)return;
  var data=event.data||{};if(data.type!=='TG_TRANSFER_TICKET'||typeof data.ticket!=='string'||data.ticket.length<40||data.ticket.length>50||finished)return;
  finished=true;accepted=true;stop();
  fetch(base+'/api/auth/transfer/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:data.ticket})})
   .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||'تعذّر استبدال تذكرة الانتقال.');return j})})
   .then(function(j){if(!j.customToken)throw new Error('لم يرجع الخادم رمز المصادقة.');return authReady().then(function(a){return a.signInWithCustomToken(j.customToken)})})
   .then(function(result){return saveSdkSession(result.user).then(function(token){return recordMember(token)})})
   .then(function(){var welcomeName=session&&session.displayName||'عضو';try{window.opener.postMessage({type:'TG_TRANSFER_ACCEPTED'},blogOrigin)}catch(e){};toast('مرحباً بك، '+welcomeName+' 👋')})
   .catch(function(error){toast(error.message||'تعذّر إكمال تسجيل الدخول الموحد.')});
 }
 addEventListener('message',receive);ready();timer=setInterval(function(){if(++tries>=60){stop();return}ready()},350);
}

/* ---------- المكتبات الخارجية ---------- */
var LIBS={pdf:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',pdfw:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',xlsx:'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',tess:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',exc:['https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js','https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js']},libP={};
function lib(k){return libP[k]||(libP[k]=new Promise(function(res,rej){var u=[].concat(LIBS[k]),n=0;(function next(){var s=document.createElement('script');s.src=u[n];s.onload=res;s.onerror=function(){s.remove();if(++n<u.length)next();else{delete libP[k];rej(new Error('تعذّر تحميل مكتبة الأداة، تحقق من الاتصال.'))}};document.head.appendChild(s)})()}))}
/* نماذج tessdata_best أدق من الافتراضية (حجمها أكبر وتُخزَّن بعد أول مرة). إن تعذّر تحميلها نرجع للافتراضية تلقائياً */
var BEST_LANG='https://cdn.jsdelivr.net/gh/naptha/tessdata@gh-pages/4.0.0_best';
function ocrWorker(lang,logger,opt){var lg=function(m){if(logger)logger(m)};
 return lib('tess').then(function(){
  if(opt&&opt.fast)return Tesseract.createWorker(lang,1,{logger:lg});
  return Tesseract.createWorker(lang,1,{logger:lg,langPath:BEST_LANG}).catch(function(){if(logger)logger({status:'loading fallback model'});return Tesseract.createWorker(lang,1,{logger:lg})})})}
function dl(blob,name){var a=D.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;D.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},1500)}

function loadRemindersWidget(){
 if(D.querySelector('script[data-tg-reminder-loader]'))return;
 var s=D.createElement('script');
 var coreScript=D.querySelector('script[src*="assets/core.js"],script[src*="core.js"]');
 var base=CORE_SCRIPT_URL||(coreScript&&coreScript.src)||D.baseURI;
 s.src=new URL('reminders.js?v=7',base).href;s.async=true;
 s.setAttribute('data-worker',String(C['رابط خادم الذكاء الاصطناعي']||C['رابط خادم الأدوات']||''));
 s.setAttribute('data-tg-reminder-loader','');D.head.appendChild(s)
}
function init(){
 loadRemindersWidget();
 applyAppearance();
 initTransferReceiver();
 if(AUTH_KEY){try{authClient()}catch(e){}}
 chrome();paintNav();paintCards();authSubs.push(paintNav,paintCards);paintAuth();loginPage();if(loggedIn()){trackCurrentMember();if(!$('.tgt[data-tool]'))verify();else if(session.exp<Date.now())getToken()}}

window.TG={D:D,H:H,B:B,$:$,$$:$$,C:C,el:el,icon:icon,btn:btn,toast:toast,copy:copy,store:store,dl:dl,gate:gate,verify:verify,allowedIds:allowedIds,deniedCard:deniedCard,loggedIn:loggedIn,getIdToken:getToken,goLogin:goLogin,canResetOwnerAccount:canResetOwnerAccount,lib:lib,LIBS:LIBS,ocrWorker:ocrWorker,init:init};
})();
