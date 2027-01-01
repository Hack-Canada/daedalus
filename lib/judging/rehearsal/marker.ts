import { sql } from "drizzle-orm";

import { rehearsalEnabled } from "../guard";
import type { Reader } from "../principal";

/**
 * Refuses unless this is a rehearsal process talking to a database the
 * rehearsal script created and marked.
 */
export async function requireRehearsalDatabase(reader: Reader) {
  if (!rehearsalEnabled())
    throw new Error("Rehearsal tools are off: this isn't a local rehearsal.");
  const { rows } = await reader.execute(
    sql`SELECT to_regclass('rehearsal.marker') IS NOT NULL AS marked, current_database() AS name`,
  );
  if (!rows[0]?.marked || !/^hc_judging_/.test(String(rows[0].name)))
    throw new Error("Rehearsal tools are off: this database isn't marked for rehearsal.");
}
