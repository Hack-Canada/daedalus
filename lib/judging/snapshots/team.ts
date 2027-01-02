import { and, desc, eq, inArray, isNull } from "drizzle-orm";

import {
  judgingDemoFixes,
  judgingMembers,
  judgingNotices,
  judgingProjects,
  judgingRooms,
  judgingScorecards,
  judgingSponsors,
  judgingStations,
  judgingSubmissions,
  judgingTracks,
  judgingVisits,
  teamMembers,
  teams,
} from "@/lib/db/schema";

import { releasesOf } from "../commands/results";
import { getScheduleState, type JudgingEvent, type Reader } from "../principal";
import { submitted } from "../submitted";
import { noticesFor, timersFor, trackNames, type TimerView, type View } from "./shared";

type Placement = { place: number; projectId: string };

const SHOWN = ["booked", "held", "live", "done", "no_show"] as const;

type VisitBits = {
  visit: typeof judgingVisits.$inferSelect;
  label: string;
  room: string;
};

function itineraryItems(rows: VisitBits[], tracks: Map<string, string>, timers: Map<string, TimerView>) {
  return rows.map(({ visit, label, room }) => ({
    id: visit.id,
    kind: visit.kind,
    title: visit.kind === "general" ? "General judging" : (tracks.get(visit.trackId!) ?? "Sponsor"),
    room,
    label,
    status: visit.status,
    startAt: visit.startAt.toISOString(),
    endAt: visit.endAt.toISOString(),
    teamHere: !!visit.teamHereAt,
    checkedIn: !!visit.checkedInAt,
    teamDone: !!visit.teamDoneAt,
    timer: timers.get(visit.id) ?? null,
  }));
}

async function visitRows(reader: Reader, projectIds: string[]) {
  if (!projectIds.length) return [];
  return reader
    .select({
      visit: judgingVisits,
      label: judgingStations.label,
      room: judgingRooms.name,
    })
    .from(judgingVisits)
    .innerJoin(judgingStations, eq(judgingStations.id, judgingVisits.stationId))
    .innerJoin(judgingRooms, eq(judgingRooms.id, judgingStations.roomId))
    .where(
      and(
        inArray(judgingVisits.projectId, projectIds),
        inArray(judgingVisits.status, [...SHOWN]),
      ),
    )
    .orderBy(judgingVisits.startAt);
}

async function published(reader: Reader, event: JudgingEvent, now: Date) {
  const state = await getScheduleState(reader, event.id);
  // Published early still means nobody sees it before the announced time.
  return state.status === "published" && now >= event.schedulePublishAt;
}

export async function teamItinerary(view: View, projectId: string) {
  const { reader, event, now } = view;
  if (!(await published(reader, event, now))) return null;
  const [rows, tracks] = await Promise.all([visitRows(reader, [projectId]), trackNames(reader, event.id)]);
  const live = rows.filter((r) => r.visit.status === "live").map((r) => r.visit.id);
  return itineraryItems(rows, tracks, await timersFor(reader, live));
}

export type ProjectPatch = {
  status: (typeof judgingProjects.$inferSelect)["status"];
  itinerary: Awaited<ReturnType<typeof teamItinerary>>;
  notices: Awaited<ReturnType<typeof noticesFor>>;
};

/** Current Today values for many teams, in a few queries. */
export async function projectPatches(
  reader: Reader,
  event: JudgingEvent,
  projectIds: string[],
  now: Date,
) {
  const patches = new Map<string, ProjectPatch>();
  if (!projectIds.length) return patches;
  const shown = await published(reader, event, now);
  const [projects, rows, tracks, noticeRows] = await Promise.all([
    reader
      .select({ id: judgingProjects.id, status: judgingProjects.status })
      .from(judgingProjects)
      .where(inArray(judgingProjects.id, projectIds)),
    shown ? visitRows(reader, projectIds) : Promise.resolve([] as VisitBits[]),
    shown ? trackNames(reader, event.id) : Promise.resolve(new Map<string, string>()),
    shown
      ? reader
          .select({
            projectId: judgingNotices.projectId,
            id: judgingNotices.id,
            body: judgingNotices.body,
            createdAt: judgingNotices.createdAt,
          })
          .from(judgingNotices)
          .where(inArray(judgingNotices.projectId, projectIds))
          .orderBy(desc(judgingNotices.createdAt), judgingNotices.id)
      : Promise.resolve([]),
  ]);
  const timers = await timersFor(
    reader,
    rows.filter((r) => r.visit.status === "live").map((r) => r.visit.id),
  );
  const visits = new Map<string, VisitBits[]>();
  for (const row of rows) {
    const list = visits.get(row.visit.projectId) ?? [];
    list.push(row);
    visits.set(row.visit.projectId, list);
  }
  const notices = new Map<string, ProjectPatch["notices"]>();
  for (const row of noticeRows) {
    if (!row.projectId) continue;
    const list = notices.get(row.projectId) ?? [];
    if (list.length < 5) list.push({ id: row.id, body: row.body, createdAt: row.createdAt.toISOString() });
    notices.set(row.projectId, list);
  }
  for (const project of projects) {
    const itinerary = shown ? itineraryItems(visits.get(project.id) ?? [], tracks, timers) : null;
    patches.set(project.id, {
      status: project.status,
      itinerary,
      notices: itinerary ? (notices.get(project.id) ?? []) : [],
    });
  }
  return patches;
}

const timesOf = ({ event, who, now }: View) => ({
  times: {
    submissionOpensAt: event.submissionOpensAt.toISOString(),
    submissionCutoffAt: event.submissionCutoffAt.toISOString(),
    schedulePublishAt: event.schedulePublishAt.toISOString(),
    finalsStartAt: event.finalsStartAt.toISOString(),
    finalsRoom: event.finalsRoom,
  },
  open: now >= event.submissionOpensAt && now < event.submissionCutoffAt,
  canEnter: who.user!.role === "hacker",
});

/**
 * Where to be and when. Every team's phone keeps this open all day, so the
 * write-up, draft and track questions stay in teamView.
 */
export async function todayView(view: View) {
  const { reader, event, who } = view;
  const base = timesOf(view);
  const { projectId } = who.user!;
  if (!projectId) return { ...base, project: null };
  const [[project], itinerary, notices, released] = await Promise.all([
    reader
      .select({
        id: judgingProjects.id,
        status: judgingProjects.status,
        name: submitted.name,
        receivedAt: judgingSubmissions.receivedAt,
      })
      .from(judgingProjects)
      .leftJoin(judgingSubmissions, eq(judgingSubmissions.id, judgingProjects.submissionId))
      .where(eq(judgingProjects.id, projectId)),
    teamItinerary(view, projectId),
    noticesFor(reader, projectId),
    releasesOf(reader, event.id),
  ]);
  const finalists = released.get("finalists")?.snapshot as Placement[] | undefined;
  const placements = released.get("placements")?.snapshot as Placement[] | undefined;
  const feedback = released.has("feedback")
    ? (
        await reader
          .select({
            strength: judgingScorecards.strength,
            suggestion: judgingScorecards.suggestion,
          })
          .from(judgingScorecards)
          .where(
            and(
              eq(judgingScorecards.projectId, projectId),
              eq(judgingScorecards.rubric, "general"),
              eq(judgingScorecards.status, "submitted"),
            ),
          )
      ).filter((f) => f.strength || f.suggestion)
    : [];

  return {
    ...base,
    project: {
      id: project.id,
      status: project.status,
      submission: project.receivedAt
        ? { name: project.name, receivedAt: project.receivedAt.toISOString() }
        : null,
    },
    itinerary,
    notices: itinerary ? notices : [],
    finalist: finalists?.some((f) => f.projectId === projectId) ?? false,
    place: placements?.find((p) => p.projectId === projectId)?.place ?? null,
    feedback,
  };
}
export type TodayView = Awaited<ReturnType<typeof todayView>>;

/** What the submission page needs. */
export async function teamView(view: View) {
  const { reader, event, who } = view;
  const me = who.user!;
  const base = timesOf(view);

  if (!me.projectId) {
    const invites = await reader
      .select({ memberId: judgingMembers.id, draft: judgingProjects.draft, number: judgingProjects.number })
      .from(judgingMembers)
      .innerJoin(judgingProjects, eq(judgingProjects.id, judgingMembers.projectId))
      .where(
        and(
          eq(judgingMembers.eventId, event.id),
          eq(judgingMembers.email, me.email),
          isNull(judgingMembers.joinedAt),
          isNull(judgingMembers.removedAt),
        ),
      );
    const [team] = await reader
      .select({ name: teams.name })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(eq(teamMembers.userId, me.id));
    return {
      ...base,
      project: null,
      team: team?.name ?? null,
      invites: invites.map((i) => ({
        memberId: i.memberId,
        name: i.draft.name || `Project ${i.number}`,
      })),
    };
  }

  const projectId = me.projectId;
  const [[project], members, fixes, tracks] =
    await Promise.all([
      reader.select().from(judgingProjects).where(eq(judgingProjects.id, projectId)),
      reader
        .select()
        .from(judgingMembers)
        .where(
          and(
            eq(judgingMembers.projectId, projectId),
            isNull(judgingMembers.removedAt),
          ),
        )
        .orderBy(judgingMembers.createdAt, judgingMembers.name),
      reader
        .select()
        .from(judgingDemoFixes)
        .where(eq(judgingDemoFixes.projectId, projectId))
        .orderBy(judgingDemoFixes.createdAt),
      reader
        .select({
          id: judgingTracks.id,
          name: judgingTracks.name,
          sponsor: judgingSponsors.name,
          prize: judgingTracks.prize,
          criteria: judgingTracks.criteria,
          questions: judgingTracks.questions,
        })
        .from(judgingTracks)
        .innerJoin(judgingSponsors, eq(judgingSponsors.id, judgingTracks.sponsorId))
        .where(
          and(eq(judgingTracks.eventId, event.id), eq(judgingTracks.active, true)),
        )
        .orderBy(judgingTracks.sortOrder, judgingTracks.name),
    ]);
  const [submission] = project.submissionId
    ? await reader
        .select()
        .from(judgingSubmissions)
        .where(eq(judgingSubmissions.id, project.submissionId))
    : [];

  return {
    ...base,
    project: {
      id: project.id,
      number: project.number,
      status: project.status,
      draft: project.draft,
      draftRevision: project.draftRevision,
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        joined: !!m.joinedAt,
        me: m.userId === me.id,
        promo: m.userId === me.id && m.promoConsent,
      })),
      submission: submission
        ? {
            revision: submission.revision,
            receivedAt: submission.receivedAt.toISOString(),
            submittedBy: submission.submittedBy,
            payload: submission.payload,
            roster: submission.roster.map((r) => r.name),
          }
        : null,
      fixes: fixes.map((f) => ({
        id: f.id,
        note: f.note,
        url: f.url,
        by: f.createdBy,
        at: f.createdAt.toISOString(),
      })),
    },
    tracks,
  };
}

export type TeamView = Awaited<ReturnType<typeof teamView>>;
export type ItineraryItem = NonNullable<
  Awaited<ReturnType<typeof teamItinerary>>
>[number];
