import { and, eq, inArray } from "drizzle-orm";

import {
  judgingProjects,
  judgingRooms,
  judgingStations,
  judgingSubmissions,
  judgingTimers,
  judgingVisits,
} from "@/lib/db/schema";

import { getScheduleState, type JudgingEvent, type Reader } from "../principal";
import { submitted } from "../submitted";

export async function displayRoom(reader: Reader, eventId: string, slug: string) {
  const [room] = await reader
    .select({ id: judgingRooms.id, name: judgingRooms.name })
    .from(judgingRooms)
    .where(and(eq(judgingRooms.eventId, eventId), eq(judgingRooms.slug, slug)));
  return room ?? null;
}

/**
 * The only query behind the public screens. It selects the few columns a
 * passer-by may see instead of trimming a larger record, so nothing private
 * can reach the response by accident.
 */
export async function displayView(
  reader: Reader,
  event: JudgingEvent,
  room: { id: string; name: string },
  now: Date,
) {
  const stations = await reader
    .select({ id: judgingStations.id, label: judgingStations.label })
    .from(judgingStations)
    .where(and(eq(judgingStations.roomId, room.id), eq(judgingStations.active, true)))
    .orderBy(judgingStations.sortOrder);
  const state = await getScheduleState(reader, event.id);
  const open = state.status === "published" && now >= event.schedulePublishAt;
  const rows =
    open && stations.length
      ? await reader
          .select({
            stationId: judgingVisits.stationId,
            status: judgingVisits.status,
            startAt: judgingVisits.startAt,
            promisedAt: judgingVisits.promisedStartAt,
            number: judgingProjects.number,
            label: judgingProjects.publicLabel,
            name: submitted.name,
            phases: judgingTimers.phases,
          })
          .from(judgingVisits)
          .innerJoin(judgingProjects, eq(judgingProjects.id, judgingVisits.projectId))
          .innerJoin(
            judgingSubmissions,
            eq(judgingSubmissions.id, judgingProjects.submissionId),
          )
          .leftJoin(judgingTimers, eq(judgingTimers.visitId, judgingVisits.id))
          .where(
            and(
              inArray(
                judgingVisits.stationId,
                stations.map((s) => s.id),
              ),
              inArray(judgingVisits.status, ["booked", "live"]),
            ),
          )
          .orderBy(judgingVisits.startAt)
      : [];
  return {
    room: room.name,
    open,
    pairs: stations.map((station) => {
      const queue = rows.filter((r) => r.stationId === station.id);
      const team = (row: (typeof rows)[number]) => ({
        number: row.number,
        name: row.label || row.name,
        startAt: row.startAt.toISOString(),
      });
      const live = queue.find((r) => r.status === "live");
      const booked = queue.filter((r) => r.status === "booked");
      const next = booked[0];
      return {
        label: station.label,
        now: live
          ? {
              ...team(live),
              // Teams leave before private scoring, so that phase stays off screen.
              phases: (live.phases ?? []).filter((p) => p.key !== "scoring"),
            }
          : null,
        next: next ? team(next) : null,
        wait: booked.slice(1, 4).map(team),
        delayMs: next
          ? Math.max(0, Math.max(next.startAt.getTime(), now.getTime()) - next.promisedAt.getTime())
          : 0,
      };
    }),
  };
}
export type DisplayView = Awaited<ReturnType<typeof displayView>>;

export async function displayRooms(reader: Reader, eventId: string) {
  return reader
    .select({ slug: judgingRooms.slug, name: judgingRooms.name })
    .from(judgingRooms)
    .where(eq(judgingRooms.eventId, eventId))
    .orderBy(judgingRooms.sortOrder);
}
