import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base = process.env.SITE_PREVIEW_URL ?? 'http://localhost:8787';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname), 'This smoke test is for local previews only.');
const site = JSON.parse(await readFile('src/app/seo/site.config.json', 'utf8'));
let count = 0;
for (const language of site.languages) {
  const dictionary = JSON.parse(await readFile(`public/assets/i18n/${language}.json`, 'utf8'));
  for (const page of site.pages) {
    const path = '/' + [language === 'en' ? '' : language, page.path].filter(Boolean).join('/');
    const response = await fetch(base + path, { redirect: 'manual', headers: { Accept: 'text/html' } });
    assert.equal(response.status, 200, `${path}: should be served without a redirect`);
    assert.equal(response.headers.get('Link'), `<${site.origin}${path}>; rel="canonical"`);
    const html = await response.text();
    assert.ok(html.includes(`<html lang="${language}"`), `${path}: correct document language`);
    assert.ok(html.includes(dictionary.meta[page.key].title), `${path}: correct title`);
    assert.ok(response.headers.get('Content-Security-Policy'));
    count++;
  }
}
for (const path of ['/missing-page', '/de/missing-page', '/404']) {
  const response = await fetch(base + path, { headers: { Accept: 'text/html' } });
  assert.equal(response.status, 404, path);
  assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
  assert.equal(response.headers.get('Link'), null);
}
for (const path of ['/de/contact/', '/fr/faq/']) {
  const response = await fetch(base + path, { redirect: 'manual' });
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('Location'), base + path.slice(0, -1));
}
const head = await fetch(base + '/fr/faq', { method: 'HEAD' });
assert.equal(head.status, 200);
assert.equal(await head.text(), '');
assert.equal((await fetch(base + '/api/quote-requests')).status, 405);
const sitemap = await fetch(base + '/sitemap.xml');
assert.equal(sitemap.status, 200);
assert.equal(((await sitemap.text()).match(/<loc>/g) ?? []).length, count);
console.log(`Local Worker preview passed: ${count} public pages, canonical headers, trailing-slash redirects, HEAD, sitemap, API method policy, and real 404 statuses.`);
