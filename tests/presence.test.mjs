import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const encoder = new TextEncoder();
const b64u = value => Buffer.from(value).toString('base64url');
const jsonPart = value => b64u(encoder.encode(JSON.stringify(value)));
const projectId = 'tatwir-aldhaat-cef26';
const keys = await crypto.subtle.generateKey({
  name: 'RSASSA-PKCS1-v1_5',
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: 'SHA-256'
}, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', keys.publicKey);
jwk.kid = 'presence-test-key';
jwk.alg = 'RS256';
jwk.use = 'sig';

async function tokenFor(email, uid, verified = true) {
  const now = Math.floor(Date.now() / 1000);
  const header = jsonPart({ alg: 'RS256', typ: 'JWT', kid: jwk.kid });
  const payload = jsonPart({
    aud: projectId,
    iss: 'https://securetoken.google.com/' + projectId,
    sub: uid,
    email,
    email_verified: verified,
    name: email.split('@')[0],
    iat: now,
    auth_time: now,
    exp: now + 3600
  });
  const unsigned = header + '.' + payload;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, encoder.encode(unsigned));
  return unsigned + '.' + b64u(new Uint8Array(signature));
}

const values = new Map();
const expirations = new Map();
const kv = {
  async get(key, type) {
    const value = values.get(key);
    if (value === undefined) return null;
    return type === 'json' ? JSON.parse(value) : value;
  },
  async put(key, value, options = {}) {
    values.set(key, String(value));
    if (options.expirationTtl) expirations.set(key, options.expirationTtl);
  },
  async delete(key) {
    values.delete(key);
    expirations.delete(key);
  },
  async list({ prefix = '', limit = 1000 } = {}) {
    const keys = [...values.keys()].filter(key => key.startsWith(prefix)).slice(0, limit).map(name => ({ name }));
    return { keys, list_complete: true, cursor: null };
  }
};

const origin = 'https://ahmedmahlwibusiness-eng.github.io';
const env = {
  FIREBASE_PROJECT_ID: projectId,
  ALLOWED_ORIGINS: origin,
  ACCESS_KV: kv
};
const originalFetch = globalThis.fetch;
globalThis.fetch = async input => {
  if (String(input).includes('securetoken@system.gserviceaccount.com')) {
    return new Response(JSON.stringify({ keys: [jwk] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=300' }
    });
  }
  return originalFetch(input);
};

async function call(path, authorization, method = 'GET') {
  return worker.fetch(new Request('https://worker.test' + path, {
    method,
    headers: { Origin: origin, ...(authorization ? { Authorization: 'Bearer ' + authorization } : {}) }
  }), env);
}

try {
  const firstToken = await tokenFor('first@example.com', 'presence-user-1');
  const secondToken = await tokenFor('second@example.com', 'presence-user-2');
  await kv.put('member-directory:presence-user-1', JSON.stringify({
    uid:'presence-user-1',email:'first@example.com',emailVerified:true,approvalStatus:'approved'
  }));
  await kv.put('member-directory:presence-user-2', JSON.stringify({
    uid:'presence-user-2',email:'second@example.com',emailVerified:true,approvalStatus:'approved'
  }));

  const unauthenticated = await call('/api/presence/online', '');
  assert.equal(unauthenticated.status, 401, 'presence directory must require authentication');
  const unauthenticatedCount = await call('/api/presence/count', '');
  assert.equal(unauthenticatedCount.status, 401, 'presence count must require authentication');

  const unverifiedToken = await tokenFor('unverified@example.com', 'presence-unverified', false);
  const unverified = await call('/api/presence/heartbeat', unverifiedToken, 'POST');
  assert.equal(unverified.status, 401, 'unverified Firebase accounts must not become online');

  const firstHeartbeat = await call('/api/presence/heartbeat', firstToken, 'POST');
  assert.equal(firstHeartbeat.status, 200);
  const firstBody = await firstHeartbeat.json();
  assert.equal(firstBody.ok, true);
  assert.equal(firstBody.expiresIn, 180);

  const presenceKeys = [...values.keys()].filter(key => key.startsWith('online-presence:'));
  assert.equal(presenceKeys.length, 1, 'one online record should be stored per authenticated identity');
  assert.equal(expirations.get(presenceKeys[0]), 180, 'presence record must expire automatically');

  const firstStored = JSON.parse(values.get(presenceKeys[0]));
  assert.equal(firstStored.key, 'f:presence-user-1');
  assert.equal(firstStored.displayName, 'first');

  // A second heartbeat for the same identity updates its record rather than duplicating it.
  const repeatedHeartbeat = await call('/api/presence/heartbeat', firstToken, 'POST');
  assert.equal(repeatedHeartbeat.status, 200);
  assert.equal([...values.keys()].filter(key => key.startsWith('online-presence:')).length, 1);

  await call('/api/presence/heartbeat', secondToken, 'POST');
  const onlineResponse = await call('/api/presence/online', firstToken);
  assert.equal(onlineResponse.status, 200);
  const onlineBody = await onlineResponse.json();
  assert.equal(onlineBody.users.length, 2);
  assert.ok(onlineBody.users.some(user => user.key === 'f:presence-user-1' && user.kind === 'member'));
  assert.ok(onlineBody.users.some(user => user.key === 'f:presence-user-2'));

  const onlineCountResponse = await call('/api/presence/count', firstToken);
  assert.equal(onlineCountResponse.status, 200);
  assert.equal((await onlineCountResponse.json()).count, 2, 'count endpoint must return the live online count without user details');

  const unauthenticatedOffline = await call('/api/presence/heartbeat', '', 'DELETE');
  assert.equal(unauthenticatedOffline.status, 401, 'only the authenticated user may clear presence');
  const offlineResponse = await call('/api/presence/heartbeat', firstToken, 'DELETE');
  assert.equal(offlineResponse.status, 200);
  assert.deepEqual(await offlineResponse.json(), { ok: true, offline: true });
  assert.ok(!values.has(presenceKeys[0]), 'logout must remove the server-side presence record immediately');
  const afterLogout = await call('/api/presence/online', secondToken);
  const afterLogoutBody = await afterLogout.json();
  assert.equal(afterLogoutBody.users.length, 1);
  assert.ok(!afterLogoutBody.users.some(user => user.key === 'f:presence-user-1'));
  assert.ok(afterLogoutBody.users.some(user => user.key === 'f:presence-user-2'));
  const countAfterLogout = await call('/api/presence/count', secondToken);
  assert.equal((await countAfterLogout.json()).count, 1, 'count must drop immediately after logout');

  // Old heartbeat records must not appear as online, even if a test KV retains them.
  const oldKey = 'online-presence:old-record';
  values.set(oldKey, JSON.stringify({
    key: 'f:old-user',
    kind: 'member',
    displayName: 'old',
    lastSeenAt: new Date(Date.now() - 5 * 60 * 1000).toISOString()
  }));
  const afterExpiry = await call('/api/presence/online', firstToken);
  const afterExpiryBody = await afterExpiry.json();
  assert.equal(afterExpiryBody.users.length, 1);
  assert.ok(!afterExpiryBody.users.some(user => user.key === 'f:old-user'));
  assert.equal((await (await call('/api/presence/count', firstToken)).json()).count, 1, 'stale records must not increase the online count');

  console.log('Authenticated presence heartbeat, automatic expiry, duplicate refresh, online listing, and stale-record filtering passed.');
} finally {
  globalThis.fetch = originalFetch;
}
