# Predeployment review — 1 December 2026

For the latest checked dependency state and code findings, see the
[16 December security review](security-review-2026-12-16.md). The results below
describe the earlier review snapshot. Its dependency, retry and timeout findings
are now remediated locally; see [required migration and release order](quotation-delivery.md).

**Code Red: production release approval remains pending.** Local code, build,
SEO, and HTTP checks passed, but the dependency advisory audit, interactive
browser checks, and live domain/email configuration remain unverified. No
deployment, remote database operation, or real email was performed.

## Scope and evidence

Reviewed the local working tree, including the restored Global rebrand and
multilingual discovery changes: Angular routing/rendering, translations and
metadata, quotation form/store/API, Worker request validation, persistence,
notifications, response headers, migrations, retention, public assets, package
configuration, and launch documentation. This is a repository review with local
regression checks, not a penetration test of the deployed infrastructure.

| Check | Result |
| --- | --- |
| Worker regressions | 28 passed; includes real in-memory SQLite persistence/rollback/retention and mocked email transport |
| Client form/store regressions | 6 passed; current-value submission, reset, duplicate-submit guard, validation, draft handling, language |
| Production Angular build | Passed; 22 prerendered routes: 21 public URLs plus the error page |
| Initial bundle | 401.71 kB raw; 106.94 kB estimated transfer; below the 500 kB warning budget |
| Built-page SEO checks | All 21 language URLs passed metadata, canonicals, hreflang, schema/content, links, images and sitemap checks |
| Actual local Worker HTTP | All 21 public URLs, redirects, HEAD, sitemap, API method handling and real 404 responses passed |
| TypeScript application check | `tsc --noEmit -p tsconfig.app.json` passed |
| Translation key parity | EN/DE/FR each have 353 matching leaf keys |
| Manifest/lock consistency | Root dependencies and engines agree; inspected installed tool versions match the lockfile |
| Credential-pattern review | No private-key, AWS access-key, GitHub-token or Resend-token pattern matches in the 125 text files scanned |
| Production asset inspection | No source maps, TypeScript, SQL, private-key files or environment files found in the publish directory |
| Whitespace validation | `git diff --check` passed |
| Dependency advisories | **Incomplete:** official npm registry audit failed with `ENOTFOUND registry.npmjs.org`, including the escalated retry; this is not a zero-vulnerability result |

## Verified defects corrected

1. **Medium — stale enquiry submission:** the form submitted its 250 ms debounced
   preview snapshot. It now reads current form values at submission, including
   current consent. Successful resets emit validity changes, disabling the empty
   form. The store also rejects overlapping submissions.
2. **Medium — partial database writes:** inserting a quote and assigning its final
   reference were separate writes. They now run in one D1 batch. A regression
   test forces the second statement to fail and verifies no quotation remains.
   This uses Cloudflare's documented [transactional batch contract](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch).
3. **Medium — silently truncated enquiries:** the server now rejects oversized
   name, email, message and optional contact fields. Frontend length validation
   and translated feedback match those limits. Trimmed minimum lengths prevent
   whitespace-padded input from appearing valid before server rejection.
4. **Low — request parsing:** media type validation now checks the actual JSON
   media type and returns HTTP 415 when unsupported. Oversized streaming bodies
   are canceled and their reader locks released; the byte limit does not depend
   on the claimed Content-Length.
5. **Medium — misleading trade metadata:** existing market/category form controls
   were hidden, so submissions silently used EU/Consumer Goods defaults. Both
   selectors are now visible using the existing translated options.
6. **Low — draft reliability and data handling:** malformed saved timestamps are
   ignored; successful submissions clear the draft without first persisting a
   new personal-data copy. Removed the unused local submission-queue code. Failed
   submissions retain the draft for correction/retry.
7. **Low — language and accessibility:** quote metadata uses the selected page
   language. Closed language menus are hidden from keyboard focus through CSS
   visibility, and submission errors have an alert role.
8. **Operational — missed notifications:** an unconfigured notification provider
   now produces a non-personal diagnostic event, as failed delivery already did.
   Saved enquiries remain stored when notification fails.

The check gate now includes client regressions. Test bundling uses the already
installed/locked esbuild 0.28.1 as an explicit development dependency; no new
package version was downloaded. Node 22.23.1 is the validated development/build
baseline. The runtime Worker still uses its configured Cloudflare environment.

## Security controls inspected

- SQL values are bound parameters; quotation identity/timestamps/status are
  generated by the server. SQL-like enquiry text remains data in the SQLite test.
- Quote submission requires an allowed Global origin and a successful rate-limit
  check. Missing/failing rate-limit bindings fail closed. Origin checks are not
  authentication; this remains an intentionally public enquiry endpoint.
- Notification HTML escapes untrusted fields, targets the fixed Resend endpoint,
  and uses a bounded provider timeout. Tests mock transport and send no email.
- API responses use `no-store` and `noindex`; tested errors expose stable error
  codes instead of provider/database details. Reviewed Worker logs do not print
  enquiry payloads or credentials.
- Document responses configure CSP, frame denial, MIME-sniffing protection,
  referrer/permissions policies, and HTTPS HSTS. Scripts stay same-origin;
  inline styles remain permitted for the existing Angular styling approach.
- No application `innerHTML` injection, sanitizer bypass, `eval`, or dynamic
  function-construction sink was found. JSON-LD serialization escapes `<`.
- No visitor analytics or AI inference integration was added. External social
  services are links rather than embedded trackers in the reviewed source.

## Release requirements still open

- [ ] Run a successful `npm audit --package-lock-only` from a trusted environment
  with registry access, review findings, and remediate applicable vulnerabilities.
- [ ] Perform desktop/mobile browser checks: hydration and console/CSP errors,
  keyboard navigation, language switching, new selectors, form submission/reset,
  breadcrumbs, and layout. The Node form tests do not mount a browser DOM. Earlier
  interactive browser access was not approved, and it was not bypassed here.
- [ ] Confirm Cloudflare zone/DNS/TLS for apex and www, and old-domain redirects
  preserving paths and queries. The source does not configure the previous zone.
- [ ] Confirm the renamed Worker's D1 binding/schema, rate limiter, retention cron,
  and secrets. Existing D1 resource name `smexports` and ID are intentionally kept.
- [ ] Verify the new mailbox, inbound delivery, Resend sending-domain DNS and
  `RESEND_API_KEY`. A renamed Worker must not be assumed to inherit secrets.
- [ ] Complete an authorized end-to-end quote check in the target environment,
  verifying database persistence and sales notification delivery. Local mock
  transport cannot establish live delivery.
- [ ] Confirm the privacy notice's controller identity/contact details, processor
  agreements, transfer arrangements, and actual mailbox/provider retention.
  The code implements D1 cleanup for old queued enquiries; it does not enforce
  the notice's retention promise in a mailbox, provider account or backup.
- [ ] Review time-sensitive trade-agreement claims against the linked official
  sources before publication. Their current legal status was not verified in
  this technical review. GDPR/DSGVO or EU AI Act compliance is not established by
  these code checks; no runtime AI decision system was found in the reviewed app.
- [ ] Commit all intended files, including new/untracked source, tests, scripts,
  documentation and logos, before releasing. The working tree is not committed
  or pushed by this review.

## Remaining limits and Vorschlag

- Network retry after an uncertain quotation response can create another record;
  the browser overlap guard is not server-side request idempotency. **Vorschlag:**
  add a persisted idempotency key if retry-safe submission becomes necessary.
- Failed notifications are recorded but have no automatic retry queue.
  **Vorschlag:** define an operational review/retry process for failed/pending
  notifications so stored enquiries are not overlooked.
- Local draft data has no automatic expiration and can remain on shared devices
  until cleared or submitted. This is disclosed in the current policy.
  **Vorschlag:** agree a draft retention period or explicit save/clear controls.
- Desktop hero video assets remain large (14.42 MB WebM / 8.02 MB MP4). Existing
  small-screen, data-saver and reduced-motion checks avoid loading the decorative
  video in those cases. **Vorschlag:** optimize video after measuring real browser
  performance; build size alone does not establish Core Web Vitals.
- The existing LinkedIn URL is preserved until its replacement is confirmed.
  Visible branding/domain/email changes are Global; the checkout directory and
  external repository name are separate resources.

Reproduce the local gate using `npm run check`. For HTTP checks, run
`npm run preview` and then `npm run test:preview` against localhost. `npm run deploy`
now runs the advisory audit and code gate, but does not verify the open
infrastructure or browser requirements above.
