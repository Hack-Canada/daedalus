import { and, desc, eq, inArray } from "drizzle-orm";

import {
  judgingDemoFixes,
  judgingNotices,
  judgingProjects,
  judgingSubmissions,
  judgingTimers,
  judgingTracks,
} from "@/lib/db/schema";

import { databaseNow, loadRules } from "../command";
import {
  getScheduleState,
  isRehearsal,
  type JudgingEvent,
  type Principal,
  type Reader,
} from "../principal";
import { projectLane } from "../scheduler/replan";
import { submitted } from "../submitted";
import { loadWorld, type Loaded, type VisitRow } from "../world";

export type View = {
  reader: Reader;
  event: JudgingEvent;
  who: Principal;
  now: Date;
  params: URLSearchParams;
};

export type Names = Map<
  string,
  {
    number: number;
    name: string;
    summary: string;
    withdrawn: boolean;
    /** For organizers only. */
    settings: { extraTravelSeconds: number; publicLabel: string | null };
  }
>;

/** Submitted names only. A draft's name never leaves its own team. */
export async function projectNames(
  reader: Reader,
  eventId: string,
): Promise<Names> {
  const rows = await reader
    .select({
      id: judgingProjects.id,
      number: judgingProjects.number,
      status: judgingProjects.status,
      name: submitted.name,
      summary: submitted.summary,
      extraTravelSeconds: judgingProjects.extraTravelSeconds,
      publicLabel: judgingProjects.publicLabel,
    })
    .from(judgingProjects)
    .innerJoin(
      judgingSubmissions,
      eq(judgingSubmissions.id, judgingProjects.submissionId),
    )
    .where(eq(judgingProjects.eventId, eventId));
  return new Map(
    rows.map((r) => [
      r.id,
      {
        number: r.number,
        name: r.name,
        summary: r.summary,
        withdrawn: r.status === "withdrawn",
        settings: { extraTravelSeconds: r.extraTravelSeconds, publicLabel: r.publicLabel },
      },
    ]),
  );
}

/** Teams still in judging. */
export const activeTeams = (names: Names) =>
  [...names].filter(([, p]) => !p.withdrawn);

export async function trackNames(reader: Reader, eventId: string) {
  const rows = await reader
    .select({ id: judgingTracks.id, name: judgingTracks.name })
    .from(judgingTracks)
    .where(eq(judgingTracks.eventId, eventId));
  return new Map(rows.map((t) => [t.id, t.name]));
}

export async function timersFor(reader: Reader, visitIds: string[]) {
  if (!visitIds.length) return new Map<string, TimerView>();
  const rows = await reader
    .select()
    .from(judgingTimers)
    .where(inArray(judgingTimers.visitId, visitIds));
  return new Map(
    rows.map((t) => [
      t.visitId,
      {
        startedAt: t.startedAt.toISOString(),
        phases: t.phases,
        extendedSeconds: t.extendedSeconds,
      },
    ]),
  );
}

export type TimerView = {
  startedAt: string;
  phases: { key: string; endsAt: string }[];
  extendedSeconds: number;
};

export type LaneVisit = ReturnType<typeof laneVisit>;

export function laneVisit(row: VisitRow, names: Names, tracks: Map<string, string>) {
  const project = names.get(row.projectId);
  return {
    id: row.id,
    projectId: row.projectId,
    number: project?.number ?? 0,
    name: project?.name ?? "Unknown",
    summary: project?.summary ?? "",
    kind: row.kind,
    track: row.trackId ? (tracks.get(row.trackId) ?? "") : "",
    status: row.status,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    teamHere: !!row.teamHereAt,
    checkedIn: !!row.checkedInAt,
    holdReason: row.holdReason,
  };
}

export function laneOf(
  loaded: Loaded,
  stationId: string,
  names: Names,
  tracks: Map<string, string>,
  timers: Map<string, TimerView>,
  /** Leaves out demos this reader may not know about. */
  visible: (row: VisitRow) => boolean = () => true,
) {
  const station = loaded.stations.get(stationId)!;
  const rows = [...loaded.rows.values()]
    .filter((v) => v.stationId === stationId && v.status !== "cancelled" && visible(v))
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  const visits = new Map(rows.map((row) => [row.id, loaded.world.visits.get(row.id)!]));
  const flow = projectLane({ ...loaded.world, visits }, stationId, (id) =>
    loaded.rows.get(id)!.promisedStartAt.getTime(),
  );
  const live = rows.find((v) => v.status === "live");
  return {
    stationId,
    label: station.label,
    room: station.roomName,
    roomId: station.roomId,
    kind: station.kind,
    active: station.active,
    done: rows.filter((v) => v.status === "done").length,
    total: rows.filter((v) => v.status !== "no_show").length,
    behindMs: flow.behindMs,
    finishAt: flow.finishAt ? new Date(flow.finishAt).toISOString() : null,
    visits: rows.map((v) => laneVisit(v, names, tracks)),
    live: live ? { visitId: live.id, timer: timers.get(live.id) ?? null } : null,
  };
}

export type Lane = ReturnType<typeof laneOf>;

/** Everything the lane views share. */
export async function loadLanes(view: Pick<View, "reader" | "event" | "now">) {
  const { reader, event, now } = view;
  const [rules, names, tracks, state] = await Promise.all([
    loadRules(reader, event.id),
    projectNames(reader, event.id),
    trackNames(reader, event.id),
    getScheduleState(reader, event.id),
  ]);
  const loaded = await loadWorld(reader, event, rules, now);
  const timers = await timersFor(
    reader,
    [...loaded.rows.values()].filter((v) => v.status === "live").map((v) => v.id),
  );
  return {
    rules,
    names,
    tracks,
    state,
    loaded,
    timers,
    lane: (stationId: string, visible?: (row: VisitRow) => boolean) =>
      laneOf(loaded, stationId, names, tracks, timers, visible),
  };
}

export async function noticesFor(
  reader: Reader,
  to: { projectId: string } | { stationId: string },
) {
  const rows = await reader
    .select({
      id: judgingNotices.id,
      body: judgingNotices.body,
      createdAt: judgingNotices.createdAt,
    })
    .from(judgingNotices)
    .where(
      "projectId" in to
        ? eq(judgingNotices.projectId, to.projectId)
        : eq(judgingNotices.stationId, to.stationId),
    )
    .orderBy(desc(judgingNotices.createdAt), judgingNotices.id)
    .limit(5);
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

/**
 * What a judge, sponsor or reviewer may read about an entry. Contacts and
 * roster emails stay out, and so do answers to other sponsors' questions.
 */
export async function projectDetail(
  reader: Reader,
  eventId: string,
  projectId: string,
  trackIds: string[],
) {
  const [row] = await reader
    .select({
      number: judgingProjects.number,
      payload: judgingSubmissions.payload,
      roster: judgingSubmissions.roster,
      receivedAt: judgingSubmissions.receivedAt,
    })
    .from(judgingProjects)
    .innerJoin(
      judgingSubmissions,
      eq(judgingSubmissions.id, judgingProjects.submissionId),
    )
    .where(
      and(eq(judgingProjects.id, projectId), eq(judgingProjects.eventId, eventId)),
    );
  if (!row) return null;
  const fixes = await reader
    .select()
    .from(judgingDemoFixes)
    .where(eq(judgingDemoFixes.projectId, projectId))
    .orderBy(judgingDemoFixes.createdAt);
  const questions = trackIds.length
    ? await reader
        .select({ id: judgingTracks.id, questions: judgingTracks.questions })
        .from(judgingTracks)
        .where(inArray(judgingTracks.id, trackIds))
    : [];
  const { payload } = row;
  return {
    projectId,
    number: row.number,
    name: payload.name,
    summary: payload.summary,
    writeUp: payload.writeUp,
    demoUrl: payload.demoUrl,
    repoUrl: payload.repoUrl,
    videoUrl: payload.videoUrl,
    aiDisclosure: payload.aiDisclosure,
    members: row.roster.map((m) => m.name),
    receivedAt: row.receivedAt.toISOString(),
    fixes: fixes.map((f) => ({
      id: f.id,
      note: f.note,
      url: f.url,
      by: f.createdBy,
      at: f.createdAt.toISOString(),
    })),
    answers: questions.flatMap((t) =>
      t.questions.map((q) => ({
        label: q.label,
        answer: payload.answers[t.id]?.[q.id] ?? "",
      })),
    ),
  };
}

export type ProjectDetail = NonNullable<Awaited<ReturnType<typeof projectDetail>>>;

export const viewClock = (reader: Reader, event: JudgingEvent) =>
  databaseNow(reader, event);
export const eventFacts = (event: JudgingEvent) => ({
  name: event.name,
  rehearsal: isRehearsal(event),
});
