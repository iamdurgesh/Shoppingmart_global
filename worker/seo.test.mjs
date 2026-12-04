import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './index.mjs';
import { buildSecurityHeaders } from './http.mjs';

const html = body => new Response(body, { headers: { 'Content-Type': 'text/html' } });

test('all localized public routes normalize trailing slashes without losing language or query', async () => {
  for (const path of ['/de', '/fr/contact', '/de/products/custom-sourcing', '/fr/faq', '/de/sitemap']) {
    const response = await worker.fetch(new Request(`https://shoppingmartglobal.com${path}/?source=search`), {});
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('Location'), `https://shoppingmartglobal.com${path}?source=search`);
  }
});

test('missing pages remain 404 and noindex, instead of becoming the homepage', async () => {
  const requested = [];
  const response = await worker.fetch(new Request('https://shoppingmartglobal.com/missing', { headers: { Accept: 'text/html' } }), {
    ASSETS: { fetch: async request => {
      requested.push(new URL(request.url).pathname);
      return new URL(request.url).pathname === '/404' ? html('<h1>Page not found</h1>') : new Response('Not found', { status: 404 });
    } },
  });
  assert.equal(response.status, 404);
  assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
  assert.equal(response.headers.get('Link'), null);
  assert.ok(response.headers.get('Content-Security-Policy'));
  assert.deepEqual(requested, ['/missing', '/404']);
  assert.match(await response.text(), /Page not found/);
});

test('missing prerendered routes do not silently serve unrelated English content', async () => {
  const response = await worker.fetch(new Request('https://shoppingmartglobal.com/de/contact', { headers: { Accept: 'text/html' } }), {
    ASSETS: { fetch: async request => new URL(request.url).pathname === '/404' ? html('Not found') : new Response(null, { status: 404 }) },
  });
  assert.equal(response.status, 404);
});

test('HEAD stays HEAD when requesting static assets', async () => {
  let method;
  const response = await worker.fetch(new Request('https://shoppingmartglobal.com/de/faq', { method: 'HEAD' }), {
    ASSETS: { fetch: async request => { method = request.method; return html(null); } },
  });
  assert.equal(method, 'HEAD');
  assert.equal(response.headers.get('Link'), '<https://shoppingmartglobal.com/de/faq>; rel="canonical"');
});

test('asset paths cannot change the asset fetch hostname', async () => {
  let hostname;
  await worker.fetch(new Request('https://shoppingmartglobal.com//example.com/file.js'), {
    ASSETS: { fetch: async request => { hostname = new URL(request.url).hostname; return new Response(null, { status: 404 }); } },
  });
  assert.equal(hostname, 'shoppingmartglobal.com');
});

test('Angular hashed bundles are cached immutably only for successful responses', () => {
  const request = new Request('https://shoppingmartglobal.com/main-ABC12345.js');
  assert.match(buildSecurityHeaders(request, '/main-ABC12345.js', 200).get('Cache-Control'), /immutable/);
  assert.equal(buildSecurityHeaders(request, '/main-ABC12345.js', 404).get('Cache-Control'), null);
});
