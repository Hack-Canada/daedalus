import { and, eq } from "drizzle-orm";

import { judgingStations, judgingTracks } from "@/lib/db/schema";

import type { View } from "../snapshots/shared";
import { isOrganizer, judgeRow, timekeeperRows } from "../principal";

/**
 * What a command changes and what a screen depends on. A command bumps its
 * topics' versions in the same transaction, so a screen whose topics are
 * unchanged needs no rebuild. The same topics are the channels a device hears.
 *
 * event: everyone. crew: signed-in staff and sponsors. ops: organizers.
 * display: the public room screens, which must not hear staff activity.
 */
export type Topic =
  | "event"
  | "crew"
  | "ops"
  | "display"
  | `project:${string}`
  /** Someone without a project yet, by email. */
  | `person:${string}`
  | `station:${string}`
  | `room:${string}`
  /** One judge's or reviewer's own cards. */
  | `staff:${string}`
  | `track:${string}`
  /** Sessions opened with one sponsor code. */
  | `code:${string}`;

/** Every live view hears "event", so a wide change needs only that channel. */
export async function topicsFor(
  name: string,
  { reader, who, params }: Pick<View, "reader" | "who" | "params">,
): Promise<Topic[] | null> {
  switch (name) {
    case "today":
    case "team":
      if (!who.user) return null;
      return [
        "event",
        who.user.projectId ? `project:${who.user.projectId}` : `person:${who.user.email}`,
      ];
    case "judge":
    case "picks":
    case "finals": {
      const judge = judgeRow(who);
      if (!judge) return null;
      const topics: Topic[] = ["event", "crew", `staff:${judge.id}`];
      if (!judge.stationId) return topics;
      topics.push(`station:${judge.stationId}`);
      if (name === "judge") return topics;
      const [station] = await reader
        .select({ roomId: judgingStations.roomId })
        .from(judgingStations)
        .where(eq(judgingStations.id, judge.stationId));
      return [...topics, `room:${station.roomId}`];
    }
    case "volunteer": {
      // An organizer can open any station.
      if (isOrganizer(who)) return ["event", "ops"];
      const mine = timekeeperRows(who).find((s) => s.stationId)?.stationId;
      return mine ? ["event", "crew", `station:${mine}`] : ["event", "crew"];
    }
    case "sponsor": {
      if (params.get("as") === "reviewer")
        return [
          "event",
          "crew",
          ...who.staff
            .filter((s) => s.kind === "reviewer" && s.trackId)
            .flatMap((s): Topic[] => [`staff:${s.id}`, `track:${s.trackId}`]),
        ];
      if (!who.sponsor) return null;
      const tracks = await reader
        .select({ id: judgingTracks.id })
        .from(judgingTracks)
        .where(
          and(
            eq(judgingTracks.sponsorId, who.sponsor.sponsorId),
            eq(judgingTracks.eventId, who.eventId),
            eq(judgingTracks.active, true),
            eq(judgingTracks.judgedBy, "sponsor"),
          ),
        );
      return ["event", "crew", `code:${who.sponsor.codeId}`, ...tracks.map((t): Topic => `track:${t.id}`)];
    }
    case "ops":
    case "setup":
    case "results":
      return ["event", "ops"];
    default:
      // One-off reads: a dry run, or one project's write-up.
      return null;
  }
}
