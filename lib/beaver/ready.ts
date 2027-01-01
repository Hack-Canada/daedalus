import { sql } from "drizzle-orm";

import { LedgerError } from "@/lib/betting/ledger";
import { db } from "@/lib/db";

/**
 * Makes a check for whether a table's migration has run. It never creates the
 * table itself, because Admin shares this database. A "no" is kept for 30
 * seconds so pages don't ask on every request.
 */
function tableCheck(table: string) {
  let ready = false;
  let check: Promise<boolean> | null = null;
  let staleAt = 0;

  return (): Promise<boolean> => {
    if (!check || (!ready && Date.now() > staleAt)) {
      staleAt = Date.now() + 30_000;
      check = db
        .execute(
          sql`select to_regclass(${`public."${table}"`}) is not null as ok`,
        )
        .then(({ rows }) => (ready = rows[0]?.ok === true))
        .catch((error) => {
          console.error(`Table check failed for ${table}:`, error);
          return false;
        });
    }
    return check;
  };
}

/** True once drizzle/0022_beaver-games.sql has run. */
export const beaverTablesReady = tableCheck("challengeEvidence");

/** True once drizzle/0023_market-suggestions.sql has run. */
export const suggestionsReady = tableCheck("marketSuggestion");

/** For API routes: stops with a clear message while the tables are missing. */
export async function requireBeaverTables(check = beaverTablesReady) {
  if (!(await check()))
    throw new LedgerError("This isn't switched on yet. Ask an organizer.", 503);
}
