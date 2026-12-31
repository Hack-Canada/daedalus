import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import {
  judgingBallots,
  judgingFinalists,
  judgingProjects,
  judgingReleases,
  judgingRooms,
  judgingRoomSelections,
  judgingSponsorDecisions,
  judgingSponsors,
  judgingStaff,
  judgingStations,
  judgingSubmissions,
  judgingTieBreaks,
  judgingTracks,
} from "@/lib/db/schema";

import { command, lockJudgeResults, lockResults, type Ctx } from "../command";
import { JudgingError, missing, stale } from "../errors";
import { missingScores } from "../missing";
import { requireJudge, requireLead, type Reader } from "../principal";
import { requireRule, type RuleState } from "../rules";
import { tallyBallots } from "../scoring";
import { devpostLink } from "../submission";
import { submitted } from "../submitted";
import { roomPicks } from "./picks";

const id = z.string().min(1).max(64);
const reason = z.string().trim().min(3, "Add a short reason.").max(500);

export async function releasesOf(reader: Reader, eventId: string) {
  const rows = await reader
    .select()
    .from(judgingReleases)
    .where(eq(judgingReleases.eventId, eventId));
  return new Map(rows.map((r) => [r.key, r]));
}

export async function finalistsOf(reader: Reader, eventId: string) {
  return reader
    .select({
      seat: judgingFinalists.seat,
      projectId: judgingFinalists.projectId,
      roomId: judgingFinalists.roomId,
      room: judgingRooms.name,
      rationale: judgingFinalists.rationale,
      number: judgingProjects.number,
      name: submitted.name,
      devpostUrl: submitted.devpostUrl,
      demoUrl: submitted.demoUrl,
    })
    .from(judgingFinalists)
    .innerJoin(judgingProjects, eq(judgingProjects.id, judgingFinalists.projectId))
    .innerJoin(
      judgingSubmissions,
      eq(judgingSubmissions.id, judgingProjects.submissionId),
    )
    .leftJoin(judgingRooms, eq(judgingRooms.id, judgingFinalists.roomId))
    .where(eq(judgingFinalists.eventId, eventId))
    .orderBy(judgingFinalists.seat)
    .then((rows) => rows.map(({ devpostUrl, demoUrl, ...r }) => ({ ...r, devpost: devpostLink({ devpostUrl, demoUrl }) })));
}

/** Pairs that owe a final ballot: active and staffed. */
export async function votingPairs(reader: Reader, eventId: string) {
  const rows = await reader
    .select({
      stationId: judgingStations.id,
      label: judgingStations.label,
      room: judgingRooms.name,
      judge: judgingStaff.name,
    })
    .from(judgingStations)
    .innerJoin(judgingRooms, eq(judgingRooms.id, judgingStations.roomId))
    .innerJoin(judgingStaff, eq(judgingStaff.stationId, judgingStations.id))
    .where(
      and(
        eq(judgingStations.eventId, eventId),
        eq(judgingStations.kind, "pair"),
        eq(judgingStations.active, true),
        eq(judgingStaff.kind, "judge"),
        isNull(judgingStaff.revokedAt),
      ),
    )
    .orderBy(judgingRooms.sortOrder, judgingStations.sortOrder, judgingStaff.name);
  const pairs = new Map<
    string,
    { stationId: string; label: string; room: string; judges: string[] }
  >();
  for (const { judge, ...pair } of rows) {
    const seen = pairs.get(pair.stationId) ?? { ...pair, judges: [] };
    seen.judges.push(judge);
    pairs.set(pair.stationId, seen);
  }
  return [...pairs.values()];
}

export async function finalTally(
  reader: Reader,
  eventId: string,
  rules: RuleState,
) {
  const finalists = await finalistsOf(reader, eventId);
  const pairs = await votingPairs(reader, eventId);
  const ballots = await reader
    .select()
    .from(judgingBallots)
    .where(eq(judgingBallots.eventId, eventId));
  const breaks = await reader
    .select()
    .from(judgingTieBreaks)
    .where(eq(judgingTieBreaks.eventId, eventId))
    .orderBy(judgingTieBreaks.createdAt);
  const filed = new Map(ballots.map((b) => [b.stationId, b]));
  const tally = tallyBallots(
    finalists.map((f) => f.projectId),
    ballots.filter((b) => !b.excusedReason),
    rules.ballots.value.points,
    breaks.map((b) => b.order),
  );
  return {
    ...tally,
    finalists,
    pairs: pairs.map((p) => {
      const ballot = filed.get(p.stationId);
      return {
        ...p,
        filed: !!ballot && !ballot.excusedReason,
        excused: ballot?.excusedReason ?? null,
      };
    }),
    missing: pairs.filter((p) => !filed.has(p.stationId)),
  };
}

async function release(ctx: Ctx, key: string, snapshot: unknown) {
  const rows = await ctx.tx
    .insert(judgingReleases)
    .values({
      eventId: ctx.event.id,
      key,
      snapshot,
      releasedBy: ctx.actor.name,
      releasedAt: ctx.now,
    })
    .onConflictDoNothing()
    .returning({ key: judgingReleases.key });
  if (!rows.length) throw new JudgingError("Already released.", 409);
  // A track's result shows only to its own judges.
  ctx.touch(["finalists", "placements", "feedback"].includes(key) ? "event" : `track:${key}`);
}

async function approvedLineup(ctx: Ctx) {
  const rooms = await roomPicks(ctx.tx, ctx.event.id);
  const pending = rooms.find((r) => !r.submitted);
  if (pending && !pending.judges.length)
    throw new JudgingError(`${pending.name} needs active judges.`, 409);
  if (pending?.pending)
    throw new JudgingError(`${pending.name} has unfinished demos.`, 409);
  if (pending) throw new JudgingError(`${pending.name} is still choosing finalists.`, 409);
  const lineup = rooms.flatMap((r) => r.selected.map((projectId) => ({ roomId: r.id, projectId })));
  if (!lineup.length || new Set(lineup.map((p) => p.projectId)).size !== lineup.length)
    throw new JudgingError("Each room needs two distinct finalists.");
  if (ctx.event.finalsEndAt.getTime() - ctx.event.finalsStartAt.getTime() < lineup.length * 60_000)
    throw new JudgingError("Allow at least one minute per finalist.");
  return lineup;
}

export const resultCommands = {
  "finalists.confirm": command({
    lock: "schedule",
    input: z.object({
      projectIds: z.array(id).min(2),
      /** The count on screen when the lead decided to go ahead. */
      missingScores: z.number().int().min(0),
    }),
    allow: requireLead,
    async run(ctx, input) {
      await lockResults(ctx);
      if ((await finalistsOf(ctx.tx, ctx.event.id)).length)
        throw new JudgingError("Reopen the schedule before making changes.", 409);
      const missingNow = await missingScores(ctx.tx, ctx.event.id);
      if (missingNow.length !== input.missingScores)
        throw stale("Missing scores changed. Check the count again.", {
          missingScores: missingNow.length,
        });
      const lineup = await approvedLineup(ctx);
      if (lineup.length !== input.projectIds.length || lineup.some((p, i) => p.projectId !== input.projectIds[i]))
        throw stale("The finalists changed. Review the lineup again.");
      await ctx.tx.insert(judgingFinalists).values(lineup.map((p, index) => ({
        ...p, eventId: ctx.event.id, seat: index + 1, confirmedBy: ctx.actor.name, confirmedAt: ctx.now,
      })));
      ctx.touch("crew");
    },
  }),

  "finalists.reopen": command({
    input: z.object({ reason }),
    allow: requireLead,
    async run(ctx) {
      await lockResults(ctx);
      if ((await releasesOf(ctx.tx, ctx.event.id)).has("finalists"))
        throw new JudgingError("Finalists are already released.", 409);
      const rooms = await ctx.tx.select({ id: judgingRooms.id }).from(judgingRooms)
        .where(eq(judgingRooms.eventId, ctx.event.id));
      if (rooms.length) await ctx.tx.update(judgingRoomSelections)
        .set({ approvals: [], revision: sql`${judgingRoomSelections.revision} + 1` })
        .where(inArray(judgingRoomSelections.roomId, rooms.map((r) => r.id)));
      await ctx.tx
        .delete(judgingFinalists)
        .where(eq(judgingFinalists.eventId, ctx.event.id));
      ctx.touch("crew");
    },
  }),

  /** Freezes the list and shows it to teams and judges. */
  "finalists.release": command({
    input: z.object({}),
    allow: requireLead,
    async run(ctx) {
      await lockResults(ctx);
      const finalists = await finalistsOf(ctx.tx, ctx.event.id);
      if (!finalists.length) throw new JudgingError("Generate the finals schedule first.", 409);
      // The confirmed lineup survives staffing changes. Withdrawn projects do not.
      const eligible = await ctx.tx.select({ id: judgingProjects.id }).from(judgingProjects)
        .where(and(eq(judgingProjects.status, "submitted"), inArray(judgingProjects.id, finalists.map((f) => f.projectId))));
      if (eligible.length !== finalists.length)
        throw stale("A finalist withdrew. Reopen the schedule.");
      await release(
        ctx,
        "finalists",
        finalists.map(({ seat, projectId, number, name }) => ({
          seat,
          projectId,
          number,
          name,
        })),
      );
    },
  }),

  /** One ranked top three per pair. Either judge can file or change it. */
  "ballot.submit": command({
    input: z.object({
      stationId: id,
      ranking: z.array(id).min(1).max(3),
      baseRevision: z.number().int().min(0),
    }),
    allow: requireJudge,
    detail: () => ({}),
    async run(ctx, input) {
      const judge = requireJudge(ctx.who);
      await lockJudgeResults(ctx);
      const released = await releasesOf(ctx.tx, ctx.event.id);
      if (!released.has("finalists"))
        throw new JudgingError("Finalists aren't out yet.", 409);
      if (released.has("placements"))
        throw new JudgingError("Voting has closed.", 409);
      // The assignment may have changed since the page opened or while waiting for the lock.
      const [pair] = await ctx.tx
        .select({ stationId: judgingStations.id })
        .from(judgingStaff)
        .innerJoin(judgingStations, eq(judgingStations.id, judgingStaff.stationId))
        .where(and(
          eq(judgingStaff.id, judge.id),
          eq(judgingStaff.stationId, input.stationId),
          eq(judgingStaff.kind, "judge"),
          isNull(judgingStaff.revokedAt),
          eq(judgingStations.eventId, ctx.event.id),
          eq(judgingStations.kind, "pair"),
          eq(judgingStations.active, true),
        ));
      if (!pair) throw stale("Your judging pair changed. Review the ballot again.");
      const finalists = new Set(
        (await finalistsOf(ctx.tx, ctx.event.id)).map((f) => f.projectId),
      );
      const count = Math.min(3, finalists.size);
      if (input.ranking.length !== count || new Set(input.ranking).size !== count || input.ranking.some((p) => !finalists.has(p)))
        throw new JudgingError(count === 3 ? "Rank three different finalists." : "Rank each finalist once.");
      const [current] = await ctx.tx
        .select()
        .from(judgingBallots)
        .where(
          and(
            eq(judgingBallots.eventId, ctx.event.id),
            eq(judgingBallots.stationId, pair.stationId),
          ),
        );
      if ((current?.revision ?? 0) !== input.baseRevision)
        throw stale("Your partner just changed the ballot. Check it again.");
      const values = {
        ranking: input.ranking,
        excusedReason: null,
        submittedBy: ctx.actor.name,
        revision: input.baseRevision + 1,
        updatedAt: ctx.now,
      };
      await ctx.tx
        .insert(judgingBallots)
        .values({ eventId: ctx.event.id, stationId: pair.stationId, ...values })
        .onConflictDoUpdate({
          target: [judgingBallots.eventId, judgingBallots.stationId],
          set: values,
        });
      ctx.touch(`station:${pair.stationId}`);
    },
  }),

  "ballot.excuse": command({
    input: z.object({ stationId: id, reason }),
    allow: requireLead,
    async run(ctx, input) {
      await lockResults(ctx);
      const pairs = await votingPairs(ctx.tx, ctx.event.id);
      if (!pairs.some((p) => p.stationId === input.stationId)) throw missing();
      const inserted = await ctx.tx
        .insert(judgingBallots)
        .values({
          eventId: ctx.event.id,
          stationId: input.stationId,
          ranking: [],
          excusedReason: input.reason,
          submittedBy: ctx.actor.name,
          updatedAt: ctx.now,
        })
        .onConflictDoNothing()
        .returning({ stationId: judgingBallots.stationId });
      if (!inserted.length)
        throw new JudgingError("That pair already filed a ballot.", 409);
      ctx.touch(`station:${input.stationId}`);
    },
  }),

  "tie.break": command({
    input: z.object({ order: z.array(id).min(2), reason }),
    allow: requireLead,
    async run(ctx, input) {
      await lockResults(ctx);
      const { ties, missing: owed } = await finalTally(ctx.tx, ctx.event.id, ctx.rules);
      if (owed.length) throw new JudgingError("Wait for every ballot first.", 409);
      const ids = new Set(input.order);
      const matches = ties.some(
        (t) => t.length === ids.size && t.length === input.order.length && t.every((p) => ids.has(p)),
      );
      if (!matches) throw stale("That tie changed. Check the tally again.");
      await ctx.tx.insert(judgingTieBreaks).values({
        eventId: ctx.event.id,
        order: input.order,
        reason: input.reason,
        decidedBy: ctx.actor.name,
        createdAt: ctx.now,
      });
    },
  }),

  "placements.release": command({
    input: z.object({}),
    allow: requireLead,
    async run(ctx) {
      requireRule(ctx.rules, "ballots", ctx.rehearsal);
      await lockResults(ctx);
      if (!(await releasesOf(ctx.tx, ctx.event.id)).has("finalists"))
        throw new JudgingError("Release the finalists first.", 409);
      const tally = await finalTally(ctx.tx, ctx.event.id, ctx.rules);
      if (tally.missing.length)
        throw new JudgingError(`${tally.missing.length} ballots are still missing.`, 409);
      if (tally.ties.length)
        throw new JudgingError("Settle the tied teams first.", 409);
      const names = new Map(tally.finalists.map((f) => [f.projectId, f]));
      await release(
        ctx,
        "placements",
        tally.rows.map((row, i) => ({
          place: i + 1,
          projectId: row.projectId,
          number: names.get(row.projectId)!.number,
          name: names.get(row.projectId)!.name,
        })),
      );
    },
  }),

  "partner.confirm": command({
    input: z.object({
      trackId: id,
      reference: z.string().trim().min(3, "Say where the confirmation is.").max(300),
    }),
    allow: requireLead,
    async run(ctx, input) {
      const rows = await ctx.tx
        .update(judgingSponsorDecisions)
        .set({
          partnerConfirmedAt: ctx.now,
          partnerReference: input.reference,
          partnerRecordedBy: ctx.actor.name,
        })
        .where(decided(ctx, input.trackId))
        .returning({ confirmedAt: judgingSponsorDecisions.confirmedAt });
      if (!rows[0]?.confirmedAt)
        throw new JudgingError("The track needs a confirmed decision first.", 409);
      ctx.touch(`track:${input.trackId}`);
    },
  }),

  "decision.reopen": command({
    input: z.object({ trackId: id, reason }),
    allow: requireLead,
    async run(ctx, input) {
      await lockResults(ctx);
      if ((await releasesOf(ctx.tx, ctx.event.id)).has(input.trackId))
        throw new JudgingError("Already released.", 409);
      // An outside confirmation covered the old winner, so it goes too.
      await ctx.tx
        .update(judgingSponsorDecisions)
        .set({
          confirmedAt: null,
          confirmedBy: null,
          partnerConfirmedAt: null,
          partnerReference: null,
          partnerRecordedBy: null,
        })
        .where(decided(ctx, input.trackId));
      ctx.touch(`track:${input.trackId}`);
    },
  }),

  "track.release": command({
    input: z.object({ trackId: id }),
    allow: requireLead,
    async run(ctx, input) {
      requireRule(ctx.rules, "sponsorResults", ctx.rehearsal);
      await lockResults(ctx);
      const [row] = await ctx.tx
        .select({
          decision: judgingSponsorDecisions,
          track: judgingTracks,
          sponsor: judgingSponsors.name,
        })
        .from(judgingSponsorDecisions)
        .innerJoin(judgingTracks, eq(judgingTracks.id, judgingSponsorDecisions.trackId))
        .innerJoin(judgingSponsors, eq(judgingSponsors.id, judgingTracks.sponsorId))
        .where(decided(ctx, input.trackId))
        .for("update", { of: judgingSponsorDecisions });
      if (!row?.decision.confirmedAt)
        throw new JudgingError("The track needs a confirmed decision first.", 409);
      if (row.track.confirmBy && !row.decision.partnerConfirmedAt)
        throw new JudgingError(`Wait for ${row.track.confirmBy} to confirm.`, 409);
      const [winner] = await ctx.tx
        .select({ number: judgingProjects.number, payload: judgingSubmissions.payload })
        .from(judgingProjects)
        .innerJoin(judgingSubmissions, eq(judgingSubmissions.id, judgingProjects.submissionId))
        .where(eq(judgingProjects.id, row.decision.ranking[0]));
      await release(ctx, input.trackId, {
        track: row.track.name,
        sponsor: row.sponsor,
        projectId: row.decision.ranking[0],
        number: winner.number,
        name: winner.payload.name,
        prize: row.decision.prize,
      });
    },
  }),

  "feedback.release": command({
    input: z.object({}),
    allow: requireLead,
    async run(ctx) {
      if (!requireRule(ctx.rules, "feedback", ctx.rehearsal).share)
        throw new JudgingError("The feedback rule is set to keep it private.", 409);
      if (!(await releasesOf(ctx.tx, ctx.event.id)).has("placements"))
        throw new JudgingError("Release placements first.", 409);
      await release(ctx, "feedback", {});
    },
  }),
};

const decided = (ctx: Ctx, trackId: string) =>
  and(
    eq(judgingSponsorDecisions.trackId, trackId),
    eq(judgingSponsorDecisions.eventId, ctx.event.id),
  );
