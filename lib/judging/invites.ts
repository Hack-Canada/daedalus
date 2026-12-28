import { and, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/lib/db";
import { judgingEvents, judgingStaff } from "@/lib/db/schema";

/** Whether the active event invited this address to judge. */
export async function hasJudgingInvite(email: string) {
  try {
    const rows = await db
      .select({ id: judgingStaff.id })
      .from(judgingStaff)
      .innerJoin(judgingEvents, eq(judgingEvents.id, judgingStaff.eventId))
      .where(
        and(
          eq(judgingEvents.active, true),
          eq(judgingEvents.isRehearsal, false),
          eq(judgingStaff.email, email.toLowerCase()),
          inArray(judgingStaff.kind, ["judge", "reviewer"]),
          isNull(judgingStaff.revokedAt),
        ),
      )
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    // Also covers a deploy that runs before the judging migration.
    console.error("Judging invite check failed:", error);
    return false;
  }
}
