# Shoppingmart Global migration checklist

This checklist separates repository changes from live account configuration.
Passing the local checks does not confirm deployment, DNS, or email delivery.

## Connection check — 27 December 2026

- Public DNS reports Cloudflare nameservers `arya.ns.cloudflare.com` and
  `dan.ns.cloudflare.com`. These are the nameservers selected at Namecheap;
  `shoppingmartglobal.com` is the website hostname, not a nameserver value.
- Direct queries to `arya.ns.cloudflare.com` return no apex A/AAAA records and
  NXDOMAIN for `www`. Nameserver delegation is visible, but the website is not
  connected yet. This is a point-in-time observation, not a global propagation guarantee.
- This repository deploys **Workers Static Assets**, including the quotation API,
  D1 binding and scheduled jobs. Use the `shoppingmart-global` Worker for the
  website. A static-only Pages upload would not deploy these Worker handlers.
- `wrangler.jsonc` now declares apex and `www` as Worker Custom Domains, replacing
  wildcard routes that required existing proxied DNS records. An authenticated
  deployment can create the domain bindings and managed DNS/certificates. The
  source edit itself does not activate them. See [Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
- The installed Wrangler CLI reports an expired login. Run
  `npx --no-install wrangler login` in your own interactive terminal and select
  the account containing this domain. Do not paste tokens into chat or the repo.
- MX records still point to Namecheap's `eforward*.registrar-servers.com` servers.
  [Namecheap free forwarding requires its supported DNS systems](https://www.namecheap.com/support/knowledgebase/article.aspx/308/2214/how-to-set-up-free-email-forwarding/).
  Copying these MX records into Cloudflare does not establish supported forwarding.
  Set up Cloudflare Email Routing for `global.sales@shoppingmartglobal.com` to the
  previously chosen Gmail destination. Verify that destination and use Cloudflare's
  required DNS records; do not combine competing inbound MX configurations.
  [Cloudflare routing instructions](https://developers.cloudflare.com/email-service/configuration/email-routing-addresses/).
  Verify forwarding before relying on the sales mailbox. Resend's sending-domain
  verification and the Worker secret are separate requirements.

Before committing, stage the complete change set. The initial index omitted
new dependency/notification files and related API/form edits. A subsequent check
shows those files are now staged. The latest changes to `wrangler.jsonc` and this
checklist still need restaging. Preserve the manifest/lockfile, new migration,
scripts, Worker and client changes together. This check did not stage, commit or
push files; the staging changes occurred separately while the review was running.

After authentication, follow [the migration-first release order](quotation-delivery.md).
Do not enable automatic deployment from a Git push until the database migration,
mail configuration and target-account checks are complete. In the dashboard the
hostnames belong to the Worker under Settings → Domains & Routes; deploying the
custom-domain configuration is the equivalent CLI path. No remote configuration
or migration was changed by this check.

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

- [x] `npm run test:worker`: all 41 tests pass.
- [x] `npm run test:client`: all 12 form/store/API regression tests pass.
- [x] `npm run build`: production build succeeds and prerenders 21 public language URLs and a 404 page.
- [x] Build targets and Cloudflare assets directory agree.
- [x] No old brand/domain references remain in application text or configuration, apart from the external-resource exceptions below.
- [x] Clean install and dependency consistency check passed; official npm audit reports zero known vulnerabilities.
- [x] Local HTTP smoke checks and Worker dry-run packaging passed.
- [x] `git diff --check`: no whitespace errors.

## Before live launch — not verified or performed here

- [ ] Commit and push the restored files, including the four logos, tests, example environment file, and this checklist.
- [ ] Confirm the new domain's Cloudflare zone, apex and `www` DNS records, and HTTPS certificates.
- [ ] Configure redirects on the previous domain to the new domain, preserving paths and query strings.
- [ ] Provision `global.sales@shoppingmartglobal.com` and verify inbound mail delivery. Forward any previous public contact aliases as needed.
- [ ] Verify the sending domain with Resend and configure the provider's required DNS records.
- [ ] Configure `RESEND_API_KEY` for the `shoppingmart-global` Worker. Review remote overrides for `QUOTE_NOTIFICATION_FROM` and `QUOTE_NOTIFICATION_TO`; they must match the new mailbox.
- [ ] Apply additive D1 migration `0002_quote_delivery.sql` before deploying the updated Worker; review legacy uncertain notification rows.
- [ ] Configure notification-failure/backlog monitoring and verify the five-minute retry cron.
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
the latest local [security remediation](security-review-2026-12-16.md). The advisory
audit now passes; live account configuration still needs confirmation.
