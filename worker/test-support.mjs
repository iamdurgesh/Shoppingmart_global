import { readFileSync, readdirSync } from "node:fs";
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
export function createTestDatabase(t, { legacy = false } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  const directory = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(directory).filter(file => file.endsWith('.sql')).sort()) {
    if (legacy && !file.startsWith('0001')) continue;
    sqlite.exec(readFileSync(new URL(file, directory), "utf8"));
  }
  t.after(() => sqlite.close());
  let batchQueue = Promise.resolve();
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() { return sqlite.prepare(sql).get(...values) ?? null; },
            async all() { return { success: true, results: sqlite.prepare(sql).all(...values) }; },
            async run() {
              const statement = sqlite.prepare(sql);
              if (statement.columns().length) return { success: true, results: statement.all(...values), meta: { changes: 0 } };
              const result = statement.run(...values);
              return { success: true, results: [], meta: { last_row_id: Number(result.lastInsertRowid), changes: Number(result.changes) } };
            },
          };
        },
      };
    },
    batch(statements) {
      const next = batchQueue.then(async () => {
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
      });
      batchQueue = next.catch(() => {});
      return next;
    },
  };
  return { db, sqlite };
}
