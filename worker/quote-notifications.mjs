import { isQuoteNotificationConfigured, sendQuoteNotification } from './quote-email.mjs';

export const MAX_NOTIFICATION_ATTEMPTS = 8;
// Resend retains idempotency keys for 24 hours. Stop earlier on uncertain sends.
export const NOTIFICATION_RETRY_WINDOW_MS = 23 * 60 * 60 * 1000;
const LEASE_MS = 2 * 60 * 1000;

function notificationPayload(row) {
  const summary = JSON.parse(row.payload_json);
  return {
    ...summary,
    requestId: row.request_id,
    submittedAt: row.submitted_at,
    contact: { fullName: row.full_name, email: row.email, companyName: row.company_name, preferredContact: row.preferred_contact },
    enquiry: { message: row.message },
  };
}

export async function deliverQuoteNotification(env, requestId, now = Date.now()) {
  if (!isQuoteNotificationConfigured(env)) {
    console.error('quote.notification_not_configured');
    return;
  }
  const token = crypto.randomUUID();
  const row = await env.QUOTE_DB.prepare(
    `UPDATE quote_requests
     SET notification_status = 'sending', notification_attempts = notification_attempts + 1,
         notification_first_attempt_at = COALESCE(notification_first_attempt_at, ?),
         notification_lease_until = ?, notification_lease_token = ?
     WHERE request_id = ? AND submission_key_hash IS NOT NULL AND notification_attempts < ?
       AND (notification_first_attempt_at IS NULL OR notification_first_attempt_at > ?)
       AND ((notification_status IN ('pending', 'failed', 'not_configured') AND notification_next_attempt_at <= ?)
         OR (notification_status = 'sending' AND notification_lease_until <= ?))
     RETURNING *`,
  ).bind(now, now + LEASE_MS, token, requestId, MAX_NOTIFICATION_ATTEMPTS, now - NOTIFICATION_RETRY_WINDOW_MS, now, now).first();
  if (!row) return;

  let delivery;
  try {
    delivery = await sendQuoteNotification(env, notificationPayload(row));
  } catch {
    delivery = 'failed';
  }
  const terminal = delivery === 'rejected' || row.notification_attempts >= MAX_NOTIFICATION_ATTEMPTS;
  const status = delivery === 'sent' ? 'sent' : terminal ? 'review_required' : 'failed';
  const delay = Math.min(60 * 60 * 1000, 60 * 1000 * 2 ** (row.notification_attempts - 1));
  await env.QUOTE_DB.prepare(
    `UPDATE quote_requests SET notification_status = ?, notification_next_attempt_at = ?,
       notification_lease_until = NULL, notification_lease_token = NULL,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE request_id = ? AND notification_lease_token = ?`,
  ).bind(status, now + delay, requestId, token).run();
  if (status !== 'sent') console.error(`quote.notification_${status}`);
}

export async function retryQuoteNotifications(env, now = Date.now()) {
  const startedAt = Date.now();
  const expired = await env.QUOTE_DB.prepare(
    `UPDATE quote_requests SET notification_status = 'review_required',
       notification_lease_token = NULL, notification_lease_until = NULL
     WHERE notification_status IN ('pending', 'failed', 'not_configured', 'sending')
       AND (notification_lease_until IS NULL OR notification_lease_until <= ?)
       AND (submission_key_hash IS NULL OR notification_attempts >= ? OR notification_first_attempt_at <= ?)`,
  ).bind(now, MAX_NOTIFICATION_ATTEMPTS, now - NOTIFICATION_RETRY_WINDOW_MS).run();
  if (expired.meta.changes) console.error('quote.notification_review_required', { count: expired.meta.changes });

  if (!isQuoteNotificationConfigured(env)) {
    console.error('quote.notification_not_configured');
    return;
  }
  const due = await env.QUOTE_DB.prepare(
    `SELECT request_id FROM quote_requests
     WHERE submission_key_hash IS NOT NULL
       AND ((notification_status IN ('pending', 'failed', 'not_configured') AND notification_next_attempt_at <= ?)
        OR (notification_status = 'sending' AND notification_lease_until <= ?))
     ORDER BY notification_next_attempt_at, id LIMIT 20`,
  ).bind(now, now).all();
  for (const row of due.results) {
    // Start each lease at claim time, even when earlier provider calls were slow.
    await deliverQuoteNotification(env, row.request_id, now + Date.now() - startedAt).catch(() => {
      // An unfinished lease can be recovered by the next scheduled run.
      console.error('quote.notification_processing_failed');
    });
  }
  const review = await env.QUOTE_DB.prepare(
    `SELECT COUNT(*) AS count FROM quote_requests WHERE notification_status = 'review_required'`,
  ).bind().first();
  if (review.count) console.error('quote.notification_review_backlog', { count: review.count });
}
