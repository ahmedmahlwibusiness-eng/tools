import worker, { TransferTicketStore } from '../worker/index.js';
const AI_LEGACY_KEYS=['ai_assistant','ai_writer','ai_translate','ai_summarize','ai_self','ai_ideas','ai_proofread'];
import { readFile } from 'node:fs/promises';

const previewSiteConfig = await readFile(new URL('../assets/config.js', import.meta.url), 'utf8');
const previewWranglerConfig = await readFile(new URL('../worker/wrangler.toml', import.meta.url), 'utf8');
const previewWranglerBase = previewWranglerConfig.split('[previews.vars]')[0];
const previewWranglerVars = previewWranglerConfig.split('[previews.vars]')[1] || '';
const expectedPushPreview = 'https://integration-ai-permissions-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev';
if (!previewSiteConfig.includes(`const previewWorkerHost = "${new URL(expectedPushPreview).host}"`) || !previewSiteConfig.includes('location.hostname === previewWorkerHost')) throw new Error('Tools site is not configured for the dedicated VAPID Preview.');
if (!previewWranglerBase.includes('VAPID_PUBLIC_KEY = ""')) throw new Error('Production VAPID public key must remain disabled.');
if (!previewWranglerVars.includes(`TOOLS_ORIGIN = "${expectedPushPreview}"`) || !previewWranglerVars.includes(`VAPID_PUBLIC_KEY = "BDi2FLjEOa73BgpBLkWIz--jruZ_Y2EKpnZ5pPoJxDHi7BjzAX55Mbd1bM4WDA_bNT3e7xGw7AwLD1WaARSLhbk"`)) throw new Error('VAPID Preview vars are incomplete or point to a different origin.');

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
async function makeFirebaseTokenFor(email,uid,emailVerified=true){
 const h=jsonPart({alg:'RS256',typ:'JWT',kid:jwk.kid});
 const p=jsonPart({aud:'tatwir-aldhaat-cef26',iss:'https://securetoken.google.com/tatwir-aldhaat-cef26',sub:uid,email,email_verified:emailVerified,iat:now,auth_time:now,exp:now+3600});
 const unsigned=h+'.'+p;
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',firebaseKeys.privateKey,te.encode(unsigned));
 return unsigned+'.'+b64u(new Uint8Array(sig));
}
const oldFetch=globalThis.fetch;
let proxiedToolsUrl='';
let previewProxiedToolsUrl='';
let previewProxiedCssUrl='';
globalThis.fetch=async (input,init)=>{
 const u=String(input);
 if(u.includes('securetoken@system.gserviceaccount.com')) return new Response(JSON.stringify({keys:[jwk]}),{status:200,headers:{'Cache-Control':'max-age=300','Content-Type':'application/json'}});
 if(u.includes('generativelanguage.googleapis.com')) return new Response(JSON.stringify({candidates:[{content:{parts:[{text:'mock-ai-response'}]}}]}),{status:200,headers:{'Content-Type':'application/json'}});
 if(u.startsWith('https://raw.githubusercontent.com/ahmedmahlwibusiness-eng/tools/integration/ai-permissions-and-push/')){
  if(u.endsWith('/assets/tools.css')){
   previewProxiedCssUrl=u;
   return new Response('/* Preview stylesheet test */\\n:root{--preview-test:1}',{status:200,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  }
  previewProxiedToolsUrl=u;
  return new Response('<!doctype html><title>Branch Preview test</title>',{status:200,headers:{'Content-Type':'text/plain; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox",'Content-Security-Policy-Report-Only':"default-src 'none'"}});
 }
 if(u.startsWith('https://ahmedmahlwibusiness-eng.github.io/tools/')){
  proxiedToolsUrl=u;
  return new Response('<!doctype html><title>Worker proxy test</title>',{status:200,headers:{'Content-Type':'text/html; charset=utf-8'}});
 }
 return oldFetch(input,init);
};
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
 FIREBASE_SERVICE_ACCOUNT_EMAIL:'firebase-adminsdk-test@tatwir-aldhaat-cef26.iam.gserviceaccount.com',
 FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY:pem,
 AUTH_TRANSFER_TICKETS:ns
};
const token=await makeFirebaseToken(true);
const proxiedTools=await worker.fetch(new Request('https://worker.test/tools/index.html'),env);
const proxiedToolsBody=await proxiedTools.text();
if(proxiedTools.status!==200||!proxiedToolsBody.includes('Worker proxy test')) throw new Error('Worker-hosted tools page did not proxy successfully: '+proxiedTools.status);
if(proxiedToolsUrl!=='https://ahmedmahlwibusiness-eng.github.io/tools/index.html') throw new Error('Worker proxy mapped the wrong upstream URL: '+proxiedToolsUrl);
console.log('workerToolsProxyStatus='+proxiedTools.status+', upstream='+proxiedToolsUrl);
const previewEnv={
 ...env,
 TOOLS_ORIGIN:'https://preview.worker.test',
 PREVIEW_TOOLS_UPSTREAM:'https://raw.githubusercontent.com/ahmedmahlwibusiness-eng/tools/integration/ai-permissions-and-push/'
};
const previewTools=await worker.fetch(new Request('https://preview.worker.test/tools/'),previewEnv);
const previewToolsBody=await previewTools.text();
if(previewTools.status!==200||!previewToolsBody.includes('Branch Preview test')) throw new Error('Worker Preview did not proxy the branch-specific tools UI: '+previewTools.status);
if(previewProxiedToolsUrl!=='https://raw.githubusercontent.com/ahmedmahlwibusiness-eng/tools/integration/ai-permissions-and-push/index.html') throw new Error('Preview proxy mapped the wrong branch file: '+previewProxiedToolsUrl);
if(!String(previewTools.headers.get('Content-Type')||'').includes('text/html')) throw new Error('Preview proxy did not normalize the HTML MIME type.');
console.log('workerPreviewToolsProxyStatus='+previewTools.status+', upstream='+previewProxiedToolsUrl);
if(previewTools.headers.has('Content-Security-Policy')||previewTools.headers.has('Content-Security-Policy-Report-Only')) throw new Error('Raw GitHub CSP was not removed from the HTML Preview response.');
const previewCss=await worker.fetch(new Request('https://preview.worker.test/tools/assets/tools.css'),previewEnv);
const previewCssBody=await previewCss.text();
if(previewCss.status!==200||!previewCssBody.includes('Preview stylesheet test')) throw new Error('Preview stylesheet did not proxy successfully: '+previewCss.status);
if(!String(previewCss.headers.get('Content-Type')||'').includes('text/css')) throw new Error('Preview stylesheet MIME type was not normalized.');
if(previewProxiedCssUrl!=='https://raw.githubusercontent.com/ahmedmahlwibusiness-eng/tools/integration/ai-permissions-and-push/assets/tools.css') throw new Error('Preview stylesheet mapped to wrong branch path: '+previewProxiedCssUrl);
console.log('workerPreviewCssStatus='+previewCss.status+', cspRemoved=true, upstream='+previewProxiedCssUrl);

    
// The real Cloudflare branch Preview must still select branch files if Preview vars are missing.
const previewWithoutVars={...env};
delete previewWithoutVars.TOOLS_ORIGIN;
delete previewWithoutVars.PREVIEW_TOOLS_UPSTREAM;
const actualPreviewOrigin='https://integration-ai-permissions-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev';
const actualPreviewTools=await worker.fetch(new Request(actualPreviewOrigin+'/tools/'),previewWithoutVars);
const actualPreviewBody=await actualPreviewTools.text();
if(actualPreviewTools.status!==200||!actualPreviewBody.includes('Branch Preview test')) throw new Error('Actual branch Preview did not proxy without Preview vars: '+actualPreviewTools.status);
if(previewProxiedToolsUrl!=='https://raw.githubusercontent.com/ahmedmahlwibusiness-eng/tools/integration/ai-permissions-and-push/index.html') throw new Error('Actual Preview did not select its pinned branch upstream: '+previewProxiedToolsUrl);
const actualPreviewCors=await worker.fetch(new Request(actualPreviewOrigin+'/api/push/public-key',{headers:{Origin:actualPreviewOrigin}}),previewWithoutVars);
if(actualPreviewCors.status!==200||actualPreviewCors.headers.get('Access-Control-Allow-Origin')!==actualPreviewOrigin) throw new Error('Actual Preview origin was not allowed when Preview vars were missing.');
console.log('actualBranchPreviewWithoutVars='+actualPreviewTools.status+', cors='+actualPreviewCors.status);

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
 async list({prefix=''}){return {keys:[...kvData.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true}}
};
env.ACCESS_KV=kv;
env.ADMIN_EMAILS='admin@example.com';
const adminToken=await makeFirebaseTokenFor('admin@example.com','admin-uid',true);
await kv.put('member-directory:admin-uid',JSON.stringify({email:'admin@example.com',emailVerified:true,createdAt:now,lastLoginAt:now}));
await kv.put('member-directory:member-uid',JSON.stringify({email:'member@example.com',emailVerified:true,createdAt:now,lastLoginAt:now}));
const directoryResponse=await worker.fetch(new Request('https://worker.test/api/admin/users',{
 method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken}
}),env);
const directoryBody=await directoryResponse.json();
if(directoryResponse.status!==200||!directoryBody.users.some(u=>u.email==='admin@example.com'&&u.isAdmin===true)||!directoryBody.users.some(u=>u.email==='member@example.com'&&u.isAdmin===false)) throw new Error('admin status was not included in member directory');

const sameOriginPermissions=await worker.fetch(new Request('https://worker.test/api/permissions',{headers:{Authorization:'Bearer '+adminToken}}),env);
if(sameOriginPermissions.status!==200) throw new Error('same-origin GET without Origin was rejected: '+sameOriginPermissions.status);
console.log('sameOriginPermissionsWithoutOrigin='+sameOriginPermissions.status);
const putResp=await worker.fetch(new Request('https://worker.test/api/admin/permissions',{method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},body:JSON.stringify({defaults:{ai:false,pdf:false,ocr:false,rec:false},users:{'member@example.com':{pdf:false,rec:true}},userNames:{'member@example.com':'مستخدم تجريبي'},aiMode:'selected',aiUsers:[]})}),env);
const putBody=await putResp.json();
if(putResp.status!==200||!putBody.access.users['member@example.com']||putBody.access.userNames['member@example.com']!=='مستخدم تجريبي') throw new Error('admin permission save or email regex failed: '+JSON.stringify(putBody));
const permissions=await worker.fetch(new Request('https://worker.test/api/permissions',{method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken}}),env);
const permissionBody=await permissions.json();
if(permissions.status!==200||!['ai','pdf','ocr','rec'].every(k=>permissionBody.tools[k]===true)||permissionBody.isAdmin!==true||permissionBody.aiAllowed!==true) throw new Error('admin privileges incomplete: '+JSON.stringify(permissionBody));
console.log('adminPermissionsStatus='+putResp.status+', adminTools='+JSON.stringify(permissionBody.tools));
const memberToken=await makeFirebaseTokenFor('member@example.com','member-uid',true);
const memberPermissions=await worker.fetch(new Request('https://worker.test/api/permissions',{method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}}),env);
const memberBody=await memberPermissions.json();
if(memberPermissions.status!==200||memberBody.tools.ai!==false||memberBody.tools.pdf!==false||memberBody.tools.ocr!==false||memberBody.tools.rec!==true||memberBody.aiAllowed!==false) throw new Error('per-user tool permissions were not applied: '+JSON.stringify(memberBody));
console.log('memberPermissionsStatus='+memberPermissions.status+', memberTools='+JSON.stringify(memberBody.tools)+', aiAllowed='+memberBody.aiAllowed+', expiredTicketStatus='+expired.status);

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

// Schema v2: each AI mode is independent at both the permissions API and AI endpoint.
const independentPut=await worker.fetch(new Request('https://worker.test/api/admin/permissions',{
 method:'PUT',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+adminToken,'Content-Type':'application/json'},
 body:JSON.stringify({
  schemaVersion:2,
  defaults:{ai_assistant:false,ai_writer:false,ai_translate:false,ai_summarize:false,ai_self:false,ai_ideas:false,ai_proofread:false,pdf:true,ocr:true,rec:true},
  users:{'member@example.com':{ai_writer:true,pdf:false,ocr:false}},
  userNames:{'member@example.com':'مستخدم تجريبي'}
 })
}),env);
if(independentPut.status!==200) throw new Error('failed to save independent tool permissions');
const independentPermissions=await worker.fetch(new Request('https://worker.test/api/permissions',{
 method:'GET',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken}
}),env);
const independentBody=await independentPermissions.json();
if(independentPermissions.status!==200||independentBody.tools.ai_writer!==true||independentBody.tools.ai_assistant!==false||independentBody.tools.ai_translate!==false||independentBody.tools.pdf!==false||independentBody.tools.ocr!==false||independentBody.tools.rec!==true) {
 throw new Error('independent permissions were not preserved: '+JSON.stringify(independentBody.tools));
}
const deniedAssistant=await worker.fetch(new Request('https://worker.test/api/ai',{
 method:'POST',headers:{Origin:env.TOOLS_ORIGIN,Authorization:'Bearer '+memberToken,'Content-Type':'application/json'},
 body:JSON.stringify({toolId:'ai_assistant',prompt:'test'})
}),env);
if(deniedAssistant.status!==403) throw new Error('AI endpoint allowed a disabled AI mode: '+deniedAssistant.status);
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

