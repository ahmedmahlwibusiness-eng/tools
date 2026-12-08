import worker from '../worker/index.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const b64u = value => Buffer.from(value).toString('base64url');
const fromB64u = value => new Uint8Array(Buffer.from(value, 'base64url'));
const jsonPart = value => b64u(encoder.encode(JSON.stringify(value)));
const concat = (...arrays) => {
  const size = arrays.reduce((sum, item) => sum + item.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const item of arrays) { out.set(item, offset); offset += item.length; }
  return out;
};
async function hkdf(ikm, salt, info, length) {
  const base = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({
    name:'HKDF', hash:'SHA-256', salt, info
  }, base, length * 8));
}

const projectId = 'tatwir-aldhaat-cef26';
const now = Math.floor(Date.now() / 1000);
const firebaseKeys = await crypto.subtle.generateKey({
  name:'RSASSA-PKCS1-v1_5', modulusLength:2048,
  publicExponent:new Uint8Array([1,0,1]), hash:'SHA-256'
}, true, ['sign','verify']);
const firebaseJwk = await crypto.subtle.exportKey('jwk', firebaseKeys.publicKey);
firebaseJwk.kid = 'push-test-firebase-key';
firebaseJwk.alg = 'RS256';
firebaseJwk.use = 'sig';

const vapidKeys = await crypto.subtle.generateKey({
  name:'ECDSA', namedCurve:'P-256'
}, true, ['sign','verify']);
const vapidPublicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', vapidKeys.publicKey));
const vapidPrivateJwk = await crypto.subtle.exportKey('jwk', vapidKeys.privateKey);
const vapidPublic = b64u(vapidPublicRaw);

const uaKeys = await crypto.subtle.generateKey({
  name:'ECDH', namedCurve:'P-256'
}, true, ['deriveBits']);
const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', uaKeys.publicKey));
const authSecret = crypto.getRandomValues(new Uint8Array(16));
const endpoint = 'https://fcm.googleapis.com/fcm/send/crypto-test';

const tokenHeader = jsonPart({ alg:'RS256', typ:'JWT', kid:firebaseJwk.kid });
const tokenClaims = jsonPart({
  aud:projectId,
  iss:'https://securetoken.google.com/'+projectId,
  sub:'admin-uid-for-push-test',
  email:'admin@example.com',
  email_verified:true,
  iat:now,
  auth_time:now,
  exp:now+3600
});
const tokenUnsigned = tokenHeader+'.'+tokenClaims;
const firebaseSignature = await crypto.subtle.sign(
  'RSASSA-PKCS1-v1_5', firebaseKeys.privateKey, encoder.encode(tokenUnsigned)
);
const firebaseToken = tokenUnsigned+'.'+b64u(new Uint8Array(firebaseSignature));

const records = new Map();
const kv = {
  async get(key, type) {
    const value = records.get(key);
    if (value === undefined) return null;
    return type === 'json' ? JSON.parse(value) : value;
  },
  async put(key, value) { records.set(key, String(value)); },
  async delete(key) { records.delete(key); },
  async list({ prefix = '' } = {}) {
    return {
      keys:[...records.keys()].filter(key => key.startsWith(prefix)).map(name => ({ name })),
      list_complete:true,
      cursor:null
    };
  }
};
records.set('reminder-push:test-device', JSON.stringify({
  endpoint,
  keys:{ p256dh:b64u(uaPublic), auth:b64u(authSecret) }
}));

let capturedPush = null;
let pushCalls = 0;
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  if (url.includes('securetoken@system.gserviceaccount.com')) {
    return new Response(JSON.stringify({ keys:[firebaseJwk] }), {
      status:200,
      headers:{ 'Content-Type':'application/json', 'Cache-Control':'max-age=300' }
    });
  }
  if (url === endpoint) {
    pushCalls++;
    capturedPush = { headers:new Headers(init.headers), body:new Uint8Array(init.body) };
    return new Response(null, { status:201 });
  }
  return originalFetch(input, init);
};

try {
  const env = {
    ALLOWED_ORIGINS:'https://ahmedmahlwibusiness-eng.github.io',
    ADMIN_EMAILS:'admin@example.com',
    FIREBASE_PROJECT_ID:projectId,
    ACCESS_KV:kv,
    VAPID_PUBLIC_KEY:vapidPublic,
    VAPID_PRIVATE_KEY:vapidPrivateJwk.d,
    VAPID_SUBJECT:'mailto:admin@example.com',
    PUSH_TARGET_URL:'https://ahmedmahlwibusiness-eng.github.io/tools/'
  };
  const response = await worker.fetch(new Request('https://worker.test/api/admin/reminders', {
    method:'PUT',
    headers:{
      Origin:'https://ahmedmahlwibusiness-eng.github.io',
      Authorization:'Bearer '+firebaseToken,
      'Content-Type':'application/json'
    },
    body:JSON.stringify({
      reminders:[{
        id:'push-crypto-test', title:'اختبار تشفير Web Push',
        message:'رسالة اختبار مشفرة', active:true, revision:1
      }]
    })
  }), env);
  const result = await response.json();
  if (response.status !== 200) throw new Error('Admin publish failed: '+response.status+' '+JSON.stringify(result));
  if (!result.push || result.push.sent !== 1 || result.push.subscribers !== 1) {
    throw new Error('Worker did not report successful push delivery: '+JSON.stringify(result.push));
  }
  if (!capturedPush) throw new Error('Push endpoint was not called.');
  if (capturedPush.headers.get('Content-Encoding') !== 'aes128gcm') throw new Error('Wrong Web Push content encoding.');

  // Verify VAPID JWT signature, audience, and expiry.
  const authorization = capturedPush.headers.get('Authorization') || '';
  const authMatch = /^vapid t=([^,]+), k=(.+)$/.exec(authorization);
  if (!authMatch || authMatch[2] !== vapidPublic) throw new Error('VAPID Authorization header is malformed.');
  const jwt = authMatch[1].split('.');
  if (jwt.length !== 3) throw new Error('VAPID JWT is malformed.');
  const claims = JSON.parse(Buffer.from(jwt[1], 'base64url').toString('utf8'));
  if (claims.aud !== 'https://fcm.googleapis.com' || claims.exp <= now || claims.exp > now+86400) {
    throw new Error('VAPID audience or expiry is invalid.');
  }
  const signatureValid = await crypto.subtle.verify(
    { name:'ECDSA', hash:'SHA-256' }, vapidKeys.publicKey,
    fromB64u(jwt[2]), encoder.encode(jwt[0]+'.'+jwt[1])
  );
  if (!signatureValid) throw new Error('VAPID signature verification failed.');

  // Decrypt the aes128gcm record using the browser-side subscription key.
  const body = capturedPush.body;
  if (body.length < 87 || body[20] !== 65) throw new Error('Web Push record header is invalid.');
  const salt = body.slice(0,16);
  const serverPublic = body.slice(21,86);
  const ciphertext = body.slice(86);
  const serverKey = await crypto.subtle.importKey(
    'raw', serverPublic, { name:'ECDH', namedCurve:'P-256' }, false, []
  );
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name:'ECDH', public:serverKey }, uaKeys.privateKey, 256
  ));
  const keyInfo = concat(encoder.encode('WebPush: info\0'), uaPublic, serverPublic);
  const ikm = await hkdf(sharedSecret, authSecret, keyInfo, 32);
  const cek = await hkdf(ikm, salt, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(ikm, salt, encoder.encode('Content-Encoding: nonce\0'), 12);
  const aesKey = await crypto.subtle.importKey('raw', cek, { name:'AES-GCM' }, false, ['decrypt']);
  const plaintext = new Uint8Array(await crypto.subtle.decrypt(
    { name:'AES-GCM', iv:nonce }, aesKey, ciphertext
  ));
  if (plaintext[plaintext.length-1] !== 2) throw new Error('Web Push padding delimiter is invalid.');
  const payload = JSON.parse(decoder.decode(plaintext.slice(0,-1)));
  if (payload.title !== 'اختبار تشفير Web Push' || payload.body !== 'رسالة اختبار مشفرة') {
    throw new Error('Decrypted Web Push payload does not match the published reminder.');
  }

  // Scheduled repeats: one due public reminder is sent to public subscribers,
  // and private reminders are routed only to subscriptions under the owner's UID hash.
  const scheduledAt = Date.now();
  const publicState = JSON.parse(records.get('public-reminders-v1'));
  publicState[0].repeatEveryMinutes = 5;
  publicState[0].nextNotificationAt = new Date(scheduledAt - 1000).toISOString();
  records.set('public-reminders-v1', JSON.stringify(publicState));

  const ownerHash = 'a'.repeat(64);
  const unrelatedHash = 'b'.repeat(64);
  records.set('reminder-notes:' + ownerHash, JSON.stringify({
    notes:[{
      id:'private-repeat-1', title:'تذكير خاص مجدول', text:'لا يظهر إلا لصاحب الحساب',
      done:false, deleted:false, repeatEveryMinutes:10, repeatPaused:false,
      nextNotificationAt:new Date(scheduledAt - 1000).toISOString(),
      updatedAt:new Date(scheduledAt - 2000).toISOString()
    }]
  }));
  records.set('reminder-notes:' + unrelatedHash, JSON.stringify({
    notes:[{
      id:'private-repeat-no-device', title:'حساب آخر', text:'لا توجد له أجهزة مشتركة',
      done:false, deleted:false, repeatEveryMinutes:10, repeatPaused:false,
      nextNotificationAt:new Date(scheduledAt - 1000).toISOString()
    }]
  }));
  records.set('reminder-private-push:' + ownerHash + ':private-device', JSON.stringify({
    endpoint, keys:{ p256dh:b64u(uaPublic), auth:b64u(authSecret) }, uidHash:ownerHash
  }));

  const beforeScheduled = pushCalls;
  const scheduledResult = await worker.scheduled({ scheduledTime:scheduledAt }, env, {});
  if (pushCalls - beforeScheduled !== 2 || scheduledResult.duePublic !== 1 || scheduledResult.duePrivate !== 1) {
    throw new Error('Scheduled handler did not send one public and one owner-scoped private reminder: '+JSON.stringify({pushCalls:pushCalls-beforeScheduled,scheduledResult}));
  }
  const afterPublicSchedule = JSON.parse(records.get('public-reminders-v1'))[0];
  const afterPrivateSchedule = JSON.parse(records.get('reminder-notes:' + ownerHash)).notes[0];
  if (Date.parse(afterPublicSchedule.nextNotificationAt) <= scheduledAt ||
      Date.parse(afterPrivateSchedule.nextNotificationAt) <= scheduledAt ||
      Date.parse(afterPrivateSchedule.updatedAt) < scheduledAt) {
    throw new Error('Scheduler did not advance the next reminder times.');
  }

  const noDuplicateCount = pushCalls;
  await worker.scheduled({ scheduledTime:scheduledAt }, env, {});
  if (pushCalls !== noDuplicateCount) throw new Error('Scheduler resent reminders before their next interval.');

  // A device-level stop and a private "done" state must both suppress subsequent repeats.
  const publicSubscription = JSON.parse(records.get('reminder-push:test-device'));
  publicSubscription.stoppedReminderKeys = ['push-crypto-test:1'];
  records.set('reminder-push:test-device', JSON.stringify(publicSubscription));
  const stoppedPublic = JSON.parse(records.get('public-reminders-v1'));
  stoppedPublic[0].nextNotificationAt = new Date(scheduledAt - 1000).toISOString();
  records.set('public-reminders-v1', JSON.stringify(stoppedPublic));
  const donePrivate = JSON.parse(records.get('reminder-notes:' + ownerHash));
  donePrivate.notes[0].done = true;
  donePrivate.notes[0].nextNotificationAt = new Date(scheduledAt - 1000).toISOString();
  records.set('reminder-notes:' + ownerHash, JSON.stringify(donePrivate));
  const afterStop = pushCalls;
  await worker.scheduled({ scheduledTime:scheduledAt }, env, {});
  if (pushCalls !== afterStop) throw new Error('Stopped public or completed private reminders were sent again.');
  console.log('Cron scheduler repeat delivery, private account routing, interval advancement, and stop/done handling passed.');

  console.log('Web Push admin publish, VAPID JWT signature, RFC 8291 aes128gcm encryption, and payload decryption passed.');
} finally {
  globalThis.fetch = originalFetch;
}
