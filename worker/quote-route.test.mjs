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
    method: "POST", headers: { Origin: "https://shoppingmartglobal.com", "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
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
    method: "POST", headers: { Origin: "https://shoppingmartglobal.com", "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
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

function submissionRequest(key, input = validQuoteInput()) {
  const headers = { Origin: 'https://shoppingmartglobal.com', 'Content-Type': 'application/json' };
  if (key !== undefined) headers['Idempotency-Key'] = key;
  return new Request('https://shoppingmartglobal.com/api/quote-requests', {
    method: 'POST', headers, body: JSON.stringify(input),
  });
}

function testEnvironment(db) {
  return { QUOTE_DB: db, QUOTE_RATE_LIMITER: { limit: async () => ({ success: true }) },
    RESEND_API_KEY: 'test-only', QUOTE_NOTIFICATION_FROM: 'sender@example.com', QUOTE_NOTIFICATION_TO: 'sales@example.com' };
}

test('simultaneous retries return the original receipt and send one notification', async (t) => {
  const { db, sqlite } = createTestDatabase(t);
  const env = testEnvironment(db);
  const sends = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  const key = crypto.randomUUID();
  const responses = await Promise.all([handleQuoteRequest(submissionRequest(key), env), handleQuoteRequest(submissionRequest(key), env)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 201]);
  const receipts = await Promise.all(responses.map(r => r.json()));
  assert.deepEqual(receipts[0], receipts[1]);
  const replay = await handleQuoteRequest(submissionRequest(key), env);
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), receipts[0]);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM quote_requests').get().count, 1);
  assert.equal(sends.mock.callCount(), 1);
  const row = sqlite.prepare('SELECT submission_key_hash FROM quote_requests').get();
  assert.match(row.submission_key_hash, /^[a-f0-9]{64}$/);
  assert.notEqual(row.submission_key_hash, key);
});

test('rejects key reuse with changed content without exposing or modifying stored data', async (t) => {
  const { db, sqlite } = createTestDatabase(t);
  const env = testEnvironment(db);
  const sends = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  const key = crypto.randomUUID();
  assert.equal((await handleQuoteRequest(submissionRequest(key), env)).status, 201);
  const input = validQuoteInput();
  input.contact.email = 'different@example.com';
  const response = await handleQuoteRequest(submissionRequest(key, input), env);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'submission_key_reused' });
  assert.equal(sqlite.prepare('SELECT email FROM quote_requests').get().email, 'buyer@example.com');
  assert.equal(sends.mock.callCount(), 1);
});

test('requires bounded UUID submission keys and rejects malformed trade fields before storage', async (t) => {
  const { db, sqlite } = createTestDatabase(t);
  const env = testEnvironment(db);
  for (const key of [undefined, 'forged', 'x'.repeat(300), '00000000-0000-0000-0000-000000000000']) {
    const response = await handleQuoteRequest(submissionRequest(key), env);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_submission_key' });
  }
  for (const trade of [{ destinationMarket: 'INVALID' }, { productCategory: null }, { shipmentSize: { code: 'INVALID' } }, [], null]) {
    const response = await handleQuoteRequest(submissionRequest(crypto.randomUUID(), { ...validQuoteInput(), trade }), env);
    assert.equal(response.status, 422);
  }
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM quote_requests').get().count, 0);
});

test('acknowledges durable storage while notification delivery runs in waitUntil', async (t) => {
  const { db, sqlite } = createTestDatabase(t);
  let finish;
  const delivery = new Promise(resolve => { finish = resolve; });
  t.mock.method(globalThis, 'fetch', () => delivery);
  const tasks = [];
  const response = await handleQuoteRequest(submissionRequest(crypto.randomUUID()), testEnvironment(db), { waitUntil: task => tasks.push(task) });
  assert.equal(response.status, 201);
  assert.equal(tasks.length, 1);
  assert.equal(sqlite.prepare('SELECT notification_status FROM quote_requests').get().notification_status, 'sending');
  finish(new Response('{}'));
  await Promise.all(tasks);
  assert.equal(sqlite.prepare('SELECT notification_status FROM quote_requests').get().notification_status, 'sent');
});
