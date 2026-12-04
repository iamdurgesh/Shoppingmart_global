import assert from "node:assert/strict";
import test from "node:test";

import { deleteExpiredQuoteRequests, insertQuoteRequest } from "./quote-repository.mjs";
import { createTestDatabase, validQuotePayload } from "./test-support.mjs";

test("persists matching final references without duplicating contact data in the summary", async (t) => {
  const { db, sqlite } = createTestDatabase(t);
  const payload = validQuotePayload();
  payload.enquiry.message = "Robert'); DROP TABLE quote_requests; -- quotation text";
  const stored = await insertQuoteRequest(db, payload);
  const row = sqlite.prepare("SELECT * FROM quote_requests").get();
  assert.match(stored.requestId, /^SMG-\d{8}-\d{6}-Q000001$/);
  assert.equal(row.request_id, stored.requestId);
  assert.equal(JSON.parse(row.payload_json).requestId, stored.requestId);
  assert.equal(row.message, payload.enquiry.message);
  assert.equal(JSON.parse(row.payload_json).contact, undefined);
  assert.equal(JSON.parse(row.payload_json).enquiry, undefined);
  const second = await insertQuoteRequest(db, validQuotePayload());
  assert.match(second.requestId, /Q000002$/);
});

test("rolls back the inserted quotation if finalizing its reference fails", async (t) => {
  const { db, sqlite } = createTestDatabase(t);
  sqlite.exec("CREATE TRIGGER reject_update BEFORE UPDATE ON quote_requests BEGIN SELECT RAISE(ABORT, 'simulated failure'); END;");
  await assert.rejects(insertQuoteRequest(db, validQuotePayload()), /simulated failure/);
  assert.equal(sqlite.prepare("SELECT count(*) AS count FROM quote_requests").get().count, 0);
});

test("retention removes old queued rows while keeping recent and processed rows", async (t) => {
  const { db, sqlite } = createTestDatabase(t);
  for (let i = 0; i < 3; i++) await insertQuoteRequest(db, validQuotePayload());
  sqlite.exec("UPDATE quote_requests SET created_at = '2000-01-01' WHERE id IN (1, 2); UPDATE quote_requests SET status = 'processed' WHERE id = 2;");
  assert.equal(await deleteExpiredQuoteRequests(db, 365), 1);
  assert.deepEqual(sqlite.prepare("SELECT id FROM quote_requests ORDER BY id").all().map(row => row.id), [2, 3]);
});

test("deletes only queued quote requests older than the retention period", async () => {
  let preparedSql = "";
  let boundValue = "";
  const db = {
    prepare(sql) {
      preparedSql = sql;
      return {
        bind(value) {
          boundValue = value;
          return {
            run: async () => ({ meta: { changes: 3 } }),
          };
        },
      };
    },
  };

  const deletedCount = await deleteExpiredQuoteRequests(db, 365);

  assert.match(preparedSql, /status = 'queued'/);
  assert.match(preparedSql, /datetime\(created_at\)/);
  assert.equal(boundValue, "-365 days");
  assert.equal(deletedCount, 3);
});
