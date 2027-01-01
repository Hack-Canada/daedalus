import { sql } from "drizzle-orm";

import { LedgerError } from "@/lib/betting/ledger";
import { db } from "@/lib/db";

let ready = false;
let check: Promise<boolean> | null = null;
let staleAt = 0;

/**
 * True once drizzle/0022_beaver-games.sql has run. It never creates the tables
 * itself, because Admin shares this database. A "no" is kept for 30 seconds so
 * pages don't ask on every request.
 */
export function beaverTablesReady(): Promise<boolean> {
  if (!check || (!ready && Date.now() > staleAt)) {
    staleAt = Date.now() + 30_000;
    check = db
      .execute(
        sql`select to_regclass('public."challengeEvidence"') is not null as ok`,
      )
      .then(({ rows }) => (ready = rows[0]?.ok === true))
      .catch((error) => {
        console.error("Beaver Games table check failed:", error);
        return false;
      });
  }
  return check;
}

/** For API routes: stops with a clear message while the tables are missing. */
export async function requireBeaverTables() {
  if (!(await beaverTablesReady()))
    throw new LedgerError("This isn't switched on yet. Ask an organizer.", 503);
}
