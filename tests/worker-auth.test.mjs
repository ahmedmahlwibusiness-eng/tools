import worker, { TransferTicketStore } from '../worker/index.js';
const AI_LEGACY_KEYS=['ai_assistant','ai_writer','ai_translate','ai_summarize','ai_self','ai_ideas','ai_proofread'];
import { readFile } from 'node:fs/promises';

const previewSiteConfig = await readFile(new URL('../assets/config.js', import.meta.url), 'utf8');
const previewWranglerConfig = await readFile(new URL('../worker/wrangler.toml', import.meta.url), 'utf8');
const previewWranglerBase = previewWranglerConfig.split('[previews.vars]')[0];
const previewWranglerVars = previewWranglerConfig.split('[previews.vars]')[1] || '';

const ownerRecoveryPage=await readFile(new URL('../admin-recovery.html',import.meta.url),'utf8');
const loginHtml=await readFile(new URL('../login.html',import.meta.url),'utf8');
const memberStatusHtml=await readFile(new URL('../member-status.html',import.meta.url),'utf8');
const homeHtml=await readFile(new URL('../index.html',import.meta.url),'utf8');
const ownerPasswordRecoveryPage=await readFile(new URL('../owner-password-recovery.html',import.meta.url),'utf8');
const gmailRelayScript=await readFile(new URL('../scripts/gmail-recovery-relay.gs',import.meta.url),'utf8');
const gmailRecoverySetup=await readFile(new URL('../docs/GMAIL-RECOVERY-SETUP.md',import.meta.url),'utf8');
const loginCore=await readFile(new URL('../assets/core.js',import.meta.url),'utf8');
const loginCss=await readFile(new URL('../assets/tools.css',import.meta.url),'utf8');
const pdfToolClient=await readFile(new URL('../assets/tools.js',import.meta.url),'utf8');
const pdfReaderClient=await readFile(new URL('../assets/reader.js',import.meta.url),'utf8');
const pdfPythonWorker=await readFile(new URL('../assets/pdf-python-worker.js',import.meta.url),'utf8');
const pdfToolStart=pdfToolClient.indexOf('function pdfTool(node){');
const pdfToolEnd=pdfToolClient.indexOf('function ocrTool(node){',pdfToolStart);
const pdfToolMarkup=pdfToolClient.slice(pdfToolStart,pdfToolEnd);
if(pdfToolStart<0||pdfToolEnd<0 ||
   !pdfToolMarkup.includes('data-o="currency"') ||
   !pdfToolMarkup.includes('data-o="ocr"') ||
   !pdfToolMarkup.includes('data-o="ai"') ||
   !pdfToolMarkup.includes('data-o="camelot"') ||
   !pdfToolMarkup.includes('PDFPython.extractCamelot') ||
   !pdfToolMarkup.includes('aiPages:failedPageNumbers') ||
   !pdfToolMarkup.includes('PDFPython.extractPdf') ||
   !pdfToolMarkup.includes('PDFPython.assignPageCurrencies') ||
   !pdfToolMarkup.includes('PDFPython.createWorkbook') ||
   !pdfToolMarkup.includes("RD.readPdf(file") ||
   pdfToolMarkup.includes("fetch(base+'/api/python/pdf/preview'") ||
   pdfToolMarkup.includes("fetch(base+'/api/ai/pdf-to-excel'") ||
   pdfToolMarkup.includes('data-o="hint"') ||
   pdfToolMarkup.includes('extra_instructions')) {
 throw new Error('PDF tool must use local Python extraction, local XLSX creation, currency mapping, and optional AI fallback');
}
if(!pdfReaderClient.includes("forceAI=Array.isArray(o.aiPages)") ||
   !pdfReaderClient.includes("(scanned||forceAI)") ||
   !pdfPythonWorker.includes("camelot-py==1.0.9") ||
   !pdfPythonWorker.includes('data.action === "extract-camelot"')) {
 throw new Error('Camelot local fallback or page-specific AI escalation is missing');
}

if(!loginCore.includes('function iconForLabel(label)') ||
   !loginCore.includes("var reminderSide=el('div',{'class':'head-reminders'") ||
   !loginCore.includes("id:'app-notifications-toggle'") ||
   !loginCore.includes("notifications.js?v=3") ||
   !loginCore.includes("id:'settings-btn'") ||
   !loginCore.includes("section(\"الحساب وكلمة المرور\"") ||
   !loginCore.includes('footer-about') ||
   !loginCore.includes("var backTools=isToolPage?el('a',{'class':'btn btn-back-tools',href:'./'") ||
   !loginCore.includes("text:'العودة إلى الأدوات'") ||
   !loginCore.includes('function paintNav(){return;}') ||
   loginCore.includes("'class':'tools-nav','id':'tools-nav'") ||
   !homeHtml.includes('class="wrap tools-home') ||
   homeHtml.includes('<h1 class="page-title">مركز أدوات - تطوير الذات</h1>') ||
   !loginCore.includes('function decorateButtons(root)') ||
   !loginHtml.includes('assets/core.js?v=84') ||
   !loginHtml.includes('assets/tools.css?v=52') ||
   !loginCore.includes('member-status.html') ||
   !memberStatusHtml.includes('/api/member/status') ||
   !memberStatusHtml.includes('firebase.auth.Auth.Persistence.NONE') ||
   loginHtml.includes("localStorage.getItem('tg:prefs')") ||
   homeHtml.includes("localStorage.getItem('tg:prefs')") ||
   !loginCore.includes('function appearanceIdentity()') ||
   !loginCore.includes('/api/account/appearance') ||
   !loginCore.includes('if(!loggedIn()||onLoginPage())return;') ||
   !loginCore.includes("signInWithEmailAndPassword(email,memberPassword.value)") ||
   !loginCore.includes("sendPasswordResetEmail(email)") ||
   !loginCore.includes("memberProviderLogin().then(function(user){return completeMemberSignIn(user)})") ||
   !loginCore.includes("api('/api/auth/internal/login'") ||
   !loginCore.includes("api('/api/auth/internal/reset'") ||
   !loginCore.includes("البريد الإلكتروني غير مؤكد") ||
   !loginCore.includes("createUserWithEmailAndPassword(email,memberRegisterPassword.value)") ||
   !loginCore.includes("/api/member/request") ||
   !loginCore.includes("/api/auth/internal/request") ||
   !loginCore.includes("/api/account/profile") ||
   !loginCore.includes("function openAccountProfile()")) {
 throw new Error('Member email/Google login or separate internal administrator login is incomplete');
}

if(!loginCore.includes("'class':'auth-entry-content'") ||
   !loginCore.includes("'class':'auth-entry-recovery-links'") ||
   !loginCore.includes("adminRecoveryLinks.hidden=!isAdmin") ||
   !loginCss.includes("height:auto;max-height:none") ||
   !loginCss.includes("overflow:visible;overscroll-behavior:auto") ||
   loginCss.includes("overflow-y:auto;overscroll-behavior-y:contain")) {
 throw new Error('login form must grow naturally without an inner scrollbar');
}
if(!ownerRecoveryPage.includes('/api/auth/internal/recover-owner') ||
   !ownerRecoveryPage.includes('id="recovery-code"') ||
   !loginCore.includes("href:'admin-recovery.html'")) {
 throw new Error('public owner recovery page or login link is missing');
}
if(!ownerPasswordRecoveryPage.includes('/api/auth/internal/owner-recovery/request') ||
   !ownerPasswordRecoveryPage.includes('/api/auth/internal/owner-recovery/reset') ||
   !ownerPasswordRecoveryPage.includes('history.replaceState') ||
   !loginCore.includes("href:'owner-password-recovery.html'") ||
   !gmailRelayScript.includes('PropertiesService.getScriptProperties()') ||
   !gmailRelayScript.includes('GmailApp.sendEmail') ||
   !gmailRecoverySetup.includes('GMAIL_RELAY_SECRET')) {
 throw new Error('Gmail owner password recovery page, secure relay, or setup guide is missing');
}

const adminUiHtml=await readFile(new URL('../admin.html',import.meta.url),'utf8');
const adminUiScript=await readFile(new URL('../assets/admin.js',import.meta.url),'utf8');
if(!adminUiHtml.includes('id="replacement-owner-current-username"') ||
   !adminUiHtml.includes('id="owner-replacement-locked"') ||
   !adminUiHtml.includes('id="owner-job-title"') ||
   !adminUiHtml.includes('id="replacement-owner-job-title"') ||
   !adminUiHtml.includes('id="management-permissions-panel"') ||
   !adminUiHtml.includes('id="internal-job-title"') ||
   !adminUiHtml.includes('id="member-permissions-panel"') ||
   !adminUiHtml.includes('id="member-requests-panel"') ||
   !adminUiHtml.includes('id="member-summary-active"') ||
   !adminUiHtml.includes('id="member-summary-suspended"') ||
   !adminUiScript.includes('/api/admin/member-requests/approve') ||
   !adminUiScript.includes('/api/admin/member-requests/reject') ||
   !adminUiScript.includes('/api/admin/users/profile') ||
   !adminUiScript.includes('/api/admin/users/status') ||
   !adminUiScript.includes('/api/admin/management-permissions') ||
   !adminUiScript.includes("adminContext=await request('/api/admin/context'") ||
   !adminUiScript.includes('/api/admin/internal-users/profile') ||
   !adminUiScript.includes("replaceablePreviousUsername=String(result.replaceablePreviousUsername||'')")) {
 throw new Error('owner-replacement UI is missing its selector or visible permission state');
}
if(!adminUiHtml.includes('id="owner-recovery-email-panel"') ||
   !adminUiHtml.includes('id="owner-recovery-send-code"') ||
   !adminUiHtml.includes('id="owner-recovery-confirm-code"') ||
   !adminUiScript.includes('loadOwnerRecoveryEmail') ||
   !adminUiScript.includes('/api/auth/internal/owner-recovery/email/start') ||
   !adminUiScript.includes('/api/auth/internal/owner-recovery/email/confirm')) {
 throw new Error('owner-only recovery mailbox setup UI is missing');
}

const expectedPushPreview = 'https://integration-ai-permissions-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev';
if (!previewSiteConfig.includes(`const previewWorkerHost = "${new URL(expectedPushPreview).host}"`) || !previewSiteConfig.includes('location.hostname === previewWorkerHost')) throw new Error('Tools site is not configured for the dedicated VAPID Preview.');
const expectedProductionVapidPublicKey = "BOYWlCltUpkVBc82Z1hxN1yDCM5G6cnz5LfrlrJJd3Fwitb9h2pbe1TPaux61vfc5i-FhPV-_TfjPqyTLscDfBw";
const expectedPreviewVapidPublicKey = "BDi2FLjEOa73BgpBLkWIz--jruZ_Y2EKpnZ5pPoJxDHi7BjzAX55Mbd1bM4WDA_bNT3e7xGw7AwLD1WaARSLhbk";
if (!previewWranglerBase.includes(`VAPID_PUBLIC_KEY = "${expectedProductionVapidPublicKey}"`)) throw new Error('Production VAPID public key is missing or does not match the newly generated key pair.');
if (!previewWranglerBase.includes('PUSH_TARGET_URL = "https://blogger-tools-gemini.ahmedmahlwibusiness.workers.dev/tools/"')) throw new Error('Production push target must use the Cloudflare Worker tools origin.');
if (!previewWranglerVars.includes(`TOOLS_ORIGIN = "${expectedPushPreview}"`) || !previewWranglerVars.includes(`VAPID_PUBLIC_KEY = "${expectedPreviewVapidPublicKey}"`)) throw new Error('VAPID Preview vars are incomplete or point to a different origin.');

const te = new TextEncoder();
const b64u = (bytes) => Buffer.from(bytes).toString('base64url');
const jsonPart = (x) => b64u(te.encode(JSON.stringify(x)));
const firebaseKeys = await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk = await crypto.subtle.exportKey('jwk',firebaseKeys.publicKey);
jwk.kid = 'test-firebase-kid'; jwk.alg='RS256'; jwk.use='sig';
const serviceKeys = await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8',serviceKeys.privateKey));
const pem = '-----BEGIN PRIVATE KEY-----\n'+Buffer.from(pkcs8).toString('base64').match(/.{1,64}/g).join('\n')+'\n-----END PRIVATE KEY-----';
const now = Math.floor(Date.now()/1000);
async function makeFirebaseToken(emailVerified=true){return makeFirebaseTokenFor('tester@example.com','test-uid-123',emailVerified)}
async function makeFirebaseTokenFor(email,uid,emailVerified=true,provider='password'){
 const h=jsonPart({alg:'RS256',typ:'JWT',kid:jwk.kid});
 const identities={email:[email]};
 if(provider==='google.com')identities['google.com']=['google-'+uid];
 const p=jsonPart({aud:'tatwir-aldhaat-cef26',iss:'https://securetoken.google.com/tatwir-aldhaat-cef26',sub:uid,email,email_verified:emailVerified,firebase:{sign_in_provider:provider,identities},iat:now,auth_time:now,exp:now+3600});
 const unsigned=h+'.'+p;
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',firebaseKeys.privateKey,te.encode(unsigned));
 return unsigned+'.'+b64u(new Uint8Array(sig));
}
const pdfGeminiTest={uploaded:false,deleted:false,prompt:'',parts:[],failureMessage:'',failuresRemaining:0,modelAttempts:[]};
const relayMessages=[];
let relayResultFetches=0;
const oldFetch=globalThis.fetch;
globalThis.fetch=async (input,init)=>{
 const u=String(input),method=String(init&&init.method||'GET').toUpperCase();
 if(u.includes('securetoken@system.gserviceaccount.com')) return new Response(JSON.stringify({keys:[jwk]}),{status:200,headers:{'Cache-Control':'max-age=300','Content-Type':'application/json'}});
 if(u==='https://script.google.com/macros/s/test-relay/exec'&&method==='POST'){
  const payload=JSON.parse(init.body||'{}');
  if(payload.secret!=='test-gmail-relay-secret-0123456789-abcdef') return new Response(JSON.stringify({ok:false}),{status:403,headers:{'Content-Type':'application/json'}});
  relayMessages.push(payload);
  return new Response(null,{status:302,headers:{Location:'https://script.googleusercontent.com/macros/echo?relay-test-result=1'}});
 }
 if(u==='https://script.googleusercontent.com/macros/echo?relay-test-result=1'&&method==='GET'){
  relayResultFetches++;
  return new Response(JSON.stringify({ok:true}),{status:200,headers:{'Content-Type':'application/json'}});
 }
 if(u==='https://generativelanguage.googleapis.com/upload/v1beta/files'){
  pdfGeminiTest.uploaded=true;
  pdfGeminiTest.deleted=false;
  return new Response('{}',{status:200,headers:{'x-goog-upload-url':'https://upload.test/finalize'}});
 }
 if(u==='https://upload.test/finalize'){
  return new Response(JSON.stringify({file:{name:'files/test-pdf',uri:'https://generativelanguage.googleapis.com/v1beta/files/test-pdf',state:'ACTIVE'}}),{status:200,headers:{'Content-Type':'application/json'}});
 }
 if(u.includes('/v1beta/files/test-pdf')&&method==='DELETE'){
  pdfGeminiTest.deleted=true;
  return new Response('{}',{status:200,headers:{'Content-Type':'application/json'}});
 }
 if(u.includes('generativelanguage.googleapis.com/v1beta/models/')&&u.includes(':streamGenerateContent')&&method==='POST'){
  const payload={candidates:[{content:{parts:[{text:'بث Gemini'}]},finishReason:'STOP'}]};
  return new Response('data: '+JSON.stringify(payload)+'\\n\\n',{status:200,headers:{'Content-Type':'text/event-stream; charset=utf-8'}});
 }
 if(u.includes('generativelanguage.googleapis.com/v1beta/models/')&&method==='POST'){
  let body={};try{body=JSON.parse(init.body)}catch{}
  const parts=body.contents&&body.contents[0]&&body.contents[0].parts||[];
  if(parts.some(part=>part.file_data)){
   const modelMatch=u.match(/models\/([^:]+):generateContent/);
   const attemptedModel=modelMatch?decodeURIComponent(modelMatch[1]):'unknown';
   pdfGeminiTest.modelAttempts.push(attemptedModel);
   pdfGeminiTest.prompt=String(parts.find(part=>part.text)?.text||'');
   pdfGeminiTest.parts=parts;
   if(pdfGeminiTest.failuresRemaining>0){
    pdfGeminiTest.failuresRemaining--;
    return new Response(JSON.stringify({error:{code:503,status:'UNAVAILABLE',message:'This model is currently experiencing high demand.'}}),{status:503,headers:{'Content-Type':'application/json'}});
   }
   if(pdfGeminiTest.failureMessage){
    return new Response(JSON.stringify({error:{code:400,status:'INVALID_ARGUMENT',message:pdfGeminiTest.failureMessage}}),{status:400,headers:{'Content-Type':'application/json'}});
   }
   const extracted={rtl:false,page_count:1,table_count:1,scanned_pages:0,sheets:[{name:'بيانات',rows:[['رقم الحساب','المبلغ'],['00125','125.50']]}],notes:[]};
   return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(extracted)}]}}]}),{status:200,headers:{'Content-Type':'application/json'}});
  }
 }
 if(u.includes('generativelanguage.googleapis.com')) return new Response(JSON.stringify({candidates:[{content:{parts:[{text:'mock-ai-response'}]}}]}),{status:200,headers:{'Content-Type':'application/json'}});
 return oldFetch(input,init);
};
function makeAssets(label){
 const requests=[];
 return {
  requests,
  async fetch(request){
   const url=new URL(request.url);
   requests.push(url.pathname);
   if(url.pathname.endsWith('/assets/tools.css')) {
    return new Response('/* Assets binding stylesheet test */\\n:root{--preview-test:1}',{status:200,headers:{'Content-Type':'text/css; charset=utf-8'}});
   }
   return new Response('<!doctype html><title>'+label+'</title>',{status:200,headers:{'Content-Type':'text/html; charset=utf-8'}});
  }
 };
}
const records=new Map();
const storage={
 async put(k,v){records.set(k,v)},
 async get(k){return records.get(k)},
 async delete(k){return records.delete(k)},
 async list({prefix=''}){return new Map([...records].filter(([k])=>k.startsWith(prefix)))},
 async getAlarm(){return null},
 async setAlarm(_){},
 async transaction(fn){return fn({get:async k=>records.get(k),delete:async k=>records.delete(k)})}
};
const ctx={storage};
const store=new TransferTicketStore(ctx,{});
const ns={idFromName(n){return n},get(){return {fetch:(url,init)=>store.fetch(new Request(url,init))}}};
const env={
 ALLOWED_ORIGINS:'https://worker.test,https://ahmedmahlwibusiness-eng.github.io,https://ahmed-mahlwi-tatwir-aldhaat.blogspot.com',
 BLOGGER_ORIGIN:'https://ahmed-mahlwi-tatwir-aldhaat.blogspot.com',
 TOOLS_ORIGIN:'https://worker.test',
 LEGACY_TOOLS_ORIGIN:'https://ahmedmahlwibusiness-eng.github.io',
 FIREBASE_PROJECT_ID:'tatwir-aldhaat-cef26',
 ADMIN_EMAILS:'tester@example.com',
 FIREBASE_SERVICE_ACCOUNT_EMAIL:'firebase-adminsdk-test@tatwir-aldhaat-cef26.iam.gserviceaccount.com',
 FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY:pem,
 AUTH_TRANSFER_TICKETS:ns,
 ASSETS:makeAssets('Worker-hosted tools test')
};
const token=await makeFirebaseToken(true);
const productionTools=await worker.fetch(new Request('https://worker.test/tools/index.html'),env);
const productionToolsBody=await productionTools.text();
if(productionTools.status!==200||!productionToolsBody.includes('Worker-hosted tools test')) throw new Error('Worker Assets binding did not serve the tools page: '+productionTools.status);
if(env.ASSETS.requests[0]!=='/tools/index.html') throw new Error('Worker Assets binding received the wrong tools path: '+env.ASSETS.requests[0]);
if(productionTools.headers.get('X-Content-Type-Options')!=='nosniff') throw new Error('Worker HTML asset is missing X-Content-Type-Options: nosniff.');
if(productionTools.headers.get('Referrer-Policy')!=='strict-origin-when-cross-origin') throw new Error('Worker HTML asset is missing Referrer-Policy.');
if(productionTools.headers.get('Strict-Transport-Security')!=='max-age=31536000') throw new Error('HTTPS response is missing the host-scoped HSTS header.');
const diagnosticsResponse=await worker.fetch(new Request('https://worker.test/tools/system-intelligence.html'),env);
const diagnosticsCsp=diagnosticsResponse.headers.get('Content-Security-Policy-Report-Only')||'';
if(!diagnosticsCsp.includes("default-src 'self'")||!diagnosticsCsp.includes("object-src 'none'")) throw new Error('Diagnostics page is missing its initial CSP report-only policy.');
if(diagnosticsResponse.headers.has('Content-Security-Policy')) throw new Error('Diagnostics CSP must remain report-only, not enforced in this stage.');
const insecureResponse=await worker.fetch(new Request('http://worker.test/tools/system-intelligence.html'),env);
if(insecureResponse.headers.has('Strict-Transport-Security')) throw new Error('HSTS must not be sent over HTTP.');
if(!previewWranglerConfig.includes('"/tools/*"')) throw new Error('Static /tools assets are not routed through the Worker middleware.');
console.log('workerStaticSecurityHeaders=passed, diagnosticsCsp=report-only, hsts=https-only');

const previewEnv={
 ...env,
 TOOLS_ORIGIN:'https://preview.worker.test',
 ASSETS:makeAssets('Branch Preview test')
};
const previewTools=await worker.fetch(new Request('https://preview.worker.test/tools/'),previewEnv);
const previewToolsBody=await previewTools.text();
if(previewTools.status!==200||!previewToolsBody.includes('Branch Preview test')) throw new Error('Worker Preview Assets binding did not serve the branch tools UI: '+previewTools.status);
if(previewEnv.ASSETS.requests[0]!=='/tools/') throw new Error('Preview Assets binding received the wrong path: '+previewEnv.ASSETS.requests[0]);
const previewCss=await worker.fetch(new Request('https://preview.worker.test/tools/assets/tools.css'),previewEnv);
const previewCssBody=await previewCss.text();
if(previewCss.status!==200||!previewCssBody.includes('Assets binding stylesheet test')) throw new Error('Preview Assets binding did not serve the stylesheet: '+previewCss.status);
if(!String(previewCss.headers.get('Content-Type')||'').includes('text/css')) throw new Error('Preview asset stylesheet MIME type was not served correctly.');
console.log('workerPreviewAssetsStatus='+previewTools.status+', css='+previewCss.status);

const actualPreviewOrigin='https://integration-ai-permissions-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev';
const previewWithoutVars={...env,ASSETS:makeAssets('Branch Preview test')};
delete previewWithoutVars.TOOLS_ORIGIN;
const actualPreviewTools=await worker.fetch(new Request(actualPreviewOrigin+'/tools/'),previewWithoutVars);
const actualPreviewBody=await actualPreviewTools.text();
if(actualPreviewTools.status!==200||!actualPreviewBody.includes('Branch Preview test')) throw new Error('Actual branch Preview Assets binding did not serve the tools UI: '+actualPreviewTools.status);
const actualPreviewCors=await worker.fetch(new Request(actualPreviewOrigin+'/api/push/public-key',{headers:{Origin:actualPreviewOrigin}}),previewWithoutVars);
if(actualPreviewCors.status!==200||actualPreviewCors.headers.get('Access-Control-Allow-Origin')!==actualPreviewOrigin) throw new Error('Actual Preview origin was not allowed when Preview vars were missing.');
console.log('actualBranchPreviewAssets='+actualPreviewTools.status+', cors='+actualPreviewCors.status);

const create=await worker.fetch(new Request('https://worker.test/api/auth/transfer/create',{method:'POST',headers:{Origin:env.BLOGGER_ORIGIN,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'}),env);
const createBody=await create.json();
if(create.status!==201) throw new Error('ticket creation failed: '+create.status+' '+JSON.stringify(createBody));
if(typeof createBody.ticket!=='string'||createBody.expiresIn!==60) throw new Error('ticket format or TTL incorrect');
if([...records.keys()].some(k=>k.includes(createBody.ticket))) throw new Error('raw ticket was persisted');
const redeem=await worker.fetch(new Request('https://worker.test/api/auth/transfer/redeem',{method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({ticket:createBody.ticket})}),env);
const redeemBody=await redeem.json();
if(redeem.status!==200) throw new Error('ticket redeem failed: '+redeem.status+' '+JSON.stringify(redeemBody));
const tokenParts=redeemBody.customToken.split('.');
if(tokenParts.length!==3) throw new Error('custom token not JWT');
const tokenClaims=JSON.parse(Buffer.from(tokenParts[1],'base64url').toString());
if(tokenClaims.uid!=='test-uid-123'||tokenClaims.aud!=='https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit') throw new Error('custom token claim mismatch');
const servicePublic=await crypto.subtle.exportKey('jwk',serviceKeys.publicKey);
const verified=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',await crypto.subtle.importKey('jwk',servicePublic,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']),Buffer.from(tokenParts[2],'base64url'),te.encode(tokenParts[0]+'.'+tokenParts[1]));
if(!verified) throw new Error('custom token signature invalid');
const replay=await worker.fetch(new Request('https://worker.test/api/auth/transfer/redeem',{method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({ticket:createBody.ticket})}),env);
if(replay.status!==401) throw new Error('ticket replay was not rejected: '+replay.status);
const oneTimeRecoveryHash='a'.repeat(64);
const onceFirst=await store.fetch(new Request('https://auth-transfer.internal/consume-once',{
 method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({hash:oneTimeRecoveryHash})
}));
const onceSecond=await store.fetch(new Request('https://auth-transfer.internal/consume-once',{
 method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({hash:oneTimeRecoveryHash})
}));
if(onceFirst.status!==200||onceSecond.status!==409) throw new Error('owner recovery one-time consume was not atomic');
await store.fetch(new Request('https://auth-transfer.internal/release-once',{
 method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({hash:oneTimeRecoveryHash})
}));
const expiredTicket='E'.repeat(43);
const expiredHash=Buffer.from(await crypto.subtle.digest('SHA-256',te.encode(expiredTicket))).toString('hex');
await store.fetch(new Request('https://auth-transfer.internal/issue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({hash:expiredHash,uid:'test-uid-expired',email:'tester@example.com',expiresAt:Date.now()-1000})}));
const expired=await worker.fetch(new Request('https://worker.test/api/auth/transfer/redeem',{method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({ticket:expiredTicket})}),env);
if(expired.status!==401) throw new Error('expired ticket was not rejected: '+expired.status);
const unverifiedToken=await makeFirebaseToken(false);
const unverified=await worker.fetch(new Request('https://worker.test/api/auth/transfer/create',{method:'POST',headers:{Origin:env.BLOGGER_ORIGIN,Authorization:'Bearer '+unverifiedToken,'Content-Type':'application/json'},body:'{}'}),env);
if(unverified.status!==401) throw new Error('unverified email was not rejected: '+unverified.status);
const wrongOrigin=await worker.fetch(new Request('https://worker.test/api/auth/transfer/create',{method:'POST',headers:{Origin:'https://attacker.example',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'}),env);
if(wrongOrigin.status!==403) throw new Error('wrong origin was not rejected: '+wrongOrigin.status);
console.log(JSON.stringify({createStatus:create.status,redeemStatus:redeem.status,replayStatus:replay.status,unverifiedStatus:unverified.status,wrongOriginStatus:wrongOrigin.status,customTokenSignature:verified?'valid':'invalid',storedRawTicket:false}));
// Admin permissions integration: valid emails survive normalization and admin gets all tools.
const kvData=new Map();
const kv={
 async get(k,type){const v=kvData.get(k); if(v===undefined)return null; return type==='json'?JSON.parse(v):v},
 async put(k,v){kvData.set(k,String(v))},
 async delete(k){return kvData.delete(k)},
 async list({prefix='',limit=1000,cursor=''}) {
  const names=[...kvData.keys()].filter(k=>k.startsWith(prefix)).sort();
  const start=cursor?Math.max(0,Number(cursor)||0):0;
  const selected=names.slice(start,start+limit);
  const next=start+selected.length;
  return {keys:selected.map(name=>({name})),list_complete:next>=names.length,cursor:String(next)};
 }
};
env.ACCESS_KV=kv;
env.ADMIN_EMAILS='admin@example.com';
const adminToken=await makeFirebaseTokenFor('admin@example.com','admin-uid',true);
await kv.put('member-directory:admin-uid',JSON.stringify({email:'admin@example.com',emailVerified:true,createdAt:now,lastLoginAt:now}));
await kv.put('member-directory:member-uid',JSON.stringify({email:'member@example.com',emailVerified:true,createdAt:now,lastLoginAt:now}));
const localSignupBaselineKeys=new Set(kvData.keys());
const localRequestResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/request',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.31'},
 body:JSON.stringify({username:'localrequest1',displayName:'موظف محلي تجريبي',jobTitle:'محاسب',department:'الحسابات',employeeNumber:'L-100',specialization:'محاسبة مالية',password:'LocalUserPassword-2026!'})
}),env);
const localRequestBody=await localRequestResponse.json();
const localRequestStored=JSON.parse(kvData.get('internal-user-request:localrequest1'));
if(localRequestResponse.status!==202||localRequestBody.status!=='pending'||localRequestStored.status!=='pending'||!localRequestStored.passwordRecord||JSON.stringify(localRequestStored).includes('LocalUserPassword-2026!')) throw new Error('local self-registration must queue a hashed password');
const localLoginBeforeApproval=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.31'},
 body:JSON.stringify({username:'localrequest1',password:'LocalUserPassword-2026!'})
}),env);
if(localLoginBeforeApproval.status!==403) throw new Error('local applicant was not kept out with a pending-approval message before approval');
const localRequestList=await worker.fetch(new Request('https://worker.test/api/admin/internal-user-requests',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken}
}),env);
const localRequestListBody=await localRequestList.json();
if(localRequestList.status!==200||!localRequestListBody.requests.some(item=>item.username==='localrequest1')||JSON.stringify(localRequestListBody).includes(localRequestStored.passwordRecord.hash)) throw new Error('manager request list exposed credentials or missed local applicant');
const localRequestApprove=await worker.fetch(new Request('https://worker.test/api/admin/internal-user-requests/approve',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},
 body:JSON.stringify({username:'localrequest1',displayName:'موظف محلي تجريبي',jobTitle:'محاسب أول',department:'الحسابات',employeeNumber:'L-100',specialization:'محاسبة مالية'})
}),env);
const localRequestApproveBody=await localRequestApprove.json();
const localUserStored=JSON.parse(kvData.get('internal-user:localrequest1'));
const localRequestAfterApproval=JSON.parse(kvData.get('internal-user-request:localrequest1'));
if(localRequestApprove.status!==200||localRequestApproveBody.user.role!=='user'||localUserStored.role!=='user'||localUserStored.jobTitle!=='محاسب أول'||localUserStored.mustChangePassword!==false||localRequestAfterApproval.passwordRecord!==null) throw new Error('approval did not create a normal local user and remove pending password copy');
const localApprovedLogin=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.31'},
 body:JSON.stringify({username:'localrequest1',password:'LocalUserPassword-2026!'})
}),env);
const localApprovedLoginBody=await localApprovedLogin.json();
if(localApprovedLogin.status!==200||localApprovedLoginBody.user.mustChangePassword!==false||localApprovedLoginBody.user.jobTitle!=='محاسب أول') throw new Error('approved local account login failed');
const localProfileSave=await worker.fetch(new Request('https://worker.test/api/account/profile',{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+localApprovedLoginBody.token,'Content-Type':'application/json'},
 body:JSON.stringify({displayName:'موظف محلي بعد التحديث',jobTitle:'محاسب تكاليف',department:'الحسابات',employeeNumber:'L-100',specialization:'التكاليف',role:'owner'})
}),env);
const localProfileBody=await localProfileSave.json();
if(localProfileSave.status!==200||localProfileBody.profile.jobTitle!=='محاسب تكاليف'||JSON.parse(kvData.get('internal-user:localrequest1')).role!=='user') throw new Error('local user profile failed or altered the role');
const localRejectedSignup=await worker.fetch(new Request('https://worker.test/api/auth/internal/request',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.32'},
 body:JSON.stringify({username:'localreject1',displayName:'طلب مرفوض',jobTitle:'فني',password:'LocalRejectPassword-2026!'})
}),env);
const rejectDecision=await worker.fetch(new Request('https://worker.test/api/admin/internal-user-requests/reject',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},
 body:JSON.stringify({username:'localreject1',reason:'بيانات غير مكتملة'})
}),env);
const rejectedStored=JSON.parse(kvData.get('internal-user-request:localreject1'));
if(localRejectedSignup.status!==202||rejectDecision.status!==200||rejectedStored.status!=='rejected'||rejectedStored.passwordRecord!==null||kvData.has('internal-user:localreject1')) throw new Error('rejected local request retained credentials or created an account');
for(const key of [...kvData.keys()]){
 if(key.startsWith('internal-')&&!localSignupBaselineKeys.has(key)) await kv.delete(key);
}
for (const [uid,email] of [
 ['appearance-other-uid','other@example.com'],
 ['other-reminder-uid','other@example.com'],
 ['not-selected-uid','not-selected@example.com'],
 ['other-uid','other@example.com'],
 ['viewer-uid','viewer@example.com'],
 ['outsider-uid','outsider@example.com']
]) {
 await kv.put('member-directory:'+uid,JSON.stringify({uid,email,emailVerified:true,createdAt:now,lastLoginAt:now}));
}
const directoryResponse=await worker.fetch(new Request('https://worker.test/api/admin/users',{
 method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken}
}),env);
const directoryBody=await directoryResponse.json();
if(directoryResponse.status!==200||!directoryBody.users.some(u=>u.email==='admin@example.com'&&u.isAdmin===true)||!directoryBody.users.some(u=>u.email==='member@example.com'&&u.isAdmin===false)) throw new Error('admin status was not included in member directory');

const sameOriginPermissions=await worker.fetch(new Request('https://worker.test/api/permissions',{headers:{Authorization:'Bearer '+adminToken}}),env);
if(sameOriginPermissions.status!==200) throw new Error('same-origin GET without Origin was rejected: '+sameOriginPermissions.status);
console.log('sameOriginPermissionsWithoutOrigin='+sameOriginPermissions.status);
const putResp=await worker.fetch(new Request('https://worker.test/api/admin/permissions',{method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},body:JSON.stringify({defaults:{ai:false,pdf:false,ocr:false,rec:false,budget:false},users:{'member@example.com':{pdf:false,rec:true,budget:false}},userNames:{'member@example.com':'مستخدم تجريبي'},aiMode:'selected',aiUsers:[]})}),env);
const putBody=await putResp.json();
if(putResp.status!==200||!putBody.access.users['member@example.com']||putBody.access.userNames['member@example.com']!=='مستخدم تجريبي') throw new Error('admin permission save or email regex failed: '+JSON.stringify(putBody));
const permissions=await worker.fetch(new Request('https://worker.test/api/permissions',{method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken}}),env);
const permissionBody=await permissions.json();
if(permissions.status!==200||!['ai','pdf','ocr','rec','budget'].every(k=>permissionBody.tools[k]===true)||permissionBody.isAdmin!==true||permissionBody.aiAllowed!==true) throw new Error('admin privileges incomplete: '+JSON.stringify(permissionBody));
console.log('adminPermissionsStatus='+putResp.status+', adminTools='+JSON.stringify(permissionBody.tools));
const memberToken=await makeFirebaseTokenFor('member@example.com','member-uid',true);
const memberProfileOriginal=kvData.get('member-directory:member-uid');
const accessProfileOriginal=kvData.get('access-control-v1');
const memberCannotReadLocalRequestQueue=await worker.fetch(new Request('https://worker.test/api/admin/internal-user-requests',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}
}),env);
if(memberCannotReadLocalRequestQueue.status!==403) throw new Error('ordinary email member could read manager-only local account requests');
const memberProfileBefore=await worker.fetch(new Request('https://worker.test/api/account/profile',{headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}}),env);
const memberProfileBeforeBody=await memberProfileBefore.json();
if(memberProfileBefore.status!==200||memberProfileBeforeBody.profile.accountType!=='email') throw new Error('approved email member could not read their profile');
const memberProfileSave=await worker.fetch(new Request('https://worker.test/api/account/profile',{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken,'Content-Type':'application/json'},
 body:JSON.stringify({displayName:'عضو بريد تجريبي',jobTitle:'مهندس جودة',department:'الإنتاج',employeeNumber:'E-200',specialization:'الجودة الشاملة',role:'owner'})
}),env);
const memberProfileBody=await memberProfileSave.json();
if(memberProfileSave.status!==200||memberProfileBody.profile.jobTitle!=='مهندس جودة'||memberProfileBody.profile.role!=='member') throw new Error('email member profile save allowed role escalation or failed');
const unauthProfile=await worker.fetch(new Request('https://worker.test/api/account/profile'),env);
if(unauthProfile.status!==401) throw new Error('profile endpoint accepted unauthenticated access');
if(memberProfileOriginal===undefined) await kv.delete('member-directory:member-uid');
else await kv.put('member-directory:member-uid',memberProfileOriginal);
if(accessProfileOriginal===undefined) await kv.delete('access-control-v1');
else await kv.put('access-control-v1',accessProfileOriginal);

// Account appearance is authenticated, isolated by stable account identity, and shared server-side.
const noAppearanceAuth=await worker.fetch(new Request('https://worker.test/api/account/appearance'),env);
if(noAppearanceAuth.status!==401) throw new Error('account appearance endpoint accepted an unauthenticated request');
const memberAppearanceBefore=await worker.fetch(new Request('https://worker.test/api/account/appearance',{headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}}),env);
const memberAppearanceEmpty=await memberAppearanceBefore.json();
if(memberAppearanceBefore.status!==200||memberAppearanceEmpty.prefs!==null) throw new Error('new account did not start with the default appearance');
const memberAppearanceSave=await worker.fetch(new Request('https://worker.test/api/account/appearance',{method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken,'Content-Type':'application/json'},body:JSON.stringify({prefs:{mode:'dark',preset:'rose',font:'القاهرة',size:125,lh:'2.3',backgroundMode:'plain',color:'#123456',unknown:'drop-me'}})}),env);
const memberAppearanceSaved=await memberAppearanceSave.json();
if(memberAppearanceSave.status!==200||memberAppearanceSaved.prefs.mode!=='dark'||memberAppearanceSaved.prefs.preset!=='rose'||memberAppearanceSaved.prefs.font!=='القاهرة'||memberAppearanceSaved.prefs.size!==125||memberAppearanceSaved.prefs.unknown!==undefined) throw new Error('account appearance was not normalized and saved correctly');
const otherAppearanceToken=await makeFirebaseTokenFor('other@example.com','appearance-other-uid',true);
const otherAppearanceRead=await worker.fetch(new Request('https://worker.test/api/account/appearance',{headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+otherAppearanceToken}}),env);
const otherAppearanceBody=await otherAppearanceRead.json();
if(otherAppearanceRead.status!==200||otherAppearanceBody.prefs!==null) throw new Error('one Firebase account received another account\'s appearance');
console.log('accountAppearanceIsolation=passed');

// Private reminder API: ownership is bound to the verified Firebase UID, and deletion
// markers are retained so a later synchronization cannot restore a deleted note.
const privateHeaders={Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken,'Content-Type':'application/json'};
const privateNote={id:'private-note-1',title:'ملاحظة خاصة',text:'نص خاص',createdAt:new Date(now*1000).toISOString(),updatedAt:new Date(now*1000).toISOString(),done:false,deleted:false,repeatEveryMinutes:15,repeatPaused:false,nextNotificationAt:new Date((now+900)*1000).toISOString()};
const privateSave=await worker.fetch(new Request('https://worker.test/api/reminders/notes',{method:'PUT',headers:privateHeaders,body:JSON.stringify({notes:[privateNote]})}),env);
const privateSaveBody=await privateSave.json();
if(privateSave.status!==200||privateSaveBody.notes.length!==1||privateSaveBody.notes[0].repeatEveryMinutes!==15||privateSaveBody.notes[0].repeatPaused!==false||!privateSaveBody.notes[0].nextNotificationAt) throw new Error('private reminder repeat schedule was not preserved: '+privateSave.status+' '+JSON.stringify(privateSaveBody));
const privateRead=await worker.fetch(new Request('https://worker.test/api/reminders/notes',{headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}}),env);
const privateReadBody=await privateRead.json();
if(privateRead.status!==200||privateReadBody.notes[0]?.id!=='private-note-1') throw new Error('private reminder read failed: '+JSON.stringify(privateReadBody));
const privatePushEndpoint='https://fcm.googleapis.com/fcm/send/private-member-device';
const privatePushPublic=new Uint8Array(65);privatePushPublic[0]=4;
const privatePushAuth=new Uint8Array(16);
const privatePushResponse=await worker.fetch(new Request('https://worker.test/api/push/private-subscribe',{
 method:'POST',headers:privateHeaders,body:JSON.stringify({endpoint:privatePushEndpoint,keys:{p256dh:Buffer.from(privatePushPublic).toString('base64url'),auth:Buffer.from(privatePushAuth).toString('base64url')}})
}),env);
if(privatePushResponse.status!==201) throw new Error('authenticated private push subscription failed: '+privatePushResponse.status);
const memberUidHash=Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from('member-uid'))).toString('hex');
if(!kvData.has('reminder-private-push:'+memberUidHash+':'+Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(privatePushEndpoint))).toString('hex'))) throw new Error('private push subscription was not scoped under the account hash');
const unauthPrivatePush=await worker.fetch(new Request('https://worker.test/api/push/private-subscribe',{method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({endpoint:privatePushEndpoint,keys:{p256dh:Buffer.from(privatePushPublic).toString('base64url'),auth:Buffer.from(privatePushAuth).toString('base64url')}})}),env);
if(unauthPrivatePush.status!==401) throw new Error('private push subscription accepted an unauthenticated request');

const privateDelete=await worker.fetch(new Request('https://worker.test/api/reminders/notes',{method:'PUT',headers:privateHeaders,body:JSON.stringify({notes:[{...privateNote,deleted:true,updatedAt:new Date((now+1)*1000).toISOString()}]})}),env);
const privateDeleteBody=await privateDelete.json();
if(privateDelete.status!==200||privateDeleteBody.notes[0]?.deleted!==true) throw new Error('private reminder deletion marker was not saved');
const privateAfterDelete=await worker.fetch(new Request('https://worker.test/api/reminders/notes',{headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}}),env);
const privateAfterDeleteBody=await privateAfterDelete.json();
if(privateAfterDelete.status!==200||privateAfterDeleteBody.notes[0]?.deleted!==true) throw new Error('private reminder deletion marker did not persist');
const reminderOtherToken=await makeFirebaseTokenFor('other@example.com','other-reminder-uid',true);
const otherPrivatePush=await worker.fetch(new Request('https://worker.test/api/push/private-subscribe',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+reminderOtherToken,'Content-Type':'application/json'},
 body:JSON.stringify({endpoint:privatePushEndpoint,keys:{p256dh:Buffer.from(privatePushPublic).toString('base64url'),auth:Buffer.from(privatePushAuth).toString('base64url')}})
}),env);
if(otherPrivatePush.status!==201) throw new Error('second account could not store its own private push subscription');
const otherUidHash=Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from('other-reminder-uid'))).toString('hex');
if(!kvData.has('reminder-private-push:'+otherUidHash+':'+Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(privatePushEndpoint))).toString('hex'))) throw new Error('second account private push subscription was not isolated');


const doneHeaders={Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken,'Content-Type':'application/json'};
const doneSave=await worker.fetch(new Request('https://worker.test/api/reminders/done',{
 method:'PUT',headers:doneHeaders,body:JSON.stringify({doneKeys:['public-reminder:1','invalid key:1','public-reminder:1','second-reminder:2']})
}),env);
const doneSaveBody=await doneSave.json();
if(doneSave.status!==200||doneSaveBody.doneKeys.length!==2||!doneSaveBody.doneKeys.includes('public-reminder:1')||!doneSaveBody.doneKeys.includes('second-reminder:2')) {
 throw new Error('public reminder completion state was not safely saved: '+JSON.stringify(doneSaveBody));
}
const doneRead=await worker.fetch(new Request('https://worker.test/api/reminders/done',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}
}),env);
const doneReadBody=await doneRead.json();
if(doneRead.status!==200||doneReadBody.doneKeys.length!==2||!doneReadBody.doneKeys.includes('public-reminder:1')) {
 throw new Error('public reminder completion state did not persist: '+JSON.stringify(doneReadBody));
}
const otherDoneRead=await worker.fetch(new Request('https://worker.test/api/reminders/done',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+reminderOtherToken}
}),env);
const otherDoneBody=await otherDoneRead.json();
if(otherDoneRead.status!==200||otherDoneBody.doneKeys.length!==0) {
 throw new Error('public reminder completion state leaked to another account: '+JSON.stringify(otherDoneBody));
}
const missingDoneAuth=await worker.fetch(new Request('https://worker.test/api/reminders/done',{
 headers:{Origin:env.TOOLS_ORIGIN}
}),env);
if(missingDoneAuth.status!==401) throw new Error('public reminder completion endpoint accepted an unauthenticated request');
const oversizedDoneSave=await worker.fetch(new Request('https://worker.test/api/reminders/done',{
 method:'PUT',headers:doneHeaders,body:JSON.stringify({doneKeys:Array(1001).fill('reminder:1')})
}),env);
if(oversizedDoneSave.status!==400) throw new Error('public reminder completion endpoint accepted more than 1000 keys');
console.log('publicReminderDoneSync=passed, accountIsolation=passed, authRequired=passed, inputLimit=passed');
const otherPrivateRead=await worker.fetch(new Request('https://worker.test/api/reminders/notes',{headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+reminderOtherToken}}),env);
const otherPrivateBody=await otherPrivateRead.json();
if(otherPrivateRead.status!==200||otherPrivateBody.notes.length!==0) throw new Error('private reminder data leaked to another account');
const missingPrivateAuth=await worker.fetch(new Request('https://worker.test/api/reminders/notes',{headers:{Origin:env.TOOLS_ORIGIN}}),env);
if(missingPrivateAuth.status!==401) throw new Error('private reminder endpoint accepted an unauthenticated request');

// Public reminder API: only active, unexpired reminders are visible to visitors;
// only the configured administrator may publish the list.
const forbiddenReminderSave=await worker.fetch(new Request('https://worker.test/api/admin/reminders',{method:'PUT',headers:privateHeaders,body:JSON.stringify({reminders:[]})}),env);
if(forbiddenReminderSave.status!==403) throw new Error('non-admin was allowed to publish public reminders');
const adminReminderSave=await worker.fetch(new Request('https://worker.test/api/admin/reminders',{method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},body:JSON.stringify({reminders:[
 {id:'active-reminder',title:'نشط',message:'يظهر للزوار',active:true,createdAt:new Date(now*1000).toISOString(),expiresAt:new Date((now+3600)*1000).toISOString(),revision:1},
 {id:'paused-reminder',title:'متوقف',message:'لا يظهر',active:false,createdAt:new Date(now*1000).toISOString(),revision:1},
 {id:'expired-reminder',title:'منتهي',message:'لا يظهر',active:true,createdAt:new Date(now*1000).toISOString(),expiresAt:new Date((now-3600)*1000).toISOString(),revision:1}
]})}),env);
if(adminReminderSave.status!==200) throw new Error('admin public reminder save failed: '+adminReminderSave.status+' '+JSON.stringify(await adminReminderSave.json()));
const publicReminderRead=await worker.fetch(new Request('https://worker.test/api/reminders',{headers:{Origin:env.BLOGGER_ORIGIN}}),env);
const publicReminderBody=await publicReminderRead.json();
if(publicReminderRead.status!==200||publicReminderBody.reminders.length!==1||publicReminderBody.reminders[0].id!=='active-reminder') throw new Error('public reminders did not filter paused or expired entries: '+JSON.stringify(publicReminderBody));
const deniedAdminReminderRead=await worker.fetch(new Request('https://worker.test/api/admin/reminders',{headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}}),env);
if(deniedAdminReminderRead.status!==403) throw new Error('non-admin was allowed to read the admin reminder list');
console.log('privateReminderSave=passed, deletionTombstone=passed, accountIsolation=passed, publicReminderFiltering=passed, adminOnlyPublishing=passed');
const memberPermissions=await worker.fetch(new Request('https://worker.test/api/permissions',{method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}}),env);
const memberBody=await memberPermissions.json();
if(memberPermissions.status!==200||memberBody.tools.ai!==false||memberBody.tools.pdf!==false||memberBody.tools.ocr!==false||memberBody.tools.rec!==true||memberBody.tools.budget!==false||memberBody.aiAllowed!==false) throw new Error('per-user tool permissions were not applied: '+JSON.stringify(memberBody));
console.log('memberPermissionsStatus='+memberPermissions.status+', memberTools='+JSON.stringify(memberBody.tools)+', aiAllowed='+memberBody.aiAllowed+', expiredTicketStatus='+expired.status);
const memberBudgetAccess=await worker.fetch(new Request('https://worker.test/api/budgets/access',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}
}),env);
const memberBudgetAccessBody=await memberBudgetAccess.json();
const memberBudgetDirect=await worker.fetch(new Request('https://worker.test/api/budgets',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}
}),env);
if(memberBudgetAccess.status!==200||memberBudgetAccessBody.canUse!==false||memberBudgetDirect.status!==403) {
 throw new Error('budget tool was visible or callable without an explicit manager grant');
}

// AI selection mode also controls visibility, not only server-side execution.
const selectedModeToken=await makeFirebaseTokenFor('not-selected@example.com','not-selected-uid',true);
const selectedMode=await worker.fetch(new Request('https://worker.test/api/permissions',{method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+selectedModeToken}}),env);
const selectedModeBody=await selectedMode.json();
if(selectedMode.status!==200||selectedModeBody.tools.ai!==false||selectedModeBody.aiAllowed!==false) throw new Error('AI selected-only mode did not hide AI for an unselected user');
const allModePut=await worker.fetch(new Request('https://worker.test/api/admin/permissions',{method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},body:JSON.stringify({defaults:{ai:true,pdf:true,ocr:true,rec:true},users:{},userNames:{},aiMode:'all',aiUsers:[]})}),env);
if(allModePut.status!==200) throw new Error('failed to set AI all-users mode');
const allMode=await worker.fetch(new Request('https://worker.test/api/permissions',{method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+selectedModeToken}}),env);
const allModeBody=await allMode.json();
if(allMode.status!==200||allModeBody.tools.ai!==true||allModeBody.aiAllowed!==true) throw new Error('AI all-users mode did not show AI for a user');
console.log('aiSelectedModeVisibility=false, aiAllModeVisibility='+allModeBody.tools.ai);

env.AI_RATE_LIMIT={limit:async()=>({success:true})};
env.GEMINI_API_KEY='test-only-no-network-call';
await worker.fetch(new Request('https://worker.test/api/admin/permissions',{method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},body:JSON.stringify({defaults:{ai:true,pdf:true,ocr:true,rec:true},users:{},userNames:{},aiMode:'selected',aiUsers:[]})}),env);
const blockedAi=await worker.fetch(new Request('https://worker.test/api/ai',{method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+selectedModeToken,'Content-Type':'application/json'},body:JSON.stringify({prompt:'test'})}),env);
if(blockedAi.status!==403) throw new Error('AI API did not enforce selected-user permission: '+blockedAi.status);
console.log('aiApiDeniedForUnselectedUser='+blockedAi.status);

env.PDF_RATE_LIMIT={limit:async()=>({success:true})};
const pdfForm=new FormData();
pdfForm.append('file',new Blob([Buffer.from('%PDF-1.7\\nAI PDF conversion test')],{type:'application/pdf'}),'test.pdf');
pdfForm.append('mode','one');
pdfForm.append('direction','auto');
pdfForm.append('clean','true');
pdfForm.append('header_mode','once');
pdfForm.append('document_type','statement');
pdfForm.append('check_cross_page','true');
pdfForm.append('check_columns','true');
pdfForm.append('check_preserve','true');
pdfForm.append('check_financial','true');
pdfForm.append('check_totals','true');
const pdfAiResponse=await worker.fetch(new Request('https://worker.test/api/ai/pdf-to-excel',{
 method:'POST',
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken},
 body:pdfForm
}),env);
const pdfAiBody=await pdfAiResponse.json();
if(pdfAiResponse.status!==200||!pdfAiBody.ok||pdfAiBody.sheets?.[0]?.rows?.[1]?.[0]!=='00125') {
 throw new Error('hidden-prompt PDF-to-Excel endpoint failed: '+pdfAiResponse.status+' '+JSON.stringify(pdfAiBody));
}
if(!pdfGeminiTest.uploaded||!pdfGeminiTest.deleted) throw new Error('temporary Gemini PDF was not uploaded and deleted');
if(!pdfGeminiTest.prompt.includes('تحويل ملف PDF المرفق إلى بيانات جداول كاملة') ||
   !pdfGeminiTest.prompt.includes('قواعد خاصة عند اكتشاف كشف حساب') ||
   !pdfGeminiTest.prompt.includes('استمراراً واضحاً لبيان الصف السابق') ||
   !pdfGeminiTest.prompt.includes('طابق التاريخ ورقم المستند') ||
   !pdfGeminiTest.prompt.includes('احتفظ بجميع الحركات') ||
   !pdfGeminiTest.prompt.includes('افصل العملات والحسابات') ||
   !pdfGeminiTest.prompt.includes('قارن عدد الحركات') ||
   pdfGeminiTest.parts.length!==2) {
  throw new Error('Selected hidden PDF accuracy instructions or PDF attachment were not passed to Gemini: '+JSON.stringify({base:pdfGeminiTest.prompt.includes('تحويل ملف PDF المرفق إلى بيانات جداول كاملة'),statement:pdfGeminiTest.prompt.includes('قواعد خاصة عند اكتشاف كشف حساب'),crossPage:pdfGeminiTest.prompt.includes('استمراراً واضحاً لبيان الصف السابق'),columns:pdfGeminiTest.prompt.includes('طابق التاريخ ورقم المستند'),preserve:pdfGeminiTest.prompt.includes('احتفظ بجميع الحركات'),financial:pdfGeminiTest.prompt.includes('افصل العملات والحسابات'),totals:pdfGeminiTest.prompt.includes('قارن عدد الحركات'),parts:pdfGeminiTest.parts.length}));
}

// Unchecking an accuracy option excludes only that instruction module from the hidden prompt.
const uncheckedForm=new FormData();
uncheckedForm.append('file',new Blob([Buffer.from('%PDF-1.7\\nOptions test')],{type:'application/pdf'}),'options.pdf');
uncheckedForm.append('check_cross_page','false');
uncheckedForm.append('check_columns','false');
uncheckedForm.append('check_preserve','false');
uncheckedForm.append('check_financial','false');
uncheckedForm.append('check_totals','false');
const uncheckedResponse=await worker.fetch(new Request('https://worker.test/api/ai/pdf-to-excel',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken},body:uncheckedForm
}),env);
if(uncheckedResponse.status!==200 ||
   pdfGeminiTest.prompt.includes('استمراراً واضحاً لبيان الصف السابق') ||
   pdfGeminiTest.prompt.includes('طابق التاريخ ورقم المستند') ||
   pdfGeminiTest.prompt.includes('احتفظ بجميع الحركات') ||
   pdfGeminiTest.prompt.includes('افصل العملات والحسابات') ||
   pdfGeminiTest.prompt.includes('قارن عدد الحركات')) {
 throw new Error('Unchecked PDF accuracy options were still included in the hidden Gemini prompt');
}
// Three temporary capacity failures on the primary model should trigger the configured fallback.
pdfGeminiTest.failuresRemaining=3;
pdfGeminiTest.modelAttempts=[];
const fallbackForm=new FormData();
fallbackForm.append('file',new Blob([Buffer.from('%PDF-1.7\\nFallback test')],{type:'application/pdf'}),'fallback.pdf');
fallbackForm.append('check_cross_page','true');
fallbackForm.append('check_columns','true');
fallbackForm.append('check_preserve','true');
fallbackForm.append('check_financial','true');
fallbackForm.append('check_totals','true');
const fallbackResponse=await worker.fetch(new Request('https://worker.test/api/ai/pdf-to-excel',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken},body:fallbackForm
}),env);
const fallbackBody=await fallbackResponse.json();
if(fallbackResponse.status!==200 || fallbackBody.model!=='gemini-3.8-flash' ||
   pdfGeminiTest.modelAttempts.filter(x=>x==='gemini-3.5-flash-lite').length!==3 ||
   pdfGeminiTest.modelAttempts.filter(x=>x==='gemini-3.8-flash').length!==1 ||
   !pdfGeminiTest.deleted) {
 throw new Error('Gemini 503 backoff and fallback flow failed: '+JSON.stringify({status:fallbackResponse.status,body:fallbackBody,models:pdfGeminiTest.modelAttempts,deleted:pdfGeminiTest.deleted}));
}
pdfGeminiTest.failureMessage='Invalid JSON payload received. Unknown name "responseSchema" at "generationConfig": Cannot find field.';
const diagnosticForm=new FormData();
diagnosticForm.append('file',new Blob([Buffer.from('%PDF-1.7\\nDiagnostic')],{type:'application/pdf'}),'diagnostic.pdf');
const diagnosticResponse=await worker.fetch(new Request('https://worker.test/api/ai/pdf-to-excel',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken},body:diagnosticForm
}),env);
const diagnosticBody=await diagnosticResponse.json();
if(diagnosticResponse.status!==502||!diagnosticBody.error?.message?.includes('responseSchema')||!pdfGeminiTest.deleted) {
 throw new Error('Gemini API diagnostic detail or cleanup was lost: '+diagnosticResponse.status+' '+JSON.stringify(diagnosticBody));
}
pdfGeminiTest.failureMessage='';

await kv.put('access-control-v1',JSON.stringify({
 defaults:{ai_assistant:false,ai_writer:false,ai_translate:false,ai_summarize:false,ai_self:false,ai_ideas:false,ai_proofread:false,ai_report:false,pdf:true,ocr:true,rec:true},
 users:{'member@example.com':{pdf:false}},
 userNames:{}
}));
const deniedPdfAI=await worker.fetch(new Request('https://worker.test/api/ai/pdf-to-excel',{
 method:'POST',
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken},
 body:(()=>{const f=new FormData();f.append('file',new Blob([Buffer.from('%PDF-1.7\\nDenied')],{type:'application/pdf'}),'denied.pdf');return f})()
}),env);
if(deniedPdfAI.status!==403) throw new Error('PDF-to-Excel AI endpoint ignored the user PDF permission: '+deniedPdfAI.status);
console.log('hiddenPdfToExcelAI=passed, geminiUploadDelete=passed, pdfPermissionDenied='+deniedPdfAI.status);


// Schema v2: each AI mode is independent at both the permissions API and AI endpoint.
const independentPut=await worker.fetch(new Request('https://worker.test/api/admin/permissions',{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},
 body:JSON.stringify({
  schemaVersion:2,
  defaults:{ai_assistant:false,ai_writer:false,ai_translate:false,ai_summarize:false,ai_self:false,ai_ideas:false,ai_proofread:false,ai_report:false,pdf:true,ocr:true,rec:true},
  users:{'member@example.com':{ai_writer:true,ai_report:true,pdf:false,ocr:false,budget:true}},
  userNames:{'member@example.com':'مستخدم تجريبي'}
 })
}),env);
if(independentPut.status!==200) throw new Error('failed to save independent tool permissions');
const independentPermissions=await worker.fetch(new Request('https://worker.test/api/permissions',{
 method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}
}),env);
const independentBody=await independentPermissions.json();
if(independentPermissions.status!==200||independentBody.tools.ai_writer!==true||independentBody.tools.ai_assistant!==false||independentBody.tools.ai_translate!==false||independentBody.tools.ai_report!==true||independentBody.tools.pdf!==false||independentBody.tools.ocr!==false||independentBody.tools.rec!==true||independentBody.tools.budget!==true) {
 throw new Error('independent permissions were not preserved: '+JSON.stringify(independentBody.tools));
}
const deniedAssistant=await worker.fetch(new Request('https://worker.test/api/ai',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken,'Content-Type':'application/json'},
 body:JSON.stringify({toolId:'ai_assistant',prompt:'test'})
}),env);
if(deniedAssistant.status!==403) throw new Error('AI endpoint allowed a disabled AI mode: '+deniedAssistant.status);

// Existing users granted any legacy AI skill keep access to the new unified assistant.
// An explicit denial on the unified permission still takes precedence.
const legacyAssistantToken=memberToken;
const legacyGrantPut=await worker.fetch(new Request('https://worker.test/api/admin/permissions',{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},
 body:JSON.stringify({
  schemaVersion:2,
  defaults:{ai_assistant:false,ai_writer:false,ai_report:false,ai_translate:false,ai_summarize:false,ai_self:false,ai_ideas:false,ai_proofread:false,pdf:true,ocr:true,rec:true},
  users:{
   'member@example.com':{ai_assistant:false,ai_writer:true,ai_report:true,pdf:false,ocr:false,budget:true}
  },
  userNames:{'member@example.com':'مستخدم تجريبي'}
 })
}),env);
if(legacyGrantPut.status!==200) throw new Error('failed to preserve legacy AI grants');
const legacyAssistantPermissions=await worker.fetch(new Request('https://worker.test/api/permissions',{
 method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+legacyAssistantToken}
}),env);
const legacyAssistantBody=await legacyAssistantPermissions.json();
if(legacyAssistantPermissions.status!==200||legacyAssistantBody.tools.ai_workspace!==true) throw new Error('legacy AI skill grant did not map to unified assistant access: status='+legacyAssistantPermissions.status+' body='+JSON.stringify(legacyAssistantBody));
const legacyAssistantCall=await worker.fetch(new Request('https://worker.test/api/ai',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+legacyAssistantToken,'Content-Type':'application/json'},
 body:JSON.stringify({toolId:'ai_workspace',prompt:'اختبار ترحيل صلاحية المساعد الموحد'})
}),env);
if(legacyAssistantCall.status!==200) throw new Error('legacy AI grant could not use the unified assistant: '+legacyAssistantCall.status);
const streamedAssistantCall=await worker.fetch(new Request('https://worker.test/api/ai',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+legacyAssistantToken,'Content-Type':'application/json'},
 body:JSON.stringify({toolId:'ai_workspace',prompt:'اختبار البث',stream:true})
}),env);
const streamedAssistantBody=await streamedAssistantCall.text();
if(streamedAssistantCall.status!==200||!String(streamedAssistantCall.headers.get('Content-Type')).includes('text/event-stream')||!streamedAssistantBody.includes('data:')||!streamedAssistantBody.includes('بث Gemini')) throw new Error('Gemini stream proxy did not return SSE chunks: '+streamedAssistantCall.status+' '+streamedAssistantBody);
const deniedOcr=await worker.fetch(new Request('https://worker.test/api/ai',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken,'Content-Type':'application/json'},
 body:JSON.stringify({toolId:'ocr',prompt:'test'})
}),env);
if(deniedOcr.status!==403) throw new Error('AI endpoint ignored the OCR parent permission: '+deniedOcr.status);
const allowedWriter=await worker.fetch(new Request('https://worker.test/api/ai',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken,'Content-Type':'application/json'},
 body:JSON.stringify({toolId:'ai_writer',prompt:'test'})
}),env);
const allowedWriterBody=await allowedWriter.json();
if(allowedWriter.status!==200||allowedWriterBody.text!=='mock-ai-response') throw new Error('AI endpoint did not allow the specifically granted tool: '+allowedWriter.status+' '+JSON.stringify(allowedWriterBody));
const allowedReport=await worker.fetch(new Request('https://worker.test/api/ai',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken,'Content-Type':'application/json'},
 body:JSON.stringify({toolId:'ai_report',prompt:'اختبار مساعد التقارير',json:true})
}),env);
const allowedReportBody=await allowedReport.json();
if(allowedReport.status!==200||allowedReportBody.text!=='mock-ai-response') throw new Error('report assistant permission was not independently enforced: '+allowedReport.status+' '+JSON.stringify(allowedReportBody));
console.log('independentPermissions=passed, disabledAssistant='+deniedAssistant.status+', disabledOcr='+deniedOcr.status+', allowedWriter='+allowedWriter.status);

// Legacy migration: selected users retain their old AI access, while other users remain denied.
await kv.put('access-control-v1',JSON.stringify({
 defaults:{ai:true,pdf:true,ocr:true,rec:true},
 users:{'member@example.com':{ai:true},'other@example.com':{ai:false}},
 userNames:{},aiMode:'selected',aiUsers:['member@example.com']
}));
const migratedMember=await worker.fetch(new Request('https://worker.test/api/permissions',{
 method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}
}),env);
const migratedBody=await migratedMember.json();
if(migratedMember.status!==200||AI_LEGACY_KEYS.some(id=>migratedBody.tools[id]!==true)) throw new Error('legacy selected AI grant was not migrated');
const otherToken=await makeFirebaseTokenFor('other@example.com','other-uid',true);
const migratedOther=await worker.fetch(new Request('https://worker.test/api/permissions',{
 method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+otherToken}
}),env);
const migratedOtherBody=await migratedOther.json();
if(migratedOther.status!==200||AI_LEGACY_KEYS.some(id=>migratedOtherBody.tools[id]!==false)) throw new Error('legacy AI denial was not preserved');
console.log('legacySelectedGrantMigration=passed, legacyDenialMigration=passed');

const internalBootstrapResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/bootstrap',{
 method:'POST',
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},
 body:JSON.stringify({username:'siteowner',displayName:'مدير النظام الرئيسي',jobTitle:'مالك النظام',password:'InitialSecurePass-2026!'})
}),env);
if(internalBootstrapResponse.status!==201) throw new Error('internal owner bootstrap failed: '+internalBootstrapResponse.status+' '+JSON.stringify(await internalBootstrapResponse.json()));
const internalBootstrapBody=await internalBootstrapResponse.json();
if(internalBootstrapBody.user.role!=='owner'||internalBootstrapBody.user.mustChangePassword!==true||internalBootstrapBody.user.jobTitle!=='مالك النظام') throw new Error('owner bootstrap did not require an initial private password');
const storedOwner=JSON.parse(kvData.get('internal-user:siteowner'));
if(storedOwner.jobTitle!=='مالك النظام') throw new Error('owner job title was not stored');
if(storedOwner.password.hash==='InitialSecurePass-2026!'||JSON.stringify(storedOwner).includes('InitialSecurePass-2026!')) throw new Error('internal owner password was stored in plaintext');
if(storedOwner.password.iterations!==100000) throw new Error('internal owner password hash must use the Cloudflare Workers PBKDF2 maximum of 100000 iterations');
const internalOwnerLoginResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'siteowner',password:'InitialSecurePass-2026!'})
}),env);
const internalOwnerLogin=await internalOwnerLoginResponse.json();
if(internalOwnerLoginResponse.status!==200||!internalOwnerLogin.token||internalOwnerLogin.user.role!=='owner'||!internalOwnerLogin.user.mustChangePassword||internalOwnerLogin.user.jobTitle!=='مالك النظام') throw new Error('internal owner login failed');
const preChangeAdminAccess=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalOwnerLogin.token}
}),env);
if(preChangeAdminAccess.status!==401) throw new Error('owner accessed tools before changing the temporary password');
const ownerChangeResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/change-password',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalOwnerLogin.token,'Content-Type':'application/json'},
 body:JSON.stringify({newPassword:'OwnerPrivatePassword-2026!'})
}),env);
const ownerChange=await ownerChangeResponse.json();
if(ownerChangeResponse.status!==200||!ownerChange.token) throw new Error('owner first-login password change failed: '+ownerChangeResponse.status+' '+JSON.stringify(ownerChange));
const ownerHeaders={Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token,'Content-Type':'application/json'};
const ownerProfileUpdate=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/profile',{
 method:'POST',headers:ownerHeaders,
 body:JSON.stringify({username:'siteowner',displayName:'مدير النظام الرئيسي',jobTitle:'مالك النظام'})
}),env);
if(ownerProfileUpdate.status!==200||JSON.parse(kvData.get('internal-user:siteowner')).jobTitle!=='مالك النظام') {
 throw new Error('system owner could not set or update their own job title');
}

const systemSettingsBeforeResponse=await worker.fetch(new Request('https://worker.test/api/admin/system-settings',{headers:ownerHeaders}),env);
const systemSettingsBefore=await systemSettingsBeforeResponse.json();
if(systemSettingsBeforeResponse.status!==200||systemSettingsBefore.settings.schemaVersion!==1||!systemSettingsBefore.settings.modules) {
 throw new Error('system owner could not load the central system settings');
}
const systemSettingsUpdateResponse=await worker.fetch(new Request('https://worker.test/api/admin/system-settings',{
 method:'PUT',headers:ownerHeaders,body:JSON.stringify({
  identity:{siteName:'مركز الاختبار',logoUrl:'http://unsafe.example/logo.png',primaryColor:'#123456',secondaryColor:'#654321'},
  appearance:{defaultTheme:'dark',defaultSize:110,defaultFont:'تجوال',defaultHeadingFont:'أميري'},
  modules:{pdf:false,employee_academy:false,transfer_memos:false},
  security:{sessionMinutes:45,auditRetentionDays:90},
  notifications:{publicPushEnabled:false},
  academy:{enabled:false},
  backup:{reminderDays:14}
 })
}),env);
const systemSettingsUpdated=await systemSettingsUpdateResponse.json();
if(systemSettingsUpdateResponse.status!==200||systemSettingsUpdated.settings.identity.siteName!=='مركز الاختبار'||
   systemSettingsUpdated.settings.identity.logoUrl!==''||systemSettingsUpdated.settings.modules.pdf!==false||
   systemSettingsUpdated.settings.academy.enabled!==false||systemSettingsUpdated.settings.security.sessionMinutes!==45||
   systemSettingsUpdated.settings.security.auditRetentionDays!==90) {
 throw new Error('system settings were not normalized and persisted safely: '+JSON.stringify(systemSettingsUpdated));
}
const publicSystemSettingsResponse=await worker.fetch(new Request('https://worker.test/api/system/public-settings',{headers:{Origin:env.TOOLS_ORIGIN}}),env);
const publicSystemSettings=await publicSystemSettingsResponse.json();
if(publicSystemSettingsResponse.status!==200||publicSystemSettings.settings.identity.siteName!=='مركز الاختبار'||
   publicSystemSettings.settings.appearance.defaultTheme!=='dark'||publicSystemSettings.settings.appearance.defaultFont!=='تجوال'||publicSystemSettings.settings.appearance.defaultHeadingFont!=='أميري'||Object.hasOwn(publicSystemSettings.settings,'modules')) {
 throw new Error('public settings did not expose only sanitized brand and appearance defaults');
}
const globallyRestrictedOwnerPermissions=await worker.fetch(new Request('https://worker.test/api/permissions',{headers:ownerHeaders}),env);
const restrictedOwnerTools=await globallyRestrictedOwnerPermissions.json();
if(globallyRestrictedOwnerPermissions.status!==200||restrictedOwnerTools.tools.pdf!==false||restrictedOwnerTools.tools.employee_academy!==false) {
 throw new Error('globally disabled modules were still allowed by per-user permission resolution');
}
const disabledAcademyResponse=await worker.fetch(new Request('https://worker.test/api/academy/access',{headers:{Origin:env.TOOLS_ORIGIN}}),env);
if(disabledAcademyResponse.status!==403) throw new Error('disabled employee academy remained accessible through its management endpoint');
const disabledTransferMemoResponse=await worker.fetch(new Request('https://worker.test/api/transfer-memos',{headers:ownerHeaders}),env);
if(disabledTransferMemoResponse.status!==403) throw new Error('disabled transfer memo module remained accessible to the owner');


const backupCompletedResponse=await worker.fetch(new Request('https://worker.test/api/admin/system-settings/backup-completed',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({recordCount:123})
}),env);
const backupCompleted=await backupCompletedResponse.json();
if(backupCompletedResponse.status!==200||backupCompleted.backup.lastExportRecords!==123||!backupCompleted.backup.lastExportAt) {
 throw new Error('successful encrypted backup completion was not recorded');
}
const systemHealthResponse=await worker.fetch(new Request('https://worker.test/api/admin/system-health',{headers:ownerHeaders}),env);
const systemHealth=await systemHealthResponse.json();
if(systemHealthResponse.status!==200||!Array.isArray(systemHealth.checks)||systemHealth.checks.some(item=>/PRIVATE_KEY|GEMINI_API_KEY/.test(JSON.stringify(item)))) {
 throw new Error('system health overview failed or exposed private configuration');
}
const systemSettingsRestore=await worker.fetch(new Request('https://worker.test/api/admin/system-settings',{
 method:'PUT',headers:ownerHeaders,body:JSON.stringify(systemSettingsBefore.settings)
}),env);
if(systemSettingsRestore.status!==200) throw new Error('test could not restore baseline system settings');

// New Firebase accounts remain blocked until an owner approves their membership request.
const applicantUnverifiedToken=await makeFirebaseTokenFor('applicant@example.com','applicant-uid',false);
const applicantRequest=await worker.fetch(new Request('https://worker.test/api/member/request',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantUnverifiedToken,'Content-Type':'application/json'},
 body:JSON.stringify({displayName:'متقدم جديد',jobTitle:'محاسب',department:'الشؤون المالية'})
}),env);
if(applicantRequest.status!==202||JSON.parse(kvData.get('member-request:applicant-uid')).status!=='pending'||JSON.parse(kvData.get('member-request:applicant-uid')).department!=='الشؤون المالية') {
 throw new Error('new email registration did not create a pending application with department');
}
const unverifiedApplicantStatus=await worker.fetch(new Request('https://worker.test/api/member/status',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantUnverifiedToken,'Content-Type':'application/json'},body:'{}'
}),env);
const unverifiedApplicantStatusBody=await unverifiedApplicantStatus.json();
if(unverifiedApplicantStatus.status!==200||unverifiedApplicantStatusBody.status!=='verify_email') {
 throw new Error('member status page did not require email verification');
}
const prematureApplicantApproval=await worker.fetch(new Request('https://worker.test/api/admin/member-requests/approve',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({uid:'applicant-uid',displayName:'متقدم جديد',jobTitle:'محاسب',department:'الشؤون المالية'})
}),env);
if(prematureApplicantApproval.status!==409) throw new Error('owner approved a member before email verification');
const applicantVerifiedToken=await makeFirebaseTokenFor('applicant@example.com','applicant-uid',true);
const applicantTrack=await worker.fetch(new Request('https://worker.test/api/member/track',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantVerifiedToken,'Content-Type':'application/json'},body:'{}'
}),env);
if(applicantTrack.status!==202) throw new Error('unapproved applicant was not kept in the approval queue');
const applicantPendingStatus=await worker.fetch(new Request('https://worker.test/api/member/status',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantVerifiedToken,'Content-Type':'application/json'},body:'{}'
}),env);
const applicantPendingStatusBody=await applicantPendingStatus.json();
if(applicantPendingStatus.status!==200||applicantPendingStatusBody.status!=='pending') {
 throw new Error('verified applicant could not see the pending membership state');
}
const applicantBlocked=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantVerifiedToken}
}),env);
if(applicantBlocked.status!==401) throw new Error('unapproved applicant accessed protected tools');
const applicantQueue=await worker.fetch(new Request('https://worker.test/api/admin/member-requests',{headers:ownerHeaders}),env);
const applicantQueueBody=await applicantQueue.json();
if(applicantQueue.status!==200||!applicantQueueBody.requests.some(item=>item.uid==='applicant-uid'&&item.emailVerified===true)) {
 throw new Error('system owner could not review the pending member application');
}
const earlyApplicantApproval=await worker.fetch(new Request('https://worker.test/api/admin/member-requests/approve',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({uid:'applicant-uid',displayName:'متقدم جديد',jobTitle:'محاسب',department:'الشؤون المالية'})
}),env);
if(earlyApplicantApproval.status!==200) throw new Error('verified pending membership could not be approved');
const applicantApprovedStatus=await worker.fetch(new Request('https://worker.test/api/member/status',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantVerifiedToken,'Content-Type':'application/json'},body:'{}'
}),env);
if(applicantApprovedStatus.status!==200||(await applicantApprovedStatus.json()).status!=='approved') {
 throw new Error('approved member did not see the approved state on the status page');
}
const applicantAccess=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantVerifiedToken}
}),env);
if(applicantAccess.status!==200) throw new Error('approved member was not allowed to access protected tools');
const applicantProfileUpdate=await worker.fetch(new Request('https://worker.test/api/admin/users/profile',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({uid:'applicant-uid',displayName:'المحاسب الجديد',jobTitle:'محاسب أول',department:'الشؤون المالية'})
}),env);
const applicantStored=JSON.parse(kvData.get('member-directory:applicant-uid'));
if(applicantProfileUpdate.status!==200||applicantStored.displayName!=='المحاسب الجديد'||applicantStored.jobTitle!=='محاسب أول'||applicantStored.department!=='الشؤون المالية') {
 throw new Error('owner could not edit the email-linked member profile, department and job title');
}
const linkedGoogleToken=await makeFirebaseTokenFor('applicant@example.com','applicant-uid',true,'google.com');
const linkedGoogleTrack=await worker.fetch(new Request('https://worker.test/api/member/track',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+linkedGoogleToken,'Content-Type':'application/json'},body:'{}'
}),env);
if(linkedGoogleTrack.status!==200||JSON.parse(kvData.get('member-directory:applicant-uid')).linkedProviders.sort().join(',')!=='google.com,password') {
 throw new Error('linked Google and email providers were not synchronized for the approved member');
}
const emailOnlyTrack=await worker.fetch(new Request('https://worker.test/api/member/track',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantVerifiedToken,'Content-Type':'application/json'},body:'{}'
}),env);
if(emailOnlyTrack.status!==200||JSON.parse(kvData.get('member-directory:applicant-uid')).linkedProviders.join(',')!=='password') {
 throw new Error('unlinked provider was not removed from the member directory');
}
const suspendApplicant=await worker.fetch(new Request('https://worker.test/api/admin/users/status',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({uid:'applicant-uid',enabled:false})
}),env);
const suspendedApplicantAccess=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantVerifiedToken}
}),env);
const suspendedApplicantStatus=await worker.fetch(new Request('https://worker.test/api/member/status',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantVerifiedToken,'Content-Type':'application/json'},body:'{}'
}),env);
if(suspendApplicant.status!==200||suspendedApplicantAccess.status!==401||(await suspendedApplicantStatus.json()).status!=='suspended') {
 throw new Error('suspending a member did not block tools and update the self-service status');
}
const reactivateApplicant=await worker.fetch(new Request('https://worker.test/api/admin/users/status',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({uid:'applicant-uid',enabled:true})
}),env);
const reactivatedApplicantAccess=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+applicantVerifiedToken}
}),env);
if(reactivateApplicant.status!==200||reactivatedApplicantAccess.status!==200) {
 throw new Error('reactivating a member did not restore their access');
}
const rejectedToken=await makeFirebaseTokenFor('rejected@example.com','rejected-uid',true);
const rejectedRequest=await worker.fetch(new Request('https://worker.test/api/member/request',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+rejectedToken,'Content-Type':'application/json'},
 body:JSON.stringify({displayName:'طلب مرفوض',jobTitle:'فني'})
}),env);
if(rejectedRequest.status!==202) throw new Error('rejected-user test application was not created');
const rejectedDecision=await worker.fetch(new Request('https://worker.test/api/admin/member-requests/reject',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({uid:'rejected-uid',reason:'البيانات غير مكتملة'})
}),env);
const rejectedAccess=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+rejectedToken}
}),env);
const rejectedStatus=await worker.fetch(new Request('https://worker.test/api/member/status',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+rejectedToken,'Content-Type':'application/json'},body:'{}'
}),env);
const rejectedStatusBody=await rejectedStatus.json();
if(rejectedDecision.status!==200||rejectedAccess.status!==401||rejectedStatusBody.status!=='rejected'||rejectedStatusBody.rejectionReason!=='البيانات غير مكتملة') {
 throw new Error('rejected member retained access or did not receive a rejection explanation');
}
console.log('memberApprovalWorkflow=passed, memberProfileDepartment=passed, linkedProviders=passed, memberSuspension=passed, rejectedMemberBlocked=passed');

const internalDirectoryResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{headers:ownerHeaders}),env);
const internalDirectory=await internalDirectoryResponse.json();
if(internalDirectoryResponse.status!==200||internalDirectory.setupRequired!==false||internalDirectory.users.length!==1||internalDirectory.users[0].username!=='siteowner') throw new Error('internal directory failed after owner bootstrap');
if(JSON.stringify(internalDirectory).includes('OwnerPrivatePassword-2026!')||JSON.stringify(internalDirectory).includes(storedOwner.password.hash)) throw new Error('password hash or password leaked into the admin user directory');
const internalCreateResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{
 method:'POST',headers:ownerHeaders,
 body:JSON.stringify({action:'create',username:'accountant1',displayName:'مستخدم تجريبي',jobTitle:'محاسب',employeeNumber:'1001',department:'الحسابات',specialization:'محاسبة مالية',password:'TemporaryPass-2026!',role:'user'})
}),env);
if(internalCreateResponse.status!==201) throw new Error('internal user creation failed: '+internalCreateResponse.status+' '+JSON.stringify(await internalCreateResponse.json()));
const internalCreateStored=JSON.parse(kvData.get('internal-user:accountant1'));
if(internalCreateStored.jobTitle!=='محاسب'||internalCreateStored.employeeNumber!=='1001'||internalCreateStored.department!=='الحسابات'||internalCreateStored.specialization!=='محاسبة مالية') throw new Error('internal employee profile fields were not persisted');
if(JSON.stringify(internalCreateStored).includes('TemporaryPass-2026!')) throw new Error('temporary user password was stored in plaintext');
const internalUserLoginResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'accountant1',password:'TemporaryPass-2026!'})
}),env);
const internalUserLogin=await internalUserLoginResponse.json();
if(internalUserLoginResponse.status!==200||internalUserLogin.user.mustChangePassword!==true||internalUserLogin.user.jobTitle!=='محاسب'||internalUserLogin.user.employeeNumber!=='1001'||internalUserLogin.user.department!=='الحسابات'||internalUserLogin.user.specialization!=='محاسبة مالية') throw new Error('internal user login or extended profile policy failed');
const internalUserChangeResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/change-password',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserLogin.token,'Content-Type':'application/json'},
 body:JSON.stringify({newPassword:'MyPrivatePassword-2026!'})
}),env);
const internalUserChange=await internalUserChangeResponse.json();
if(internalUserChangeResponse.status!==200||!internalUserChange.token) throw new Error('internal user could not set a private password');
const internalAppearanceSave=await worker.fetch(new Request('https://worker.test/api/account/appearance',{method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token,'Content-Type':'application/json'},body:JSON.stringify({prefs:{mode:'sepia',preset:'emerald',font:'تجوال',size:110}})}),env);
if(internalAppearanceSave.status!==200) throw new Error('internal account appearance could not be saved');
const internalAppearanceRead=await worker.fetch(new Request('https://worker.test/api/account/appearance',{headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}}),env);
const internalAppearanceBody=await internalAppearanceRead.json();
if(internalAppearanceRead.status!==200||internalAppearanceBody.prefs.mode!=='sepia'||internalAppearanceBody.prefs.preset!=='emerald') throw new Error('internal account appearance was not persisted');
const memberCannotReadInternalAppearance=await worker.fetch(new Request('https://worker.test/api/account/appearance',{headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}}),env);
const memberAppearanceAfterInternal=await memberCannotReadInternalAppearance.json();
if(memberAppearanceAfterInternal.prefs.mode!=='dark'||memberAppearanceAfterInternal.prefs.preset!=='rose') throw new Error('internal and Firebase account appearance records were mixed');
const internalUserPermissions=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const internalPermissions=await internalUserPermissions.json();
if(internalUserPermissions.status!==200||internalPermissions.isAdmin!==false||internalPermissions.tools.pdf!==false||internalPermissions.tools.ocr!==false) throw new Error('internal employee inherited public-member defaults instead of receiving no tools until assigned');

const managerCreateResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{
 method:'POST',headers:ownerHeaders,
 body:JSON.stringify({action:'create',username:'opsmanager',displayName:'مساعد مدير النظام',jobTitle:'مساعد مدير النظام',password:'ManagerTempPass-2026!',role:'assistant',assistantScopes:['manage_tool_permissions']})
}),env);
if(managerCreateResponse.status!==201) throw new Error('owner could not create the appointed management manager: '+managerCreateResponse.status+' '+JSON.stringify(await managerCreateResponse.json()));
const managerStored=JSON.parse(kvData.get('internal-user:opsmanager'));
const ownerLegacyAdminAttempt=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{
 method:'POST',headers:ownerHeaders,
 body:JSON.stringify({action:'create',username:'oldstyleadmin',displayName:'مدير قديم',password:'LegacyStylePass-2026!',role:'admin'})
}),env);
if(ownerLegacyAdminAttempt.status!==400) throw new Error('owner could create a new legacy admin role instead of using the assistant role');
if(managerStored.role!=='assistant'||managerStored.jobTitle!=='مساعد مدير النظام'||!managerStored.assistantScopes.includes('manage_tool_permissions')) throw new Error('assistant role, delegation or job title was not stored');
const managerLoginResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'opsmanager',password:'ManagerTempPass-2026!'})
}),env);
const managerLogin=await managerLoginResponse.json();
if(managerLoginResponse.status!==200||managerLogin.user.role!=='assistant'||managerLogin.user.jobTitle!=='مساعد مدير النظام') throw new Error('assistant could not log in or receive role and job title');
const managerPasswordChange=await worker.fetch(new Request('https://worker.test/api/auth/internal/change-password',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+managerLogin.token,'Content-Type':'application/json'},
 body:JSON.stringify({newPassword:'ManagerPrivatePass-2026!'})
}),env);
const managerPasswordChangeBody=await managerPasswordChange.json();
if(managerPasswordChange.status!==200||!managerPasswordChangeBody.token) throw new Error('appointed manager could not set a private password');
const managerHeaders={Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+managerPasswordChangeBody.token,'Content-Type':'application/json'};
const managerContextResponse=await worker.fetch(new Request('https://worker.test/api/admin/context',{headers:managerHeaders}),env);
const managerContext=await managerContextResponse.json();
if(managerContextResponse.status!==200||managerContext.role!=='assistant'||managerContext.canManageInternalToolPermissions!==true||managerContext.canManageMemberPermissions!==false) {
 throw new Error('appointed manager permission context is incomplete: '+JSON.stringify(managerContext));
}

const managerSystemHealthDenied=await worker.fetch(new Request('https://worker.test/api/admin/system-health',{headers:managerHeaders}),env);
if(managerSystemHealthDenied.status!==403) throw new Error('assistant without system intelligence scope accessed system diagnostics');

const inspectorCreate=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{
 method:'POST',headers:ownerHeaders,
 body:JSON.stringify({action:'create',username:'sysinspector',displayName:'مفتش النظام',jobTitle:'مساعد مدير النظام',password:'InspectorTempPass-2026!',role:'assistant',assistantScopes:['manage_system_intelligence']})
}),env);
if(inspectorCreate.status!==201) throw new Error('owner could not create a diagnostics-only assistant: '+inspectorCreate.status+' '+JSON.stringify(await inspectorCreate.json()));
const inspectorLoginResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.77'},
 body:JSON.stringify({username:'sysinspector',password:'InspectorTempPass-2026!'})
}),env);
const inspectorLogin=await inspectorLoginResponse.json();
if(inspectorLoginResponse.status!==200) throw new Error('diagnostics assistant could not log in');
const inspectorPasswordChange=await worker.fetch(new Request('https://worker.test/api/auth/internal/change-password',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+inspectorLogin.token,'Content-Type':'application/json'},
 body:JSON.stringify({newPassword:'InspectorPrivatePass-2026!'})
}),env);
const inspectorPasswordBody=await inspectorPasswordChange.json();
if(inspectorPasswordChange.status!==200||!inspectorPasswordBody.token) throw new Error('diagnostics assistant could not set a private password');
const inspectorHeaders={Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+inspectorPasswordBody.token,'Content-Type':'application/json'};
const inspectorContextResponse=await worker.fetch(new Request('https://worker.test/api/admin/context',{headers:inspectorHeaders}),env);
const inspectorContext=await inspectorContextResponse.json();
if(inspectorContextResponse.status!==200||inspectorContext.role!=='assistant'||inspectorContext.canManageSystemIntelligence!==true||inspectorContext.canManageMemberPermissions!==false||inspectorContext.canManageInternalToolPermissions!==false) {
 throw new Error('diagnostics assistant received unexpected permissions: '+JSON.stringify(inspectorContext));
}
const inspectorHealthResponse=await worker.fetch(new Request('https://worker.test/api/admin/system-health',{headers:inspectorHeaders}),env);
const inspectorHealth=await inspectorHealthResponse.json();
if(inspectorHealthResponse.status!==200||!Array.isArray(inspectorHealth.checks)||inspectorHealth.checks.some(item=>/PRIVATE_KEY|GEMINI_API_KEY/.test(JSON.stringify(item)))) {
 throw new Error('delegated diagnostics did not return safe health checks');
}
const inspectorSettings=await worker.fetch(new Request('https://worker.test/api/admin/system-settings',{headers:inspectorHeaders}),env);
if(inspectorSettings.status!==403) throw new Error('diagnostics assistant accessed owner-only system settings');

const managerMemberPermissions=await worker.fetch(new Request('https://worker.test/api/admin/permissions',{headers:managerHeaders}),env);
const managerMemberDirectory=await worker.fetch(new Request('https://worker.test/api/admin/users',{headers:managerHeaders}),env);
const managerPublicReminders=await worker.fetch(new Request('https://worker.test/api/admin/reminders',{headers:managerHeaders}),env);
const managerAudit=await worker.fetch(new Request('https://worker.test/api/admin/internal-audit',{headers:managerHeaders}),env);
if(managerMemberPermissions.status!==403||managerMemberDirectory.status!==403||managerPublicReminders.status!==403||managerAudit.status!==403) {
 throw new Error('appointed manager accessed member permissions, public directory, global reminders or owner audit');
}
const managerInternalDirectoryResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{headers:managerHeaders}),env);
if(managerInternalDirectoryResponse.status!==403) throw new Error('assistant accessed the owner-only internal account administration directory');
const managerPermissionsGet=await worker.fetch(new Request('https://worker.test/api/admin/management-permissions',{headers:managerHeaders}),env);
const managerPermissionsGetBody=await managerPermissionsGet.json();
if(managerPermissionsGet.status!==200||!managerPermissionsGetBody.users.some(u=>u.username==='accountant1'&&u.jobTitle==='محاسب')) {
 throw new Error('appointed manager could not see employee-only tool permissions: '+JSON.stringify(managerPermissionsGetBody));
}
const managerPermissionSave=await worker.fetch(new Request('https://worker.test/api/admin/management-permissions',{
 method:'PUT',headers:managerHeaders,body:JSON.stringify({users:{accountant1:{pdf:true,ocr:true,budget:true}}})
}),env);
if(managerPermissionSave.status!==200) throw new Error('appointed manager could not assign tools to an employee: '+JSON.stringify(await managerPermissionSave.json()));
const grantedInternalPermissions=await worker.fetch(new Request('https://worker.test/api/permissions',{headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}}),env);
const grantedInternalBody=await grantedInternalPermissions.json();
if(grantedInternalPermissions.status!==200||grantedInternalBody.tools.pdf!==true||grantedInternalBody.tools.ocr!==true||grantedInternalBody.tools.budget!==true||grantedInternalBody.tools.rec!==false) {
 throw new Error('employee tool access did not follow the separate management grants: '+JSON.stringify(grantedInternalBody.tools));
}
const managerReplaceOwner=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/replace-owner',{
 method:'POST',headers:managerHeaders,
 body:JSON.stringify({username:'managerupgrade',displayName:'ترقية غير مصرح بها'})
}),env);
if(managerReplaceOwner.status!==403) throw new Error('appointed manager was allowed to replace or promote the system owner');
const managerGrantToOwner=await worker.fetch(new Request('https://worker.test/api/admin/management-permissions',{
 method:'PUT',headers:managerHeaders,body:JSON.stringify({users:{siteowner:{pdf:true}}})
}),env);
if(managerGrantToOwner.status!==400) throw new Error('appointed manager granted ordinary tool rights to the system owner');
const managerCannotCreateAdmin=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{
 method:'POST',headers:managerHeaders,body:JSON.stringify({action:'create',username:'anothermanager',displayName:'مدير آخر',password:'AnotherTempPass-2026!',role:'admin'})
}),env);
if(managerCannotCreateAdmin.status!==403) throw new Error('assistant was allowed to create a privileged legacy manager account');
const managerProfileUpdate=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/profile',{
 method:'POST',headers:managerHeaders,body:JSON.stringify({username:'accountant1',displayName:'مستخدم تجريبي',jobTitle:'محاسب أول'})
}),env);
if(managerProfileUpdate.status!==403) throw new Error('assistant could edit employee profiles outside the delegated tool-permission scope');
const managerOwnerProfile=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/profile',{
 method:'POST',headers:managerHeaders,body:JSON.stringify({username:'siteowner',displayName:'محاولة',jobTitle:'مدير'})
}),env);
const managerOwnerReset=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/reset-password',{
 method:'POST',headers:managerHeaders,body:JSON.stringify({username:'siteowner'})
}),env);
const managerOwnerDisable=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/status',{
 method:'POST',headers:managerHeaders,body:JSON.stringify({username:'siteowner',enabled:false})
}),env);
if(managerOwnerProfile.status!==403||managerOwnerReset.status!==403||managerOwnerDisable.status!==403) {
 throw new Error('appointed manager modified or disabled the system owner');
}
console.log('assistantScopeSeparation=passed, assistantCanAssignEmployeeTools=passed, assistantCannotManagePublicMembers=passed, assistantCannotPromoteOrModifyOwner=passed, ownerRetainsProfileControl=passed');

const internalOwnerList=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token}
}),env);
if(internalOwnerList.status!==200) throw new Error('internal owner could not manage user accounts');

const activeDirectoryResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{headers:ownerHeaders}),env);
const activeDirectory=await activeDirectoryResponse.json();
const listedAccount=activeDirectory.users.find(user=>user.username==='accountant1');
if(activeDirectoryResponse.status!==200||!listedAccount||listedAccount.activeSessions!==1) throw new Error('active session count was not reported to the account manager');
const auditResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-audit',{headers:ownerHeaders}),env);
const auditBody=await auditResponse.json();
if(auditResponse.status!==200||!Array.isArray(auditBody.events)||!auditBody.events.some(event=>event.action==='user_created'&&event.target==='accountant1'&&event.actorRole==='owner')) throw new Error('internal activity audit was not recorded with its actor role or accessible');
const auditFixtureAt=new Date(Date.now()+1000).toISOString();
const auditReverseTimestamp=String(9999999999999-(Date.now()+1000)).padStart(13,'0');
for(let i=0;i<12;i++){
 const key='internal-audit-v2:'+auditReverseTimestamp+'-'+String(i).padStart(2,'0');
 kvData.set(key,JSON.stringify({schemaVersion:2,id:key.slice('internal-audit-v2:'.length),at:auditFixtureAt,
  actor:'audit-fixture',actorType:'internal',actorRole:'user',action:'fixture_probe',target:'fixture-'+i,result:'success'}));
}
const auditToday=auditFixtureAt.slice(0,10);
const auditPageOneResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-audit?limit=10&actor=audit-fixture&action=fixture_probe&from='+auditToday+'&to='+auditToday,{headers:ownerHeaders}),env);
const auditPageOne=await auditPageOneResponse.json();
if(auditPageOneResponse.status!==200||auditPageOne.events.length!==10||!auditPageOne.nextPageToken||auditPageOne.events.some(event=>event.actor!=='audit-fixture')) {
 throw new Error('filtered audit page did not return the expected first 10 matching rows: '+JSON.stringify(auditPageOne));
}
const auditPageTwoResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-audit?limit=10&actor=audit-fixture&action=fixture_probe&from='+auditToday+'&to='+auditToday+'&pageToken='+encodeURIComponent(auditPageOne.nextPageToken),{headers:ownerHeaders}),env);
const auditPageTwo=await auditPageTwoResponse.json();
if(auditPageTwoResponse.status!==200||auditPageTwo.events.length!==2||
   auditPageOne.events.some(first=>auditPageTwo.events.some(second=>second.id===first.id))) {
 throw new Error('audit pagination skipped or repeated fixture events: '+JSON.stringify(auditPageTwo));
}
const auditInvalidCursor=await worker.fetch(new Request('https://worker.test/api/admin/internal-audit?pageToken=not-a-valid-cursor',{headers:ownerHeaders}),env);
if(auditInvalidCursor.status!==400) throw new Error('audit endpoint accepted a malformed page token');
// Budget approval workflow: the owner designates one active internal administrator.
const budgetPayload={
 title:'ميزانية التشغيل 2027',companyName:'شركة الاختبار',periodType:'monthly',
 fiscalYear:2027,fiscalStartMonth:1,currency:'YER',logoData:'',
 theme:{primary:'#173b57',secondary:'#2e7d73',accent:'#d4a857',background:'#f2f5f8'},
 accounts:[{code:'100100',name:'مصروفات التشغيل',parentCode:'100000',department:'إدارة الشؤون المالية',
  expenseCategory:'المرتبات والأجور',detail:'الرواتب الأساسية',quantity:'5 موظفين',
  priorHalfYearAmount:600,monthlyAverage:100,assumptions:'حسب كشف الموارد البشرية',linkCode:'PAY-01',
  totalAmount:1200,periodAmounts:[100,100,100,100,100,100,100,100,100,100,100,100]}]
};
async function createInternalBudgetAccount(username,displayName,role,temporaryPassword,permanentPassword){
 const created=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{
  method:'POST',headers:ownerHeaders,
  body:JSON.stringify({action:'create',username,displayName,password:temporaryPassword,role:role==='legacy-admin'?'user':role})
 }),env);
 if(created.status!==201) throw new Error('could not create '+role+' budget test account: '+username);
 if(role==='legacy-admin'){
  const legacyRecord=JSON.parse(kvData.get('internal-user:'+username));
  legacyRecord.role='admin';
  kvData.set('internal-user:'+username,JSON.stringify(legacyRecord));
 }
 const login=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
  method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
  body:JSON.stringify({username,password:temporaryPassword})
 }),env);
 const loginBody=await login.json();
 if(login.status!==200||!loginBody.token) throw new Error('could not log in '+username);
 const changed=await worker.fetch(new Request('https://worker.test/api/auth/internal/change-password',{
  method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+loginBody.token,'Content-Type':'application/json'},
  body:JSON.stringify({newPassword:permanentPassword})
 }),env);
 const changedBody=await changed.json();
 if(changed.status!==200||!changedBody.token) throw new Error('could not finish first-login password change for '+username);
 return changedBody;
}
const budgetReviewer=await createInternalBudgetAccount(
 'budgetreviewer','مسؤول اعتماد الميزانيات','legacy-admin','BudgetReviewerTemp-2026!','BudgetReviewerPrivate-2026!'
);
const backupBudgetAdmin=await createInternalBudgetAccount(
 'backupadmin','مدير احتياطي','legacy-admin','BackupAdminTemp-2026!','BackupAdminPrivate-2026!'
);
const approverSettingsGet=await worker.fetch(new Request('https://worker.test/api/budgets/settings',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token}
}),env);
const approverSettingsBody=await approverSettingsGet.json();
if(approverSettingsGet.status!==200||
 !approverSettingsBody.approvers.some(user=>user.username==='budgetreviewer'&&user.role==='admin')||
 approverSettingsBody.approvers.some(user=>user.username==='accountant1')) {
 throw new Error('owner approval settings must list active internal administrators only: '+JSON.stringify(approverSettingsBody));
}
const ownerApproverOption=approverSettingsBody.approvers.find(user=>user.username==='siteowner'&&user.role==='owner');
if(!ownerApproverOption) throw new Error('the system owner was not included in the designated approver selector');
const assignOwnerAsApprover=await worker.fetch(new Request('https://worker.test/api/budgets/settings',{
 method:'PUT',headers:ownerHeaders,body:JSON.stringify({approverUsername:'siteowner'})
}),env);
const assignOwnerAsApproverBody=await assignOwnerAsApprover.json();
if(assignOwnerAsApprover.status!==200||assignOwnerAsApproverBody.approverUsername!=='siteowner'||
 assignOwnerAsApproverBody.approverDisplayName!=='مدير النظام الرئيسي') {
 throw new Error('system owner could not explicitly appoint themselves as the budget approver: '+JSON.stringify(assignOwnerAsApproverBody));
}
const rejectRegularApprover=await worker.fetch(new Request('https://worker.test/api/budgets/settings',{
 method:'PUT',headers:ownerHeaders,body:JSON.stringify({approverUsername:'accountant1'})
}),env);
if(rejectRegularApprover.status!==400) throw new Error('owner was allowed to designate an ordinary member as budget approver');
const assignBudgetReviewer=await worker.fetch(new Request('https://worker.test/api/budgets/settings',{
 method:'PUT',headers:ownerHeaders,body:JSON.stringify({approverUsernames:['budgetreviewer','backupadmin']})
}),env);
const assignBudgetReviewerBody=await assignBudgetReviewer.json();
if(assignBudgetReviewer.status!==200||assignBudgetReviewerBody.approverUsername!=='budgetreviewer'||
 assignBudgetReviewerBody.multiStageEnabled!==false||assignBudgetReviewerBody.approverUsernames.length!==2||
 assignBudgetReviewerBody.approvalStages.length!==1) {
 throw new Error('owner could not save two approver assignments while keeping multi-stage approval disabled: '+JSON.stringify(assignBudgetReviewerBody));
}
const enableMultiStage=await worker.fetch(new Request('https://worker.test/api/budgets/settings',{
 method:'PUT',headers:ownerHeaders,body:JSON.stringify({multiStageEnabled:true})
}),env);
const enableMultiStageBody=await enableMultiStage.json();
if(enableMultiStage.status!==200||enableMultiStageBody.multiStageEnabled!==true||
 enableMultiStageBody.approverUsernames.length!==2||enableMultiStageBody.approvalStages.length!==2) {
 throw new Error('enabling multi-stage approval did not activate the two configured stages: '+JSON.stringify(enableMultiStageBody));
}
const disableMultiStage=await worker.fetch(new Request('https://worker.test/api/budgets/settings',{
 method:'PUT',headers:ownerHeaders,body:JSON.stringify({multiStageEnabled:false})
}),env);
const disableMultiStageBody=await disableMultiStage.json();
if(disableMultiStage.status!==200||disableMultiStageBody.multiStageEnabled!==false||
 disableMultiStageBody.approverUsernames.length!==2||disableMultiStageBody.approvalStages.length!==1) {
 throw new Error('disabling multi-stage approval did not retain assignments while reducing the active workflow to one stage: '+JSON.stringify(disableMultiStageBody));
}
const managerCannotToggleMultiStage=await worker.fetch(new Request('https://worker.test/api/budgets/settings',{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+budgetReviewer.token,'Content-Type':'application/json'},
 body:JSON.stringify({multiStageEnabled:true})
}),env);
if(managerCannotToggleMultiStage.status!==403) throw new Error('a department manager changed the system-wide multi-stage approval setting');
const restoreMultiStage=await worker.fetch(new Request('https://worker.test/api/budgets/settings',{
 method:'PUT',headers:ownerHeaders,body:JSON.stringify({multiStageEnabled:true})
}),env);
const restoreMultiStageBody=await restoreMultiStage.json();
if(restoreMultiStage.status!==200||restoreMultiStageBody.multiStageEnabled!==true||
 restoreMultiStageBody.approvalStages.length!==2) {
 throw new Error('re-enabling multi-stage approval did not restore the complete configured workflow: '+JSON.stringify(restoreMultiStageBody));
}
const ordinaryCannotChangeApprover=await worker.fetch(new Request('https://worker.test/api/budgets/settings',{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token,'Content-Type':'application/json'},
 body:JSON.stringify({approverUsername:'backupadmin'})
}),env);
if(ordinaryCannotChangeApprover.status!==403) throw new Error('ordinary member changed the assigned budget approver');
const approverAccess=await worker.fetch(new Request('https://worker.test/api/budgets/access',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+budgetReviewer.token}
}),env);
const approverAccessBody=await approverAccess.json();
const backupAdminAccess=await worker.fetch(new Request('https://worker.test/api/budgets/access',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+backupBudgetAdmin.token}
}),env);
const backupAdminAccessBody=await backupAdminAccess.json();
if(approverAccess.status!==200||approverAccessBody.canApprove!==true||approverAccessBody.canDelete!==false) {
 throw new Error('designated internal administrator did not receive approval-only capability');
}
if(backupAdminAccess.status!==200||backupAdminAccessBody.canApprove!==true||backupAdminAccessBody.canDelete!==false) {
 throw new Error('second-stage administrator was not included in the approval workflow without receiving delete capability');
}
const outsiderBudgetAccess=await worker.fetch(new Request('https://worker.test/api/budgets/access',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+managerPasswordChangeBody.token}
}),env);
const outsiderBudgetAccessBody=await outsiderBudgetAccess.json();
if(outsiderBudgetAccess.status!==200||outsiderBudgetAccessBody.canApprove!==false||outsiderBudgetAccessBody.canDelete!==false) {
 throw new Error('an internal administrator outside the configured workflow received budget approval capability');
}
const ownerBudgetAccess=await worker.fetch(new Request('https://worker.test/api/budgets/access',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token}
}),env);
const ownerBudgetAccessBody=await ownerBudgetAccess.json();
if(ownerBudgetAccessBody.canDelete!==true||ownerBudgetAccessBody.isOwner!==true) {
 throw new Error('system owner did not retain the exclusive budget deletion permission');
}

const budgetCreateResponse=await worker.fetch(new Request('https://worker.test/api/budgets',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token,'Content-Type':'application/json'},
 body:JSON.stringify({budget:budgetPayload})
}),env);
const budgetCreated=await budgetCreateResponse.json();
if(budgetCreateResponse.status!==201||!budgetCreated.id||budgetCreated.pendingApproval!==true) {
 throw new Error('new budget was not saved pending administrative approval: '+JSON.stringify(budgetCreated));
}
const firstStageNotifications=await worker.fetch(new Request('https://worker.test/api/notifications',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+budgetReviewer.token}
}),env);
const firstStageNotificationsBody=await firstStageNotifications.json();
if(firstStageNotifications.status!==200||!firstStageNotificationsBody.notifications.some(item=>
 item.eventKey==='budget:'+budgetCreated.id+':approval:1'&&item.sourceLabel==='شاشة إنشاء الميزانية'&&item.url.includes('budgetId='+budgetCreated.id))) {
 throw new Error('the designated first-stage approver did not receive a direct budget approval notification: '+JSON.stringify(firstStageNotificationsBody));
}
const secondStageNotifications=await worker.fetch(new Request('https://worker.test/api/notifications',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+backupBudgetAdmin.token}
}),env);
const secondStageNotificationsBody=await secondStageNotifications.json();
if(secondStageNotifications.status!==200||secondStageNotificationsBody.notifications.some(item=>item.eventKey==='budget:'+budgetCreated.id+':approval:1')) {
 throw new Error('a future-stage approver was notified before the current stage');
}
const creatorNotificationsBeforeDecision=await worker.fetch(new Request('https://worker.test/api/notifications',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
if(creatorNotificationsBeforeDecision.status!==200||(await creatorNotificationsBeforeDecision.json()).notifications.some(item=>item.eventKey==='budget:'+budgetCreated.id+':approval:1')) {
 throw new Error('approval notifications were visible to a different account');
}
const readFirstStageNotice=await worker.fetch(new Request('https://worker.test/api/notifications/read',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+budgetReviewer.token,'Content-Type':'application/json'},
 body:JSON.stringify({id:firstStageNotificationsBody.notifications.find(item=>item.eventKey==='budget:'+budgetCreated.id+':approval:1').id})
}),env);
if(readFirstStageNotice.status!==200||(await readFirstStageNotice.json()).unreadCount!==0) {
 throw new Error('notification read state was not stored for the recipient');
}
const creatorBudgetList=await worker.fetch(new Request('https://worker.test/api/budgets',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const creatorBudgetListBody=await creatorBudgetList.json();
if(creatorBudgetList.status!==200||creatorBudgetListBody.budgets.length!==0) {
 throw new Error('budget creator received implicit visibility before the owner granted access: '+JSON.stringify(creatorBudgetListBody));
}
const creatorDirectBudget=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
if(creatorDirectBudget.status!==403) throw new Error('budget creator opened a private budget without explicit access');
const managerBudgetDetail=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token}
}),env);
const managerBudgetDetailBody=await managerBudgetDetail.json();
if(managerBudgetDetail.status!==200||managerBudgetDetailBody.budget.createdBy.displayName!=='مستخدم تجريبي'||
 managerBudgetDetailBody.budget.sourceName!=='مركز أدوات - تطوير الذات') {
 throw new Error('manager could not inspect the private budget record or its source attribution');
}
const savedBudgetLine=managerBudgetDetailBody.budget.accounts[0];
if(savedBudgetLine.department!=='إدارة الشؤون المالية'||savedBudgetLine.expenseCategory!=='المرتبات والأجور'||
 savedBudgetLine.detail!=='الرواتب الأساسية'||savedBudgetLine.quantity!=='5 موظفين'||
 savedBudgetLine.priorHalfYearAmount!==600||savedBudgetLine.monthlyAverage!==100||
 savedBudgetLine.assumptions!=='حسب كشف الموارد البشرية'||savedBudgetLine.linkCode!=='PAY-01') {
 throw new Error('the department and source-model budget line fields were not preserved by Worker storage: '+JSON.stringify(savedBudgetLine));
}
const creatorCannotApprove=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/approval',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token,'Content-Type':'application/json'},body:'{}'
}),env);
const backupAdminCannotApprove=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/approval',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+backupBudgetAdmin.token,'Content-Type':'application/json'},body:'{}'
}),env);
if(creatorCannotApprove.status!==403||backupAdminCannotApprove.status!==403) {
 throw new Error('ordinary user or non-designated administrator was able to approve a budget');
}
const ordinaryCannotDelete=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 method:'DELETE',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const approverCannotDelete=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 method:'DELETE',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+budgetReviewer.token}
}),env);
if(ordinaryCannotDelete.status!==403||approverCannotDelete.status!==403) {
 throw new Error('a non-owner account was able to delete a budget');
}
const ownerBudgetList=await worker.fetch(new Request('https://worker.test/api/budgets',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token}
}),env);
const ownerBudgetListBody=await ownerBudgetList.json();
if(ownerBudgetList.status!==200||!ownerBudgetListBody.budgets.some(item=>item.id===budgetCreated.id&&item.permission==='manage')) {
 throw new Error('system owner could not review an unapproved budget');
}
const hiddenCreatorShare=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/sharing',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token,'Content-Type':'application/json'},
 body:JSON.stringify({viewers:[],editors:['i:accountant1']})
}),env);
const hiddenCreatorShareBody=await hiddenCreatorShare.json();
if(hiddenCreatorShare.status!==200||!hiddenCreatorShareBody.editors.includes('i:accountant1')) {
 throw new Error('budget creator was not granted explicitly selected editor access');
}
const creatorAfterExplicitShare=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const creatorAfterExplicitShareBody=await creatorAfterExplicitShare.json();
if(creatorAfterExplicitShare.status!==200||creatorAfterExplicitShareBody.budget.permission!=='edit') {
 throw new Error('creator could not open the pending budget after explicit editor access was granted');
}
const secondUserCreate=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{
 method:'POST',headers:ownerHeaders,
 body:JSON.stringify({action:'create',username:'accountant2',displayName:'محاسب ثانٍ',password:'TemporaryPass2-2026!',role:'user'})
}),env);
if(secondUserCreate.status!==201) throw new Error('could not create a second member for budget permission tests');
const secondUserLogin=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'accountant2',password:'TemporaryPass2-2026!'})
}),env);
const secondUserLoginBody=await secondUserLogin.json();
const secondUserChange=await worker.fetch(new Request('https://worker.test/api/auth/internal/change-password',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserLoginBody.token,'Content-Type':'application/json'},
 body:JSON.stringify({newPassword:'SecondMemberPrivate-2026!'})
}),env);
const secondUserChangeBody=await secondUserChange.json();
if(secondUserLogin.status!==200||secondUserChange.status!==200||!secondUserChangeBody.token) {
 throw new Error('second member could not establish a valid internal session');
}
const secondMemberBudgetAccessBeforeGrant=await worker.fetch(new Request('https://worker.test/api/budgets/access',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
const secondMemberBudgetAccessBeforeGrantBody=await secondMemberBudgetAccessBeforeGrant.json();
const secondMemberBudgetListBeforeGrant=await worker.fetch(new Request('https://worker.test/api/budgets',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
if(secondMemberBudgetAccessBeforeGrant.status!==200||secondMemberBudgetAccessBeforeGrantBody.canUse!==false||
 secondMemberBudgetListBeforeGrant.status!==403) {
 throw new Error('new internal employee could use budgets before the manager granted the tool');
}
const managerGrantBudgetToSecondMember=await worker.fetch(new Request('https://worker.test/api/admin/management-permissions',{
 method:'PUT',headers:managerHeaders,body:JSON.stringify({users:{
  accountant1:{pdf:true,ocr:true,budget:true},accountant2:{budget:true}
 }})
}),env);
if(managerGrantBudgetToSecondMember.status!==200) throw new Error('manager could not grant budget access to a second employee');
const secondMemberBudgetAccessAfterGrant=await worker.fetch(new Request('https://worker.test/api/budgets/access',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
if(secondMemberBudgetAccessAfterGrant.status!==200||(await secondMemberBudgetAccessAfterGrant.json()).canUse!==true) {
 throw new Error('manager-granted budget tool did not become available to the employee');
}
const budgetShareDirectoryResponse=await worker.fetch(new Request('https://worker.test/api/budgets/users',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token}
}),env);
const budgetShareDirectory=await budgetShareDirectoryResponse.json();
if(budgetShareDirectoryResponse.status!==200||!budgetShareDirectory.users.some(user=>user.key==='i:accountant2')) {
 throw new Error('internal member missing from budget sharing selector: '+JSON.stringify(budgetShareDirectory));
}
const shareViewer=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/sharing',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token,'Content-Type':'application/json'},
 body:JSON.stringify({viewers:['i:accountant2'],editors:['i:accountant1']})
}),env);
const shareViewerBody=await shareViewer.json();
if(shareViewer.status!==200||!shareViewerBody.viewers.includes('i:accountant2')) throw new Error('manager could not configure a viewer before approval');
const viewerCannotSeePending=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
if(viewerCannotSeePending.status!==403) throw new Error('a shared member could see a budget before its approval');
const viewerPendingList=await worker.fetch(new Request('https://worker.test/api/budgets',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
const viewerPendingListBody=await viewerPendingList.json();
if(viewerPendingList.status!==200||viewerPendingListBody.budgets.length!==0) {
 throw new Error('unapproved budget appeared in the recipient budget list');
}
const reviewerApproval=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/approval',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+budgetReviewer.token,'Content-Type':'application/json'},body:'{}'
}),env);
const reviewerApprovalBody=await reviewerApproval.json();
if(reviewerApproval.status!==200||reviewerApprovalBody.approvalStatus!=='pending'||
 reviewerApprovalBody.approvalStep!==1) {
 throw new Error('first approval did not advance the budget to its next configured stage: '+JSON.stringify(reviewerApprovalBody));
}
const secondStageApprovalNotice=await worker.fetch(new Request('https://worker.test/api/notifications',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+backupBudgetAdmin.token}
}),env);
const secondStageApprovalNoticeBody=await secondStageApprovalNotice.json();
if(secondStageApprovalNotice.status!==200||!secondStageApprovalNoticeBody.notifications.some(item=>
 item.title==='طلب اعتماد بانتظار مرحلتك'&&item.url.includes('budgetId='+budgetCreated.id))) {
 throw new Error('the next approver did not receive a notification after the prior stage was approved');
}
const secondStageApproval=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/approval',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+backupBudgetAdmin.token,'Content-Type':'application/json'},body:'{}'
}),env);
const secondStageApprovalBody=await secondStageApproval.json();
if(secondStageApproval.status!==200||secondStageApprovalBody.approvalStatus!=='approved'||
 secondStageApprovalBody.approvedBy.displayName!=='مدير احتياطي') {
 throw new Error('second approval stage did not finalize the budget: '+JSON.stringify(secondStageApprovalBody));
}
const creatorAfterApproval=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const creatorAfterApprovalBody=await creatorAfterApproval.json();
if(creatorAfterApproval.status!==200||creatorAfterApprovalBody.budget.approvalStatus!=='approved'||
 creatorAfterApprovalBody.budget.permission!=='edit') {
 throw new Error('creator could not view their approved budget with the recorded approval status');
}
const viewerBudgetList=await worker.fetch(new Request('https://worker.test/api/budgets',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
const viewerBudgetListBody=await viewerBudgetList.json();
if(viewerBudgetList.status!==200||viewerBudgetListBody.budgets.length!==1) {
 throw new Error('selected viewer did not receive the shared approved budget in their list: '+JSON.stringify(viewerBudgetListBody));
}
const viewerBudgetDetail=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
const viewerBudgetDetailBody=await viewerBudgetDetail.json();
if(viewerBudgetDetail.status!==200||viewerBudgetDetailBody.budget.permission!=='view') {
 throw new Error('view-only member could not open the shared budget in read-only mode');
}
const viewerCannotEdit=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token,'Content-Type':'application/json'},
 body:JSON.stringify({budget:viewerBudgetDetailBody.budget})
}),env);
if(viewerCannotEdit.status!==403) throw new Error('view-only member was able to modify a budget');
const shareEditor=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/sharing',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token,'Content-Type':'application/json'},
 body:JSON.stringify({viewers:[],editors:['i:accountant1','i:accountant2']})
}),env);
if(shareEditor.status!==200) throw new Error('manager could not promote a member to budget editor');
const editorBudgetDetail=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
const editorBudgetDetailBody=await editorBudgetDetail.json();
const editorUpdatePayload={...editorBudgetDetailBody.budget,title:'ميزانية التشغيل بعد التعديل'};
const editorCannotEditApproved=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token,'Content-Type':'application/json'},
 body:JSON.stringify({budget:editorUpdatePayload,reason:'محاولة تعديل قبل إعادة المدير للميزانية'})
}),env);
if(editorCannotEditApproved.status!==403) throw new Error('employee editor modified an approved budget without manager return');
const managerReopen=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/reopen',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token,'Content-Type':'application/json'},
 body:JSON.stringify({note:'إعادة الميزانية للموظف لتحديث المخصصات بناءً على مراجعة المدير'})
}),env);
const managerReopenBody=await managerReopen.json();
if(managerReopen.status!==200||managerReopenBody.approvalStatus!=='returned') {
 throw new Error('manager could not return an approved budget to the employee: '+JSON.stringify(managerReopenBody));
}
const employeeReopenNotice=await worker.fetch(new Request('https://worker.test/api/notifications',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
const employeeReopenNoticeBody=await employeeReopenNotice.json();
if(employeeReopenNotice.status!==200||!employeeReopenNoticeBody.notifications.some(item=>
 item.title==='الميزانية أُعيدت إليك للتعديل'&&item.url.includes('budgetId='+budgetCreated.id))) {
 throw new Error('employee did not receive a notification when manager returned the budget for re-preparation');
}
const editorReturnedBudget=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
const editorReturnedBudgetBody=await editorReturnedBudget.json();
if(editorReturnedBudget.status!==200||editorReturnedBudgetBody.budget.approvalStatus!=='returned'||editorReturnedBudgetBody.budget.permission!=='edit') {
 throw new Error('explicit editor did not receive the returned budget to prepare a new version');
}
const editorReturnedPayload={...editorReturnedBudgetBody.budget,title:'ميزانية التشغيل بعد التعديل'};
const editorCanEdit=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token,'Content-Type':'application/json'},
 body:JSON.stringify({budget:editorReturnedPayload,reason:'تعديل مخصصات البند بناءً على مراجعة الإدارة المالية'})
}),env);
if(editorCanEdit.status!==200) throw new Error('employee editor could not submit a new budget revision after manager return');
const creatorAfterEdit=await worker.fetch(new Request('https://worker.test/api/budgets',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const creatorAfterEditBody=await creatorAfterEdit.json();
if(creatorAfterEdit.status!==200||creatorAfterEditBody.budgets.length!==1||
 creatorAfterEditBody.budgets[0].approvalStatus!=='pending') {
 throw new Error('explicit editor did not retain only their specifically granted pending budget access after revision');
}
const sharedMemberAfterEdit=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+secondUserChangeBody.token}
}),env);
const sharedMemberAfterEditBody=await sharedMemberAfterEdit.json();
if(sharedMemberAfterEdit.status!==200||sharedMemberAfterEditBody.budget.permission!=='edit') {
 throw new Error('explicit editor lost explicitly granted access while the revised budget awaits approval');
}
const budgetVersions=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/versions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const budgetVersionsBody=await budgetVersions.json();
if(budgetVersions.status!==200||!budgetVersionsBody.versions.some(version=>version.revision===1&&version.versionReason==='تعديل مخصصات البند بناءً على مراجعة الإدارة المالية')) {
 throw new Error('prior budget snapshot or revision reason was not retained');
}
const reapproval=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/approval',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+budgetReviewer.token,'Content-Type':'application/json'},body:'{}'
}),env);
const reapprovalSecondStage=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id+'/approval',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+backupBudgetAdmin.token,'Content-Type':'application/json'},body:'{}'
}),env);
const reapprovalSecondStageBody=await reapprovalSecondStage.json();
if(reapproval.status!==200||reapprovalSecondStage.status!==200||reapprovalSecondStageBody.approvalStatus!=='approved') {
 throw new Error('all approval stages could not approve the revised budget');
}
const employeeApprovalNotice=await worker.fetch(new Request('https://worker.test/api/notifications',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const employeeApprovalNoticeBody=await employeeApprovalNotice.json();
if(employeeApprovalNotice.status!==200||!employeeApprovalNoticeBody.notifications.some(item=>
 item.title==='تم اعتماد الميزانية نهائياً'&&item.url.includes('budgetId='+budgetCreated.id))) {
 throw new Error('the employee did not receive the final budget approval notification');
}

// Budget variance reports snapshot the approved allocation, require reasons, and use a separate approval path.
const varianceBaseUrl='https://worker.test/api/budgets/'+budgetCreated.id+'/variances';
const varianceCreatorHeaders={Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token,'Content-Type':'application/json'};
const varianceReviewerHeaders={Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+budgetReviewer.token,'Content-Type':'application/json'};
const varianceCreate=await worker.fetch(new Request(varianceBaseUrl,{
 method:'POST',headers:varianceCreatorHeaders,body:'{}'
}),env);
const varianceCreateBody=await varianceCreate.json();
if(varianceCreate.status!==200||varianceCreateBody.report?.status!=='draft'||
 varianceCreateBody.report.items?.[0]?.allocationAmount!==1200) {
 throw new Error('variance report did not snapshot the approved account allocation: '+JSON.stringify(varianceCreateBody));
}
const varianceReportId=varianceCreateBody.report.id;
const varianceSaveWithoutReason=await worker.fetch(new Request(varianceBaseUrl,{
 method:'POST',headers:varianceCreatorHeaders,
 body:JSON.stringify({reportId:varianceReportId,items:[{accountKey:'إدارة الشؤون المالية::100100',actualAmount:1300,reason:''}]})
}),env);
if(varianceSaveWithoutReason.status!==200) throw new Error('employee could not save a variance draft');
const varianceSubmitWithoutReason=await worker.fetch(new Request(varianceBaseUrl+'/submit',{
 method:'POST',headers:varianceCreatorHeaders,
 body:JSON.stringify({reportId:varianceReportId,items:[{accountKey:'إدارة الشؤون المالية::100100',actualAmount:1300,reason:''}]})
}),env);
if(varianceSubmitWithoutReason.status!==400) throw new Error('variance report was submitted without a required reason');
const varianceSubmit=await worker.fetch(new Request(varianceBaseUrl+'/submit',{
 method:'POST',headers:varianceCreatorHeaders,
 body:JSON.stringify({reportId:varianceReportId,items:[{accountKey:'إدارة الشؤون المالية::100100',actualAmount:1300,reason:'زيادة تكلفة التشغيل عن التقدير بسبب ارتفاع أسعار المواد.'}]})
}),env);
const varianceSubmitBody=await varianceSubmit.json();
if(varianceSubmit.status!==200||varianceSubmitBody.report?.status!=='pending'||
 varianceSubmitBody.report.items[0].varianceAmount!==100||
 Math.abs(varianceSubmitBody.report.items[0].varianceRate-8.3333)>0.01) {
 throw new Error('variance amount, percentage, or submission status was calculated incorrectly: '+JSON.stringify(varianceSubmitBody));
}
const varianceApproverNotifications=await worker.fetch(new Request('https://worker.test/api/notifications',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+budgetReviewer.token}
}),env);
const varianceApproverNotificationsBody=await varianceApproverNotifications.json();
if(varianceApproverNotifications.status!==200||!varianceApproverNotificationsBody.notifications.some(item=>
 item.eventKey==='variance:'+budgetCreated.id+':'+varianceReportId+':submitted:'+String(varianceSubmitBody.report.revision)&&
 item.sourceLabel==='شاشة الانحرافات'&&item.url.includes('section=variance'))) {
 throw new Error('the variance submission did not notify its approval recipients with a direct link');
}
const varianceBlockedManagerEdit=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token,'Content-Type':'application/json'},
 body:JSON.stringify({budget:creatorAfterApprovalBody.budget,reason:'تعديل إداري أثناء انتظار اعتماد الانحراف'})
}),env);
if(varianceBlockedManagerEdit.status!==409) throw new Error('manager changed the budget while a variance report awaited approval');
const varianceCreatorCannotEditApproved=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 method:'PUT',headers:varianceCreatorHeaders,
 body:JSON.stringify({budget:creatorAfterApprovalBody.budget,reason:'محاولة تعديل الموظف للموازنة المعتمدة'})
}),env);
if(varianceCreatorCannotEditApproved.status!==403) throw new Error('employee modified approved budget allocations through the API');
const varianceCreatorCannotApprove=await worker.fetch(new Request(varianceBaseUrl+'/approval',{
 method:'POST',headers:varianceCreatorHeaders,
 body:JSON.stringify({reportId:varianceReportId,decision:'approve'})
}),env);
const varianceUnassignedAdminCannotApprove=await worker.fetch(new Request(varianceBaseUrl+'/approval',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+managerPasswordChangeBody.token,'Content-Type':'application/json'},
 body:JSON.stringify({reportId:varianceReportId,decision:'approve'})
}),env);
if(varianceCreatorCannotApprove.status!==403||varianceUnassignedAdminCannotApprove.status!==403) {
 throw new Error('variance approval was not restricted to the designated approver');
}
const varianceReturn=await worker.fetch(new Request(varianceBaseUrl+'/approval',{
 method:'POST',headers:varianceReviewerHeaders,
 body:JSON.stringify({reportId:varianceReportId,decision:'return',note:'يرجى توضيح سبب الزيادة وإرفاق ما يدعم المصروف.'})
}),env);
const varianceReturnBody=await varianceReturn.json();
if(varianceReturn.status!==200||varianceReturnBody.report?.status!=='returned'||
 !varianceReturnBody.report.returnNote) {
 throw new Error('designated approver could not return a variance report with a review note');
}
const employeeVarianceReturnNotice=await worker.fetch(new Request('https://worker.test/api/notifications',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const employeeVarianceReturnNoticeBody=await employeeVarianceReturnNotice.json();
if(employeeVarianceReturnNotice.status!==200||!employeeVarianceReturnNoticeBody.notifications.some(item=>
 item.title==='أُعيد تقرير الانحرافات للتعديل'&&item.sourceLabel==='شاشة الانحرافات')) {
 throw new Error('employee did not receive a variance revision notification');
}
const varianceResubmit=await worker.fetch(new Request(varianceBaseUrl+'/submit',{
 method:'POST',headers:varianceCreatorHeaders,
 body:JSON.stringify({reportId:varianceReportId,items:[{accountKey:'إدارة الشؤون المالية::100100',actualAmount:1100,reason:'تم تخفيض المصروف بعد إعادة التفاوض مع المورد.'}]})
}),env);
if(varianceResubmit.status!==200||(await varianceResubmit.json()).report?.status!=='pending') {
 throw new Error('employee could not correct and resubmit a returned variance report');
}
const varianceApprove=await worker.fetch(new Request(varianceBaseUrl+'/approval',{
 method:'POST',headers:varianceReviewerHeaders,
 body:JSON.stringify({reportId:varianceReportId,decision:'approve',note:'تمت مراجعة التوضيح.'})
}),env);
const varianceApproveBody=await varianceApprove.json();
if(varianceApprove.status!==200||varianceApproveBody.report?.status!=='approved'||
 varianceApproveBody.report.approvedBy?.displayName!=='مسؤول اعتماد الميزانيات') {
 throw new Error('designated approver could not approve and identify the variance report');
}
const nextVarianceDraft=await worker.fetch(new Request(varianceBaseUrl,{
 method:'POST',headers:varianceCreatorHeaders,body:'{}'
}),env);
const nextVarianceDraftBody=await nextVarianceDraft.json();
if(nextVarianceDraft.status!==200||nextVarianceDraftBody.report?.status!=='draft') {
 throw new Error('a new variance report could not be created after the previous one was approved');
}
const editableBudgetResponse=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const editableBudgetBody=await editableBudgetResponse.json();
const updateAfterVarianceDraft=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token,'Content-Type':'application/json'},
 body:JSON.stringify({budget:{...editableBudgetBody.budget,title:'ميزانية معدلة بعد المسودة'},reason:'تعديل عنوان وبنود الميزانية بعد مراجعة المسودة'})
}),env);
if(updateAfterVarianceDraft.status!==200) throw new Error('budget could not be revised when only a draft variance existed');
const invalidatedVarianceRead=await worker.fetch(new Request(varianceBaseUrl,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const invalidatedVarianceBody=await invalidatedVarianceRead.json();
if(invalidatedVarianceRead.status!==200||!invalidatedVarianceBody.reports.some(report=>report.id===nextVarianceDraftBody.report.id&&report.status==='cancelled')) {
 throw new Error('draft variance report was not preserved as cancelled after its base budget changed');
}
const unchangedBudgetAfterVariance=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const unchangedBudgetBody=await unchangedBudgetAfterVariance.json();
if(unchangedBudgetAfterVariance.status!==200||unchangedBudgetBody.budget.accounts[0].totalAmount!==1200||
 unchangedBudgetBody.budget.accounts[0].periodAmounts.reduce((sum,value)=>sum+value,0)!==1200) {
 throw new Error('variance report modified the original approved budget allocations');
}
const varianceRead=await worker.fetch(new Request(varianceBaseUrl,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
const varianceReadBody=await varianceRead.json();
if(varianceRead.status!==200||varianceReadBody.reports?.[0]?.status!=='approved') {
 throw new Error('approved variance report was not retained in the report history');
}

const adminCannotDelete=await worker.fetch(new Request('https://worker.test/api/budgets/'+budgetCreated.id,{
 method:'DELETE',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+backupBudgetAdmin.token}
}),env);
if(adminCannotDelete.status!==403) throw new Error('unassigned administrator was able to delete a budget');
// Verified Firebase members can create a budget, but it remains pending until the designated internal administrator approves it.
const firebaseMemberToken=await makeFirebaseTokenFor('member@example.com','member-uid',true);
const firebaseMemberTrack=await worker.fetch(new Request('https://worker.test/api/member/track',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+firebaseMemberToken,'Content-Type':'application/json'},
 body:'{}'
}),env);
if(firebaseMemberTrack.status!==200) throw new Error('verified Firebase member could not be recorded in the member directory');
const firebaseBudgetToolGrant=await worker.fetch(new Request('https://worker.test/api/admin/permissions',{
 method:'PUT',headers:ownerHeaders,body:JSON.stringify({
  defaults:{ai_assistant:false,ai_writer:false,ai_translate:false,ai_summarize:false,ai_self:false,ai_ideas:false,ai_proofread:false,ai_report:false,pdf:true,ocr:true,rec:true,budget:false},
  users:{'member@example.com':{budget:true},'viewer@example.com':{budget:true}},
  userNames:{}
 })
}),env);
if(firebaseBudgetToolGrant.status!==200) throw new Error('owner could not explicitly grant the budget tool to Firebase members');
const firebaseBudgetAccess=await worker.fetch(new Request('https://worker.test/api/budgets/access',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+firebaseMemberToken}
}),env);
const firebaseBudgetAccessBody=await firebaseBudgetAccess.json();
if(firebaseBudgetAccess.status!==200||firebaseBudgetAccessBody.canUse!==true||
 firebaseBudgetAccessBody.canApprove!==false||firebaseBudgetAccessBody.canDelete!==false) {
 throw new Error('verified Firebase member received incorrect budget capabilities');
}
const firebaseBudgetCreate=await worker.fetch(new Request('https://worker.test/api/budgets',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+firebaseMemberToken,'Content-Type':'application/json'},
 body:JSON.stringify({budget:{...budgetPayload,title:'ميزانية عضو Firebase'}})
}),env);
const firebaseBudgetCreated=await firebaseBudgetCreate.json();
if(firebaseBudgetCreate.status!==201||!firebaseBudgetCreated.id||firebaseBudgetCreated.pendingApproval!==true) {
 throw new Error('Firebase member could not create a private pending budget: '+JSON.stringify(firebaseBudgetCreated));
}
const firebaseCreatorList=await worker.fetch(new Request('https://worker.test/api/budgets',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+firebaseMemberToken}
}),env);
const firebaseCreatorListBody=await firebaseCreatorList.json();
if(firebaseCreatorList.status!==200||firebaseCreatorListBody.budgets.length!==0) {
 throw new Error('Firebase creator received implicit visibility into a private budget');
}
const firebaseCreatorDetail=await worker.fetch(new Request('https://worker.test/api/budgets/'+firebaseBudgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+firebaseMemberToken}
}),env);
if(firebaseCreatorDetail.status!==403) throw new Error('Firebase creator opened a private budget without explicit access');
const firebaseCreatorCannotApprove=await worker.fetch(new Request('https://worker.test/api/budgets/'+firebaseBudgetCreated.id+'/approval',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+firebaseMemberToken,'Content-Type':'application/json'},body:'{}'
}),env);
if(firebaseCreatorCannotApprove.status!==403) throw new Error('Firebase ordinary member could approve their own budget');
const firebaseViewerToken=await makeFirebaseTokenFor('viewer@example.com','viewer-uid',true);
const firebaseViewerTrack=await worker.fetch(new Request('https://worker.test/api/member/track',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+firebaseViewerToken,'Content-Type':'application/json'},
 body:'{}'
}),env);
if(firebaseViewerTrack.status!==200) throw new Error('second Firebase member could not be recorded in the member directory');
const firebaseShareUsers=await worker.fetch(new Request('https://worker.test/api/budgets/users',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token}
}),env);
const firebaseShareUsersBody=await firebaseShareUsers.json();
if(firebaseShareUsers.status!==200||!firebaseShareUsersBody.users.some(user=>user.key==='f:viewer-uid')) {
 throw new Error('owner could not find verified Firebase members in the budget sharing selector: '+JSON.stringify(firebaseShareUsersBody));
}
const firebaseBudgetShare=await worker.fetch(new Request('https://worker.test/api/budgets/'+firebaseBudgetCreated.id+'/sharing',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token,'Content-Type':'application/json'},
 body:JSON.stringify({viewers:['f:viewer-uid'],editors:[]})
}),env);
const firebaseBudgetShareBody=await firebaseBudgetShare.json();
if(firebaseBudgetShare.status!==200||!firebaseBudgetShareBody.viewers.includes('f:viewer-uid')) {
 throw new Error('owner could not configure Firebase sharing while the budget awaits approval');
}
const firebaseViewerBeforeApproval=await worker.fetch(new Request('https://worker.test/api/budgets/'+firebaseBudgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+firebaseViewerToken}
}),env);
if(firebaseViewerBeforeApproval.status!==403) throw new Error('Firebase viewer could see the unapproved budget');
const firebaseBudgetApproval=await worker.fetch(new Request('https://worker.test/api/budgets/'+firebaseBudgetCreated.id+'/approval',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+budgetReviewer.token,'Content-Type':'application/json'},body:'{}'
}),env);
const firebaseBudgetApprovalBody=await firebaseBudgetApproval.json();
const firebaseBudgetSecondApproval=await worker.fetch(new Request('https://worker.test/api/budgets/'+firebaseBudgetCreated.id+'/approval',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+backupBudgetAdmin.token,'Content-Type':'application/json'},body:'{}'
}),env);
const firebaseBudgetSecondApprovalBody=await firebaseBudgetSecondApproval.json();
if(firebaseBudgetApproval.status!==200||firebaseBudgetApprovalBody.approvalStatus!=='pending'||
 firebaseBudgetSecondApproval.status!==200||firebaseBudgetSecondApprovalBody.approvalStatus!=='approved') {
 throw new Error('Firebase-created budget did not complete both approval stages');
}
const firebaseBudgetView=await worker.fetch(new Request('https://worker.test/api/budgets/'+firebaseBudgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+firebaseViewerToken}
}),env);
const firebaseBudgetViewBody=await firebaseBudgetView.json();
if(firebaseBudgetView.status!==200||firebaseBudgetViewBody.budget.permission!=='view') {
 throw new Error('Firebase member did not receive view access after the owner shared the approved budget: '+JSON.stringify(firebaseBudgetViewBody));
}
const ownerDeleteBudget=await worker.fetch(new Request('https://worker.test/api/budgets/'+firebaseBudgetCreated.id,{
 method:'DELETE',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token}
}),env);
if(ownerDeleteBudget.status!==200) throw new Error('system owner could not delete a budget');
const deletedBudgetRead=await worker.fetch(new Request('https://worker.test/api/budgets/'+firebaseBudgetCreated.id,{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+firebaseViewerToken}
}),env);
if(deletedBudgetRead.status!==404) throw new Error('owner deletion did not remove the budget from storage');
const revokeSessionsResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/status',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({username:'accountant1',action:'revoke-sessions'})
}),env);
if(revokeSessionsResponse.status!==200) throw new Error('admin could not revoke a member session');
const revokedMemberSession=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
if(revokedMemberSession.status!==401) throw new Error('a revoked internal session remained valid');

const internalResetIssueResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/reset-password',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({username:'accountant1'})
}),env);
const internalResetIssue=await internalResetIssueResponse.json();
if(internalResetIssueResponse.status!==200||!internalResetIssue.resetCode) throw new Error('admin could not issue a one-time recovery code');
const wrongOwnerReset=await worker.fetch(new Request('https://worker.test/api/auth/internal/reset',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'wronguser',resetCode:internalResetIssue.resetCode,newPassword:'ResetPrivatePassword-2026!'})
}),env);
if(wrongOwnerReset.status!==400) throw new Error('a recovery code was accepted for the wrong username');
const internalResetResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/reset',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'accountant1',resetCode:internalResetIssue.resetCode,newPassword:'ResetPrivatePassword-2026!'})
}),env);
if(internalResetResponse.status!==200) throw new Error('single-use recovery code failed for its intended account: '+internalResetResponse.status+' '+JSON.stringify(await internalResetResponse.json()));
const internalResetLoginResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'accountant1',password:'ResetPrivatePassword-2026!'})
}),env);
const internalResetLogin=await internalResetLoginResponse.json();
if(internalResetLoginResponse.status!==200||!internalResetLogin.token) throw new Error('user could not log in using the password they set during recovery');

const internalResetReplay=await worker.fetch(new Request('https://worker.test/api/auth/internal/reset',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'accountant1',resetCode:internalResetIssue.resetCode,newPassword:'ReplayPrivatePassword-2026!'})
}),env);
if(internalResetReplay.status!==400) throw new Error('one-time recovery code was reusable');
const internalDisableResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/status',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({username:'accountant1',enabled:false})
}),env);
if(internalDisableResponse.status!==200) throw new Error('admin could not disable an internal account');
const disabledInternalLogin=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'accountant1',password:'ResetPrivatePassword-2026!'})
}),env);
if(disabledInternalLogin.status!==401) throw new Error('disabled internal account could sign in');
const internalReenableResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/status',{
 method:'POST',headers:ownerHeaders,body:JSON.stringify({username:'accountant1',enabled:true})
}),env);
if(internalReenableResponse.status!==200) throw new Error('admin could not reactivate an internal account');
const reenabledLoginResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'accountant1',password:'ResetPrivatePassword-2026!'})
}),env);
const reenabledLogin=await reenabledLoginResponse.json();
if(reenabledLoginResponse.status!==200||!reenabledLogin.token) throw new Error('reactivated internal account could not sign in');

const ownerInternalPermissionsResponse=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token}
}),env);
const ownerInternalPermissions=await ownerInternalPermissionsResponse.json();
if(ownerInternalPermissionsResponse.status!==200||ownerInternalPermissions.isAdmin!==true||ownerInternalPermissions.tools.ai_assistant!==true||ownerInternalPermissions.tools.pdf!==true) throw new Error('internal owner did not receive administrator permissions');
const internalMemberAiDenied=await worker.fetch(new Request('https://worker.test/api/ai',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+reenabledLogin.token,'Content-Type':'application/json'},
 body:JSON.stringify({toolId:'ai_writer',prompt:'اختبار'})
}),env);
if(internalMemberAiDenied.status!==403) throw new Error('internal member AI permission check returned '+internalMemberAiDenied.status+': '+JSON.stringify(await internalMemberAiDenied.json()));
const internalOwnerAiAllowed=await worker.fetch(new Request('https://worker.test/api/ai',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token,'Content-Type':'application/json'},
 body:JSON.stringify({toolId:'ai_writer',prompt:'اختبار'})
}),env);
const internalOwnerAiBody=await internalOwnerAiAllowed.json();
if(internalOwnerAiAllowed.status!==200||internalOwnerAiBody.text!=='mock-ai-response') throw new Error('internal owner could not use the AI API: '+internalOwnerAiAllowed.status+' '+JSON.stringify(internalOwnerAiBody));

console.log('internalAuth=passed, ownerBootstrap=passed, passwordHashing=passed, forcedPasswordChange=passed, wrongUserResetDenied=passed, singleUseReset=passed, disableAccount=passed');




 // Security centre overview and backup exclude short-lived credentials, recovery codes and security freeze controls.
 await kv.put('internal-session:security-backup-test',JSON.stringify({username:'accountant1',expiresAt:Date.now()+60000}));
 await kv.put('internal-auth:owner-recovery-email-pending',JSON.stringify({email:'pending@example.com',codeHash:'temporary-code-hash',expiresAt:Date.now()+60000}));
 await kv.put('internal-auth:legacy-admins-disabled',JSON.stringify({disabledAt:new Date().toISOString()}));
 const securityOverviewResponse=await worker.fetch(new Request('https://worker.test/api/admin/security/overview',{headers:ownerHeaders}),env);
 const securityOverview=await securityOverviewResponse.json();
 if(securityOverviewResponse.status!==200||!Number.isInteger(securityOverview.internalActive)||!Number.isInteger(securityOverview.emailActive)||
    !Number.isInteger(securityOverview.activeSessions)||!Number.isInteger(securityOverview.backupRecordCount)||
    !securityOverview.ownerRecovery||securityOverview.ownerRecovery.ready!==false) {
  throw new Error('owner security overview did not return valid counters: '+JSON.stringify(securityOverview));
 }
 let securityBackupCursor=null,securityBackupRecords=[],securityBackupPages=0,securityBackupFormatValid=true;
 do {
  const securityBackupUrl='https://worker.test/api/admin/security/backup'+(securityBackupCursor?'?pageToken='+encodeURIComponent(securityBackupCursor):'');
  const securityBackupResponse=await worker.fetch(new Request(securityBackupUrl,{headers:ownerHeaders}),env);
  const securityBackup=await securityBackupResponse.json();
  if(securityBackupResponse.status!==200||securityBackup.format!=='tools-center-backup'||securityBackup.version!==1||
     !Array.isArray(securityBackup.records)||securityBackup.records.some(record=>record.key.startsWith('internal-session:')||record.key.startsWith('internal-owner-password-reset:')||
     record.key==='internal-auth:owner-recovery-email-pending'||record.key==='internal-auth:legacy-admins-disabled')) {
   securityBackupFormatValid=false;
   throw new Error('security backup format failed or included a session/reset credential');
  }
  securityBackupRecords=securityBackupRecords.concat(securityBackup.records);
  securityBackupCursor=securityBackup.nextPageToken||null;
  securityBackupPages++;
  if(securityBackupPages>1000)throw new Error('security backup did not terminate while following pages');
 } while(securityBackupCursor);
 if(!securityBackupFormatValid||!securityBackupRecords.some(record=>record.key==='internal-user:siteowner')||
    !securityBackupRecords.some(record=>record.key==='access-control-v1')) {
  throw new Error('security backup omitted essential account or access-control records');
 }

 // Restore merges by default, supports explicit overwrite, and protects the live owner/bootstrap/session records.
 kvData.set('security-restore-existing-test','current-value');
 const restoreMergeResponse=await worker.fetch(new Request('https://worker.test/api/admin/security/restore',{
  method:'POST',headers:ownerHeaders,
  body:JSON.stringify({records:[
   {key:'security-restore-existing-test',value:'backup-value'},
   {key:'security-restore-new-test',value:'new-value'},
   {key:'internal-auth:bootstrap-complete',value:'{"username":"fake"}'},
   {key:'internal-user:siteowner',value:'{"username":"tampered","role":"user"}'},
   {key:'internal-session:security-backup-test',value:'{"username":"stolen"}'}
  ],overwrite:false})
 }),env);
 const restoreMerge=await restoreMergeResponse.json();
 if(restoreMergeResponse.status!==200||restoreMerge.restored!==1||restoreMerge.skipped!==4||
    kvData.get('security-restore-existing-test')!=='current-value'||kvData.get('security-restore-new-test')!=='new-value') {
  throw new Error('default security restore did not merge without overwriting existing or protected records: '+JSON.stringify(restoreMerge));
 }
 const restoreOverwriteResponse=await worker.fetch(new Request('https://worker.test/api/admin/security/restore',{
  method:'POST',headers:ownerHeaders,
  body:JSON.stringify({records:[{key:'security-restore-existing-test',value:'overwritten-value'}],overwrite:true})
 }),env);
 const restoreOverwrite=await restoreOverwriteResponse.json();
 if(restoreOverwriteResponse.status!==200||restoreOverwrite.overwritten!==1||kvData.get('security-restore-existing-test')!=='overwritten-value') {
  throw new Error('explicit security restore overwrite failed: '+JSON.stringify(restoreOverwrite));
 }
 const ownerRecordBeforeRestore=kvData.get('internal-user:siteowner');
 if(!ownerRecordBeforeRestore||JSON.parse(ownerRecordBeforeRestore).role!=='owner') throw new Error('security restore modified the live system owner');
 kvData.delete('internal-auth:legacy-admins-disabled');
 const externalOwnerRestoreResponse=await worker.fetch(new Request('https://worker.test/api/admin/security/restore',{
  method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},
  body:JSON.stringify({records:[{key:'internal-user:siteowner',value:'{"username":"tampered","role":"user"}'}],overwrite:true})
 }),env);
 const externalOwnerRestore=await externalOwnerRestoreResponse.json();
 if(externalOwnerRestoreResponse.status!==200||externalOwnerRestore.skipped!==1||
    JSON.parse(kvData.get('internal-user:siteowner')).role!=='owner') {
  throw new Error('restore from a legacy email administrator could overwrite the current internal owner: '+JSON.stringify(externalOwnerRestore));
 }
 kvData.set('internal-auth:legacy-admins-disabled',JSON.stringify({disabledAt:new Date().toISOString()}));
 kvData.delete('security-restore-existing-test');kvData.delete('security-restore-new-test');
 kvData.delete('internal-session:security-backup-test');
 kvData.delete('internal-auth:owner-recovery-email-pending');kvData.delete('internal-auth:legacy-admins-disabled');

 // Per-user session revocation affects only the named test account and preserves the owner session.
 await kv.put('internal-user:revoke-fixture',JSON.stringify({username:'revoke-fixture',role:'user',enabled:true}));
 await kv.put('internal-session:security-revoke-employee',JSON.stringify({username:'revoke-fixture',expiresAt:Date.now()+60000}));
 await kv.put('internal-session:security-revoke-owner',JSON.stringify({username:'siteowner',expiresAt:Date.now()+60000}));
 const revokeEmployeesResponse=await worker.fetch(new Request('https://worker.test/api/admin/security/sessions/revoke',{
  method:'POST',headers:ownerHeaders,body:JSON.stringify({username:'revoke-fixture'})
 }),env);
 const revokeEmployees=await revokeEmployeesResponse.json();
 if(revokeEmployeesResponse.status!==200||!kvData.has('internal-user:revoke-fixture')||
    kvData.has('internal-session:security-revoke-employee')||!kvData.has('internal-session:security-revoke-owner')) {
  throw new Error('single-account session revocation failed or removed the owner session: '+JSON.stringify(revokeEmployees));
 }
 kvData.delete('internal-session:security-revoke-owner');kvData.delete('internal-user:revoke-fixture');

 // Internal ordinary-user deletion is protected, confirmed, revokes sessions and removes user grants.
 const originalInternalAccess=kvData.get('internal-tool-access-v1');
 const internalAccessFixture=originalInternalAccess?JSON.parse(originalInternalAccess):{schemaVersion:1,users:{}};
 internalAccessFixture.users=internalAccessFixture.users||{};
 internalAccessFixture.users.deletefixture={pdf:true};
 await kv.put('internal-tool-access-v1',JSON.stringify(internalAccessFixture));
 await kv.put('internal-user:deletefixture',JSON.stringify({username:'deletefixture',displayName:'حساب للاختبار',role:'user',enabled:true}));
 await kv.put('internal-session:deletefixture-1',JSON.stringify({username:'deletefixture',expiresAt:Date.now()+60000}));
 const selfDeleteResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/delete',{
  method:'POST',headers:ownerHeaders,body:JSON.stringify({username:'siteowner',confirmUsername:'siteowner'})
 }),env);
 const mismatchDeleteResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/delete',{
  method:'POST',headers:ownerHeaders,body:JSON.stringify({username:'deletefixture',confirmUsername:'wrong-name'})
 }),env);
 if(selfDeleteResponse.status!==409||mismatchDeleteResponse.status!==400) throw new Error('internal user deletion did not protect owner or enforce exact confirmation');
 const deleteInternalResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/delete',{
  method:'POST',headers:ownerHeaders,body:JSON.stringify({username:'deletefixture',confirmUsername:'deletefixture'})
 }),env);
 const deleteInternal=await deleteInternalResponse.json();
 const internalAccessAfterDelete=JSON.parse(kvData.get('internal-tool-access-v1'));
 if(deleteInternalResponse.status!==200||kvData.has('internal-user:deletefixture')||kvData.has('internal-session:deletefixture-1')||
    internalAccessAfterDelete.users.deletefixture||deleteInternal.deleted!==true) {
  throw new Error('ordinary internal account deletion failed to remove its account, sessions and grants: '+JSON.stringify(deleteInternal));
 }
 if(originalInternalAccess===undefined)kvData.delete('internal-tool-access-v1');else kvData.set('internal-tool-access-v1',originalInternalAccess);

 // Only the system owner can delete internal employees, assistant admins, and department managers.
 const assistantAccessOriginal=kvData.get('internal-tool-access-v1');
 const assistantAccess=assistantAccessOriginal?JSON.parse(assistantAccessOriginal):{schemaVersion:1,users:{}};
 assistantAccess.users=assistantAccess.users||{};
 assistantAccess.users.deleteassistant={pdf:true,budget:true};
 assistantAccess.users.deletemanager={budget:true};
 await kv.put('internal-tool-access-v1',JSON.stringify(assistantAccess));
 await kv.put('internal-user:deleteassistant',JSON.stringify({
  username:'deleteassistant',displayName:'مساعد للاختبار',role:'assistant',enabled:true,
  assistantScopes:['manage_tool_permissions','manage_academy_managers']
 }));
 await kv.put('internal-session:deleteassistant-1',JSON.stringify({username:'deleteassistant',expiresAt:Date.now()+60000}));
 await kv.put('internal-user:deletemanager',JSON.stringify({
  username:'deletemanager',displayName:'مدير الإدارة للاختبار',jobTitle:'مدير الإدارة',role:'admin',enabled:true
 }));
 await kv.put('internal-session:deletemanager-1',JSON.stringify({username:'deletemanager',expiresAt:Date.now()+60000}));
 const originalChatManagers=kvData.get('chat-group-managers-v1');
 const chatManagersFixture=originalChatManagers?JSON.parse(originalChatManagers):{usernames:[]};
 chatManagersFixture.usernames=Array.isArray(chatManagersFixture.usernames)?chatManagersFixture.usernames:[];
 for(const name of ['deleteassistant','deletemanager']) {
  if(!chatManagersFixture.usernames.includes(name))chatManagersFixture.usernames.push(name);
 }
 await kv.put('chat-group-managers-v1',JSON.stringify(chatManagersFixture));
 const originalAcademyManagers=kvData.get('academy-managers-v1');
 const academyManagersFixture=originalAcademyManagers?JSON.parse(originalAcademyManagers):{managers:[]};
 academyManagersFixture.managers=Array.isArray(academyManagersFixture.managers)?academyManagersFixture.managers:[];
 academyManagersFixture.managers.push({subject:'internal:deleteassistant',displayName:'مساعد للاختبار',departments:['الحسابات'],active:true});
 academyManagersFixture.managers.push({subject:'internal:deletemanager',displayName:'مدير الإدارة للاختبار',departments:['الشؤون المالية'],active:true});
 await kv.put('academy-managers-v1',JSON.stringify(academyManagersFixture));
 const assistantCannotDeleteAssistant=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/delete',{
  method:'POST',headers:managerHeaders,body:JSON.stringify({username:'deleteassistant',confirmUsername:'deleteassistant'})
 }),env);
 const assistantCannotDeleteManager=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/delete',{
  method:'POST',headers:managerHeaders,body:JSON.stringify({username:'deletemanager',confirmUsername:'deletemanager'})
 }),env);
 if(assistantCannotDeleteAssistant.status!==403||assistantCannotDeleteManager.status!==403) {
  throw new Error('an assistant manager was allowed to delete another privileged account');
 }
 const deleteAssistantResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/delete',{
  method:'POST',headers:ownerHeaders,body:JSON.stringify({username:'deleteassistant',confirmUsername:'deleteassistant'})
 }),env);
 const deleteAssistant=await deleteAssistantResponse.json();
 const assistantAccessAfterDelete=JSON.parse(kvData.get('internal-tool-access-v1'));
 const chatManagersAfterAssistantDelete=JSON.parse(kvData.get('chat-group-managers-v1'));
 const academyManagersAfterAssistantDelete=JSON.parse(kvData.get('academy-managers-v1'));
 if(deleteAssistantResponse.status!==200||deleteAssistant.role!=='assistant'||
    kvData.has('internal-user:deleteassistant')||kvData.has('internal-session:deleteassistant-1')||
    assistantAccessAfterDelete.users.deleteassistant||
    chatManagersAfterAssistantDelete.usernames.includes('deleteassistant')||
    academyManagersAfterAssistantDelete.managers.some(item=>item.subject==='internal:deleteassistant')) {
  throw new Error('owner assistant deletion did not revoke sessions and delegated manager grants: '+JSON.stringify(deleteAssistant));
 }
 const deleteManagerResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/delete',{
  method:'POST',headers:ownerHeaders,body:JSON.stringify({username:'deletemanager',confirmUsername:'deletemanager'})
 }),env);
 const deleteManager=await deleteManagerResponse.json();
 const managerAccessAfterDelete=JSON.parse(kvData.get('internal-tool-access-v1'));
 const chatManagersAfterManagerDelete=JSON.parse(kvData.get('chat-group-managers-v1'));
 const academyManagersAfterManagerDelete=JSON.parse(kvData.get('academy-managers-v1'));
 if(deleteManagerResponse.status!==200||deleteManager.role!=='admin'||
    kvData.has('internal-user:deletemanager')||kvData.has('internal-session:deletemanager-1')||
    managerAccessAfterDelete.users.deletemanager||
    chatManagersAfterManagerDelete.usernames.includes('deletemanager')||
    academyManagersAfterManagerDelete.managers.some(item=>item.subject==='internal:deletemanager')) {
  throw new Error('owner department-manager deletion did not revoke sessions and delegated manager grants: '+JSON.stringify(deleteManager));
 }
 if(assistantAccessOriginal===undefined)kvData.delete('internal-tool-access-v1');else kvData.set('internal-tool-access-v1',assistantAccessOriginal);
 if(originalChatManagers===undefined)kvData.delete('chat-group-managers-v1');else kvData.set('chat-group-managers-v1',originalChatManagers);
 if(originalAcademyManagers===undefined)kvData.delete('academy-managers-v1');else kvData.set('academy-managers-v1',originalAcademyManagers);

 // Email membership deletion tombstones the account even if an old Firebase ID token is presented.
 const originalEmailAccess=kvData.get('access-control-v1');
 const emailAccessFixture=originalEmailAccess?JSON.parse(originalEmailAccess):{schemaVersion:2,defaults:{},users:{},userNames:{}};
 emailAccessFixture.users=emailAccessFixture.users||{};emailAccessFixture.userNames=emailAccessFixture.userNames||{};
 emailAccessFixture.users['deletefixture@example.com']={pdf:true};
 emailAccessFixture.userNames['deletefixture@example.com']='عضو للحذف';
 await kv.put('access-control-v1',JSON.stringify(emailAccessFixture));
 await kv.put('member-directory:deletefixture-uid',JSON.stringify({
  uid:'deletefixture-uid',email:'deletefixture@example.com',displayName:'عضو للحذف',
  emailVerified:true,approvalStatus:'approved',accountStatus:'active',createdAt:now
 }));
 await kv.put('member-request:deletefixture-uid',JSON.stringify({uid:'deletefixture-uid',email:'deletefixture@example.com',status:'approved'}));
 const realFetch=globalThis.fetch;
 let firebaseDeleteCalled=false;
 globalThis.fetch=async function(resource,options){
  const target=String(resource);
  if(target.includes('oauth2.googleapis.com/token')) {
   return new Response(JSON.stringify({access_token:'test-firebase-admin-token'}),{status:200,headers:{'Content-Type':'application/json'}});
  }
  if(target.includes('identitytoolkit.googleapis.com/v1/projects/')&&target.endsWith('/accounts:delete')) {
   const requestBody=JSON.parse(options&&options.body||'{}');
   if(requestBody.localId!=='deletefixture-uid')throw new Error('Firebase Auth delete used an unexpected UID');
   firebaseDeleteCalled=true;
   return new Response('{}',{status:200,headers:{'Content-Type':'application/json'}});
  }
  return realFetch(resource,options);
 };
 let deleteEmailResponse,deleteEmail;
 try{
  deleteEmailResponse=await worker.fetch(new Request('https://worker.test/api/admin/users/delete',{
   method:'POST',headers:ownerHeaders,
   body:JSON.stringify({uid:'deletefixture-uid',confirmEmail:'deletefixture@example.com'})
  }),env);
  deleteEmail=await deleteEmailResponse.json();
 }finally{globalThis.fetch=realFetch}
 const emailTombstone=JSON.parse(kvData.get('member-directory:deletefixture-uid'));
 const emailAccessAfterDelete=JSON.parse(kvData.get('access-control-v1'));
 const deletedEmailToken=await makeFirebaseTokenFor('deletefixture@example.com','deletefixture-uid',true);
 const deletedEmailAccess=await worker.fetch(new Request('https://worker.test/api/permissions',{
  headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+deletedEmailToken}
 }),env);
 const deletedEmailDirectory=await worker.fetch(new Request('https://worker.test/api/admin/users',{headers:ownerHeaders}),env);
 const deletedEmailDirectoryBody=await deletedEmailDirectory.json();
 if(deleteEmailResponse.status!==200||!deleteEmail.deleted||!deleteEmail.firebaseIdentityDeleted||!firebaseDeleteCalled||
    emailTombstone.accountStatus!=='deleted'||emailTombstone.approvalStatus!=='deleted'||
    kvData.has('member-request:deletefixture-uid')||emailAccessAfterDelete.users['deletefixture@example.com']||
    emailAccessAfterDelete.userNames['deletefixture@example.com']||deletedEmailAccess.status!==401||
    deletedEmailDirectoryBody.users.some(user=>user.uid==='deletefixture-uid')) {
  throw new Error('email member deletion failed, or an old token retained access: '+JSON.stringify({deleteEmail,status:deleteEmailResponse.status,blocked:deletedEmailAccess.status}));
 }
 if(originalEmailAccess===undefined)kvData.delete('access-control-v1');else kvData.set('access-control-v1',originalEmailAccess);
 console.log('securityOverview=passed, encryptedBackupSource=passed, backupRestoreMergeAndOverwrite=passed, ownerSessionProtected=passed, internalUserDeletion=passed, emailMemberDeletion=passed, deletedEmailTokenBlocked=passed');

// Deactivate the temporary approver/admin accounts created by the budget tests so the legacy-owner recovery test can model a sole administrator.
for (const username of ['budgetreviewer','backupadmin','opsmanager']) {
 const disabled=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/status',{
  method:'POST',headers:ownerHeaders,body:JSON.stringify({username,enabled:false})
 }),env);
 if(disabled.status!==200) throw new Error('could not deactivate temporary budget test administrator '+username);
}
// Simulate an older installation where the sole internal administrator was stored as role=admin.
kvData.delete('internal-auth:bootstrap-complete');
const oldOwnerStored=JSON.parse(kvData.get('internal-user:siteowner'));
oldOwnerStored.role='admin';
kvData.set('internal-user:siteowner',JSON.stringify(oldOwnerStored));
const legacyInternalLoginResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({username:'siteowner',password:'OwnerPrivatePassword-2026!'})
}),env);
const legacyInternalLogin=await legacyInternalLoginResponse.json();
if(legacyInternalLoginResponse.status!==200||legacyInternalLogin.user.role!=='admin') throw new Error('legacy internal admin login failed');
const legacyInternalHeaders={Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+legacyInternalLogin.token,'Content-Type':'application/json'};
const legacyInternalDirectoryResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{headers:legacyInternalHeaders}),env);
const legacyInternalDirectory=await legacyInternalDirectoryResponse.json();
if(legacyInternalDirectoryResponse.status!==200||legacyInternalDirectory.canReplaceOwner!==true||
 legacyInternalDirectory.replaceablePreviousUsername!=='siteowner') {
 throw new Error('sole legacy internal admin was not offered the safe self-recovery path: '+JSON.stringify(legacyInternalDirectory));
}
const replaceOwnerResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/replace-owner',{
 method:'POST',headers:legacyInternalHeaders,
 body:JSON.stringify({username:'مدير_النظام',displayName:'مدير النظام',previousUsername:'siteowner'})
}),env);
const replaceOwnerBody=await replaceOwnerResponse.json();
if(replaceOwnerResponse.status!==200||!replaceOwnerBody.temporaryPassword||replaceOwnerBody.mustChangePassword!==true) throw new Error('owner account replacement did not return a temporary first-login password');
if(replaceOwnerBody.previousAccountRemoved!==true) throw new Error('previous owner account was not deleted after replacement');
if(kvData.has('internal-user:siteowner')) throw new Error('previous owner account record still exists after replacement');
const replacementOwner=JSON.parse(kvData.get('internal-user:مدير_النظام'));
if(!replacementOwner||replacementOwner.role!=='owner'||replacementOwner.enabled!==true||replacementOwner.mustChangePassword!==true) throw new Error('replacement owner account was not stored with a forced password change');
const replacementBootstrap=JSON.parse(kvData.get('internal-auth:bootstrap-complete'));
if(replacementBootstrap.username!=='مدير_النظام') throw new Error('bootstrap owner marker was not moved to the replacement account');
const replacementOwnerLoginResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'203.0.113.45'},
 body:JSON.stringify({username:'مدير_النظام',password:replaceOwnerBody.temporaryPassword})
}),env);
const replacementOwnerLogin=await replacementOwnerLoginResponse.json();
if(replacementOwnerLoginResponse.status!==200||replacementOwnerLogin.user.role!=='owner'||replacementOwnerLogin.user.mustChangePassword!==true) throw new Error('replacement owner could not log in using the one-time temporary password: '+replacementOwnerLoginResponse.status+' '+JSON.stringify(replacementOwnerLogin));
const oldOwnerSessionResponse=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+ownerChange.token}
}),env);
if(oldOwnerSessionResponse.status!==401) throw new Error('the previous owner session remained active after replacement');
const replacementOwnerChangeResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/change-password',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+replacementOwnerLogin.token,'Content-Type':'application/json'},
 body:JSON.stringify({newPassword:'MyNewOwnerPrivatePassword-2026!'})
}),env);
const replacementOwnerChange=await replacementOwnerChangeResponse.json();
if(replacementOwnerChangeResponse.status!==200||!replacementOwnerChange.token) throw new Error('replacement owner could not set a private password on first login');
const replacementOwnerPermissionsResponse=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+replacementOwnerChange.token}
}),env);
const replacementOwnerPermissions=await replacementOwnerPermissionsResponse.json();
if(replacementOwnerPermissionsResponse.status!==200||replacementOwnerPermissions.isAdmin!==true) throw new Error('replacement owner did not retain administrator privileges after changing password');

// Recovery fallback: a verified Firebase administrator can provision an owner even when
// no internal owner/admin record exists; the previous Firebase admin identity is revoked.
env.ADMIN_EMAILS = String(env.ADMIN_EMAILS || 'admin@example.com') + ',recoveryadmin@example.com';
const recoveryAdminToken = await makeFirebaseTokenFor('recoveryadmin@example.com','recovery-admin-uid',true);
kvData.delete('internal-auth:bootstrap-complete');
for (const [key,value] of [...kvData.entries()]) {
 if (key.startsWith('internal-user:')) {
  const account=JSON.parse(value);
  account.role='user';
  kvData.set(key,JSON.stringify(account));
 }
}
const noPriorInternalOwnerResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users/replace-owner',{
 method:'POST',
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+recoveryAdminToken,'Content-Type':'application/json'},
 body:JSON.stringify({username:'مدير_النظام_الجديد',displayName:'مدير النظام'})
}),env);
const noPriorInternalOwner=await noPriorInternalOwnerResponse.json();
if(noPriorInternalOwnerResponse.status!==200||!noPriorInternalOwner.temporaryPassword||
 noPriorInternalOwner.legacyAdminRevoked!==true) {
 throw new Error('legacy admin recovery without an internal owner record failed: '+JSON.stringify(noPriorInternalOwner));
}
const revokedLegacyAdminResponse=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+recoveryAdminToken}
}),env);
if(revokedLegacyAdminResponse.status!==401) throw new Error('the replaced legacy Firebase admin identity was not revoked');
const fallbackOwnerRecord=JSON.parse(kvData.get('internal-user:مدير_النظام_الجديد'));
if(!fallbackOwnerRecord||fallbackOwnerRecord.role!=='owner'||fallbackOwnerRecord.mustChangePassword!==true) {
 throw new Error('fallback recovery did not create the new internal owner correctly');
}

const recoveryTestCode='OR-ttttttttttttttttttttttttttttttttttttttttttt';
env.INTERNAL_OWNER_RECOVERY_HASH=Buffer.from(await crypto.subtle.digest('SHA-256',te.encode('OR-ttttttttttttttttttttttttttttttttttttttttttt'))).toString('hex');
env.INTERNAL_OWNER_RECOVERY_EXPIRES_AT=Date.now()+60000;
const ownerRecoveryResponse=await worker.fetch(new Request('https://worker.test/api/auth/internal/recover-owner',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.44'},
 body:JSON.stringify({recoveryCode:recoveryTestCode})
}),env);
const ownerRecoveryBody=await ownerRecoveryResponse.json();
if(ownerRecoveryResponse.status!==200||ownerRecoveryBody.username!=='مدير_النظام'||
 !ownerRecoveryBody.temporaryPassword||ownerRecoveryBody.legacyAdminsDisabled!==true) {
 throw new Error('public owner recovery route failed: '+JSON.stringify(ownerRecoveryBody));
}
const recoveredOwner=JSON.parse(kvData.get('internal-user:مدير_النظام'));
if(!recoveredOwner||recoveredOwner.role!=='owner'||recoveredOwner.mustChangePassword!==true) {
 throw new Error('public recovery did not persist the new primary owner account');
}
if(recoveredOwner.password.iterations!==100000) throw new Error('recovered owner did not use the supported PBKDF2 iteration count');
const recoveredOwnerLogin=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.45'},
 body:JSON.stringify({username:'مدير_النظام',password:ownerRecoveryBody.temporaryPassword})
}),env);
const recoveredOwnerLoginBody=await recoveredOwnerLogin.json();
if(recoveredOwnerLogin.status!==200||!recoveredOwnerLoginBody.token||recoveredOwnerLoginBody.user.mustChangePassword!==true) throw new Error('fresh owner recovery credentials could not log in successfully: '+JSON.stringify(recoveredOwnerLoginBody));
const reusedOwnerRecovery=await worker.fetch(new Request('https://worker.test/api/auth/internal/recover-owner',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.44'},
 body:JSON.stringify({recoveryCode:recoveryTestCode})
}),env);
if(reusedOwnerRecovery.status!==409) throw new Error('public owner recovery code was not single-use');

// Owner-only Gmail recovery: verify a mailbox, send a time-limited single-use link,
// revoke active sessions, and confirm that the raw token is never stored.
const nonOwnerRecoverySettings=await worker.fetch(new Request('https://worker.test/api/auth/internal/owner-recovery/settings',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+internalUserChange.token}
}),env);
if(nonOwnerRecoverySettings.status!==403) throw new Error('a non-owner account could read owner recovery settings');
env.GMAIL_RELAY_URL='https://script.google.com/macros/s/test-relay/exec';
env.GMAIL_RELAY_SECRET='test-gmail-relay-secret-0123456789-abcdef';
const recoveredOwnerFirstChange=await worker.fetch(new Request('https://worker.test/api/auth/internal/change-password',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+recoveredOwnerLoginBody.token,'Content-Type':'application/json'},
 body:JSON.stringify({newPassword:'RecoveredOwnerSecurePass-2026!'})
}),env);
const recoveredOwnerSecureSession=await recoveredOwnerFirstChange.json();
if(recoveredOwnerFirstChange.status!==200||!recoveredOwnerSecureSession.token) throw new Error('recovered owner could not set a permanent password');
const ownerRecoveryHeaders={Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+recoveredOwnerSecureSession.token,'Content-Type':'application/json'};
const ownerEmailStart=await worker.fetch(new Request('https://worker.test/api/auth/internal/owner-recovery/email/start',{
 method:'POST',headers:{...ownerRecoveryHeaders,'CF-Connecting-IP':'198.51.100.51'},
 body:JSON.stringify({email:'owner.recovery@example.com',currentPassword:'RecoveredOwnerSecurePass-2026!'})
}),env);
const ownerEmailStartBody=await ownerEmailStart.json();
if(ownerEmailStart.status!==200||!ownerEmailStartBody.ok||relayMessages.length!==1) throw new Error('owner verification email was not sent');
if(relayResultFetches!==1) throw new Error('Apps Script ContentService redirect result was not fetched separately with GET');
const ownerVerificationCode=(relayMessages[0].textBody.match(/\b\d{6}\b/)||[])[0];
if(!ownerVerificationCode) throw new Error('owner verification email did not contain its six-digit code');
const ownerEmailConfirm=await worker.fetch(new Request('https://worker.test/api/auth/internal/owner-recovery/email/confirm',{
 method:'POST',headers:{...ownerRecoveryHeaders,'CF-Connecting-IP':'198.51.100.52'},
 body:JSON.stringify({code:ownerVerificationCode})
}),env);
if(ownerEmailConfirm.status!==200) throw new Error('owner recovery mailbox verification failed: '+await ownerEmailConfirm.text());
const ownerRecoverySecurityOverview=await worker.fetch(new Request('https://worker.test/api/admin/security/overview',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+recoveredOwnerSecureSession.token}
}),env);
const ownerRecoverySecurityOverviewBody=await ownerRecoverySecurityOverview.json();
if(ownerRecoverySecurityOverview.status!==200||ownerRecoverySecurityOverviewBody.ownerRecovery.ready!==true||
 !ownerRecoverySecurityOverviewBody.ownerRecovery.emailVerified||!ownerRecoverySecurityOverviewBody.ownerRecovery.mailRelayConfigured||
 ownerRecoverySecurityOverviewBody.ownerRecovery.maskedEmail!=='ow***@example.com') {
 throw new Error('security overview did not report the verified owner recovery path accurately: '+JSON.stringify(ownerRecoverySecurityOverviewBody.ownerRecovery));
}
const ownerRecoverySettings=await worker.fetch(new Request('https://worker.test/api/auth/internal/owner-recovery/settings',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+recoveredOwnerSecureSession.token}
}),env);
const ownerRecoverySettingsBody=await ownerRecoverySettings.json();
if(ownerRecoverySettings.status!==200||ownerRecoverySettingsBody.email!=='owner.recovery@example.com'||
 !ownerRecoverySettingsBody.emailVerified||!ownerRecoverySettingsBody.mailConfigured) {
 throw new Error('verified owner recovery mailbox was not saved correctly');
}
const publicOwnerResetRequest=await worker.fetch(new Request('https://worker.test/api/auth/internal/owner-recovery/request',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.53'},
 body:JSON.stringify({email:'owner.recovery@example.com'})
}),env);
const publicOwnerResetBody=await publicOwnerResetRequest.json();
if(publicOwnerResetRequest.status!==200||!publicOwnerResetBody.ok||relayMessages.length!==2) throw new Error('public owner reset request did not send a recovery email');
const resetMail=relayMessages[1];
const resetToken=(resetMail.textBody.match(/#token=(owr_[A-Za-z0-9_-]{40,50})/)||[])[1];
if(!resetToken) throw new Error('owner password reset email did not contain a fragment-protected token');
if([...kvData.values()].some(value=>String(value).includes(resetToken))) throw new Error('raw owner reset token was persisted in KV');
const ownerPasswordReset=await worker.fetch(new Request('https://worker.test/api/auth/internal/owner-recovery/reset',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({token:resetToken,newPassword:'OwnerResetNewPassword-2026!',confirmPassword:'OwnerResetNewPassword-2026!'})
}),env);
const ownerPasswordResetBody=await ownerPasswordReset.json();
if(ownerPasswordReset.status!==200||!ownerPasswordResetBody.ok) throw new Error('owner email password reset failed: '+JSON.stringify(ownerPasswordResetBody));
const revokedOwnerSession=await worker.fetch(new Request('https://worker.test/api/permissions',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+recoveredOwnerSecureSession.token}
}),env);
if(revokedOwnerSession.status!==401) throw new Error('owner password reset did not revoke existing sessions');
const ownerResetLogin=await worker.fetch(new Request('https://worker.test/api/auth/internal/login',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.55'},
 body:JSON.stringify({username:'مدير_النظام',password:'OwnerResetNewPassword-2026!'})
}),env);
if(ownerResetLogin.status!==200) throw new Error('owner could not log in with the email-reset password');
const replayedOwnerReset=await worker.fetch(new Request('https://worker.test/api/auth/internal/owner-recovery/reset',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,'Content-Type':'application/json'},
 body:JSON.stringify({token:resetToken,newPassword:'AnotherNewPassword-2026!',confirmPassword:'AnotherNewPassword-2026!'})
}),env);
if(replayedOwnerReset.status!==400) throw new Error('owner email reset token was not single-use');

const blockedOldFirebaseAdmin=await worker.fetch(new Request('https://worker.test/api/admin/internal-users',{
 headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken}
}),env);
if(blockedOldFirebaseAdmin.status!==401) throw new Error('legacy Firebase admin was not blocked after primary owner recovery');


// Internal communications integration: shared direct chat, protected attachment download,
// and denial of access to users who are not conversation participants.
const ownerResetLoginBody = await ownerResetLogin.json();
if (!ownerResetLoginBody.token) throw new Error("owner login did not return a session token for communications tests");
const chatOwnerHeaders = {
  Origin: env.TOOLS_ORIGIN,
  Authorization: "Bearer " + ownerResetLoginBody.token,
  "Content-Type": "application/json"
};
const chatMemberToken = await makeFirebaseTokenFor("member@example.com", "member-uid", true);
const chatMemberHeaders = {
  Origin: env.TOOLS_ORIGIN,
  Authorization: "Bearer " + chatMemberToken,
  "Content-Type": "application/json"
};
const chatDirectoryResponse = await worker.fetch(new Request("https://worker.test/api/chat/directory", {
  headers: chatOwnerHeaders
}), env);
const chatDirectory = await chatDirectoryResponse.json();
if (chatDirectoryResponse.status !== 200 ||
    !chatDirectory.users.some(user => user.key === "f:member-uid")) {
  throw new Error("communications directory did not return a verified member");
}
const chatCreateResponse = await worker.fetch(new Request("https://worker.test/api/chat/conversations", {
  method: "POST",
  headers: chatOwnerHeaders,
  body: JSON.stringify({ type: "direct", participantKeys: ["f:member-uid"] })
}), env);
const chatCreated = await chatCreateResponse.json();
if (chatCreateResponse.status !== 200 || !chatCreated.conversation || !chatCreated.conversation.id) {
  throw new Error("could not create a direct communications conversation: " + JSON.stringify(chatCreated));
}
const chatConversationId = chatCreated.conversation.id;
const chatSendResponse = await worker.fetch(new Request("https://worker.test/api/chat/messages", {
  method: "POST",
  headers: chatOwnerHeaders,
  body: JSON.stringify({
    conversationId: chatConversationId,
    text: "اختبار رسالة داخلية",
    attachment: { name: "chat-test.csv", data: "SGVsbG8sd29ybGQK", size: 12 }
  })
}), env);
const chatSent = await chatSendResponse.json();
if (chatSendResponse.status !== 201 || !chatSent.message || !chatSent.message.attachment) {
  throw new Error("could not send a chat message with a small CSV attachment: " + JSON.stringify(chatSent));
}
const chatMemberMessagesResponse = await worker.fetch(new Request(
  "https://worker.test/api/chat/conversations/" + chatConversationId + "/messages",
  { headers: chatMemberHeaders }
), env);
const chatMemberMessages = await chatMemberMessagesResponse.json();
if (chatMemberMessagesResponse.status !== 200 ||
    !chatMemberMessages.messages.some(message => message.id === chatSent.message.id)) {
  throw new Error("conversation participant could not read the shared message");
}
const chatFileResponse = await worker.fetch(new Request(
  "https://worker.test/api/chat/files/" + chatSent.message.attachment.id,
  { headers: chatMemberHeaders }
), env);
if (chatFileResponse.status !== 200 || await chatFileResponse.text() !== "Hello,world\n") {
  throw new Error("conversation participant could not download the shared attachment");
}
const chatOutsiderToken = await makeFirebaseTokenFor("outsider@example.com", "outsider-uid", true);
const chatOutsiderResponse = await worker.fetch(new Request(
  "https://worker.test/api/chat/conversations/" + chatConversationId + "/messages",
  { headers: { Origin: env.TOOLS_ORIGIN, Authorization: "Bearer " + chatOutsiderToken } }
), env);
if (chatOutsiderResponse.status !== 403) {
  throw new Error("a user outside the conversation could read private messages");
}
const chatVideoDisabledResponse = await worker.fetch(new Request("https://worker.test/api/chat/meetings/token", {
  method: "POST",
  headers: chatOwnerHeaders,
  body: JSON.stringify({ conversationId: chatConversationId, start: true })
}), env);
if (chatVideoDisabledResponse.status !== 503) {
  throw new Error("video meeting did not fail safely when LiveKit credentials were absent");
}

// Group creation is manager-only unless a manager explicitly delegates it to an active employee.
const chatEmployeeHeaders = {
  Origin: env.TOOLS_ORIGIN,
  Authorization: "Bearer " + reenabledLogin.token,
  "Content-Type": "application/json"
};
const groupPermissionsOwnerResponse = await worker.fetch(new Request("https://worker.test/api/chat/group-permissions", {
  headers: chatOwnerHeaders
}), env);
const groupPermissionsOwner = await groupPermissionsOwnerResponse.json();
if (groupPermissionsOwnerResponse.status !== 200 || groupPermissionsOwner.isManager !== true ||
    groupPermissionsOwner.canCreateGroups !== true ||
    !groupPermissionsOwner.employees.some(user => user.username === "accountant1" && user.allowed === false)) {
  throw new Error("manager could not inspect the employee group-creation permissions: " + JSON.stringify(groupPermissionsOwner));
}
const employeeGroupPermissionsBefore = await worker.fetch(new Request("https://worker.test/api/chat/group-permissions", {
  headers: chatEmployeeHeaders
}), env);
const employeeGroupPermissionsBeforeBody = await employeeGroupPermissionsBefore.json();
if (employeeGroupPermissionsBefore.status !== 200 || employeeGroupPermissionsBeforeBody.isManager !== false ||
    employeeGroupPermissionsBeforeBody.canCreateGroups !== false) {
  throw new Error("employee received group-creation privileges before delegation");
}
const employeeGroupDenied = await worker.fetch(new Request("https://worker.test/api/chat/conversations", {
  method: "POST", headers: chatEmployeeHeaders,
  body: JSON.stringify({ type: "group", title: "مجموعة غير مصرح بها", participantKeys: ["f:member-uid"] })
}), env);
if (employeeGroupDenied.status !== 403) throw new Error("employee created a group without manager approval");
const delegateGroupPermission = await worker.fetch(new Request("https://worker.test/api/chat/group-permissions", {
  method: "PUT", headers: chatOwnerHeaders,
  body: JSON.stringify({ usernames: ["accountant1"] })
}), env);
if (delegateGroupPermission.status !== 200) throw new Error("manager could not delegate group creation to a selected employee");
const employeeGroupPermissionsAfter = await worker.fetch(new Request("https://worker.test/api/chat/group-permissions", {
  headers: chatEmployeeHeaders
}), env);
const employeeGroupPermissionsAfterBody = await employeeGroupPermissionsAfter.json();
if (employeeGroupPermissionsAfter.status !== 200 || employeeGroupPermissionsAfterBody.isManager !== false ||
    employeeGroupPermissionsAfterBody.canCreateGroups !== true) {
  throw new Error("delegated employee did not receive group-creation access");
}
const delegatedGroupCreate = await worker.fetch(new Request("https://worker.test/api/chat/conversations", {
  method: "POST", headers: chatEmployeeHeaders,
  body: JSON.stringify({ type: "group", title: "مجموعة المحاسبة", participantKeys: ["f:member-uid"] })
}), env);
const delegatedGroupBody = await delegatedGroupCreate.json();
if (delegatedGroupCreate.status !== 200 || delegatedGroupBody.conversation.type !== "group") {
  throw new Error("delegated employee could not create a work group: " + JSON.stringify(delegatedGroupBody));
}
const delegatedCannotGrant = await worker.fetch(new Request("https://worker.test/api/chat/group-permissions", {
  method: "PUT", headers: chatEmployeeHeaders,
  body: JSON.stringify({ usernames: [] })
}), env);
if (delegatedCannotGrant.status !== 403) throw new Error("delegated employee was allowed to grant group permissions to others");
const revokeGroupPermission = await worker.fetch(new Request("https://worker.test/api/chat/group-permissions", {
  method: "PUT", headers: chatOwnerHeaders, body: JSON.stringify({ usernames: [] })
}), env);
if (revokeGroupPermission.status !== 200) throw new Error("manager could not revoke delegated group access");
const employeeGroupDeniedAfterRevoke = await worker.fetch(new Request("https://worker.test/api/chat/conversations", {
  method: "POST", headers: chatEmployeeHeaders,
  body: JSON.stringify({ type: "group", title: "مجموعة بعد السحب", participantKeys: ["f:member-uid"] })
}), env);
if (employeeGroupDeniedAfterRevoke.status !== 403) throw new Error("revoked employee group permission remained active");

// Unread message counters increment for other participants and reset only after reading the conversation.
const unreadSendResponse = await worker.fetch(new Request("https://worker.test/api/chat/messages", {
  method: "POST", headers: chatOwnerHeaders,
  body: JSON.stringify({ conversationId: chatConversationId, text: "رسالة جديدة لاختبار التنبيه" })
}), env);
if (unreadSendResponse.status !== 201) throw new Error("could not send a message for unread counter validation");
const memberUnreadResponse = await worker.fetch(new Request("https://worker.test/api/chat/conversations", {
  headers: chatMemberHeaders
}), env);
const memberUnread = await memberUnreadResponse.json();
const unreadConversation = (memberUnread.conversations || []).find(item => item.id === chatConversationId);
if (memberUnreadResponse.status !== 200 || memberUnread.totalUnread !== 1 ||
    !unreadConversation || unreadConversation.unreadCount !== 1 || !unreadConversation.lastMessageSenderKey) {
  throw new Error("incoming message did not increment the participant's unread message counter: " + JSON.stringify(memberUnread));
}
const readUnreadResponse = await worker.fetch(new Request(
  "https://worker.test/api/chat/conversations/" + chatConversationId + "/messages",
  { headers: chatMemberHeaders }
), env);
if (readUnreadResponse.status !== 200) throw new Error("participant could not open their unread conversation");
const unreadClearedResponse = await worker.fetch(new Request("https://worker.test/api/chat/conversations", {
  headers: chatMemberHeaders
}), env);
const unreadCleared = await unreadClearedResponse.json();
const clearedConversation = (unreadCleared.conversations || []).find(item => item.id === chatConversationId);
if (unreadClearedResponse.status !== 200 || unreadCleared.totalUnread !== 0 ||
    !clearedConversation || clearedConversation.unreadCount !== 0) {
  throw new Error("reading the conversation did not clear its unread count: " + JSON.stringify(unreadCleared));
}
console.log("communications=passed, directConversation=passed, groupManagerOnly=passed, groupPermissionDelegation=passed, groupPermissionRevocation=passed, unreadCounter=passed, unreadReadReset=passed, participantMessageRead=passed, attachmentDownload=passed, outsiderDenied=passed, videoConfigGuard=passed");

const chatPreviewOrigin = "https://8a90ae0b-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev";
const chatPreviewResponse = await worker.fetch(new Request(chatPreviewOrigin + "/api/chat/directory", {
  method: "OPTIONS",
  headers: {
    Origin: chatPreviewOrigin,
    "Access-Control-Request-Method": "GET",
    "Access-Control-Request-Headers": "Authorization"
  }
}), env);
if (chatPreviewResponse.status !== 204 ||
    chatPreviewResponse.headers.get("Access-Control-Allow-Origin") !== chatPreviewOrigin) {
  throw new Error("the unique Cloudflare communications preview origin was not accepted by CORS: " +
    chatPreviewResponse.status + " " + chatPreviewResponse.headers.get("Access-Control-Allow-Origin"));
}
console.log("communicationsPreviewOrigin=passed");
