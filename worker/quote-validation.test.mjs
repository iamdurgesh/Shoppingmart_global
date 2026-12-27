import assert from "node:assert/strict";
import test from "node:test";
import { normalizeQuotePayload, parseJsonRequest } from "./quote-validation.mjs";
import { validQuoteInput } from "./test-support.mjs";

test("rejects oversized fields instead of silently changing submitted content", () => {
  for (const [section, field, limit] of [
    ["contact", "fullName", 120], ["contact", "email", 160],
    ["contact", "companyName", 160], ["contact", "preferredContact", 160],
    ["enquiry", "message", 4000],
  ]) {
    const input = validQuoteInput();
    input[section][field] = "x".repeat(limit + 1);
    assert.ok(normalizeQuotePayload(input).errors.includes(field), field);
  }
});

test("requires explicit consent and ignores client-supplied identity and timestamps", () => {
  const input = validQuoteInput();
  input.consent.quotationFollowUpAccepted = "true";
  assert.deepEqual(normalizeQuotePayload(input).errors, ["consent"]);
  input.consent.quotationFollowUpAccepted = true;
  Object.assign(input, { requestId: "forged", submittedAt: "1900-01-01", status: "approved" });
  const { payload } = normalizeQuotePayload(input);
  assert.match(payload.requestId, /^SMG-PENDING-/);
  assert.notEqual(payload.submittedAt, input.submittedAt);
  assert.equal(payload.status, "queued");
});

test("accepts JSON media types with parameters but rejects misleading media types", async () => {
  const request = (contentType, body = "{}") => new Request("https://example.com", {
    method: "POST", headers: { "Content-Type": contentType }, body,
  });
  assert.deepEqual(await parseJsonRequest(request("Application/JSON; charset=utf-8")), { body: {} });
  assert.deepEqual(await parseJsonRequest(request("text/plain; application/json")), { error: "unsupported_media_type" });
  assert.deepEqual(await parseJsonRequest(request("application/json", "{")), { error: "invalid_json" });
});

test("cancels and releases oversized streamed bodies without trusting Content-Length", async () => {
  let canceled = false;
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(16385)); },
    cancel() { canceled = true; },
  });
  const request = new Request("https://example.com", {
    method: "POST", body, duplex: "half",
    headers: { "Content-Type": "application/json", "Content-Length": "1" },
  });
  assert.deepEqual(await parseJsonRequest(request), { error: "payload_too_large" });
  assert.equal(canceled, true);
  assert.equal(request.body.locked, false);
});

test('accepts each supported trade choice and rejects supplied invalid values', () => {
  const options = {
    destinationMarket: ['European Union', 'United Kingdom', 'Middle East', 'North America', 'Other market'],
    productCategory: ['Consumer Goods', 'Food and Staples', 'Textiles', 'Custom Sourcing'],
    shipmentSize: ['sample', 'pallet', 'container', 'mixed'],
  };
  for (const [field, allowed] of Object.entries(options)) {
    for (const value of [...allowed, 'INVALID', '', null, 1, {}, []]) {
      const trade = { [field]: field === 'shipmentSize' ? { code: value } : value };
      const result = normalizeQuotePayload({ ...validQuoteInput(), trade });
      if (allowed.includes(value)) assert.equal(result.errors, undefined);
      else assert.ok(result.errors.includes(field));
    }
  }
  assert.equal(normalizeQuotePayload(validQuoteInput()).payload.trade.shipmentSize.code, 'sample');
});
