import worker from '../worker/index.js';

const store = new Map();
const kv = {
  async get(key, type) {
    const value = store.get(key);
    if (value === undefined) return null;
    return type === 'json' ? JSON.parse(value) : value;
  },
  async put(key, value) { store.set(key, String(value)); },
  async delete(key) { store.delete(key); },
  async list({ prefix = '' } = {}) {
    return {
      keys: [...store.keys()].filter(key => key.startsWith(prefix)).map(name => ({ name })),
      list_complete: true,
      cursor: null
    };
  }
};
const origin = 'https://ahmedmahlwibusiness-eng.github.io';
const previewOrigin = 'https://integration-ai-permissions-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev';
const env = {
  ALLOWED_ORIGINS: 'https://ahmedmahlwibusiness-eng.github.io,https://ahmed-mahlwi-tatwir-aldhaat.blogspot.com,'+previewOrigin,
  ACCESS_KV: kv
};

async function call(path, init = {}) {
  return worker.fetch(new Request('https://worker.test' + path, {
    ...init,
    headers: { Origin: origin, ...(init.headers || {}) }
  }), env);
}

store.set('public-reminders-v1', JSON.stringify([
  { id:'active-1', title:'تنبيه اختبار', message:'يجب أن يظهر للزائر', active:true, revision:1 },
  { id:'paused-1', title:'متوقف', message:'لا يظهر', active:false, revision:1 },
  { id:'expired-1', title:'منتهي', message:'لا يظهر', active:true, expiresAt:'2000-01-01T00:00:00.000Z', revision:1 }
]));

const publicResponse = await call('/api/reminders');
const publicBody = await publicResponse.json();
if (publicResponse.status !== 200) throw new Error('Public guest read failed: ' + publicResponse.status);
if (publicResponse.headers.get('Access-Control-Allow-Origin') !== origin) throw new Error('CORS did not echo the approved guest origin');
if (publicBody.reminders.length !== 1 || publicBody.reminders[0].id !== 'active-1') {
  throw new Error('Public guest endpoint did not return only the active, unexpired reminder: ' + JSON.stringify(publicBody));
}

const previewRead = await worker.fetch(new Request('https://worker.test/api/reminders', {
  headers:{ Origin:previewOrigin }
}), env);
if (previewRead.status !== 200 || previewRead.headers.get('Access-Control-Allow-Origin') !== previewOrigin) {
  throw new Error('Preview origin was not allowed by the isolated preview API configuration.');
}
const deniedRead = await worker.fetch(new Request('https://worker.test/api/reminders', {
  headers:{ Origin:'https://unrelated-preview.example' }
}), env);
if (deniedRead.status !== 403) throw new Error('An unrelated origin was incorrectly allowed.');

const vapidResponse = await call('/api/push/public-key');
const vapidBody = await vapidResponse.json();
if (vapidResponse.status !== 200 || vapidBody.enabled !== false) {
  throw new Error('Push endpoint must report disabled until VAPID keys are configured.');
}

const preflight = await call('/api/push/subscribe', {
  method:'OPTIONS',
  headers:{
    'Access-Control-Request-Method':'DELETE',
    'Access-Control-Request-Headers':'content-type'
  }
});
if (preflight.status !== 204 || !String(preflight.headers.get('Access-Control-Allow-Methods') || '').includes('DELETE')) {
  throw new Error('Push unsubscribe preflight did not allow DELETE.');
}

const rawP256dh = new Uint8Array(65); rawP256dh[0] = 4;
const rawAuth = new Uint8Array(16);
const p256dh = Buffer.from(rawP256dh).toString('base64url');
const auth = Buffer.from(rawAuth).toString('base64url');
const endpoint = 'https://fcm.googleapis.com/fcm/send/test-endpoint';
const subscribeResponse = await call('/api/push/subscribe', {
  method:'POST',
  headers:{ 'Content-Type':'application/json' },
  body:JSON.stringify({ endpoint, keys:{ p256dh, auth } })
});
if (subscribeResponse.status !== 201) throw new Error('Guest push subscription failed: ' + subscribeResponse.status);
if (![...store.keys()].some(key => key.startsWith('reminder-push:'))) throw new Error('Guest push subscription was not stored.');
const ackResponse=await call('/api/push/ack',{
 method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({endpoint,reminderKey:'active-1:1',action:'stop'})
});
const storedPush=[...store.entries()].find(([key])=>key.startsWith('reminder-push:'));
if(ackResponse.status!==200||!storedPush||!JSON.parse(storedPush[1]).stoppedReminderKeys.includes('active-1:1')) throw new Error('Public device repeat-stop acknowledgement was not saved.');
const resumeResponse=await call('/api/push/ack',{
 method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({endpoint,reminderKey:'active-1:1',action:'resume'})
});
if(resumeResponse.status!==200||JSON.parse(store.get(storedPush[0])).stoppedReminderKeys.includes('active-1:1')) throw new Error('Public device repeat-resume acknowledgement was not saved.');


const unsafeResponse = await call('/api/push/subscribe', {
  method:'POST',
  headers:{ 'Content-Type':'application/json' },
  body:JSON.stringify({ endpoint:'https://127.0.0.1/private', keys:{ p256dh, auth } })
});
if (unsafeResponse.status !== 400) throw new Error('Unsafe push endpoint was not rejected.');

const unsubscribeResponse = await call('/api/push/subscribe', {
  method:'DELETE',
  headers:{ 'Content-Type':'application/json' },
  body:JSON.stringify({ endpoint })
});
if (unsubscribeResponse.status !== 200 || [...store.keys()].some(key => key.startsWith('reminder-push:'))) {
  throw new Error('Guest push unsubscribe failed.');
}

console.log('Public reminder read, guest CORS, push-disabled state, guest subscribe/unsubscribe, and endpoint allowlist tests passed.');
