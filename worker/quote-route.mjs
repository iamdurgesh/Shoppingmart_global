import { jsonResponse } from "./http.mjs";
import { deliverQuoteNotification } from "./quote-notifications.mjs";
import { readSubmissionKey, SubmissionConflictError } from "./quote-idempotency.mjs";
import { insertQuoteRequest } from "./quote-repository.mjs";
import { normalizeQuotePayload, parseJsonRequest } from "./quote-validation.mjs";

const ALLOWED_ORIGINS = new Set([
  "https://shoppingmartglobal.com",
  "https://www.shoppingmartglobal.com",
]);

function hasAllowedOrigin(request) {
  const origin = request.headers.get("Origin");
  return origin !== null && ALLOWED_ORIGINS.has(origin);
}

async function isWithinRateLimit(request, env) {
  if (!env.QUOTE_RATE_LIMITER) {
    console.error("quote.rate_limiter_not_configured");
    return null;
  }

  const clientAddress = request.headers.get("CF-Connecting-IP") ?? "unknown-client";
  return env.QUOTE_RATE_LIMITER.limit({ key: clientAddress });
}

export async function handleQuoteRequest(request, env, context) {
  if (request.method === "OPTIONS") {
    return jsonResponse(request, {}, { status: 204 });
  }

  if (request.method !== "POST") {
    return jsonResponse(request, { error: "method_not_allowed" }, { status: 405, headers: { Allow: "POST, OPTIONS" } });
  }

  if (!hasAllowedOrigin(request)) {
    return jsonResponse(request, { error: "forbidden_origin" }, { status: 403 });
  }

  const rateLimit = await isWithinRateLimit(request, env).catch(() => null);

  if (!rateLimit) {
    return jsonResponse(request, { error: "rate_limiter_unavailable" }, { status: 503 });
  }

  if (!rateLimit.success) {
    return jsonResponse(
      request,
      { error: "rate_limit_exceeded" },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  if (!env.QUOTE_DB) {
    console.error("quote.database_not_configured");
    return jsonResponse(request, { error: "database_not_configured" }, { status: 503 });
  }

  const parsed = await parseJsonRequest(request);

  if (parsed.error) {
    return jsonResponse(request, { error: parsed.error }, { status: parsed.error === "payload_too_large" ? 413 : parsed.error === "unsupported_media_type" ? 415 : 400 });
  }

  const normalized = normalizeQuotePayload(parsed.body);

  if (normalized.errors) {
    return jsonResponse(request, { error: "validation_failed", fields: normalized.errors }, { status: 422 });
  }

  const submissionKey = readSubmissionKey(request);
  if (!submissionKey) {
    return jsonResponse(request, { error: "invalid_submission_key" }, { status: 400 });
  }

  let storedPayload;

  try {
    storedPayload = await insertQuoteRequest(env.QUOTE_DB, normalized.payload, submissionKey);
  } catch (error) {
    if (error instanceof SubmissionConflictError) {
      return jsonResponse(request, { error: "submission_key_reused" }, { status: 409 });
    }
    console.error("quote.database_write_failed");
    return jsonResponse(request, { error: "database_write_failed" }, { status: 500 });
  }

  const notification = deliverQuoteNotification(env, storedPayload.requestId).catch(() => {
    console.error("quote.notification_processing_failed");
  });
  if (context?.waitUntil) context.waitUntil(notification);
  else await notification;

  return jsonResponse(
    request,
    {
      requestId: storedPayload.requestId,
      savedAt: storedPayload.submittedAt,
      status: storedPayload.status,
    },
    { status: storedPayload.replayed ? 200 : 201 },
  );
}
