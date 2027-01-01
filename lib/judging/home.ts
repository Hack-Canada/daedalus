import { cache } from "react";

import { db } from "@/lib/db";

import { databaseNow } from "./command";
import type { Viewer } from "./page";
import { isRehearsal } from "./principal";
import { getJudging } from "./session";
import { todayView, type TodayView } from "./snapshots/team";

/**
 * What the portal shows of judging. The portal must keep working if judging
 * isn't set up or its tables aren't there yet, so any failure means "nothing".
 */
export const portalJudging = cache(
  async (): Promise<{ viewer: Viewer; initial: { data: TodayView; now: number } | null } | null> => {
    try {
      const judging = await getJudging();
      const user = judging?.who.user;
      if (!judging || !user) return null;
      const { event, who } = judging;
      const entrant = !!user.projectId || user.role === "hacker";
      if (!entrant && !who.staff.length) return null;
      const viewer = { eventId: event.id, userId: user.id, name: user.name, rehearsal: isRehearsal(event) };
      if (!entrant) return { viewer, initial: null };
      const now = await databaseNow(db, event);
      const data = await todayView({ reader: db, event, who, now, params: new URLSearchParams() });
      return {
        viewer,
        initial: data.open || data.project ? { data: JSON.parse(JSON.stringify(data)), now: now.getTime() } : null,
      };
    } catch (error) {
      console.error("Judging on the portal home:", error instanceof Error ? error.message : error);
      return null;
    }
  },
);
