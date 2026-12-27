import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import worker from './index.mjs';
import { createTestDatabase, validQuotePayload } from './test-support.mjs';
import { insertQuoteRequest } from './quote-repository.mjs';
import { deliverQuoteNotification, retryQuoteNotifications, NOTIFICATION_RETRY_WINDOW_MS } from './quote-notifications.mjs';

async function setup(t) {
  const { db, sqlite } = createTestDatabase(t);
  t.mock.method(console, 'error', () => {});
  const payload = await insertQuoteRequest(db, validQuotePayload());
  const env = { QUOTE_DB: db, RESEND_API_KEY: 'test-only', QUOTE_NOTIFICATION_FROM: 'sender@example.com', QUOTE_NOTIFICATION_TO: 'sales@example.com' };
  const row = () => sqlite.prepare('SELECT * FROM quote_requests').get();
  return { sqlite, env, payload, row };
}

test('failed notifications retry only when due using the identical provider key and body', async (t) => {
  const { env, payload, row } = await setup(t);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requests.push(options);
    return new Response('{}', { status: requests.length === 1 ? 503 : 200 });
  });
  const now = Date.now();
  await deliverQuoteNotification(env, payload.requestId, now);
  assert.equal(row().notification_status, 'failed');
  assert.equal(row().notification_attempts, 1);
  await retryQuoteNotifications(env, now + 59_000);
  assert.equal(requests.length, 1);
  await retryQuoteNotifications(env, now + 60_000);
  assert.equal(row().notification_status, 'sent');
  assert.equal(row().notification_attempts, 2);
  assert.equal(requests[0].headers['Idempotency-Key'], payload.requestId);
  assert.equal(requests[1].headers['Idempotency-Key'], payload.requestId);
  assert.equal(requests[0].body, requests[1].body);
  await retryQuoteNotifications(env, now + 120_000);
  assert.equal(requests.length, 2);
});

test('missing configuration preserves pending work without consuming attempts', async (t) => {
  const { env, payload, row } = await setup(t);
  const sends = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  await deliverQuoteNotification({ ...env, RESEND_API_KEY: '' }, payload.requestId);
  assert.equal(row().notification_status, 'pending');
  assert.equal(row().notification_attempts, 0);
  assert.equal(row().notification_first_attempt_at, null);
  await retryQuoteNotifications(env);
  assert.equal(row().notification_status, 'sent');
  assert.equal(sends.mock.callCount(), 1);
});

test('a delivery lease prevents overlapping sends and recovers after interruption', async (t) => {
  const { env, sqlite, payload, row } = await setup(t);
  const sends = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  const now = Date.now();
  sqlite.prepare("UPDATE quote_requests SET notification_status = 'sending', notification_attempts = 1, notification_first_attempt_at = ?, notification_lease_until = ?, notification_lease_token = 'interrupted'").run(now, now + 120_000);
  await deliverQuoteNotification(env, payload.requestId, now);
  assert.equal(sends.mock.callCount(), 0);
  await Promise.all([deliverQuoteNotification(env, payload.requestId, now + 120_001), deliverQuoteNotification(env, payload.requestId, now + 120_001)]);
  assert.equal(sends.mock.callCount(), 1);
  assert.equal(row().notification_status, 'sent');
  assert.equal(row().notification_attempts, 2);
});

test('permanent provider rejection is flagged for review without automatic resend', async (t) => {
  const { env, payload, row } = await setup(t);
  const sends = t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 422 }));
  const now = Date.now();
  await deliverQuoteNotification(env, payload.requestId, now);
  assert.equal(row().notification_status, 'review_required');
  await retryQuoteNotifications(env, now + 600_000);
  assert.equal(sends.mock.callCount(), 1);
});

test('bounded backoff stops after eight attempts and never resends outside the provider key window', async (t) => {
  const { env, sqlite, payload, row } = await setup(t);
  const sends = t.mock.method(globalThis, 'fetch', async () => { throw new Error('transport failed'); });
  let now = Date.now();
  for (let attempt = 1; attempt <= 8; attempt++) {
    await deliverQuoteNotification(env, payload.requestId, now);
    assert.equal(row().notification_attempts, attempt);
    assert.equal(row().notification_next_attempt_at - now, Math.min(3_600_000, 60_000 * 2 ** (attempt - 1)));
    now = row().notification_next_attempt_at;
  }
  assert.equal(row().notification_status, 'review_required');
  await retryQuoteNotifications(env, now);
  assert.equal(sends.mock.callCount(), 8);
  sqlite.prepare("UPDATE quote_requests SET notification_status = 'failed', notification_attempts = 1, notification_next_attempt_at = 0, notification_first_attempt_at = ?").run(now - NOTIFICATION_RETRY_WINDOW_MS);
  await retryQuoteNotifications(env, now);
  assert.equal(row().notification_status, 'review_required');
  assert.equal(sends.mock.callCount(), 8);
});

test('a provider success followed by a database acknowledgement failure reuses the delivery key', async (t) => {
  const { env, sqlite, payload, row } = await setup(t);
  const sent = new Set();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requests.push(options.headers['Idempotency-Key']);
    sent.add(options.headers['Idempotency-Key']);
    return new Response('{}');
  });
  sqlite.exec("CREATE TRIGGER fail_ack BEFORE UPDATE OF notification_status ON quote_requests WHEN NEW.notification_status = 'sent' BEGIN SELECT RAISE(ABORT, 'ack failed'); END;");
  const now = Date.now();
  await assert.rejects(deliverQuoteNotification(env, payload.requestId, now), /ack failed/);
  assert.equal(row().notification_status, 'sending');
  sqlite.exec('DROP TRIGGER fail_ack');
  await retryQuoteNotifications(env, now + 120_001);
  assert.deepEqual(requests, [payload.requestId, payload.requestId]);
  assert.equal(sent.size, 1);
  assert.equal(row().notification_status, 'sent');
});

test('the additive migration preserves legacy enquiries and flags uncertain notifications', (t) => {
  const { sqlite } = createTestDatabase(t, { legacy: true });
  sqlite.exec(`INSERT INTO quote_requests (request_id, schema_version, submitted_at, source, full_name, email, destination_market, product_category, shipment_size_code, shipment_size_label, message, consent_purpose, locale, payload_json)
    VALUES ('SMG-LEGACY', 'quote-request.v1', '2026-01-01', 'website-quote-form', 'Legacy Buyer', 'legacy@example.com', 'European Union', 'Textiles', 'sample', 'Samples', 'Preserve this enquiry', 'quotation-follow-up', 'en', '{}');`);
  sqlite.exec(readFileSync(new URL('../migrations/0002_quote_delivery.sql', import.meta.url), 'utf8'));
  const row = sqlite.prepare('SELECT * FROM quote_requests').get();
  assert.equal(row.full_name, 'Legacy Buyer');
  assert.equal(row.message, 'Preserve this enquiry');
  assert.equal(row.notification_status, 'review_required');
  assert.equal(row.notification_attempts, 0);
  assert.equal(row.submission_key_hash, null);
});

test('notification cron dispatches durable work without running retention', async (t) => {
  const { env, sqlite, row } = await setup(t);
  sqlite.exec("UPDATE quote_requests SET created_at = '2000-01-01'");
  t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  const tasks = [];
  worker.scheduled({ cron: '*/5 * * * *' }, env, { waitUntil: task => tasks.push(task) });
  await Promise.all(tasks);
  assert.equal(row().notification_status, 'sent');
});

test('old Worker writes after migration remain for review without automatic delivery', async (t) => {
  const { env, sqlite, payload, row } = await setup(t);
  const sends = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  // The previous Worker can still accept enquiries between migration and release.
  sqlite.exec("UPDATE quote_requests SET submission_key_hash = NULL, submission_payload_hash = NULL, notification_status = 'not_configured'");
  await deliverQuoteNotification(env, payload.requestId);
  assert.equal(sends.mock.callCount(), 0);
  await retryQuoteNotifications(env);
  assert.equal(row().notification_status, 'review_required');
  assert.equal(row().notification_attempts, 0);
  // Even a late status update from that old Worker must not make it retryable.
  sqlite.exec("UPDATE quote_requests SET notification_status = 'failed'");
  await retryQuoteNotifications(env);
  assert.equal(row().notification_status, 'review_required');
  assert.equal(sends.mock.callCount(), 0);
});
