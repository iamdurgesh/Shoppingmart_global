# Quotation submission and notification recovery

The browser keeps a UUID submission key and a SHA-256 content fingerprint alongside
its existing saved draft. An unchanged retry reuses the key, including after a
reload when browser storage is available. Successful submission removes the key
and matching draft. Blocked storage permits in-memory retries only. A changed
form creates a new submission. These values remain on the device until completion
or browser storage is cleared, as with the existing draft.

The API requires the key in `Idempotency-Key`. It stores a hash of that key with a
unique constraint and a hash of the normalized request. In one D1 transaction it
inserts/finalizes the quotation and reads the receipt. An identical retry returns
HTTP 200 and the original reference; a new submission returns HTTP 201. Reusing
a key for different content returns HTTP 409 without returning customer data.
Origins, request limits and rate limiting still apply to retries. Idempotency
lasts while the quotation row exists; the existing retention policy still applies.

The browser stops waiting after 20 seconds and permits an unchanged retry. A
request timeout does not establish whether the server saved the enquiry. The
notification provider has a separate ten-second request deadline.

## Notification lifecycle

Notification state lives on the quotation row; there is no second persisted copy
of customer contact or message data. The route starts delivery in `waitUntil`
after persistence. A five-minute cron recovers due pending/failed work and
interrupted deliveries. Each run processes at most 20 rows. Delivery claims use
an atomic update and a two-minute lease. A lease token prevents an older attempt
from overwriting the state of its replacement.

Transient network errors and provider HTTP 408/409/429/5xx responses retry with
exponential backoff (one minute initially, capped at one hour), up to eight total
attempts. Other provider failures require review. Missing configuration leaves
work pending without consuming attempts. The daily retention cron remains separate.

Every provider attempt uses the saved quotation reference as its idempotency key.
[Resend retains these keys for 24 hours](https://resend.com/docs/dashboard/emails/idempotency-keys).
Automatic retry stops after 23 hours from the first attempt, including uncertain
delivery after a crash. This protects against resending beyond that retention
window; it is not an unlimited exactly-once delivery guarantee. Keep sender and
recipient settings stable while deliveries are pending: changed request content
can cause the provider to reject reuse of its key.

A provider success marks `sent`, meaning the provider accepted the request; it
does not prove inbox arrival. Exhausted, expired or permanently rejected deliveries
become `review_required`. The processor emits non-personal diagnostics:

- `quote.notification_failed`: a delivery is scheduled to retry.
- `quote.notification_not_configured`: required notification settings are missing.
- `quote.notification_review_required` / `quote.notification_review_backlog`: operator review is needed.
- `quote.notification_processing_failed` / `quote.notification_retry_job_failed`: processing needs investigation.

Monitor these events and counts in the target Cloudflare account. Alert routing is
an account configuration step and has not been configured by this code change.
Check Resend delivery history and the sales mailbox before manually resending
`review_required` records. Do not blindly reset their timestamps or attempts: an
uncertain earlier attempt may already have delivered. Review customer details only
through authorized account access; do not copy them into logs, issues or the repo.

## Release order

1. Use Node 22.23.1 or later 22.x. Run `npm ci --ignore-scripts --no-fund --no-audit`,
   then `npm run audit:deps` and `npm run check`. Commit the manifest and lockfile
   together with the source, tests and migrations. The audit checks the official
   npm registry and fails for any reported severity or an audit failure.
2. Confirm the intended Cloudflare account and existing `smexports` D1 binding.
   Before deploying this Worker, apply the additive migration with
   `npx --no-install wrangler d1 migrations apply smexports --remote` in that
   verified environment. This is a remote write and was **not run** during these
   fixes. Follow the team's database backup/recovery procedure first.
3. Migration `0002_quote_delivery.sql` preserves enquiries and existing references.
   Legacy pending/failed/unconfigured notifications become `review_required`
   because their delivery history cannot establish a safe retry window. Review
   that backlog; the migration intentionally does not resend old mail.
4. Confirm `RESEND_API_KEY`, verified sender, recipient forwarding and both cron
   schedules for `shoppingmart-global`. The renamed Worker must not be assumed
   to inherit secrets. Configure monitoring for the events above.
5. After domain/TLS and browser checks, use `npm run deploy`; it runs the audit,
   dependency consistency check, regressions, production build and SEO checks
   before Wrangler. It does not apply remote migrations or validate DNS/mail.
6. Perform an authorized end-to-end check in the target environment: one stored
   quotation, the same receipt on an unchanged retry, and confirmed inbox delivery.
   Retain migration 0002 when rolling back application code; do not drop columns
   or delete enquiries as a rollback shortcut.

Node/SQLite and HTTP-mock tests cover duplicate requests, key conflicts, migration
preservation, backoff/leases, provider failure, interrupted acknowledgement,
timeouts and cleanup. They send no real emails and do not certify live delivery
or browser rendering.
