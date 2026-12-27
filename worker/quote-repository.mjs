import { createQuoteReferencePrefix } from "./quote-reference.mjs";
import { hashSubmission, SubmissionConflictError } from "./quote-idempotency.mjs";

export function buildStoredPayloadSummary(payload) {
  return {
    requestId: payload.requestId,
    schemaVersion: payload.schemaVersion,
    submittedAt: payload.submittedAt,
    source: payload.source,
    status: payload.status,
    trade: payload.trade,
    consent: payload.consent,
    metadata: payload.metadata,
  };
}

export async function insertQuoteRequest(db, payload, submissionKey = payload.requestId) {
  const { keyHash, payloadHash } = await hashSubmission(submissionKey, payload);
  const insertStatement = db
    .prepare(
      `INSERT INTO quote_requests (
        request_id,
        schema_version,
        submitted_at,
        source,
        status,
        full_name,
        email,
        company_name,
        preferred_contact,
        destination_market,
        product_category,
        shipment_size_code,
        shipment_size_label,
        message,
        consent_purpose,
        locale,
        user_agent,
        payload_json,
        notification_status, submission_key_hash, submission_payload_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(submission_key_hash) DO NOTHING`,
    )
    .bind(
      payload.requestId,
      payload.schemaVersion,
      payload.submittedAt,
      payload.source,
      payload.status,
      payload.contact.fullName,
      payload.contact.email,
      payload.contact.companyName,
      payload.contact.preferredContact,
      payload.trade.destinationMarket,
      payload.trade.productCategory,
      payload.trade.shipmentSize.code,
      payload.trade.shipmentSize.label,
      payload.enquiry.message,
      payload.consent.purpose,
      payload.metadata.locale,
      null,
      JSON.stringify(buildStoredPayloadSummary(payload)),
      "pending", keyHash, payloadHash,
    );
  const referencePrefix = createQuoteReferencePrefix(payload.submittedAt);
  const finalizeStatement = db.prepare(
    `UPDATE quote_requests
     SET request_id = ? || printf('%06d', id),
         payload_json = json_set(payload_json, '$.requestId', ? || printf('%06d', id)),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE request_id = ?`,
  ).bind(referencePrefix, referencePrefix, payload.requestId);

  const receiptStatement = db.prepare(
    `SELECT request_id, submitted_at, status, submission_payload_hash
     FROM quote_requests WHERE submission_key_hash = ?`,
  ).bind(keyHash);
  // A unique key and a transactional batch also protect simultaneous retries.
  const [insertResult, , receiptResult] = await db.batch([insertStatement, finalizeStatement, receiptStatement]);
  const receipt = receiptResult.results[0];
  if (!receipt) throw new Error("missing_submission_receipt");
  if (receipt.submission_payload_hash !== payloadHash) throw new SubmissionConflictError();
  return {
    ...payload,
    requestId: receipt.request_id,
    submittedAt: receipt.submitted_at,
    status: receipt.status,
    replayed: insertResult.meta.changes === 0,
  };
}

export async function deleteExpiredQuoteRequests(db, retentionDays) {
  const result = await db
    .prepare(
      `DELETE FROM quote_requests
       WHERE status = 'queued'
         AND datetime(created_at) < datetime('now', ?)`,
    )
    .bind(`-${retentionDays} days`)
    .run();

  return result.meta?.changes ?? 0;
}
