import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const origin = 'https://blogger-tools-gemini.ahmedmahlwibusiness.workers.dev';

function mockAssets(contentType = 'text/html; charset=utf-8') {
  return {
    async fetch() {
      return new Response('<!doctype html><html lang="ar"></html>', {
        status: 200,
        headers: { 'Content-Type': contentType }
      });
    }
  };
}

test('Worker attaches report-only CSP to the tools landing page and every HTML tool page', async () => {
  for (const path of [
    '/tools/',
    '/tools',
    '/tools/index.html',
    '/tools/system-intelligence.html',
    '/tools/login.html',
    '/tools/academy.html'
  ]) {
    const response = await worker.fetch(new Request(origin + path), {
      ASSETS: mockAssets()
    });

    assert.equal(response.status, 200, path);
    const policy = response.headers.get('Content-Security-Policy-Report-Only');
    assert.ok(policy, `Report-Only CSP should be present on ${path}`);
    assert.match(policy, /default-src 'self'/);
    assert.equal(response.headers.get('Content-Security-Policy'), null, 'enforcing CSP must remain unset during the observation phase');
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(response.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
    assert.equal(response.headers.get('Permissions-Policy'), 'camera=(self), microphone=(self), geolocation=()');
    assert.equal(response.headers.get('Strict-Transport-Security'), 'max-age=31536000');
  }
});

test('Worker does not attach document CSP to static JavaScript assets', async () => {
  const response = await worker.fetch(new Request(origin + '/tools/assets/core.js?v=78'), {
    ASSETS: mockAssets('text/javascript; charset=utf-8')
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Security-Policy-Report-Only'), null);
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('Permissions-Policy'), 'camera=(self), microphone=(self), geolocation=()');
});
