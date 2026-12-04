import assert from "node:assert/strict";
import test from "node:test";

import { handleQuoteRequest } from "./quote-route.mjs";
import { createTestDatabase, validQuoteInput } from "./test-support.mjs";

function createRequest(origin = "https://shoppingmartglobal.com") {
  return new Request("https://shoppingmartglobal.com/api/quote-requests", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
    },
    body: "{}",
  });
}

test("rejects quote submissions from an unapproved origin", async () => {
  const response = await handleQuoteRequest(createRequest("https://example.com"), {});

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "forbidden_origin" });
});

test("rejects quote submissions after the client rate limit is reached", async () => {
  const env = {
    QUOTE_RATE_LIMITER: {
      limit: async () => ({ success: false }),
    },
  };
  const response = await handleQuoteRequest(createRequest(), env);

  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
  assert.deepEqual(await response.json(), { error: "rate_limit_exceeded" });
});

test("rejects non-POST methods", async () => {
  const request = new Request("https://shoppingmartglobal.com/api/quote-requests");
  const response = await handleQuoteRequest(request, {});

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "POST, OPTIONS");
});

test("fails closed when rate limiting is unavailable and rejects absent origins", async (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal((await handleQuoteRequest(createRequest(), {})).status, 503);
  assert.equal((await handleQuoteRequest(createRequest(), {
    QUOTE_RATE_LIMITER: { limit: async () => { throw new Error("unavailable"); } },
  })).status, 503);
  const noOrigin = createRequest();
  noOrigin.headers.delete("Origin");
  assert.equal((await handleQuoteRequest(noOrigin, {})).status, 403);
});

test("returns precise validation errors with no database writes", async (t) => {
  const { db, sqlite } = createTestDatabase(t);
  const env = { QUOTE_DB: db, QUOTE_RATE_LIMITER: { limit: async () => ({ success: true }) } };
  const cases = [
    ["text/plain", "{}", 415], ["application/json", "{", 400],
    ["application/json", "x".repeat(16385), 413], ["application/json", "{}", 422],
  ];
  for (const [contentType, body, status] of cases) {
    const request = new Request("https://shoppingmartglobal.com/api/quote-requests", {
      method: "POST", headers: { Origin: "https://shoppingmartglobal.com", "Content-Type": contentType }, body,
    });
    const response = await handleQuoteRequest(request, env);
    assert.equal(response.status, status);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("X-Robots-Tag"), "noindex, nofollow");
  }
  assert.equal(sqlite.prepare("SELECT count(*) AS count FROM quote_requests").get().count, 0);
});

test("saves an enquiry, escapes notification HTML, and records successful delivery", async (t) => {
  const { db, sqlite } = createTestDatabase(t);
  const input = validQuoteInput();
  input.contact.fullName = '<img src=x onerror="alert(1)">';
  input.enquiry.message = '<script>alert("untrusted message")</script>';
  let notification;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    notification = JSON.parse(options.body);
    return new Response("{}", { status: 200 });
  });
  const response = await handleQuoteRequest(new Request("https://shoppingmartglobal.com/api/quote-requests", {
    method: "POST", headers: { Origin: "https://shoppingmartglobal.com", "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }), {
    QUOTE_DB: db, QUOTE_RATE_LIMITER: { limit: async () => ({ success: true }) },
    RESEND_API_KEY: "test-only", QUOTE_NOTIFICATION_FROM: "sender@example.com", QUOTE_NOTIFICATION_TO: "sales@example.com",
  });
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.deepEqual(Object.keys(result).sort(), ["requestId", "savedAt", "status"]);
  assert.equal(sqlite.prepare("SELECT notification_status FROM quote_requests").get().notification_status, "sent");
  assert.ok(notification.html.includes("&lt;script&gt;"));
  assert.ok(!notification.html.includes("<img"));
  assert.equal(notification.reply_to, input.contact.email);
});

test("keeps saved enquiries when notifications fail, without leaking provider errors", async (t) => {
  const { db, sqlite } = createTestDatabase(t);
  const errors = [];
  t.mock.method(console, "error", (...args) => errors.push(args));
  t.mock.method(globalThis, "fetch", async () => { throw new Error("private-provider-detail"); });
  const response = await handleQuoteRequest(new Request("https://shoppingmartglobal.com/api/quote-requests", {
    method: "POST", headers: { Origin: "https://shoppingmartglobal.com", "Content-Type": "application/json" },
    body: JSON.stringify(validQuoteInput()),
  }), {
    QUOTE_DB: db, QUOTE_RATE_LIMITER: { limit: async () => ({ success: true }) },
    RESEND_API_KEY: "test-only", QUOTE_NOTIFICATION_FROM: "sender@example.com", QUOTE_NOTIFICATION_TO: "sales@example.com",
  });
  assert.equal(response.status, 201);
  assert.equal(sqlite.prepare("SELECT notification_status FROM quote_requests").get().notification_status, "failed");
  assert.deepEqual(errors, [["quote.notification_failed"]]);
  assert.ok(!(await response.text()).includes("private-provider-detail"));
});
