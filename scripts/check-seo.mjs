import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parse } from 'parse5';

const site = JSON.parse(await readFile('src/app/seo/site.config.json', 'utf8'));
const config = JSON.parse(await readFile('wrangler.jsonc', 'utf8'));
const root = resolve(config.assets.directory);
const pathFor = (page, language) => '/' + [language === 'en' ? '' : language, page.path].filter(Boolean).join('/');
const expectedPaths = new Set(site.pages.flatMap(page => site.languages.map(language => pathFor(page, language))));
const collect = node => [node, ...(node.childNodes ?? []).flatMap(collect)];
const attr = (node, name) => node.attrs?.find(attribute => attribute.name === name)?.value;
const contents = node => node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(contents).join('');
const text = node => contents(node).replace(/\s+/g, ' ').trim();
const visibleText = node => ['script', 'style'].includes(node.tagName) ? '' : node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(visibleText).join('');
const translationAt = (dictionary, key) => key.split('.').reduce((value, segment) => value[segment], dictionary);
const sitemap = await readFile('public/sitemap.xml', 'utf8');
const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
assert.deepEqual(new Set(locations), new Set([...expectedPaths].map(path => site.origin + path)));
assert.equal(locations.length, expectedPaths.size, 'Sitemap contains duplicate URLs');
assert.ok(!sitemap.includes('<lastmod>'), 'Only add lastmod when actual page revision dates are maintained');
const titles = new Set();

for (const language of site.languages) {
  const dictionary = JSON.parse(await readFile(`public/assets/i18n/${language}.json`, 'utf8'));
  for (const page of site.pages) {
    const path = pathFor(page, language);
    const url = site.origin + path;
    const source = await readFile(resolve(root, '.' + path, 'index.html'), 'utf8');
    const nodes = collect(parse(source));
    const elements = tag => nodes.filter(node => node.tagName === tag);
    const meta = (key, value) => elements('meta').find(node => attr(node, key) === value);
    const title = text(elements('title')[0]);
    assert.equal(attr(elements('html')[0], 'lang'), language, `${path}: document language`);
    assert.equal(title, dictionary.meta[page.key].title, `${path}: localized title`);
    assert.ok(!titles.has(title), `${path}: duplicate title`);
    titles.add(title);
    assert.equal(attr(meta('name', 'description'), 'content'), dictionary.meta[page.key].description, `${path}: description`);
    assert.equal(attr(meta('property', 'og:url'), 'content'), url, `${path}: social URL`);
    assert.equal(attr(meta('property', 'og:title'), 'content'), title, `${path}: social title`);
    assert.equal(elements('h1').length, 1, `${path}: exactly one main heading`);
    assert.ok(!attr(meta('name', 'robots'), 'content').includes('noindex'), `${path}: indexable`);
    const canonicals = elements('link').filter(node => attr(node, 'rel') === 'canonical');
    assert.equal(canonicals.length, 1, `${path}: one canonical`);
    assert.equal(attr(canonicals[0], 'href'), url, `${path}: self-canonical`);
    const alternates = elements('link').filter(node => attr(node, 'rel') === 'alternate' && attr(node, 'hreflang'));
    assert.equal(alternates.length, site.languages.length + 1, `${path}: language alternatives`);
    for (const alternate of [...site.languages, 'x-default']) {
      const link = alternates.find(node => attr(node, 'hreflang') === alternate);
      assert.equal(attr(link, 'href'), site.origin + pathFor(page, alternate === 'x-default' ? 'en' : alternate), `${path}: ${alternate} alternate`);
    }
    const scripts = elements('script').filter(node => attr(node, 'type') === 'application/ld+json');
    assert.equal(scripts.length, 1, `${path}: one schema graph`);
    const schema = JSON.parse(contents(scripts[0]));
    const webPage = schema['@graph'].find(item => item['@id'] === url + '#webpage');
    assert.equal(webPage.inLanguage, language, `${path}: schema language`);
    assert.equal(webPage.name, title, `${path}: schema title`);
    if (page.path) {
      const breadcrumb = schema['@graph'].find(item => item['@type'] === 'BreadcrumbList');
      assert.equal(breadcrumb.itemListElement.at(-1).item, url);
      assert.ok(elements('nav').some(node => attr(node, 'aria-label') === dictionary.discovery.breadcrumbs), `${path}: visible breadcrumbs`);
    }
    if (page.key === 'faq') {
      assert.equal(webPage.mainEntity.length, site.faqIds.length);
      const bodyText = visibleText(elements('body')[0]).replace(/\s+/g, ' ').trim();
      for (const question of webPage.mainEntity) {
        assert.ok(bodyText.includes(question.name), `${path}: schema question is visible`);
        assert.ok(bodyText.includes(question.acceptedAnswer.text), `${path}: schema answer is visible`);
      }
    }
    const ids = new Set(nodes.map(node => attr(node, 'id')).filter(Boolean));
    for (const anchor of elements('a')) {
      const href = attr(anchor, 'href');
      if (!href || /^(mailto:|tel:|https?:\/\/)/.test(href)) continue;
      const target = new URL(href, url);
      assert.ok(expectedPaths.has(target.pathname), `${path}: broken route ${href}`);
      if (target.pathname === path && target.hash) {
        assert.ok(ids.has(decodeURIComponent(target.hash.slice(1))), `${path}: missing anchor ${href}`);
      }
      // Internal navigation stays in the current language, except explicit language links.
      if (!attr(anchor, 'hreflang')) {
        const expectedPrefix = language === 'en' ? /^\/(?!de(?:\/|$)|fr(?:\/|$))/ : new RegExp(`^/${language}(?:/|$)`);
        assert.match(target.pathname, expectedPrefix, `${path}: internal link loses language ${href}`);
      }
    }
    for (const image of elements('img')) {
      assert.notEqual(attr(image, 'alt'), undefined, `${path}: image missing alt`);
      const src = attr(image, 'src');
      if (src && !/^(https?:|data:)/.test(src)) await access(resolve(root, '.' + new URL(src, site.origin + '/').pathname));
    }
    const headingKey = { home: 'hero.title', customSourcing: 'customSourcingPage.hero.title', contact: 'contact.hero.title', compliance: 'compliancePage.hero.title', privacyPolicy: 'privacyPolicy.title', faq: 'discovery.faqTitle', sitemap: 'discovery.explore' }[page.key];
    assert.equal(text(elements('h1')[0]), translationAt(dictionary, headingKey), `${path}: localized main heading`);
  }
}
const notFound = collect(parse(await readFile(resolve(root, '404/index.html'), 'utf8')));
assert.ok(notFound.some(node => node.tagName === 'meta' && attr(node, 'name') === 'robots' && attr(node, 'content').includes('noindex')));
assert.ok(!notFound.some(node => node.tagName === 'link' && attr(node, 'rel') === 'canonical'));
const robots = await readFile('public/robots.txt', 'utf8');
assert.ok(robots.includes(`Sitemap: ${site.origin}/sitemap.xml`));
assert.match(robots, /User-agent: GPTBot\s+Disallow: \//);
assert.match(robots, /User-agent: OAI-SearchBot/);
assert.equal(config.assets.html_handling, 'drop-trailing-slash');
assert.equal(config.assets.not_found_handling, 'none');
console.log(`SEO checks passed for ${expectedPaths.size} localized pages: content, metadata, canonicals, hreflang, schema, links, images, sitemap and 404 policy.`);
