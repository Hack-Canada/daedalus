import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import {
  judgingBlocks,
  judgingConflicts,
  judgingNotices,
  judgingProjects,
  judgingRequests,
  judgingRooms,
  judgingScheduleState,
  judgingStaff,
  judgingStations,
  judgingTracks,
  judgingTravel,
  judgingVisitRevisions,
  judgingVisits,
} from "@/lib/db/schema";

import type { Ctx } from "./command";
import { missing, stale } from "./errors";
import type { JudgingEvent, Reader } from "./principal";
import type { RuleState } from "./rules";
import type { Change } from "./scheduler/replan";
import {
  DRIFT_MS,
  type KernelStation,
  type KernelVisit,
  type World,
} from "./scheduler/world";
import { formatTime } from "./time";

export type VisitRow = typeof judgingVisits.$inferSelect;
export type StationRow = typeof judgingStations.$inferSelect;

export type Loaded = {
  world: World;
  rows: Map<string, VisitRow>;
  stations: Map<string, StationRow & { roomName: string; roomSlug: string }>;
};

/** Reads everything the kernel needs in one pass. */
export async function loadWorld(
  reader: Reader,
  event: JudgingEvent,
  rules: RuleState,
  now: Date,
): Promise<Loaded> {
  // One connection inside a transaction, so these run in turn.
  const stationRows = await reader
    .select({
      station: judgingStations,
      roundStart: judgingScheduleState.startsAt,
      roomName: judgingRooms.name,
      roomSlug: judgingRooms.slug,
    })
    .from(judgingStations)
    .innerJoin(judgingScheduleState, eq(judgingScheduleState.eventId, judgingStations.eventId))
    .innerJoin(judgingRooms, eq(judgingRooms.id, judgingStations.roomId))
    .where(eq(judgingStations.eventId, event.id));
  const staff = await reader
    .select({
      email: judgingStaff.email,
      kind: judgingStaff.kind,
      stationId: judgingStaff.stationId,
      sponsorId: judgingTracks.sponsorId,
    })
    .from(judgingStaff)
    .leftJoin(judgingTracks, eq(judgingTracks.id, judgingStaff.trackId))
    .where(
      and(
        eq(judgingStaff.eventId, event.id),
        isNull(judgingStaff.revokedAt),
        inArray(judgingStaff.kind, ["judge", "reviewer"]),
      ),
    );
  const routes = await reader
    .select()
    .from(judgingTravel)
    .where(eq(judgingTravel.eventId, event.id));
  const blocks = await reader
    .select()
    .from(judgingBlocks)
    .where(eq(judgingBlocks.eventId, event.id));
  const visits = await reader
    .select()
    .from(judgingVisits)
    .where(eq(judgingVisits.eventId, event.id));
  const slow = await reader
    .select({
      id: judgingProjects.id,
      seconds: judgingProjects.extraTravelSeconds,
    })
    .from(judgingProjects)
    .where(
      and(
        eq(judgingProjects.eventId, event.id),
        sql`${judgingProjects.extraTravelSeconds} > 0`,
      ),
    );
  const interests = await reader
    .select({
      email: judgingStaff.email,
      projectId: judgingConflicts.projectId,
    })
    .from(judgingConflicts)
    .innerJoin(judgingStaff, eq(judgingStaff.id, judgingConflicts.staffId))
    .where(eq(judgingConflicts.eventId, event.id));

  const stations: World["stations"] = new Map();
  const named: Loaded["stations"] = new Map();
  for (const { station, roomName, roomSlug, roundStart } of stationRows) {
    named.set(station.id, { ...station, roomName, roomSlug });
    const people = staff
      .filter((person) =>
        station.kind === "pair"
          ? person.kind === "judge" && person.stationId === station.id
          : person.kind === "reviewer" && person.sponsorId === station.sponsorId,
      )
      .map((person) => person.email);
    const kernel: KernelStation = {
      id: station.id,
      roomId: station.roomId,
      kind: station.kind,
      sponsorId: station.sponsorId,
      // Editing the event default must not change an already published round.
      opensAt: station.kind === "pair" && roundStart
        ? Math.max(roundStart.getTime(), station.opensAt?.getTime() ?? 0)
        : (station.opensAt ?? event.judgingStartAt).getTime(),
      // A closed station keeps its place on the map but takes no bookings.
      closesAt: station.active
        ? (station.closesAt ?? event.recoveryEndAt).getTime()
        : 0,
      order: station.sortOrder,
      people: [...new Set(people)],
    };
    stations.set(station.id, kernel);
  }

  const { timing, walking } = rules;
  const world: World = {
    now: now.getTime(),
    leadMs: timing.value.leadMinutes * 60_000,
    protectMs: timing.value.protectMinutes * 60_000,
    sameRoomMs: walking.value.sameRoomSeconds * 1000,
    unknownRouteMs: walking.value.unknownRouteSeconds * 1000,
    routes: new Map(
      routes.map((r) => [`${r.fromRoomId}>${r.toRoomId}`, r.seconds * 1000]),
    ),
    stations,
    blocks: blocks.map((b) => ({
      stationId: b.stationId,
      startAt: b.startAt.getTime(),
      endAt: b.endAt.getTime(),
    })),
    visits: new Map(visits.map((v) => [v.id, toKernel(v)])),
    extraTravelMs: new Map(slow.map((p) => [p.id, p.seconds * 1000])),
    conflicts: new Set(interests.map((c) => `${c.email}|${c.projectId}`)),
  };
  return { world, rows: new Map(visits.map((v) => [v.id, v])), stations: named };
}

export function toKernel(row: VisitRow): KernelVisit {
  const done = row.status === "done";
  return {
    id: row.id,
    projectId: row.projectId,
    stationId: row.stationId,
    kind: row.kind,
    status: row.status,
    startAt: ((done && row.actualStartAt) || row.startAt).getTime(),
    endAt: ((done && row.actualEndAt) || row.endAt).getTime(),
    checkedIn: !!(row.checkedInAt || row.teamHereAt),
  };
}

export const loadCtxWorld = (ctx: Ctx) =>
  loadWorld(ctx.tx, ctx.event, ctx.rules, ctx.now);

export function visitIn(loaded: Loaded, visitId: string) {
  const row = loaded.rows.get(visitId);
  if (!row) throw missing("That demo no longer exists.");
  return row;
}

/** Refuses a change that was planned against an older schedule. */
export async function requireRevision(ctx: Ctx, revision: number) {
  const [state] = await ctx.tx
    .select()
    .from(judgingScheduleState)
    .where(eq(judgingScheduleState.eventId, ctx.event.id));
  if (state.revision !== revision)
    throw stale(undefined, { revision: state.revision });
  return state;
}

export function placeName(loaded: Loaded, stationId: string) {
  const station = loaded.stations.get(stationId);
  return station ? `${station.roomName}, ${station.label}` : "To be confirmed";
}

type Patch = Partial<
  Pick<
    VisitRow,
    | "stationId"
    | "status"
    | "startAt"
    | "endAt"
    | "promisedStartAt"
    | "noticedStartAt"
    | "holdReason"
    | "checkedInAt"
    | "teamHereAt"
    | "actualStartAt"
    | "actualEndAt"
  >
>;

/** Everyone who can see this demo. A demo on the move touches both places. */
export function touchVisit(ctx: Ctx, loaded: Loaded, row: Pick<VisitRow, "projectId" | "stationId" | "trackId">) {
  ctx.touch(
    `project:${row.projectId}`,
    `station:${row.stationId}`,
    `room:${loaded.stations.get(row.stationId)!.roomId}`,
  );
  if (row.trackId) ctx.touch(`track:${row.trackId}`);
}

/** The only way a visit changes. Writes the new state and its history row. */
export async function changeVisit(
  ctx: Ctx,
  loaded: Loaded,
  row: VisitRow,
  patch: Patch,
  cause: string,
) {
  const [next] = await ctx.tx
    .update(judgingVisits)
    .set({ ...patch, revision: row.revision + 1, updatedAt: ctx.now })
    .where(eq(judgingVisits.id, row.id))
    .returning();
  touchVisit(ctx, loaded, row);
  touchVisit(ctx, loaded, next);
  loaded.rows.set(next.id, next);
  loaded.world.visits.set(next.id, toKernel(next));
  await recordRevision(ctx, [next], cause);
  return next;
}

export async function recordRevision(ctx: Ctx, rows: VisitRow[], cause: string) {
  if (!rows.length) return;
  await ctx.tx.insert(judgingVisitRevisions).values(
    rows.map((row) => ({
      visitId: row.id,
      revision: row.revision,
      stationId: row.stationId,
      status: row.status,
      startAt: row.startAt,
      endAt: row.endAt,
      cause,
      actor: ctx.actor.key,
    })),
  );
}

type NoticeTo = { projectId?: string; stationId?: string; visitId?: string };

const noticeRow = (ctx: Ctx, to: NoticeTo, body: string) => ({
  eventId: ctx.event.id,
  projectId: to.projectId ?? null,
  stationId: to.stationId ?? null,
  visitId: to.visitId ?? null,
  body,
  createdAt: ctx.now,
});

export async function notify(ctx: Ctx, to: NoticeTo, body: string) {
  if (to.projectId) ctx.touch(`project:${to.projectId}`);
  if (to.stationId) ctx.touch(`station:${to.stationId}`);
  await ctx.tx.insert(judgingNotices).values(noticeRow(ctx, to, body));
}

/**
 * Writes a kernel settlement: bookings, history, notices, request outcomes.
 * A late start can shift a whole lane, so the rows go out in one statement.
 */
export async function applyChanges(
  ctx: Ctx,
  loaded: Loaded,
  changes: Change[],
  cause: string,
) {
  if (!changes.length) return;
  const trackNames = new Map<string, string>();
  if (changes.some((c) => loaded.rows.get(c.visitId)?.trackId))
    for (const t of await ctx.tx
      .select({ id: judgingTracks.id, name: judgingTracks.name })
      .from(judgingTracks)
      .where(eq(judgingTracks.eventId, ctx.event.id)))
      trackNames.set(t.id, t.name);

  const next: VisitRow[] = [];
  const notices: ReturnType<typeof noticeRow>[] = [];
  for (const change of changes) {
    const row = visitIn(loaded, change.visitId);
    const what =
      row.kind === "general"
        ? "general demo"
        : `${trackNames.get(row.trackId ?? "") ?? "sponsor"} demo`;
    const tell = (to: NoticeTo, body: string) =>
      notices.push(noticeRow(ctx, { ...to, visitId: row.id }, body));
    const revised = { ...row, revision: row.revision + 1, updatedAt: ctx.now };

    if (change.kind === "hold") {
      next.push({ ...revised, status: "held", holdReason: change.reason });
      await setRequest(ctx, row.id, "waiting", change.reason);
      tell(
        { projectId: row.projectId },
        `Your ${what} at ${formatTime(row.startAt)} is on hold. Wait for a new time.`,
      );
      tell(
        { stationId: row.stationId },
        `The ${formatTime(row.startAt)} demo is on hold.`,
      );
      continue;
    }

    const startAt = new Date(change.startAt);
    const moved = change.kind === "move";
    const loud =
      moved ||
      Math.abs(change.startAt - row.noticedStartAt.getTime()) >= DRIFT_MS;
    next.push({
      ...revised,
      status: "booked",
      holdReason: null,
      stationId: change.stationId,
      startAt,
      endAt: new Date(change.endAt),
      ...(moved
        ? { promisedStartAt: startAt, checkedInAt: null, teamHereAt: null }
        : {}),
      ...(loud ? { noticedStartAt: startAt } : {}),
    });
    if (moved) await setRequest(ctx, row.id, "booked", "");
    if (!loud) continue;
    const place = placeName(loaded, change.stationId);
    tell(
      { projectId: row.projectId },
      `Your ${what} is now ${formatTime(startAt)} in ${place}.`,
    );
    if (moved)
      for (const stationId of new Set([row.stationId, change.stationId]))
        tell(
          { stationId },
          `The ${formatTime(row.startAt)} demo moved to ${formatTime(startAt)}, ${place}.`,
        );
  }

  const moves = new Set(changes.filter((c) => c.kind === "move").map((c) => c.visitId));
  const patch = JSON.stringify(
    next.map((v) => ({ ...v, moved: moves.has(v.id) })),
  );
  await ctx.tx.execute(sql`
    UPDATE "judgingVisit" AS v SET
      "status" = x."status",
      "holdReason" = x."holdReason",
      "stationId" = x."stationId",
      "startAt" = x."startAt",
      "endAt" = x."endAt",
      "promisedStartAt" = x."promisedStartAt",
      "noticedStartAt" = x."noticedStartAt",
      "checkedInAt" = x."checkedInAt",
      -- A team can tap "I'm here" meanwhile. Only a move clears that.
      "teamHereAt" = CASE WHEN x."moved" THEN NULL ELSE v."teamHereAt" END,
      "revision" = x."revision",
      "updatedAt" = x."updatedAt"
    FROM jsonb_to_recordset(${patch}::jsonb) AS x(
      "id" text, "status" text, "holdReason" text, "stationId" text,
      "startAt" timestamptz, "endAt" timestamptz, "promisedStartAt" timestamptz,
      "noticedStartAt" timestamptz, "checkedInAt" timestamptz, "moved" boolean,
      "revision" integer, "updatedAt" timestamptz)
    WHERE v."id" = x."id"`);
  for (const row of next) {
    touchVisit(ctx, loaded, visitIn(loaded, row.id));
    touchVisit(ctx, loaded, row);
    loaded.rows.set(row.id, row);
    loaded.world.visits.set(row.id, toKernel(row));
  }
  await recordRevision(ctx, next, cause);
  if (notices.length) await ctx.tx.insert(judgingNotices).values(notices);
}

export async function setRequest(
  ctx: Ctx,
  visitId: string,
  status: "booked" | "waiting" | "closed",
  reason: string,
) {
  await ctx.tx
    .update(judgingRequests)
    .set({ status, reason, updatedAt: ctx.now })
    .where(eq(judgingRequests.visitId, visitId));
}
