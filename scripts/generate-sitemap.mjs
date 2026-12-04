import { readFile, writeFile } from 'node:fs/promises';

const site = JSON.parse(await readFile(new URL('../src/app/seo/site.config.json', import.meta.url), 'utf8'));
const url = (path, language) => site.origin + '/' + [language === 'en' ? '' : language, path].filter(Boolean).join('/');
const escapeXml = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const entries = site.pages.flatMap(page => site.languages.map(language => {
  const alternates = [...site.languages, 'x-default'].map(alternate =>
    `    <xhtml:link rel="alternate" hreflang="${alternate}" href="${escapeXml(url(page.path, alternate === 'x-default' ? 'en' : alternate))}"/>`,
  ).join('\n');
  return `  <url>\n    <loc>${escapeXml(url(page.path, language))}</loc>\n${alternates}\n  </url>`;
}));
// Do not invent lastmod values from build dates. Add them only when actual
// page revision dates are maintained alongside the content.
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>\n`;
await writeFile(new URL('../public/sitemap.xml', import.meta.url), sitemap);
console.log(`Generated sitemap for ${entries.length} canonical language URLs.`);
