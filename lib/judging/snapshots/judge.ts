import { and, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";

import {
  judgingBallots,
  judgingPanels,
  judgingScorecards,
  judgingStaff,
  judgingVisits,
} from "@/lib/db/schema";

import { loadRules } from "../command";
import { finalistsOf, releasesOf, votingPairs } from "../commands/results";
import { pairPicks, publicCard, roomPicks } from "../commands/scoring";
import { forbidden } from "../errors";
import { missingScores } from "../missing";
import {
  isOrganizer,
  requireJudge,
  timekeeperRows,
  type Reader,
  type StaffRow,
} from "../principal";
import { weightedTotal } from "../scoring";
import { loadLanes, noticesFor, projectNames, type View } from "./shared";

/**
 * Whether a general judge may open a project: it is in their pair's queue, they
 * sat in on it, their room is weighing it, or it is an announced finalist.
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
  if (
    (await releasesOf(reader, eventId)).has("finalists") &&
    (await finalistsOf(reader, eventId)).some((f) => f.projectId === projectId)
  )
    return true;
  if (!judge.stationId) return false;
  const room = (await roomPicks(reader, eventId)).find((r) =>
    r.pairs.some((p) => p.stationId === judge.stationId),
  );
  return !!room?.pairs.some((p) => p.pickId === projectId);
}

export async function judgeView(view: View) {
  const { reader, event, who } = view;
  const judge = requireJudge(who);
  const me = {
    staffId: judge.id,
    name: judge.name,
    confirmed: !!judge.nameConfirmedAt,
  };
  if (!judge.stationId) return { me, station: null };
  const stationId = judge.stationId;

  const lanes = await loadLanes(view);
  const lane = lanes.lane(stationId);
  const [people, cards, notices, seats] = await Promise.all([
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
    reader
      .select()
      .from(judgingScorecards)
      .where(
        and(
          eq(judgingScorecards.staffId, judge.id),
          eq(judgingScorecards.rubric, "general"),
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
      ),
  ]);
  const submitted = new Set(
    cards.filter((c) => c.status === "submitted").map((c) => c.projectId),
  );
  return {
    me,
    station: { id: stationId, label: lane.label, room: lane.room },
    partners: people.filter((p) => p.kind === "judge" && p.id !== judge.id).map((p) => p.name),
    timekeeper: people.find((p) => p.kind === "timekeeper")?.name ?? null,
    lane,
    rubric: lanes.rules.scoring.value.rubric,
    max: lanes.rules.scoring.value.max,
    scoringRule: lanes.rules.scoring.approved,
    cards: cards.map(publicCard),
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
export type JudgeView = Extract<
  Awaited<ReturnType<typeof judgeView>>,
  { station: object }
>;

/** Picks and finals for one judge. A partner's pick shows once both are in. */
export async function picksView(view: View) {
  const { reader, event, who } = view;
  const judge = requireJudge(who);
  if (!judge.stationId) return { station: null };
  const stationId = judge.stationId;
  const [rules, names, pairs, rooms, released, visits, cards] = await Promise.all([
    loadRules(reader, event.id),
    projectNames(reader, event.id),
    pairPicks(reader, event.id),
    roomPicks(reader, event.id),
    releasesOf(reader, event.id),
    reader
      .select({ projectId: judgingVisits.projectId, status: judgingVisits.status })
      .from(judgingVisits)
      .where(
        and(
          eq(judgingVisits.stationId, stationId),
          eq(judgingVisits.kind, "general"),
          inArray(judgingVisits.status, ["booked", "live", "done"]),
        ),
      )
      .orderBy(judgingVisits.startAt),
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
  const { rubric, max } = rules.scoring.value;
  const named = (projectId: string | null) =>
    projectId
      ? { projectId, number: names.get(projectId)?.number ?? 0, name: names.get(projectId)?.name ?? "" }
      : null;
  const pair = pairs.get(stationId);
  const room = rooms.find((r) => r.pairs.some((p) => p.stationId === stationId));
  const roomStations = new Set(room?.pairs.map((p) => p.stationId));
  const owed = (await missingScores(reader, event.id)).filter((m) =>
    roomStations.has(m.stationId),
  );
  const myself = pair?.judges.find((j) => j.id === judge.id);
  return {
    station: { id: stationId },
    waiting: visits.filter((v) => v.status !== "done").length,
    options: visits
      .filter((v) => v.status !== "booked")
      .map((v) => {
        const card = cards.find((c) => c.projectId === v.projectId);
        return {
          ...named(v.projectId)!,
          total: card ? weightedTotal(rubric, max, card.scores) : null,
        };
      })
      .sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || a.number - b.number),
    mine: named(myself?.nominated ?? null),
    myAgreed: myself?.agreed ?? null,
    partners: (pair?.judges ?? [])
      .filter((j) => j.id !== judge.id)
      .map((j) => ({
        name: j.name,
        chosen: !!j.nominated,
        pick: pair!.revealed ? named(j.nominated) : null,
        agreed: pair!.revealed ? j.agreed : null,
      })),
    revealed: pair?.revealed ?? false,
    pairPick: named(pair?.agreedId ?? null),
    room: room && {
      name: room.name,
      pairs: room.pairs.map((p) => ({
        label: p.label,
        mine: p.stationId === stationId,
        pick: named(p.pickId),
        vote: named(p.voteId),
      })),
      agreed: named(room.agreedId),
      missing: owed.map((m) => ({ judge: m.judge, ...named(m.projectId)! })),
    },
    closed: (await finalistsOf(reader, event.id)).length > 0,
    released: released.has("finalists"),
  };
}
export type PicksView = Extract<
  Awaited<ReturnType<typeof picksView>>,
  { station: object }
>;

export async function finalsView(view: View) {
  const { reader, event, who } = view;
  const judge = requireJudge(who);
  const released = await releasesOf(reader, event.id);
  const base = {
    startsAt: event.finalsStartAt.toISOString(),
    room: event.finalsRoom,
    closed: released.has("placements"),
  };
  // Confirmed but unreleased finalists are not visible to judges.
  if (!released.has("finalists")) return { ...base, finalists: null };
  const [finalists, pairs, ballots] = await Promise.all([
    finalistsOf(reader, event.id),
    votingPairs(reader, event.id),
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
  const pair = pairs.find((p) => p.stationId === judge.stationId);
  const [ballot] = ballots;
  return {
    ...base,
    finalists: finalists.map(({ seat, projectId, number, name }) => ({
      seat,
      projectId,
      number,
      name,
    })),
    pair: pair ? { label: pair.label, room: pair.room, judges: pair.judges } : null,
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
