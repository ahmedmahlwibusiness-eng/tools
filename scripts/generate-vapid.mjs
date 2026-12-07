#!/usr/bin/env node
// Generate a VAPID P-256 key pair for Web Push.
// Keep the private key out of source control and store it only as a Cloudflare Worker Secret.
import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pub = publicKey.export({ format: 'jwk' });
const priv = privateKey.export({ format: 'jwk' });
const publicBytes = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(pub.x, 'base64url'),
  Buffer.from(pub.y, 'base64url')
]);
console.log('VAPID_PUBLIC_KEY=' + publicBytes.toString('base64url'));
console.log('VAPID_PRIVATE_KEY=' + priv.d);
console.log('');
console.log('Copy VAPID_PUBLIC_KEY into worker/wrangler.toml.');
console.log('Set VAPID_PRIVATE_KEY using: npx wrangler secret put VAPID_PRIVATE_KEY --config worker/wrangler.toml');
console.log('Do not paste the private key into GitHub, source files, screenshots, or chat.');
