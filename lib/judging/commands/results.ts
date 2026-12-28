import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import {
  judgingBallots,
  judgingFinalists,
  judgingProjects,
  judgingReleases,
  judgingRooms,
  judgingSponsorDecisions,
  judgingSponsors,
  judgingStaff,
  judgingStations,
  judgingSubmissions,
  judgingTieBreaks,
  judgingTracks,
} from "@/lib/db/schema";

import { command, type Ctx } from "../command";
import { JudgingError, missing, stale } from "../errors";
import { missingScores } from "../missing";
import { requireJudge, requireLead, type Reader } from "../principal";
import { requireRule, type RuleState } from "../rules";
import { ROOM_PICKS, tallyBallots } from "../scoring";
import { roomPicks } from "./scoring";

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
      name: judgingSubmissions.payload,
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
    .then((rows) => rows.map((r) => ({ ...r, name: r.name.name })));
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
}

/** Finals decisions happen one at a time. */
async function lockResults(ctx: Ctx) {
  await ctx.tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`judging-results:${ctx.event.id}`}))`,
  );
}

export const resultCommands = {
  "finalists.confirm": command({
    input: z.object({
      seats: z
        .array(z.object({ projectId: id, reason: z.string().trim().max(500) }))
        .length(5, "Choose exactly five finalists."),
      /** The count on screen when the lead decided to go ahead. */
      missingScores: z.number().int().min(0),
    }),
    allow: requireLead,
    async run(ctx, input) {
      requireRule(ctx.rules, "fifthFinalist", ctx.rehearsal);
      await lockResults(ctx);
      if ((await releasesOf(ctx.tx, ctx.event.id)).has("finalists"))
        throw new JudgingError("Finalists are already released.", 409);
      const ids = input.seats.map((s) => s.projectId);
      if (new Set(ids).size !== 5)
        throw new JudgingError("Each finalist needs its own seat.");
      const missingNow = await missingScores(ctx.tx, ctx.event.id);
      if (missingNow.length !== input.missingScores)
        throw stale("Missing scores changed. Check the count again.", {
          missingScores: missingNow.length,
        });
      const rooms = await roomPicks(ctx.tx, ctx.event.id);
      const open = rooms.find((r) => !r.agreedId);
      if (open) throw new JudgingError(`${open.name} hasn't agreed on a pick yet.`, 409);
      const picks = new Set(rooms.map((r) => r.agreedId!));
      if (picks.size !== ROOM_PICKS)
        throw new JudgingError(
          `Finals need a pick from ${ROOM_PICKS} rooms. ${picks.size} have one.`,
          409,
        );
      const skipped = rooms.find((r) => !ids.includes(r.agreedId!));
      if (skipped)
        throw new JudgingError(`${skipped.name}'s pick has to be a finalist.`);
      const values = [];
      for (const [i, seat] of input.seats.entries()) {
        const [project] = await ctx.tx
          .select({ status: judgingProjects.status })
          .from(judgingProjects)
          .where(
            and(
              eq(judgingProjects.id, seat.projectId),
              eq(judgingProjects.eventId, ctx.event.id),
            ),
          );
        if (project?.status !== "submitted")
          throw new JudgingError("A finalist must have a submitted project.");
        const room = rooms.find((r) => r.agreedId === seat.projectId);
        if (!room && seat.reason.length < 3)
          throw new JudgingError("Say why this team takes the fifth seat.");
        values.push({
          eventId: ctx.event.id,
          seat: i + 1,
          projectId: seat.projectId,
          roomId: room?.id ?? null,
          rationale: seat.reason,
          confirmedBy: ctx.actor.name,
          confirmedAt: ctx.now,
        });
      }
      await ctx.tx
        .delete(judgingFinalists)
        .where(eq(judgingFinalists.eventId, ctx.event.id));
      await ctx.tx.insert(judgingFinalists).values(values);
    },
  }),

  "finalists.reopen": command({
    input: z.object({ reason }),
    allow: requireLead,
    async run(ctx) {
      await lockResults(ctx);
      if ((await releasesOf(ctx.tx, ctx.event.id)).has("finalists"))
        throw new JudgingError("Finalists are already released.", 409);
      await ctx.tx
        .delete(judgingFinalists)
        .where(eq(judgingFinalists.eventId, ctx.event.id));
    },
  }),

  /** Freezes the list and shows it to teams and judges. */
  "finalists.release": command({
    input: z.object({}),
    allow: requireLead,
    async run(ctx) {
      await lockResults(ctx);
      const finalists = await finalistsOf(ctx.tx, ctx.event.id);
      if (finalists.length !== 5)
        throw new JudgingError("Confirm five finalists first.", 409);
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
      ranking: z.array(id).length(3, "Rank your top three."),
      baseRevision: z.number().int().min(0),
    }),
    allow: requireJudge,
    detail: () => ({}),
    async run(ctx, input) {
      const judge = requireJudge(ctx.who);
      await lockResults(ctx);
      const released = await releasesOf(ctx.tx, ctx.event.id);
      if (!released.has("finalists"))
        throw new JudgingError("Finalists aren't out yet.", 409);
      if (released.has("placements"))
        throw new JudgingError("Voting has closed.", 409);
      const pairs = await votingPairs(ctx.tx, ctx.event.id);
      const pair = pairs.find((p) => p.stationId === judge.stationId);
      if (!pair) throw new JudgingError("You aren't assigned to an active pair.", 409);
      const finalists = new Set(
        (await finalistsOf(ctx.tx, ctx.event.id)).map((f) => f.projectId),
      );
      if (new Set(input.ranking).size !== 3 || input.ranking.some((p) => !finalists.has(p)))
        throw new JudgingError("Rank three different finalists.");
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
    },
  }),

  "tie.break": command({
    input: z.object({ order: z.array(id).min(2).max(5), reason }),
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
