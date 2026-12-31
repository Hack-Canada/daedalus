import { and, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";

import {
  judgingBallots,
  judgingPanels,
  judgingProjects,
  judgingSubmissions,
  judgingScorecards,
  judgingStaff,
  judgingVisits,
} from "@/lib/db/schema";

import { roomPicks } from "../commands/picks";
import { finalistsOf, releasesOf, votingPairs } from "../commands/results";
import { publicCard } from "../commands/scoring";
import { forbidden } from "../errors";
import {
  isOrganizer,
  requireJudge,
  timekeeperRows,
  type Reader,
  type StaffRow,
} from "../principal";
import { finalsSchedule } from "../time";
import { devpostLink } from "../submission";
import { submitted } from "../submitted";
import { loadLanes, noticesFor, type View } from "./shared";

/**
 * Whether a general judge may open a project: it is in their pair's queue, they
 * sat in on it, or it is an announced finalist.
 */
export async function judgeMayOpen(
  reader: Reader,
  eventId: string,
  judge: StaffRow,
  projectId: string,
) {
  const [visit] = await reader
    .select({ id: judgingVisits.id })
    .from(judgingVisits)
    .leftJoin(
      judgingPanels,
      and(eq(judgingPanels.visitId, judgingVisits.id), eq(judgingPanels.staffId, judge.id)),
    )
    .where(
      and(
        eq(judgingVisits.eventId, eventId),
        eq(judgingVisits.projectId, projectId),
        or(
          isNotNull(judgingPanels.staffId),
          judge.stationId
            ? and(
                eq(judgingVisits.stationId, judge.stationId),
                ne(judgingVisits.status, "cancelled"),
              )
            : undefined,
        ),
      ),
    )
    .limit(1);
  if (visit) return true;
  return (
    (await releasesOf(reader, eventId)).has("finalists") &&
    (await finalistsOf(reader, eventId)).some((f) => f.projectId === projectId)
  );
}

/** Published project details and display names, for projects already in this view. */
async function program(reader: Reader, eventId: string, ids: string[]) {
  if (!ids.length) return {} as Record<string, { name: string; summary: string; devpost: string | null; members: string[] }>;
  const rows = await reader
    .select({ id: judgingProjects.id, number: judgingProjects.number, ...submitted, roster: judgingSubmissions.roster })
    .from(judgingProjects)
    .innerJoin(judgingSubmissions, eq(judgingProjects.submissionId, judgingSubmissions.id))
    .where(and(eq(judgingProjects.eventId, eventId), inArray(judgingProjects.id, ids)));
  const key = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
  const byName = Map.groupBy(rows, (row) => key(row.name));
  return Object.fromEntries(rows.map(({ id, number, roster, ...entry }) => [
    id, {
      name: byName.get(key(entry.name))!.length > 1 ? `${entry.name} · #${number}` : entry.name,
      summary: entry.summary,
      devpost: devpostLink(entry),
      members: roster.map((m) => m.name),
    },
  ]));
}

export async function judgeView(view: View) {
  const { reader, event, who } = view;
  const judge = requireJudge(who);
  const me = {
    staffId: judge.id,
    name: judge.name,
    confirmed: !!judge.nameConfirmedAt,
  };
  const [lanes, cards] = await Promise.all([
    loadLanes(view),
    reader
      .select()
      .from(judgingScorecards)
      .where(
        and(
          eq(judgingScorecards.staffId, judge.id),
          eq(judgingScorecards.rubric, "general"),
        ),
      ),
  ]);
  const personal = {
    me,
    rubric: lanes.rules.scoring.value.rubric,
    max: lanes.rules.scoring.value.max,
    cards: cards.map((card) => ({ ...publicCard(card), projectName: lanes.names.get(card.projectId)?.name })),
  };
  const stationId = judge.stationId;
  if (!stationId) return { ...personal, station: null };
  const lane = lanes.lane(stationId);
  const [confirmed, people, notices, seats] = await Promise.all([
    finalistsOf(reader, event.id),
    reader
      .select({ id: judgingStaff.id, name: judgingStaff.name, kind: judgingStaff.kind })
      .from(judgingStaff)
      .where(
        and(
          eq(judgingStaff.stationId, stationId),
          inArray(judgingStaff.kind, ["judge", "timekeeper"]),
          isNull(judgingStaff.revokedAt),
        ),
      ),
    noticesFor(reader, { stationId }),
    // Demos I sat in on, including any from a pair I have since left.
    reader
      .select({ projectId: judgingVisits.projectId, visitId: judgingVisits.id })
      .from(judgingPanels)
      .innerJoin(judgingVisits, eq(judgingVisits.id, judgingPanels.visitId))
      .where(
        and(eq(judgingPanels.staffId, judge.id), isNull(judgingPanels.excusedReason)),
      )
      .orderBy(judgingVisits.startAt, judgingVisits.id),
  ]);
  const projects = await program(reader, event.id, [...lane.visits, ...seats].map((v) => v.projectId));
  const submitted = new Set(
    cards.filter((c) => c.status === "submitted").map((c) => c.projectId),
  );
  return {
    ...personal,
    station: { id: stationId, label: lane.label, room: lane.room },
    partners: people.filter((p) => p.kind === "judge" && p.id !== judge.id).map((p) => p.name),
    timekeeper: people.find((p) => p.kind === "timekeeper")?.name ?? null,
    lane,
    projects,
    closed: confirmed.length > 0,
    scoringRule: lanes.rules.scoring.approved,
    scorable: seats.map((s) => s.projectId),
    owed: seats
      .filter((s) => !submitted.has(s.projectId))
      .map((s) => ({
        projectId: s.projectId,
        number: lanes.names.get(s.projectId)?.number ?? 0,
        name: lanes.names.get(s.projectId)?.name ?? "",
      })),
    notices,
  };
}
export type JudgeData = Awaited<ReturnType<typeof judgeView>>;
export type JudgeView = Extract<JudgeData, { station: object }>;

/** Who a judge sits with, for the header. */
const seatOf = (pairs: Awaited<ReturnType<typeof votingPairs>>, judge: StaffRow) => {
  const pair = pairs.find((p) => p.stationId === judge.stationId);
  return pair ? { label: pair.label, partners: pair.judges.filter((name) => name !== judge.name) } : null;
};

/** All judges in one room see the same projects and approvals. No individual scores. */
export async function picksView({ reader, event, who }: View) {
  const judge = requireJudge(who);
  const [rooms, confirmed, pairs] = await Promise.all([
    roomPicks(reader, event.id), finalistsOf(reader, event.id), votingPairs(reader, event.id),
  ]);
  const room = rooms.find((r) => r.judges.some((j) => j.staffId === judge.id));
  if (!room) return { station: null };
  const projects = await program(reader, event.id, room.options);
  return {
    station: { id: room.id, name: room.name },
    pair: seatOf(pairs, judge),
    options: room.options.map((projectId) => ({
      projectId, name: projects[projectId].name, devpost: projects[projectId].devpost,
    })),
    pending: room.pending,
    judges: room.judges.map((j) => ({ name: j.name, mine: j.staffId === judge.id, approved: j.approved })),
    revision: room.revision,
    selected: room.selected,
    submitted: room.submitted,
    closed: confirmed.length > 0,
  };
}
export type PicksView = Extract<
  Awaited<ReturnType<typeof picksView>>,
  { station: object }
>;

export async function finalsView(view: View) {
  const { reader, event, who } = view;
  const judge = requireJudge(who);
  const [released, pairs] = await Promise.all([releasesOf(reader, event.id), votingPairs(reader, event.id)]);
  const base = {
    seat: seatOf(pairs, judge),
    startsAt: event.finalsStartAt.toISOString(),
    room: event.finalsRoom,
    closed: released.has("placements"),
  };
  // Confirmed but unreleased finalists are not visible to judges.
  if (!released.has("finalists")) {
    const confirmed = (await finalistsOf(reader, event.id)).length > 0;
    const needsPicks = !confirmed && (await roomPicks(reader, event.id)).some(
      (room) => !room.submitted && room.judges.some((j) => j.staffId === judge.id),
    );
    return { ...base, finalists: null, needsPicks };
  }
  const [finalists, ballots] = await Promise.all([
    finalistsOf(reader, event.id),
    reader
      .select()
      .from(judgingBallots)
      .where(
        and(
          eq(judgingBallots.eventId, event.id),
          eq(judgingBallots.stationId, judge.stationId ?? ""),
        ),
      ),
  ]);
  const projects = await program(reader, event.id, finalists.map((f) => f.projectId));
  const pair = pairs.find((p) => p.stationId === judge.stationId);
  const [ballot] = ballots;
  return {
    ...base,
    finalists: finalsSchedule(finalists.map(({ seat, projectId, number }) => ({
      ...projects[projectId],
      seat,
      projectId,
      number,
    })), event.finalsStartAt, event.finalsEndAt),
    pair: pair ?? null,
    ballot: ballot
      ? {
          ranking: ballot.ranking,
          revision: ballot.revision,
          by: ballot.submittedBy,
          excused: ballot.excusedReason,
        }
      : null,
  };
}
export type FinalsView = Awaited<ReturnType<typeof finalsView>>;

/** The queue and clock for one station. No scores, notes or contacts. */
export async function volunteerView(view: View) {
  const { reader, who, params } = view;
  const asked = params.get("station");
  const mine = timekeeperRows(who).find((s) => s.stationId)?.stationId ?? null;
  if (!isOrganizer(who) && !timekeeperRows(who).length)
    throw forbidden("Timekeepers only.");
  if (asked && asked !== mine && !isOrganizer(who))
    throw forbidden("You aren't assigned to this station.");
  const stationId = asked ?? mine;
  const lanes = await loadLanes(view);
  const stations = isOrganizer(who)
    ? [...lanes.loaded.stations.values()]
        .filter((s) => s.active)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((s) => ({ id: s.id, name: `${s.roomName}, ${s.label}` }))
    : [];
  if (!stationId || !lanes.loaded.stations.has(stationId))
    return { lane: null, stations };
  return {
    stations,
    lane: lanes.lane(stationId),
    published: lanes.state.status === "published",
    notices: await noticesFor(reader, { stationId }),
  };
}
export type VolunteerView = Awaited<ReturnType<typeof volunteerView>>;
