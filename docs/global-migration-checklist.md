# Shoppingmart Global migration checklist

This checklist separates repository changes from live account configuration.
Passing the local checks does not confirm deployment, DNS, or email delivery.

## Restored in the repository

- [x] Brand name changed to Shoppingmart Global in English, German, and French.
- [x] Package name, lockfile, Angular targets, Worker name, and build output use `shoppingmart-global`.
- [x] Contact links, privacy contact, sales service, and organization metadata use `global.sales@shoppingmartglobal.com`.
- [x] Notification sender and recipient use the Global mailbox in `wrangler.jsonc`; `.dev.vars.example` documents local settings without a real secret.
- [x] Titles, descriptions, Open Graph, structured data, canonical URLs, sitemap, robots, and manifest use the new brand/domain.
- [x] Worker routes, redirects, canonical response headers, and allowed quote origins use `shoppingmartglobal.com` and its `www` hostname.
- [x] Both PNG and WebP logo variants display GLOBAL; PNG artwork outside the text area is preserved.
- [x] Quote draft storage keys use `shoppingmart-global`; newly generated quote references use `SMG`.
- [x] Regression coverage checks redirects, canonical headers, origin restrictions, quote references, and notification email settings without sending real email.

## Local verification

- [x] `npm run test:worker`: all 28 tests pass.
- [x] `npm run test:client`: all 6 form/store regression tests pass.
- [x] `npm run build`: production build succeeds and prerenders 21 public language URLs and a 404 page.
- [x] Build targets and Cloudflare assets directory agree.
- [x] No old brand/domain references remain in application text or configuration, apart from the external-resource exceptions below.
- [x] `git diff --check`: no whitespace errors.

## Before live launch — not verified or performed here

- [ ] Commit and push the restored files, including the four logos, tests, example environment file, and this checklist.
- [ ] Confirm the new domain's Cloudflare zone, apex and `www` DNS records, and HTTPS certificates.
- [ ] Configure redirects on the previous domain to the new domain, preserving paths and query strings.
- [ ] Provision `global.sales@shoppingmartglobal.com` and verify inbound mail delivery. Forward any previous public contact aliases as needed.
- [ ] Verify the sending domain with Resend and configure the provider's required DNS records.
- [ ] Configure `RESEND_API_KEY` for the `shoppingmart-global` Worker. Review remote overrides for `QUOTE_NOTIFICATION_FROM` and `QUOTE_NOTIFICATION_TO`; they must match the new mailbox.
- [ ] Confirm the renamed Worker has access to `QUOTE_DB`, the existing schema, rate limiter, and retention schedule before deployment.
- [ ] Deploy, then check all public language URLs, language switching, logo loading, canonical URLs, redirects, and a real end-to-end quote submission with database persistence and email delivery.
- [ ] Confirm whether the LinkedIn company page URL has changed; update the footer and organization metadata only after its new URL is known.

## Existing resources kept intact

The D1 database name `smexports` and its database ID still identify the existing
data store. They are preserved to avoid pointing the deployment at a different
database. Existing stored quote references are not rewritten.

The LinkedIn URL ending in `/company/shopping-mart-exports/` is kept because a
replacement page has not been confirmed. Visible LinkedIn labels use the new brand.

Browser storage on the previous domain cannot be read by the new domain. Local
drafts will start fresh on the new site; language is selected by the URL.

The local checkout directory and hosted Git repository name are separate from
the application identifier and have not been renamed.

See [the predeployment review](predeployment-review.md) for security findings and
the dependency audit that remains incomplete.
