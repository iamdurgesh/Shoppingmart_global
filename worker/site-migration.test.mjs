import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import worker from "./index.mjs";
import { buildSecurityHeaders } from "./http.mjs";
import { createQuoteReference } from "./quote-reference.mjs";
import { handleQuoteRequest } from "./quote-route.mjs";
import { sendQuoteNotification } from "./quote-email.mjs";
import { normalizeQuotePayload } from "./quote-validation.mjs";

test("redirects www, HTTP and public trailing slashes to the Global canonical URL", async () => {
  for (const source of [
    "https://www.shoppingmartglobal.com/contact/?source=launch",
    "http://shoppingmartglobal.com/contact/?source=launch",
    "https://shoppingmartglobal.com/contact/?source=launch",
  ]) {
    const response = await worker.fetch(new Request(source), {});
    assert.equal(response.status, 308);
    assert.equal(response.headers.get("Location"), "https://shoppingmartglobal.com/contact?source=launch");
  }
});

test("a double-slash path cannot change the redirect or canonical hostname", async () => {
  const request = new Request("https://www.shoppingmartglobal.com//example.com/contact");
  const response = await worker.fetch(request, {});
  assert.equal(response.headers.get("Location"), "https://shoppingmartglobal.com//example.com/contact");
  const headers = buildSecurityHeaders(request, "/index.html");
  assert.equal(headers.get("Link"), '<https://shoppingmartglobal.com//example.com/contact>; rel="canonical"');
});

test("serves the canonical site without a redirect and publishes Global canonical headers", async () => {
  const response = await worker.fetch(new Request("https://shoppingmartglobal.com/contact?source=launch"), {
    ASSETS: { fetch: async () => new Response("<html></html>", { headers: { "Content-Type": "text/html" } }) },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Link"), '<https://shoppingmartglobal.com/contact>; rel="canonical"');
  assert.ok(response.headers.get("Content-Security-Policy"));
});

test("preview trailing-slash redirects remain on the preview host", async () => {
  const response = await worker.fetch(new Request("http://localhost:8787/contact/"), {});
  assert.equal(response.headers.get("Location"), "http://localhost:8787/contact");
});

test("both Global origins reach quote validation; unrelated origins remain forbidden", async () => {
  for (const origin of ["https://shoppingmartglobal.com", "https://www.shoppingmartglobal.com", "https://example.com"]) {
    let rateLimitCalls = 0;
    const response = await handleQuoteRequest(new Request("https://shoppingmartglobal.com/api/quote-requests", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: "{}",
    }), {
      QUOTE_RATE_LIMITER: { limit: async () => { rateLimitCalls++; return { success: true }; } },
      QUOTE_DB: {},
    });
    const allowed = origin !== "https://example.com";
    assert.equal(response.status, allowed ? 422 : 403);
    assert.equal(rateLimitCalls, allowed ? 1 : 0);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
});

test("new quote references use the Global prefix", () => {
  assert.equal(createQuoteReference("2026-11-19T10:20:30.000Z", 42), "SMG-20261119-102030-Q000042");
});

test("notification configuration sends from and to the Global mailbox", async (t) => {
  const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  const { payload } = normalizeQuotePayload({
    contact: { fullName: "Test Buyer", email: "buyer@example.com" },
    enquiry: { message: "Please provide a quote for a sample order." },
    consent: { quotationFollowUpAccepted: true },
  });
  let email;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    email = JSON.parse(init.body);
    return new Response("{}", { status: 200 });
  });
  const status = await sendQuoteNotification({ ...config.vars, RESEND_API_KEY: "test-key" }, payload);
  assert.equal(status, "sent");
  assert.equal(email.from, "Shoppingmart Global <global.sales@shoppingmartglobal.com>");
  assert.deepEqual(email.to, ["global.sales@shoppingmartglobal.com"]);
  assert.equal(email.reply_to, "buyer@example.com");
});
