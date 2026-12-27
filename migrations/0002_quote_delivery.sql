ALTER TABLE quote_requests ADD COLUMN submission_key_hash TEXT;
ALTER TABLE quote_requests ADD COLUMN submission_payload_hash TEXT;
CREATE UNIQUE INDEX idx_quote_submission_key ON quote_requests(submission_key_hash);

ALTER TABLE quote_requests ADD COLUMN notification_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE quote_requests ADD COLUMN notification_next_attempt_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE quote_requests ADD COLUMN notification_first_attempt_at INTEGER;
ALTER TABLE quote_requests ADD COLUMN notification_lease_until INTEGER;
ALTER TABLE quote_requests ADD COLUMN notification_lease_token TEXT;
CREATE INDEX idx_quote_notification_due ON quote_requests(notification_status, notification_next_attempt_at);

-- Legacy deliveries have no trustworthy retry history. Review them manually;
-- blindly resending could exceed the provider's idempotency retention window.
UPDATE quote_requests SET notification_status = 'review_required'
WHERE notification_status IN ('pending', 'failed', 'not_configured');
