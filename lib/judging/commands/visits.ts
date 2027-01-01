import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import {
  judgingIssues,
  judgingPanels,
  judgingRoomSelections,
  judgingStaff,
  judgingTimers,
  judgingVisits,
} from "@/lib/db/schema";

import { command, type Ctx } from "../command";
import { forbidden, JudgingError, missing } from "../errors";
import {
  isOrganizer,
  requireOrganizer,
  requireProject,
  timekeeperRows,
  type Principal,
} from "../principal";
import { requireRule } from "../rules";
import { startProblems, type Problem } from "../scheduler/check";
import { settleLane } from "../scheduler/replan";
import { ceilMinute } from "../scheduler/world";
import { formatTime } from "../time";
import type { TimerPhase, TimerPhaseKey } from "../types";
import {
  applyChanges,
  changeVisit,
  loadCtxWorld,
  notify,
  visitIn,
  type Loaded,
  type VisitRow,
} from "../world";
import { bookGeneral, explain, noSlot, requirePublished, summary } from "./schedule";
import { requireOpenScoring } from "./scoring";
import { bookSponsor, requireTrack } from "./sponsor";

const id = z.string().min(1).max(64);
const note = z.string().trim().min(3, "Add a short note.").max(500);

/** Why a demo can't start now, and when it can. */
function notYet(loaded: Loaded, problem: Problem) {
  const at = Number.isFinite(problem.clearAt)
    ? formatTime(new Date(ceilMinute(problem.clearAt)))
    : null;
  switch (problem.kind) {
    case "closed":
      return at
        ? `Demos here start at ${at}.`
        : "This demo would run past closing. Ask an organizer for a new slot.";
    case "break":
      return `This runs into a break. Start after ${at}, or ask an organizer to move it.`;
    case "team":
    case "walk":
      return `This team is still walking over. Start at ${at}.`;
    case "person":
      return at
        ? `Someone judging here is needed at another demo. Start at ${at}.`
        : "Someone judging here is needed at another demo. Wait until it finishes.";
    default:
      return explain(loaded, problem).text;
  }
}

const signedIn = (who: Principal) => {
  if (!who.user && !who.sponsor) throw forbidden("Sign in first.");
};

/**
 * Runs the clock for one demo: organizers, the station's timekeeper, whoever
 * judges its track, or the pair itself when no timekeeper is assigned. Tracks
 * share a company's tables, so a table alone gives a sponsor nothing.
 */
export async function requireOperator(ctx: Ctx, loaded: Loaded, row: VisitRow) {
  // Recheck only the caller's authenticated grants after acquiring the schedule lock.
  // A move or revocation may have committed while the clock action was queued.
  const staff = ctx.who.staff.length ? await ctx.tx
    .select()
    .from(judgingStaff)
    .where(and(
      eq(judgingStaff.eventId, ctx.event.id),
      inArray(judgingStaff.id, ctx.who.staff.map((s) => s.id)),
      isNull(judgingStaff.revokedAt),
    )) : [];
  const who = { ...ctx.who, staff };
  const { stationId } = row;
  if (isOrganizer(who)) return;
  if (timekeeperRows(who).some((s) => s.stationId === stationId)) return;
  const station = loaded.stations.get(stationId);
  if (station?.kind === "sponsor") {
    if (row.trackId && (who.sponsor || who.staff.some((s) => s.kind === "reviewer"))) {
      await requireTrack(ctx.tx, who, row.trackId);
      return;
    }
  } else if (
    who.staff.some((s) => s.kind === "judge" && s.stationId === stationId)
  ) {
    const [keeper] = await ctx.tx
      .select({ id: judgingStaff.id })
      .from(judgingStaff)
      .where(
        and(
          eq(judgingStaff.kind, "timekeeper"),
          eq(judgingStaff.stationId, stationId),
          isNull(judgingStaff.revokedAt),
        ),
      )
      .limit(1);
    if (!keeper) return;
    throw forbidden("The timekeeper runs the clock here.");
  }
  throw forbidden("You aren't assigned to this station.");
}

async function openVisit(ctx: Ctx, visitId: string) {
  const loaded = await loadCtxWorld(ctx);
  const row = visitIn(loaded, visitId);
  await requireOperator(ctx, loaded, row);
  return { loaded, row };
}

const visitOnly = z.object({ visitId: id });

export const visitCommands = {
  "visit.checkIn": command({
    input: visitOnly,
    allow: signedIn,
    asSponsor: true,
    lock: "schedule",
    async run(ctx, input) {
      const { loaded, row } = await openVisit(ctx, input.visitId);
      if (row.status !== "booked")
        throw new JudgingError("That demo isn't waiting to start.", 409);
      await changeVisit(ctx, loaded, row, { checkedInAt: ctx.now }, "Checked in");
    },
  }),

  "visit.start": command({
    input: visitOnly,
    allow: signedIn,
    asSponsor: true,
    lock: "schedule",
    async run(ctx, input) {
      await requirePublished(ctx);
      const { loaded, row } = await openVisit(ctx, input.visitId);
      if (row.status === "held")
        throw new JudgingError("This demo is on hold. An organizer needs to rebook it.", 409);
      if (row.status !== "booked")
        throw new JudgingError("This demo has already started.", 409);
      const others = [...loaded.rows.values()].filter((v) => v.status === "live");
      if (others.some((v) => v.stationId === row.stationId))
        throw new JudgingError("Another demo is still running here.", 409);
      if (others.some((v) => v.projectId === row.projectId))
        throw new JudgingError("This team is still in another demo.", 409);

      const phases = await phasesFor(ctx, row);
      const endAt = new Date(phases.at(-1)!.endsAt);
      const [blocker] = startProblems(
        loaded.world,
        loaded.world.visits.get(row.id)!,
        endAt.getTime(),
      );
      if (blocker) throw new JudgingError(notYet(loaded, blocker), 409);

      const live = await changeVisit(
        ctx,
        loaded,
        row,
        {
          status: "live",
          startAt: ctx.now,
          endAt,
          actualStartAt: ctx.now,
          checkedInAt: row.checkedInAt ?? ctx.now,
        },
        "Started",
      );
      await ctx.tx.insert(judgingTimers).values({
        visitId: row.id,
        startedAt: ctx.now,
        phases,
        startedBy: ctx.actor.key,
      });
      if (row.kind === "general") {
        await requireOpenScoring(ctx);
        // A new contender changes the decision, even if both current picks remain eligible.
        // visit.start and pick.submit already share the event's schedule lock.
        await ctx.tx.update(judgingRoomSelections)
          .set({ approvals: [], revision: sql`${judgingRoomSelections.revision} + 1` })
          .where(eq(judgingRoomSelections.roomId, loaded.stations.get(row.stationId)!.roomId));
        const judges = await ctx.tx
          .select({ id: judgingStaff.id })
          .from(judgingStaff)
          .where(
            and(
              eq(judgingStaff.kind, "judge"),
              eq(judgingStaff.stationId, row.stationId),
              isNull(judgingStaff.revokedAt),
            ),
          );
        if (judges.length)
          await ctx.tx
            .insert(judgingPanels)
            .values(judges.map((j) => ({ visitId: row.id, staffId: j.id })));
      }
      return { ...(await settle(ctx, loaded, live)), endAt };
    },
  }),

  "visit.extend": command({
    input: z.object({
      visitId: id,
      seconds: z.union([z.literal(30), z.literal(60)]),
    }),
    allow: signedIn,
    asSponsor: true,
    lock: "schedule",
    async run(ctx, input) {
      const { loaded, row } = await openVisit(ctx, input.visitId);
      if (row.status !== "live") throw new JudgingError("This demo isn't running.", 409);
      const [timer] = await ctx.tx
        .select()
        .from(judgingTimers)
        .where(eq(judgingTimers.visitId, row.id));
      const phases = extendPhases(timer.phases, ctx.now.getTime(), input.seconds);
      const [blocker] = startProblems(
        loaded.world,
        loaded.world.visits.get(row.id)!,
        Date.parse(phases.at(-1)!.endsAt),
      );
      if (blocker) throw new JudgingError(notYet(loaded, blocker), 409);
      await ctx.tx
        .update(judgingTimers)
        .set({ phases, extendedSeconds: timer.extendedSeconds + input.seconds })
        .where(eq(judgingTimers.visitId, row.id));
      const live = await changeVisit(
        ctx,
        loaded,
        row,
        { endAt: new Date(phases.at(-1)!.endsAt) },
        `Extended ${input.seconds} seconds`,
      );
      return settle(ctx, loaded, live);
    },
  }),

  "visit.finish": command({
    input: visitOnly,
    allow: signedIn,
    asSponsor: true,
    lock: "schedule",
    async run(ctx, input) {
      const { loaded, row } = await openVisit(ctx, input.visitId);
      if (row.status !== "live") throw new JudgingError("This demo isn't running.", 409);
      // Count any overrun against the lane before the room is freed.
      const result = await settle(ctx, loaded, row);
      await changeVisit(
        ctx,
        loaded,
        row,
        { status: "done", actualEndAt: ctx.now },
        "Finished",
      );
      await ctx.tx
        .update(judgingTimers)
        .set({ endedAt: ctx.now })
        .where(eq(judgingTimers.visitId, row.id));
      return result;
    },
  }),

  /** Recorded here, decided by an organizer. */
  "visit.noShow": command({
    input: z.object({ visitId: id, note }),
    allow: signedIn,
    asSponsor: true,
    lock: "schedule",
    async run(ctx, input) {
      const { loaded, row } = await openVisit(ctx, input.visitId);
      if (row.status !== "booked")
        throw new JudgingError("That demo isn't waiting to start.", 409);
      if (row.startAt > ctx.now)
        throw new JudgingError("Wait until the start time.", 409);
      await changeVisit(ctx, loaded, row, { status: "no_show" }, input.note);
      await ctx.tx.insert(judgingIssues).values({
        eventId: ctx.event.id,
        kind: "no_show",
        projectId: row.projectId,
        visitId: row.id,
        stationId: row.stationId,
        note: input.note,
        raisedBy: ctx.actor.name,
      });
      await notify(
        ctx,
        { projectId: row.projectId, visitId: row.id },
        "You were marked absent. Find an organizer now.",
      );
    },
  }),

  "issue.resolve": command({
    input: z.object({
      issueId: id,
      disposition: z.enum(["rebooked", "absent", "handled"]),
      note,
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      const [issue] = await ctx.tx
        .select()
        .from(judgingIssues)
        .where(
          and(
            eq(judgingIssues.id, input.issueId),
            eq(judgingIssues.eventId, ctx.event.id),
          ),
        );
      if (!issue) throw missing();
      if (issue.resolvedAt) throw new JudgingError("Already resolved.", 409);
      if (issue.kind === "no_show") {
        requireRule(ctx.rules, "lateTeams", ctx.rehearsal);
        if (input.disposition === "handled")
          throw new JudgingError("Choose a new slot or mark the team absent.");
        if (input.disposition === "rebooked") await rebook(ctx, issue.visitId!);
      } else if (input.disposition !== "handled") {
        throw new JudgingError("That choice is for no-shows.");
      }
      await ctx.tx
        .update(judgingIssues)
        .set({
          disposition: input.disposition,
          resolution: input.note,
          resolvedBy: ctx.actor.name,
          resolvedAt: ctx.now,
        })
        .where(eq(judgingIssues.id, issue.id));
      // An open no-show holds up its room's picks.
      ctx.touch("crew");
    },
  }),

  "team.here": command({
    lock: "schedule",
    input: visitOnly,
    allow: requireProject,
    async run(ctx, input) {
      await ackVisit(ctx, input.visitId, { teamHereAt: ctx.now }, ["booked"]);
    },
  }),

  /** The team's own tick. The operator's record is the official one. */
  "team.done": command({
    input: visitOnly,
    allow: requireProject,
    async run(ctx, input) {
      await ackVisit(ctx, input.visitId, { teamDoneAt: ctx.now }, ["live", "done"]);
    },
  }),

  "issue.report": command({
    input: z.object({
      visitId: id.nullable(),
      kind: z.enum(["help", "conflict"]),
      note,
    }),
    allow: signedIn,
    async run(ctx, input) {
      const { who } = ctx;
      let row: VisitRow | undefined;
      if (input.visitId) {
        [row] = await ctx.tx
          .select()
          .from(judgingVisits)
          .where(
            and(
              eq(judgingVisits.id, input.visitId),
              eq(judgingVisits.eventId, ctx.event.id),
            ),
          );
        const mine =
          row &&
          (isOrganizer(who) ||
            row.projectId === who.user?.projectId ||
            who.staff.some((s) => s.stationId === row!.stationId));
        if (!mine) throw forbidden();
      } else if (!who.user?.projectId && !who.staff.length) throw forbidden();
      const staffStation = who.staff.find((s) => s.stationId)?.stationId;
      await ctx.tx.insert(judgingIssues).values({
        eventId: ctx.event.id,
        kind: input.kind,
        projectId: row?.projectId ?? who.user?.projectId ?? null,
        visitId: row?.id ?? null,
        stationId: row?.stationId ?? staffStation ?? null,
        note: input.note,
        raisedBy: ctx.actor.name,
      });
    },
  }),
};

async function rebook(ctx: Ctx, visitId: string) {
  const loaded = await loadCtxWorld(ctx);
  const row = visitIn(loaded, visitId);
  if (row.kind === "general") {
    if (!(await bookGeneral(ctx, loaded, row.projectId, "Rebooked after a no-show")))
      throw noSlot();
    return;
  }
  const outcome = await bookSponsor(ctx, loaded, row.trackId!, row.projectId, true);
  if (outcome.status === "waiting") throw noSlot();
}

async function settle(ctx: Ctx, loaded: Loaded, row: VisitRow) {
  loaded.world.now = ctx.now.getTime();
  const { changes } = settleLane(loaded.world, row.stationId);
  await applyChanges(ctx, loaded, changes, "Lane ran late");
  return summary(changes);
}

async function ackVisit(
  ctx: Ctx,
  visitId: string,
  patch: { teamHereAt?: Date; teamDoneAt?: Date },
  allowed: VisitRow["status"][],
) {
  const { projectId } = requireProject(ctx.who);
  const [row] = await ctx.tx
    .select()
    .from(judgingVisits)
    .where(
      and(eq(judgingVisits.id, visitId), eq(judgingVisits.projectId, projectId)),
    )
    .for("update");
  if (!row) throw missing();
  if (!allowed.includes(row.status))
    throw new JudgingError("That demo changed. Check your schedule.", 409);
  await ctx.tx
    .update(judgingVisits)
    .set(patch)
    .where(eq(judgingVisits.id, visitId));
  ctx.touch(`project:${projectId}`, `station:${row.stationId}`);
  if (row.trackId) ctx.touch(`track:${row.trackId}`);
}

async function phasesFor(ctx: Ctx, row: VisitRow): Promise<TimerPhase[]> {
  const t = ctx.rules.timing.value;
  const parts: [TimerPhaseKey, number][] =
    row.kind === "general"
      ? [
          ["setup", t.setupSeconds],
          ["pitch", t.pitchSeconds],
          ["questions", t.questionSeconds],
          ["scoring", t.scoringSeconds],
        ]
      : [["pitch", (row.endAt.getTime() - row.startAt.getTime()) / 1000]];
  let end = ctx.now.getTime();
  return parts
    .filter(([, seconds]) => seconds > 0)
    .map(([key, seconds]) => ({
      key,
      endsAt: new Date((end += seconds * 1000)).toISOString(),
    }));
}

/** Adds time to the current phase and everything after it. */
export function extendPhases(
  phases: TimerPhase[],
  now: number,
  seconds: number,
): TimerPhase[] {
  const current = phases.findIndex((p) => Date.parse(p.endsAt) > now);
  if (current === -1) {
    // Already over: the extra time starts now.
    const last = phases.length - 1;
    return phases.map((p, i) =>
      i === last
        ? { ...p, endsAt: new Date(now + seconds * 1000).toISOString() }
        : p,
    );
  }
  return phases.map((p, i) =>
    i < current
      ? p
      : { ...p, endsAt: new Date(Date.parse(p.endsAt) + seconds * 1000).toISOString() },
  );
}
