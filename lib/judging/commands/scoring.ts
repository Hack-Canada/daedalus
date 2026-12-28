import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import {
  judgingEntries,
  judgingFinalists,
  judgingNominations,
  judgingPanels,
  judgingRoomVotes,
  judgingRooms,
  judgingScorecards,
  judgingStaff,
  judgingStations,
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
  type Reader,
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
async function requireSeat(ctx: Ctx, staffId: string, card: Card) {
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

async function requireOpenScoring(ctx: Ctx) {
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
  await requireSeat(ctx, staffId, card);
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

/** Projects this pair has judged, which are the ones it may pick. */
async function judgedAt(reader: Reader, stationId: string) {
  const rows = await reader
    .select({ projectId: judgingVisits.projectId })
    .from(judgingVisits)
    .where(
      and(
        eq(judgingVisits.stationId, stationId),
        eq(judgingVisits.kind, "general"),
        inArray(judgingVisits.status, ["live", "done"]),
      ),
    );
  return new Set(rows.map((r) => r.projectId));
}

export async function pairPicks(reader: Reader, eventId: string) {
  const judges = await reader
    .select({
      id: judgingStaff.id,
      name: judgingStaff.name,
      stationId: judgingStaff.stationId,
    })
    .from(judgingStaff)
    .where(
      and(
        eq(judgingStaff.eventId, eventId),
        eq(judgingStaff.kind, "judge"),
        isNull(judgingStaff.revokedAt),
      ),
    );
  const nominations = await reader
    .select()
    .from(judgingNominations)
    .where(eq(judgingNominations.eventId, eventId));
  const picks = new Map<
    string,
    {
      judges: { id: string; name: string; nominated: string | null; agreed: string | null }[];
      /** Everyone at the pair has nominated, so the picks can be shown. */
      revealed: boolean;
      agreedId: string | null;
    }
  >();
  for (const judge of judges) {
    if (!judge.stationId) continue;
    const mine = nominations.find(
      (n) => n.staffId === judge.id && n.stationId === judge.stationId,
    );
    const pair = picks.get(judge.stationId) ?? {
      judges: [],
      revealed: false,
      agreedId: null,
    };
    pair.judges.push({
      id: judge.id,
      name: judge.name,
      nominated: mine?.projectId ?? null,
      agreed: mine?.agreedId ?? null,
    });
    picks.set(judge.stationId, pair);
  }
  for (const pair of picks.values()) {
    pair.revealed = pair.judges.every((j) => j.nominated);
    const agreed = new Set(pair.judges.map((j) => j.agreed));
    pair.agreedId =
      pair.revealed && agreed.size === 1 ? pair.judges[0].agreed : null;
  }
  return picks;
}

/** Room picks, derived: agreed once every active pair names the same team. */
export async function roomPicks(reader: Reader, eventId: string) {
  const stations = await reader
    .select({
      id: judgingStations.id,
      label: judgingStations.label,
      active: judgingStations.active,
      roomId: judgingStations.roomId,
      room: judgingRooms.name,
      order: judgingRooms.sortOrder,
      sort: judgingStations.sortOrder,
    })
    .from(judgingStations)
    .innerJoin(judgingRooms, eq(judgingRooms.id, judgingStations.roomId))
    .where(
      and(eq(judgingStations.eventId, eventId), eq(judgingStations.kind, "pair")),
    )
    .orderBy(judgingRooms.sortOrder, judgingStations.sortOrder);
  const picks = await pairPicks(reader, eventId);
  const votes = await reader
    .select()
    .from(judgingRoomVotes)
    .where(eq(judgingRoomVotes.eventId, eventId));
  const rooms = new Map<
    string,
    {
      id: string;
      name: string;
      pairs: {
        stationId: string;
        label: string;
        pickId: string | null;
        revealed: boolean;
        voteId: string | null;
      }[];
      agreedId: string | null;
    }
  >();
  for (const station of stations) {
    const pair = picks.get(station.id);
    // A pair with nobody on it has no say and cannot block its room.
    if (!station.active || !pair) continue;
    const room = rooms.get(station.roomId) ?? {
      id: station.roomId,
      name: station.room,
      pairs: [],
      agreedId: null,
    };
    room.pairs.push({
      stationId: station.id,
      label: station.label,
      pickId: pair.agreedId,
      revealed: pair.revealed,
      voteId: votes.find((v) => v.stationId === station.id)?.projectId ?? null,
    });
    rooms.set(station.roomId, room);
  }
  for (const room of rooms.values()) {
    const named = new Set(room.pairs.map((p) => p.voteId));
    const [vote] = named;
    // A vote stands only while some pair still backs that team.
    room.agreedId =
      named.size === 1 && vote && room.pairs.some((p) => p.pickId === vote)
        ? vote
        : null;
  }
  return [...rooms.values()];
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
    },
  }),

  /** Private until every judge at the pair has chosen. */
  "pick.nominate": command({
    input: z.object({ projectId: id }),
    allow: requireJudge,
    detail: () => ({}),
    async run(ctx, input) {
      const judge = requireJudge(ctx.who);
      if (!judge.stationId) throw new JudgingError("You aren't assigned to a pair.", 409);
      await lockPair(ctx, judge.stationId);
      await requireOpenScoring(ctx);
      if (!(await judgedAt(ctx.tx, judge.stationId)).has(input.projectId))
        throw forbidden("Pick a team your pair has seen.");
      const before = (await pairPicks(ctx.tx, ctx.event.id)).get(judge.stationId);
      if (before?.revealed)
        throw new JudgingError("Picks are already shown. Agree on one together.", 409);
      const values = {
        stationId: judge.stationId,
        projectId: input.projectId,
        agreedId: null,
        updatedAt: ctx.now,
      };
      await ctx.tx
        .insert(judgingNominations)
        .values({ staffId: judge.id, eventId: ctx.event.id, ...values })
        .onConflictDoUpdate({ target: judgingNominations.staffId, set: values });
      const after = (await pairPicks(ctx.tx, ctx.event.id)).get(judge.stationId)!;
      const [first] = after.judges;
      if (after.revealed && after.judges.every((j) => j.nominated === first.nominated))
        await ctx.tx
          .update(judgingNominations)
          .set({ agreedId: first.nominated })
          .where(eq(judgingNominations.stationId, judge.stationId));
    },
  }),

  "pick.agree": command({
    input: z.object({ projectId: id }),
    allow: requireJudge,
    async run(ctx, input) {
      const judge = requireJudge(ctx.who);
      if (!judge.stationId) throw new JudgingError("You aren't assigned to a pair.", 409);
      await lockPair(ctx, judge.stationId);
      await requireOpenScoring(ctx);
      const pair = (await pairPicks(ctx.tx, ctx.event.id)).get(judge.stationId);
      if (!pair?.revealed)
        throw new JudgingError("Wait for your partner's pick.", 409);
      if (!pair.judges.some((j) => j.nominated === input.projectId))
        throw forbidden("Agree on one of your two picks.");
      await ctx.tx
        .update(judgingNominations)
        .set({ agreedId: input.projectId, updatedAt: ctx.now })
        .where(eq(judgingNominations.staffId, judge.id));
    },
  }),

  "pick.room": command({
    input: z.object({ projectId: id }),
    allow: requireJudge,
    async run(ctx, input) {
      const judge = requireJudge(ctx.who);
      await requireOpenScoring(ctx);
      const rooms = await roomPicks(ctx.tx, ctx.event.id);
      const room = rooms.find((r) =>
        r.pairs.some((p) => p.stationId === judge.stationId),
      );
      if (!room || !judge.stationId)
        throw new JudgingError("You aren't assigned to a pair.", 409);
      const open = room.pairs.find((p) => !p.pickId);
      if (open) throw new JudgingError(`${open.label} hasn't agreed on a pick yet.`, 409);
      if (!room.pairs.some((p) => p.pickId === input.projectId))
        throw forbidden("Choose one of the room's pair picks.");
      const values = {
        roomId: room.id,
        projectId: input.projectId,
        staffId: judge.id,
        updatedAt: ctx.now,
      };
      await ctx.tx
        .insert(judgingRoomVotes)
        .values({ stationId: judge.stationId, eventId: ctx.event.id, ...values })
        .onConflictDoUpdate({ target: judgingRoomVotes.stationId, set: values });
    },
  }),
};

async function lockPair(ctx: Ctx, stationId: string) {
  await ctx.tx
    .select({ id: judgingStations.id })
    .from(judgingStations)
    .where(eq(judgingStations.id, stationId))
    .for("no key update");
}
