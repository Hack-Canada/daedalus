import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import {
  judgingEntries,
  judgingFinalists,
  judgingPanels,
  judgingScorecards,
  judgingStaff,
  judgingTracks,
  judgingVisits,
} from "@/lib/db/schema";

import { command, type Ctx } from "../command";
import { forbidden, JudgingError, missing, stale } from "../errors";
import {
  requireJudge,
  requireOrganizer,
  reviewerRow,
  type Principal,
} from "../principal";
import { requireRule } from "../rules";
import { missingRows, scoreProblems } from "../scoring";
import type { RubricRow } from "../types";

const id = z.string().min(1).max(64);
const fields = {
  projectId: id,
  /** "general" or a track id. */
  rubric: id,
  scores: z.record(z.string().max(64), z.number()),
  strength: z.string().max(1000),
  suggestion: z.string().max(1000),
  privateNote: z.string().max(4000),
};
type Card = {
  projectId: string;
  rubric: string;
  scores: Record<string, number>;
  strength: string;
  suggestion: string;
  privateNote: string;
};

const scorer = (who: Principal) => {
  if (!who.staff.some((s) => s.kind === "judge" || s.kind === "reviewer"))
    throw forbidden("Judges only.");
};

async function rubricFor(ctx: Ctx, rubric: string) {
  const rule = requireRule(ctx.rules, "scoring", ctx.rehearsal);
  if (rubric === "general") return { rows: rule.rubric, max: rule.max };
  const [track] = await ctx.tx
    .select()
    .from(judgingTracks)
    .where(
      and(eq(judgingTracks.id, rubric), eq(judgingTracks.eventId, ctx.event.id)),
    );
  if (!track) throw missing();
  return { rows: track.rubric as RubricRow[], max: rule.max };
}

/** The judge must have been in the room. A track reviewer needs the entry. */
async function requireSeat(ctx: Ctx, staffId: string, card: Card, draft: boolean) {
  if (card.rubric === "general") {
    const [seat] = await ctx.tx
      .select({ visitId: judgingPanels.visitId })
      .from(judgingPanels)
      .innerJoin(judgingVisits, eq(judgingVisits.id, judgingPanels.visitId))
      .where(
        and(
          eq(judgingPanels.staffId, staffId),
          eq(judgingVisits.projectId, card.projectId),
        ),
      )
      .limit(1);
    // Judges can prepare the next card without starting the room's clock.
    // Only the recorded panel can actually submit a score.
    if (!seat && draft) {
      const judge = requireJudge(ctx.who);
      if (judge.stationId) {
        const [booking] = await ctx.tx.select({ id: judgingVisits.id }).from(judgingVisits)
          .where(and(eq(judgingVisits.eventId, ctx.event.id), eq(judgingVisits.kind, "general"),
            eq(judgingVisits.stationId, judge.stationId), eq(judgingVisits.projectId, card.projectId),
            eq(judgingVisits.status, "booked"))).limit(1);
        if (booking) return;
      }
    }
    if (!seat) throw forbidden("You can score a team once its demo starts.");
    return;
  }
  const [entry] = await ctx.tx
    .select()
    .from(judgingEntries)
    .where(
      and(
        eq(judgingEntries.projectId, card.projectId),
        eq(judgingEntries.trackId, card.rubric),
      ),
    );
  if (!entry) throw forbidden("That team didn't enter this track.");
}

export async function requireOpenScoring(ctx: Ctx) {
  const [final] = await ctx.tx
    .select({ seat: judgingFinalists.seat })
    .from(judgingFinalists)
    .where(eq(judgingFinalists.eventId, ctx.event.id))
    .limit(1);
  if (final)
    throw new JudgingError("Finalists are confirmed, so scores are closed.", 409);
}

async function writeCard(
  ctx: Ctx,
  staffId: string,
  card: Card,
  options: { baseRevision: number | null; submit: boolean; paperSheet?: string },
) {
  if (card.rubric === "general") await requireOpenScoring(ctx);
  await requireSeat(ctx, staffId, card, !options.submit);
  const { rows, max } = await rubricFor(ctx, card.rubric);
  if (scoreProblems(rows, max, card.scores).length)
    throw new JudgingError(`Scores are whole numbers from 0 to ${max}.`);
  const blank = missingRows(rows, card.scores);
  if (options.submit && blank.length)
    throw new JudgingError(`Score ${blank[0].label} first.`, 422, {
      missing: blank.map((r) => r.key),
    });

  const where = and(
    eq(judgingScorecards.projectId, card.projectId),
    eq(judgingScorecards.staffId, staffId),
    eq(judgingScorecards.rubric, card.rubric),
  );
  const [current] = await ctx.tx
    .select()
    .from(judgingScorecards)
    .where(where)
    .for("update");
  // Decided on the locked row. A card first filed meanwhile fails the insert.
  if (options.paperSheet && current?.status === "submitted")
    throw new JudgingError("This judge already submitted a score.", 409);
  const base = options.baseRevision;
  if (base !== null && (current?.revision ?? 0) !== base)
    throw stale("This scorecard changed on another device.", {
      current: current && publicCard(current),
    });
  // Editing a submitted card keeps it submitted, so it can't go missing again.
  const submitted = options.submit || current?.status === "submitted";
  if (submitted && !options.submit) await requireSeat(ctx, staffId, card, false);
  if (submitted && blank.length)
    throw new JudgingError("Keep every row scored on a submitted card.", 422);
  const values = {
    scores: card.scores,
    strength: card.strength,
    suggestion: card.suggestion,
    privateNote: card.privateNote,
    ruleVersion: ctx.rules.scoring.version,
    status: (submitted ? "submitted" : "draft") as "submitted" | "draft",
    revision: (current?.revision ?? 0) + 1,
    submittedAt: submitted ? (current?.submittedAt ?? ctx.now) : null,
    paperSheet: options.paperSheet ?? current?.paperSheet ?? null,
    updatedAt: ctx.now,
  };
  const [saved] = current
    ? await ctx.tx.update(judgingScorecards).set(values).where(where).returning()
    : await ctx.tx
        .insert(judgingScorecards)
        .values({
          eventId: ctx.event.id,
          projectId: card.projectId,
          staffId,
          rubric: card.rubric,
          ...values,
        })
        .returning();
  ctx.touch(`staff:${staffId}`);
  return publicCard(saved);
}

export type SavedCard = ReturnType<typeof publicCard>;

/** The author's own card, notes included. Only ever returned to that author. */
export function publicCard(row: typeof judgingScorecards.$inferSelect) {
  return {
    projectId: row.projectId,
    rubric: row.rubric,
    scores: row.scores,
    strength: row.strength,
    suggestion: row.suggestion,
    privateNote: row.privateNote,
    status: row.status,
    revision: row.revision,
  };
}

export const scoringCommands = {
  "score.save": command({
    input: z.object({
      ...fields,
      baseRevision: z.number().int().min(0),
      submit: z.boolean(),
    }),
    allow: scorer,
    // Scores and notes stay out of the audit log.
    detail: ({ projectId, rubric, submit }) => ({ projectId, rubric, submit }),
    async run(ctx, input) {
      const staff =
        input.rubric === "general"
          ? requireJudge(ctx.who)
          : reviewerRow(ctx.who, input.rubric);
      if (!staff) throw forbidden("You aren't reviewing that track.");
      return writeCard(ctx, staff.id, input, input);
    },
  }),

  /** Types in a numbered paper sheet for a judge whose device failed. */
  "score.paper": command({
    input: z.object({
      ...fields,
      staffId: id,
      paperSheet: z.string().trim().min(1, "Enter the sheet number.").max(20),
      reason: z.string().trim().min(3, "Add a short reason.").max(300),
    }),
    allow: requireOrganizer,
    detail: ({ projectId, staffId, paperSheet }) => ({ projectId, staffId, paperSheet }),
    async run(ctx, input) {
      const [judge] = await ctx.tx
        .select()
        .from(judgingStaff)
        .where(
          and(
            eq(judgingStaff.id, input.staffId),
            eq(judgingStaff.eventId, ctx.event.id),
          ),
        );
      if (!judge) throw missing();
      const { privateNote: _hidden, ...saved } = await writeCard(ctx, judge.id, input, {
        baseRevision: null,
        submit: true,
        paperSheet: input.paperSheet,
      });
      return saved;
    },
  }),

  /** Clears a score a judge will never file, with the reason on record. */
  "score.excuse": command({
    input: z.object({
      visitId: id,
      staffId: id,
      reason: z.string().trim().min(3, "Add a short reason.").max(300),
    }),
    allow: requireOrganizer,
    async run(ctx, input) {
      const [visit] = await ctx.tx
        .select({ id: judgingVisits.id })
        .from(judgingVisits)
        .where(
          and(
            eq(judgingVisits.id, input.visitId),
            eq(judgingVisits.eventId, ctx.event.id),
          ),
        );
      if (!visit) throw missing();
      await ctx.tx
        .update(judgingPanels)
        .set({ excusedReason: input.reason })
        .where(
          and(
            eq(judgingPanels.visitId, input.visitId),
            eq(judgingPanels.staffId, input.staffId),
          ),
        );
      ctx.touch(`staff:${input.staffId}`);
    },
  }),

  "judge.confirmName": command({
    input: z.object({ name: z.string().trim().min(2, "Enter your name.").max(80) }),
    allow: scorer,
    async run(ctx, input) {
      // Display only. The grant stays tied to the Google account.
      const mine = ctx.who.staff.filter(
        (s) => s.kind === "judge" || s.kind === "reviewer",
      );
      await ctx.tx
        .update(judgingStaff)
        .set({ name: input.name, nameConfirmedAt: ctx.now })
        .where(
          inArray(
            judgingStaff.id,
            mine.map((s) => s.id),
          ),
        );
      // Partners and approvals show this name.
      ctx.touch("crew");
    },
  }),
};
