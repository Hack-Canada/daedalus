import { and, eq, inArray, isNull } from "drizzle-orm";

import {
  judgingPanels,
  judgingScorecards,
  judgingStaff,
  judgingVisits,
} from "@/lib/db/schema";

import type { Reader } from "./principal";

export type MissingScore = {
  visitId: string;
  projectId: string;
  stationId: string;
  staffId: string;
  judge: string;
  started: boolean;
};

/** Finished demos still owed a submitted scorecard. Every judge owes their own. */
export async function missingScores(
  reader: Reader,
  eventId: string,
): Promise<MissingScore[]> {
  const seats = await reader
    .select({
      visitId: judgingPanels.visitId,
      staffId: judgingPanels.staffId,
      judge: judgingStaff.name,
      projectId: judgingVisits.projectId,
      stationId: judgingVisits.stationId,
      card: judgingScorecards.status,
    })
    .from(judgingPanels)
    .innerJoin(judgingVisits, eq(judgingVisits.id, judgingPanels.visitId))
    .innerJoin(judgingStaff, eq(judgingStaff.id, judgingPanels.staffId))
    .leftJoin(
      judgingScorecards,
      and(
        eq(judgingScorecards.projectId, judgingVisits.projectId),
        eq(judgingScorecards.staffId, judgingPanels.staffId),
        eq(judgingScorecards.rubric, "general"),
      ),
    )
    .where(
      and(
        eq(judgingVisits.eventId, eventId),
        inArray(judgingVisits.status, ["done"]),
        isNull(judgingPanels.excusedReason),
      ),
    )
    .orderBy(judgingVisits.startAt, judgingStaff.name);
  return seats
    .filter((s) => s.card !== "submitted")
    .map(({ card, ...seat }) => ({ ...seat, started: card === "draft" }));
}
