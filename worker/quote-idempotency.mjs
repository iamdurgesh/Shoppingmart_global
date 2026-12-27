export class SubmissionConflictError extends Error {}

export function readSubmissionKey(request) {
  const key = request.headers.get('Idempotency-Key');
  return key && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)
    ? key.toLowerCase() : null;
}

async function sha256(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function hashSubmission(key, payload) {
  const [keyHash, payloadHash] = await Promise.all([
    sha256(key),
    sha256(JSON.stringify([payload.contact, payload.trade, payload.enquiry, payload.consent, payload.metadata])),
  ]);
  return { keyHash, payloadHash };
}
