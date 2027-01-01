import { usesLocalProxy } from "@/lib/db/local-proxy";

/**
 * Rehearsal tools exist only when all three hold: not a production build, the
 * rehearsal flag is set, and the database is on this machine.
 */
export function rehearsalEnabled() {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.JUDGING_REHEARSAL === "1" &&
    usesLocalProxy()
  );
}
