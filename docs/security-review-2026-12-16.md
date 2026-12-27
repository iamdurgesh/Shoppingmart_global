# Security and code review — 16 December 2026

**Initial review: Code Red.** The reviewed commit had vulnerable dependencies,
an inconsistent installed tree, and quotation reliability gaps. See the remediation
section below for the subsequent fixes; live deployment readiness remains unverified.

Reviewed commit: `63c6df0` (`Merge branch 'main' into develop2`). The working tree
was clean at the start. The initial review changed documentation only. Subsequent remediation changes
code and dependencies locally; it does not deploy, change DNS or access customer records.

## Follow-up verification — 24 December 2026

A fresh official npm audit identified one new high-severity advisory in the
pinned development dependency `parse5` 8.0.1 (GHSA-wp8c-jm64-5g84). Updated the
manifest and lockfile to patched **8.1.1**, with lifecycle scripts disabled.
The subsequent audit reports **zero known dependency vulnerabilities**. This
finding demonstrates why the earlier zero-advisory result was time-specific.

`npm run check` passed after the update: dependency consistency, **41 Worker
and 12 client tests**, production build and SEO validation for 21 public pages.
The initial bundle remains 453.97 kB raw / 116.54 kB estimated transfer.

The expanded local credential scan found no matches in **133 current text files**
or **427 text blobs from locally reachable Git history**. It checked private-key
headers, common AWS/GitHub/Resend/Slack/Stripe/Google credential formats,
credential URLs and suspicious quoted credential assignments. Five historical
media blobs above 5 MB were excluded; binary content was not inspected for
embedded secrets. A bounded scan of commit messages and remote URLs also found
no credential-pattern matches. No non-example root environment files were present.
No tracked/untracked commit candidates violated the environment/build/cache
exclusions. The rebuilt publish output had **38 text files**, no matching key
patterns or `RESEND_API_KEY` marker, and no source maps, SQL, TypeScript, private
key or environment files.

The Resend key is read from the server-side Worker environment and is not passed
to the browser. Source review confirms parameterized SQL, escaped email HTML,
fail-closed rate limiting, input limits, restricted origins, security headers,
bounded retries/timeouts and non-personal notification diagnostics remain in place.

These are bounded repository checks, not proof that a key has never been leaked
or used elsewhere. Remote-only/deleted history, provider access/audit logs,
account permissions, deployed secrets and live infrastructure were not inspected.
No real key was tested against a provider, and no deployment or real email was
performed. The working-tree fixes still need committing and the documented
migration/live checks remain required before launch.

Static prerendering, lazy page loading, hashed asset caching and image/video
loading controls are present. Performance is not fully certified: the desktop
hero files are approximately 14.4 MB WebM and 8.0 MB MP4, and real-browser Core
Web Vitals have not been measured in this follow-up.

## Remediation in this working tree

All six findings below have code fixes. Angular framework/compiler are now
22.3.3, CLI/build/SSR 22.3.1, with compatible TypeScript 6 and a regenerated lockfile.
The official npm lockfile audit reports **0 known vulnerabilities**. The deployment
command requires a successful advisory audit and all code checks; dependency
verification detects manifest/lock/installed-version disagreement.

Quotation submissions now use persistent keys, atomic uniqueness and conflict
validation. Browser requests have a 20-second deadline with retry guidance in
EN/DE/FR. Notification state supports scheduled recovery, bounded retries and
leased delivery. Invalid supplied trade selections return HTTP 422.

Migration `0002_quote_delivery.sql` is additive and must be applied before the new
Worker is released. Existing uncertain notifications require operator review.
See [quotation delivery and release order](quotation-delivery.md) for migration,
monitoring and provider-idempotency limits. No remote migration, deployment or
real email was performed. Live infrastructure and browser approval remain open.

Validation of the remediated working tree:

- Clean `npm ci --ignore-scripts --no-fund --no-audit` completed successfully.
- Manifest, lockfile and installed dependencies agree; npm's dependency-tree check passes.
- `npm run check`: **41 Worker tests and 12 client tests passed**; production
  build prerendered 22 routes and SEO checks passed for all 21 public language URLs.
- Initial production bundle: **453.97 kB raw / 116.54 kB estimated transfer**,
  below the configured 500 kB warning threshold.
- Wrangler `deploy --dry-run` successfully packaged the Worker and recognized its
  asset, D1 and rate-limit bindings. This did not deploy anything.
- Local Worker HTTP checks passed for all public pages, canonical headers,
  trailing-slash redirects, HEAD, sitemap, API method policy and real 404 responses.
  The temporary local server was stopped after testing.
- EN/DE/FR dictionaries have **355 matching leaf keys**.
- Credential-pattern scan of **133 tracked/untracked text files** found no matches
  for the bounded patterns listed in the original review. Publish output contained
  no source maps, TypeScript, SQL, private-key or environment files.
- `git diff --check` passed.

The findings and initial measurements below are retained as historical evidence
from the reviewed commit; their old line numbers and counts describe that snapshot.

## Findings, ordered by priority

### 1. High — known vulnerable dependencies remain in the release lockfile

The successful official npm audit of `package-lock.json` reports **52 affected
package entries: 5 critical, 22 high, 23 moderate, and 2 low**. Entries include
packages affected through dependencies, so this is not a count of 52 distinct
exploits. All five critical entries are marked development-only: `@angular/build`,
`cross-spawn`, `piscina`, `proxy-addr`, and `tar`.

High-severity entries also include Angular packages in application dependencies.
`package.json` lines 24–32 and the lockfile still select Angular 21.2.17. The
previous local security updates are absent from this committed snapshot.

Angular's official advisories include an
[i18n event-handler XSS issue](https://github.com/angular/angular/security/advisories/GHSA-jj27-h5hq-8x99)
affecting this version and a
[directive host-binding sanitization bypass](https://github.com/angular/angular/security/advisories/GHSA-hh8m-fm6v-7cvg).
The i18n advisory requires a vulnerable template pattern and attacker-influenced
translations; the reviewed app uses Transloco. Version exposure does not establish
that an attacker can exploit this particular app. No such exploit was demonstrated.
The app is statically prerendered; server-rendering advisories also require an
assessment of build-time versus production runtime exposure.

**Vorschlag:** update compatible Angular framework/compiler and build-tool
versions together, regenerate and commit the lockfile, review remaining advisories,
and test from a clean install. The audit suggests 21.2.27 for several framework
packages; it suggests a major CLI/build upgrade for some dependency paths. Do not
apply `npm audit fix --force` without assessing that migration.

### 2. High — local test results do not represent the committed dependencies

| Package | Locked | Installed during this review |
| --- | --- | --- |
| `@angular/core` | 21.2.17 | 21.2.26 |
| `@angular/cli` | 21.2.17 | 21.2.31 |
| `@angular/ssr` | 21.2.17 | 21.2.31 |
| `wrangler` | 4.105.0 | 4.169.1 |

A CI runner using `npm ci` would install the older locked versions. Passing tests
against the newer local installation cannot establish a reproducible release.

Also, `package.json:14` runs `check` and then deploys without an advisory check.
The earlier deployment audit gate is absent. A successful compile alone would
allow these known vulnerable locked dependencies through the release command.

**Vorschlag:** align manifest, lockfile and installed packages; run the release
checks in a clean environment; restore an explicit dependency audit gate that
fails on the agreed severity threshold and on audit/network failure.

### 3. Medium — retrying a saved quotation creates duplicates

Evidence: `worker/quote-validation.mjs:138` generates a new server ID for every
request, regardless of any client request ID. `worker/quote-route.mjs:73` always
inserts a new quotation. `src/app/services/quote-enquiry.service.ts:183` also
generates a fresh client ID when a draft is submitted again.

A local reproduction used the production route and real in-memory SQLite, with
email transport mocked. Two identical requests carrying the same client ID both
returned HTTP 201, created **two rows with different final references**, and
triggered **two mocked notification calls**.

This matters when the server saves a quote but the response is lost, then the
buyer retries. The store's overlap guard only protects one in-flight store
instance. The notification provider's idempotency key uses the newly generated
reference, so it does not deduplicate this scenario either.

**Vorschlag:** persist a bounded client submission key across retries, enforce
uniqueness atomically in D1, and return the existing result for an identical
retry. Reject reuse with a different payload. Avoid logging the payload or
returning stored personal data to someone who only has a key.

### 4. Medium — failed notifications have no recovery path

Evidence: `worker/quote-route.mjs:79` attempts delivery once. A failed or absent
provider is logged, notification status is stored, and the endpoint still returns
HTTP 201 at line 89. Existing regression coverage confirms that failed delivery
keeps the quotation in D1. The scheduled task in `worker/index.mjs:78` performs
retention cleanup only; no retry processor was found.

HTTP 201 correctly acknowledges persistence. The operational risk is that the
sales team may not see that stored enquiry if it relies on email and does not
monitor unsuccessful notifications.

**Vorschlag:** add a durable notification outbox/retry mechanism and operational
alerts. Reuse the saved quote reference for delivery idempotency, distinguish
permanent configuration failures, and bound retry count and backoff.

### 5. Medium — an unanswered HTTP request can leave the form submitting

Evidence: `src/app/services/quote-request-api.service.ts:20` posts without an
application-level timeout. `quote-request.store.ts:35` awaits the first response
and only changes its submitting state when the observable resolves or errors.
The form disables its fields and submit button while that state is active.

If a connection remains open without a response or error, there is no application
deadline to restore the form. The Worker's ten-second Resend timeout only bounds
the provider call; it does not bound the browser request or database operations.

**Vorschlag:** add a bounded client timeout with a clear recovery state. Coordinate
this with server-side idempotency because a browser timeout does not prove that
the server failed to save the quotation. This finding is from code inspection;
a real browser network-stall test was not performed.

### 6. Low — invalid trade selections silently become valid defaults

Evidence: `worker/quote-validation.mjs:150` and the shipment-size helper default
unrecognized values instead of rejecting them. A local normalization check sent
`INVALID` for market, category and shipment code; validation accepted it and
produced `European Union`, `Consumer Goods`, and `sample`.

This can misclassify requests from a stale or faulty client. The current browser
select controls normally supply allowed values, so this is API data integrity
rather than a demonstrated browser exploit.

**Vorschlag:** distinguish omitted optional values from explicitly invalid
selections; return HTTP 422 for supplied values outside the allowed sets.

## Checks completed

- Worker tests: **28 passed, 0 failed**. Includes SQL parameterization, atomic
  rollback, retention, origin/rate-limit failure handling, request-size checks,
  escaped notification HTML, redirects and cache/indexing behavior.
- Client tests: **6 passed, 0 failed**, using the installed dependency versions
  listed above. Includes immediate submit/reset, overlap guard and draft handling.
- TypeScript application check: passed against the installed dependencies.
- Duplicate-submission reproduction: two stored rows and two mocked notifications.
- Invalid-trade reproduction: explicitly invalid values silently defaulted.
- Tracked-file credential-pattern scan: **126 text files**, no matching private
  keys, AWS access-key IDs, GitHub tokens or Resend tokens. No tracked real
  environment files or common private-key/database file types were found. This
  bounded scan is not a guarantee that all secret formats or Git history are clean.
- Reviewed security controls: SQL parameters, escaped email HTML, fixed provider
  endpoint, strict origin allowlist, fail-closed rate limiting, request byte and
  field limits, no-store API responses, document CSP and framing restrictions.
- No application `innerHTML`, sanitizer-bypass, `eval`, or dynamic-function sink
  appeared in the targeted source scan.
- `git diff --check`: passed before this report was added.

No live quotation was submitted and no email was sent. The only external checks
were the official npm advisory endpoint and the two official Angular advisories.
Cloudflare accounts, production logs, DNS, live delivery, browser behavior and
legal/organizational compliance were not reverified in this review. A fresh
production build or clean-install certification was not claimed for the older
locked dependency tree.

## Release decision

The six source findings are addressed by the remediation above. Apply the new
migration and complete the live domain, authentication, notification monitoring,
email and browser checklist before release. Their current status cannot be
inferred from local checks.
