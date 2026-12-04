import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { normalizeQuotePayload } from "./quote-validation.mjs";

export function validQuoteInput() {
  return {
    contact: { fullName: "Test Buyer", email: "buyer@example.com" },
    enquiry: { message: "Please send a quotation for a pallet of textiles." },
    consent: { quotationFollowUpAccepted: true },
    metadata: { locale: "de" },
  };
}

export function validQuotePayload() {
  return normalizeQuotePayload(validQuoteInput()).payload;
}

// Executes production SQL against real SQLite, with D1's atomic batch contract.
export function createTestDatabase(t) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../migrations/0001_create_quote_requests.sql", import.meta.url), "utf8"));
  t.after(() => sqlite.close());
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async run() {
              const result = sqlite.prepare(sql).run(...values);
              return { success: true, meta: { last_row_id: Number(result.lastInsertRowid), changes: Number(result.changes) } };
            },
          };
        },
      };
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { db, sqlite };
}
