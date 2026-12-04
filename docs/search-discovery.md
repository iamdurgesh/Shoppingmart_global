# Search and answer discovery

The implementation covers technical SEO, generative/answer-engine discovery
(GEO/AEO), and AI-readable content (AIO). It improves access to and understanding
of the site's content. It does not guarantee rankings, citations, impressions,
or page-view growth. No new visitor tracking or advertising scripts were added.

## What changed

- Seven public pages are prerendered in English, German, and French: home, custom
  sourcing, compliance, contact, buyer FAQ, privacy policy, and site map.
- English URLs keep their existing paths. German uses `/de` and French `/fr`.
  Each URL has a self-canonical, localized title and description, matching social
  metadata, and reciprocal `en`, `de`, `fr`, and `x-default` alternatives.
- Language switching uses real links, preserves the page, query, and fragment,
  and is determined by the URL. Visitors are not redirected by browser language.
  Old locally saved language preferences are no longer read or written.
- The route catalog in `src/app/seo/site.config.json` drives routes, prerendering,
  the XML sitemap, visible site map, structured data, and Worker route handling.
- Buyer FAQs give direct answers using information already present in the site.
  All six questions and answers are visible and translated. Home and footer
  links help buyers find them; the FAQ links back to services and enquiries.
- JSON-LD describes the organization, website, each page, visible breadcrumbs,
  custom sourcing service, FAQ answers, and site-map entries. It does not invent
  ratings, prices, certifications, stock, addresses, or guarantees. FAQ markup
  describes the content; it is not a promise of a search rich result.
- Missing pages return HTTP 404 with `noindex`, rather than an unrelated homepage
  with HTTP 200. Prerendered URLs and Cloudflare agree on slash-free paths.
- Angular hashed bundles receive immutable caching on successful responses.
  The decorative home video now also respects reduced-motion preferences.

## Build and maintain

Run `npm ci` after checking out the project, then `npm run check`.

`check` runs worker and client form tests, regenerates `public/sitemap.xml`, builds the site,
then verifies the generated HTML. `npm run deploy` runs this gate before Wrangler
publishes anything. Running `check` alone does not deploy.

To add a public page:

1. Add its route, metadata key, label key, and schema type to the shared catalog.
2. Add its component mapping in `src/app/app.routes.ts`.
3. Write matching metadata and visible content in all three translation files.
4. Use the `localizedPath` pipe for internal links. Keep section links on the
   current route with `routerLink` and `fragment`.
5. Run `npm run check`; the sitemap is generated automatically.

The sitemap contains only the 21 public canonical URLs. It excludes `/404` and
API endpoints. There are no synthetic `lastmod`, priority, or change-frequency
values. If revision dates are added, maintain real significant-content dates,
not the time of every build. This follows Google's [sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).

For a local Worker check, run `npm run preview` in one terminal and
`npm run test:preview` in another. Preview is local, uses local bindings, and
sets its upstream to `localhost:8787` so redirects cannot escape to production.
The smoke test makes read-only requests; it does not submit quotes or send mail.

## Search and AI crawler policy

Standard search crawling remains allowed. `OAI-SearchBot` and `PerplexityBot` have
explicit access to public content, while API and error URLs are excluded.
The existing model-training exclusions remain. OpenAI documents [separate search
and training controls](https://developers.openai.com/api/docs/bots); Perplexity
documents its [search crawler](https://docs.perplexity.ai/docs/resources/perplexity-crawlers).

The existing `Google-Extended` exclusion is preserved. Google says this control
also applies to grounding in Gemini products, but does not affect inclusion or
ranking in Google Search. Changing that policy is a separate content-use decision.
See the [Google crawler reference](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers#google-extended).

Robots directives are not authentication and do not override Cloudflare edge
rules. Check verified-crawler access after deployment without disabling security
controls globally or trusting a user-agent string alone.

## Validation and limits

- Worker regression tests cover localized redirects, real 404 responses,
  canonical headers, HEAD requests, origin checks, and cache behavior.
- `test:seo` checks all 21 built pages for translated headings and metadata,
  canonical/hreflang links, visible FAQ/schema agreement, internal links,
  local images, sitemap membership, and error-page indexing policy.
- `test:preview` checks actual local Worker responses for all 21 pages, sitemap,
  redirects, canonical headers, HEAD, API method handling, and missing pages.
- An interactive browser preview was not approved in this session. Browser
  hydration, language-menu interaction, and mobile visual layout still need a
  browser smoke test before launch.
- Live DNS, mail delivery, search-console accounts, crawl/index coverage, and
  real-user performance have not been verified by these local tests.

## After deployment and measurement

1. Complete the [domain/email migration checklist](global-migration-checklist.md).
2. Verify the new domain in Google Search Console and Bing Webmaster Tools, then
   submit `https://shoppingmartglobal.com/sitemap.xml`.
3. Inspect the home, custom-sourcing, and FAQ URLs in every language. Confirm
   successful fetches, chosen canonicals, visible content, and structured-data
   validity. Check that Cloudflare does not challenge verified search crawlers.
4. Test desktop/mobile navigation and the language links, then check field
   performance when enough traffic is available. The initial build remains
   under the configured 500 kB warning budget; this is not a Core Web Vitals score.
5. Record a baseline of search impressions, clicks, CTR, indexed pages, and
   enquiry outcomes by landing page/language. Compare equivalent periods after
   indexing stabilizes, accounting for seasonality and the domain move. Search
   clicks and AI citations are not the same as page views.
6. Expand content using actual buyer questions, approved product specifications,
   and documented projects. Add substantive category pages when those facts are
   available; do not generate thin location or keyword pages.

Google recommends [foundational SEO for AI features](https://developers.google.com/search/docs/appearance/ai-features)
and [distinct URLs for language versions](https://developers.google.com/search/docs/specialty/international/managing-multi-regional-sites).
This work follows that approach; it adds no hidden instructions for AI systems,
fabricated testimonials, or claimed ranking shortcuts.
