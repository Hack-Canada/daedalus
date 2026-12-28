import { and, desc, eq, isNull } from "drizzle-orm";

import {
  judgingBlocks,
  judgingConflicts,
  judgingIssues,
  judgingProjects,
  judgingRequests,
  judgingRooms,
  judgingScorecards,
  judgingSponsorCodes,
  judgingSponsorDecisions,
  judgingSponsors,
  judgingStaff,
  judgingSubmissions,
  judgingTracks,
  judgingTravel,
} from "@/lib/db/schema";

import { loadRules } from "../command";
import { finalTally, releasesOf } from "../commands/results";
import { checkMove, checkSwap, explain, planFrom } from "../commands/schedule";
import { pairPicks, roomPicks } from "../commands/scoring";
import { EVENT_TIMES } from "../commands/setup";
import { JudgingError } from "../errors";
import { missingScores } from "../missing";
import { isLead, requireOrganizer } from "../principal";
import { RULE_KEYS, RULES, visitMs } from "../rules";
import { auditWorld } from "../scheduler/check";
import { weightedTotal } from "../scoring";
import { placeName } from "../world";
import { activeTeams, loadLanes, projectNames, trackNames, type View } from "./shared";

export async function opsView(view: View) {
  const { reader, event, who } = view;
  requireOrganizer(who);
  const lanes = await loadLanes(view);
  const { loaded, names, tracks, state, rules } = lanes;
  const [issues, requests, missing, staff, repos] = await Promise.all([
    reader
      .select()
      .from(judgingIssues)
      .where(and(eq(judgingIssues.eventId, event.id), isNull(judgingIssues.resolvedAt)))
      .orderBy(judgingIssues.createdAt),
    reader
      .select()
      .from(judgingRequests)
      .where(
        and(eq(judgingRequests.eventId, event.id), eq(judgingRequests.status, "waiting")),
      ),
    missingScores(reader, event.id),
    reader
      .select({
        id: judgingStaff.id,
        name: judgingStaff.name,
        kind: judgingStaff.kind,
        stationId: judgingStaff.stationId,
      })
      .from(judgingStaff)
      .where(and(eq(judgingStaff.eventId, event.id), isNull(judgingStaff.revokedAt)))
      .orderBy(judgingStaff.name),
    reader
      .select({ projectId: judgingProjects.id })
      .from(judgingProjects)
      .innerJoin(judgingSubmissions, eq(judgingSubmissions.id, judgingProjects.submissionId))
      .where(
        and(
          eq(judgingProjects.eventId, event.id),
          eq(judgingSubmissions.repoCheck, "unverified"),
        ),
      ),
  ]);
  const team = (projectId: string | null) => {
    const project = projectId ? names.get(projectId) : null;
    return project ? { projectId: projectId!, number: project.number, name: project.name } : null;
  };
  const visits = [...loaded.rows.values()];
  const hasGeneral = new Set(
    visits
      .filter((v) => v.kind === "general" && v.status !== "cancelled")
      .map((v) => v.projectId),
  );
  const published = state.status === "published";
  return {
    lead: isLead(who),
    revision: state.revision,
    published,
    startsAt: (state.startsAt ?? event.judgingStartAt).toISOString(),
    endsAt: event.judgingEndAt.toISOString(),
    lanes: [...loaded.stations.values()]
      .filter((s) => s.active || visits.some((v) => v.stationId === s.id && v.status !== "cancelled"))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({
        ...lanes.lane(s.id),
        people: staff
          .filter((p) => p.stationId === s.id)
          .map((p) => ({ id: p.id, name: p.name, kind: p.kind })),
      })),
    teams: activeTeams(names).map(([projectId, p]) => ({
      projectId,
      number: p.number,
      name: p.name,
      ...p.settings,
    })),
    held: visits
      .filter((v) => v.status === "held")
      .map((v) => ({
        visitId: v.id,
        team: team(v.projectId),
        what: v.trackId ? (tracks.get(v.trackId) ?? "Sponsor") : "General",
        reason: v.holdReason ?? "",
        startAt: v.startAt.toISOString(),
      })),
    requests: requests
      // A held visit already appears above.
      .filter((r) => loaded.rows.get(r.visitId ?? "")?.status !== "held")
      .map((r) => ({
        id: r.id,
        trackId: r.trackId,
        track: tracks.get(r.trackId) ?? "",
        team: team(r.projectId),
        reason: r.reason,
      })),
    issues: issues.map((i) => ({
      id: i.id,
      kind: i.kind,
      note: i.note,
      by: i.raisedBy,
      at: i.createdAt.toISOString(),
      team: team(i.projectId),
      place: i.stationId ? placeName(loaded, i.stationId) : null,
    })),
    clashes: auditWorld(loaded.world).map(({ visit, problems }) => ({
      visitId: visit.id,
      stationId: visit.stationId,
      live: visit.status === "live",
      team: team(visit.projectId),
      startAt: new Date(visit.startAt).toISOString(),
      text: explain(loaded, problems[0]).text,
    })),
    missing: missing.map((m) => ({
      ...m,
      team: team(m.projectId),
      rubric: rules.scoring.value.rubric,
      max: rules.scoring.value.max,
    })),
    unbooked: published
      ? activeTeams(names)
          .filter(([p]) => !hasGeneral.has(p))
          .map(([p]) => team(p)!)
      : [],
    unverified: repos.map((r) => team(r.projectId)!).filter(Boolean),
  };
}
export type OpsView = Awaited<ReturnType<typeof opsView>>;
export type OpsLane = OpsView["lanes"][number];

const instantParam = (view: View, key: string) => {
  const value = view.params.get(key);
  const at = value ? new Date(value) : null;
  if (!at || Number.isNaN(at.getTime())) throw new JudgingError("Pick a time.");
  return at;
};

/** Dry run of publishing. Reads only. */
export async function planView(view: View) {
  requireOrganizer(view.who);
  const lanes = await loadLanes(view);
  const lead = lanes.rules.timing.value.leadMinutes * 60_000;
  const startAt = view.params.get("startAt")
    ? instantParam(view, "startAt").getTime()
    : view.now.getTime() + lead;
  const projectIds = activeTeams(lanes.names)
    .sort(([, a], [, b]) => a.number - b.number)
    .map(([projectId]) => projectId);
  const plan = planFrom(lanes.loaded, projectIds, startAt, visitMs(lanes.rules));
  return {
    revision: lanes.state.revision,
    teams: projectIds.length,
    startAt: new Date(startAt).toISOString(),
    finishAt: plan.finishAt ? new Date(plan.finishAt).toISOString() : null,
    dueAt: view.event.judgingEndAt.toISOString(),
    lastAt: view.event.recoveryEndAt.toISOString(),
    unplaced: plan.unplaced.map((p) => ({
      projectId: p,
      number: lanes.names.get(p)!.number,
      name: lanes.names.get(p)!.name,
    })),
    lanes: plan.lanes.map((l) => ({
      stationId: l.stationId,
      place: placeName(lanes.loaded, l.stationId),
      count: l.count,
      finishAt: l.finishAt ? new Date(l.finishAt).toISOString() : null,
    })),
  };
}
export type PlanView = Awaited<ReturnType<typeof planView>>;

/** Dry run of a move or swap, with the nearest slot that would work. */
export async function moveView(view: View) {
  requireOrganizer(view.who);
  const { loaded, state } = await loadLanes(view);
  const visitId = view.params.get("visit") ?? "";
  const withId = view.params.get("with");
  if (withId) {
    const { problems } = checkSwap(loaded, visitId, withId);
    return { revision: state.revision, problems, suggestion: null };
  }
  const check = checkMove(
    loaded,
    visitId,
    view.params.get("station") ?? "",
    instantParam(view, "startAt").getTime(),
  );
  return {
    revision: state.revision,
    problems: check.problems,
    suggestion: check.suggestion
      ? new Date(check.suggestion.startAt).toISOString()
      : null,
  };
}
export type MoveView = Awaited<ReturnType<typeof moveView>>;

export async function setupView(view: View) {
  const { reader, event, who } = view;
  requireOrganizer(who);
  const lanes = await loadLanes(view);
  const [staff, rooms, travel, breaks, sponsors, tracks, codes, conflicts, drafts] =
    await Promise.all([
      reader
        .select()
        .from(judgingStaff)
        .where(and(eq(judgingStaff.eventId, event.id), isNull(judgingStaff.revokedAt)))
        .orderBy(judgingStaff.name),
      reader
        .select()
        .from(judgingRooms)
        .where(eq(judgingRooms.eventId, event.id))
        .orderBy(judgingRooms.sortOrder),
      reader.select().from(judgingTravel).where(eq(judgingTravel.eventId, event.id)),
      reader
        .select()
        .from(judgingBlocks)
        .where(eq(judgingBlocks.eventId, event.id))
        .orderBy(judgingBlocks.startAt),
      reader
        .select()
        .from(judgingSponsors)
        .where(eq(judgingSponsors.eventId, event.id))
        .orderBy(judgingSponsors.sortOrder, judgingSponsors.name),
      reader
        .select()
        .from(judgingTracks)
        .where(eq(judgingTracks.eventId, event.id))
        .orderBy(judgingTracks.sortOrder, judgingTracks.name),
      reader
        .select()
        .from(judgingSponsorCodes)
        .where(
          and(eq(judgingSponsorCodes.eventId, event.id), isNull(judgingSponsorCodes.revokedAt)),
        )
        .orderBy(desc(judgingSponsorCodes.createdAt)),
      reader.select().from(judgingConflicts).where(eq(judgingConflicts.eventId, event.id)),
      reader
        .select({ status: judgingProjects.status })
        .from(judgingProjects)
        .where(eq(judgingProjects.eventId, event.id)),
    ]);
  return {
    lead: isLead(who),
    revision: lanes.state.revision,
    published: lanes.state.status === "published",
    started: [...lanes.loaded.rows.values()].some((v) => v.status === "live" || v.status === "done"),
    submitted: drafts.filter((p) => p.status === "submitted").length,
    drafts: drafts.filter((p) => p.status === "draft").length,
    finalsRoom: event.finalsRoom,
    times: EVENT_TIMES.map(([key, label]) => ({
      key,
      label,
      at: event[key].toISOString(),
    })),
    rules: RULE_KEYS.map((key) => ({
      key,
      label: RULES[key].label,
      blocks: RULES[key].blocks,
      ...lanes.rules[key],
    })),
    staff: staff.map((s) => ({
      id: s.id,
      kind: s.kind,
      name: s.name,
      email: s.email,
      affiliation: s.affiliation,
      stationId: s.stationId,
      trackId: s.trackId,
      here: !!s.checkedInAt,
      joined: !!s.userId,
      conflicts: conflicts.filter((c) => c.staffId === s.id).map((c) => c.projectId),
    })),
    rooms: rooms.map((r) => ({ id: r.id, name: r.name, slug: r.slug, kind: r.kind })),
    stations: [...lanes.loaded.stations.values()]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({
        id: s.id,
        roomId: s.roomId,
        room: s.roomName,
        label: s.label,
        kind: s.kind,
        sponsorId: s.sponsorId,
        active: s.active,
        opensAt: s.opensAt?.toISOString() ?? null,
        closesAt: s.closesAt?.toISOString() ?? null,
      })),
    travel: travel.map((t) => ({ from: t.fromRoomId, to: t.toRoomId, seconds: t.seconds })),
    breaks: breaks.map((b) => ({
      id: b.id,
      label: b.label,
      stationId: b.stationId,
      startAt: b.startAt.toISOString(),
      endAt: b.endAt.toISOString(),
    })),
    sponsors: sponsors.map((s) => ({ id: s.id, name: s.name })),
    tracks: tracks.map(({ eventId: _event, ...t }) => t),
    // Hashes never leave the server.
    codes: codes.map((c) => ({
      id: c.id,
      sponsorId: c.sponsorId,
      representative: c.representative,
      expiresAt: c.expiresAt.toISOString(),
    })),
    teams: activeTeams(lanes.names).map(([projectId, p]) => ({
      projectId,
      number: p.number,
      name: p.name,
    })),
  };
}
export type SetupView = Awaited<ReturnType<typeof setupView>>;

export async function resultsView(view: View) {
  const { reader, event, who } = view;
  requireOrganizer(who);
  const [rules, names, tracks, cards, staff, pairs, rooms, released, decisions, trackRows] =
    await Promise.all([
      loadRules(reader, event.id),
      projectNames(reader, event.id),
      trackNames(reader, event.id),
      reader
        .select()
        .from(judgingScorecards)
        .where(eq(judgingScorecards.eventId, event.id)),
      reader
        .select({ id: judgingStaff.id, name: judgingStaff.name })
        .from(judgingStaff)
        .where(eq(judgingStaff.eventId, event.id)),
      pairPicks(reader, event.id),
      roomPicks(reader, event.id),
      releasesOf(reader, event.id),
      reader
        .select()
        .from(judgingSponsorDecisions)
        .where(eq(judgingSponsorDecisions.eventId, event.id)),
      reader
        .select({ track: judgingTracks, sponsor: judgingSponsors.name })
        .from(judgingTracks)
        .innerJoin(judgingSponsors, eq(judgingSponsors.id, judgingTracks.sponsorId))
        .where(eq(judgingTracks.eventId, event.id))
        .orderBy(judgingTracks.sortOrder, judgingTracks.name),
    ]);
  const { rubric, max } = rules.scoring.value;
  const missing = await missingScores(reader, event.id);
  const tally = await finalTally(reader, event.id, rules);
  const people = new Map(staff.map((s) => [s.id, s.name]));
  const team = (projectId: string | null) => {
    const p = projectId ? names.get(projectId) : null;
    return p ? { projectId: projectId!, number: p.number, name: p.name } : null;
  };

  // Averages stay within a pair's own teams. They inform the fifth seat and
  // are never adjusted across pairs or used to pick anyone.
  const scored = new Map<
    string,
    { judge: string; scores: Record<string, number>; total: number }[]
  >();
  for (const card of cards) {
    if (card.rubric !== "general" || card.status !== "submitted") continue;
    const total = weightedTotal(rubric, max, card.scores);
    if (total === null) continue;
    scored.set(card.projectId, [
      ...(scored.get(card.projectId) ?? []),
      { judge: people.get(card.staffId) ?? "", scores: card.scores, total },
    ]);
  }
  const owed = new Map<string, number>();
  for (const m of missing) owed.set(m.projectId, (owed.get(m.projectId) ?? 0) + 1);
  const pairPickIds = new Set(
    [...pairs.values()].map((p) => p.agreedId).filter(Boolean),
  );
  const board = [...scored]
    .map(([projectId, list]) => ({
      ...team(projectId)!,
      average: Math.round((list.reduce((s, c) => s + c.total, 0) / list.length) * 10) / 10,
      cards: list,
      missing: owed.get(projectId) ?? 0,
      pairPick: pairPickIds.has(projectId),
    }))
    .sort((a, b) => b.average - a.average || a.number - b.number);

  return {
    lead: isLead(who),
    rubric,
    max,
    missing: missing.map((m) => ({ ...m, team: team(m.projectId), rubric, max })),
    rooms: rooms.map((r) => ({
      id: r.id,
      name: r.name,
      agreed: team(r.agreedId),
      pairs: r.pairs.map((p) => ({
        label: p.label,
        pick: team(p.pickId),
        // Only whether they are done. The private first picks stay private.
        waitingOn: p.pickId ? null : p.revealed ? "Discussing" : "Choosing",
        vote: team(p.voteId),
      })),
    })),
    board: board.slice(0, 60),
    finalists: tally.finalists,
    released: Object.fromEntries(
      [...released].map(([key, r]) => [
        key,
        { at: r.releasedAt.toISOString(), by: r.releasedBy, snapshot: r.snapshot },
      ]),
    ),
    ballots: tally.pairs,
    tally: tally.rows.map((r) => ({ ...r, team: team(r.projectId) })),
    ties: tally.ties.map((t) => t.map((p) => team(p)!)),
    decisions: trackRows.map(({ track, sponsor }) => {
      const d = decisions.find((x) => x.trackId === track.id);
      return {
        trackId: track.id,
        track: tracks.get(track.id) ?? "",
        sponsor,
        judgedBy: track.judgedBy,
        confirmBy: track.confirmBy,
        ranking: (d?.ranking ?? []).map((p) => team(p)!).filter(Boolean),
        prize: d?.prize ?? "",
        delivery: d?.delivery ?? "",
        confirmedAt: d?.confirmedAt?.toISOString() ?? null,
        confirmedBy: d?.confirmedBy ?? null,
        partnerReference: d?.partnerReference ?? null,
      };
    }),
    rules: Object.fromEntries(RULE_KEYS.map((k) => [k, rules[k].approved])),
  };
}
export type ResultsView = Awaited<ReturnType<typeof resultsView>>;
