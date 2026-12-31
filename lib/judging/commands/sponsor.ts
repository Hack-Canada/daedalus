import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import {
  judgingEntries,
  judgingProjects,
  judgingRequests,
  judgingSponsorDecisions,
  judgingSponsorRatings,
  judgingTracks,
} from "@/lib/db/schema";

import { command, type Ctx } from "../command";
import { forbidden, JudgingError, missing } from "../errors";
import {
  isOrganizer,
  requireOrganizer,
  reviewerRow,
  type Principal,
  type Reader,
} from "../principal";
import { earliestAcross } from "../scheduler/opening";
import { formatTime } from "../time";
import { loadCtxWorld, placeName, type Loaded } from "../world";
import { insertVisit, requirePublished } from "./schedule";

const id = z.string().min(1).max(64);

const hasScope = (who: Principal) => {
  if (!who.sponsor && !who.staff.some((s) => s.kind === "reviewer") && !isOrganizer(who))
    throw forbidden("Enter your sponsor code first.");
};

/** The track, if this principal may act on it. Scope comes from the grant. */
export async function requireTrack(
  reader: Reader,
  who: Principal,
  trackId: string,
  allowOrganizer = false,
) {
  const [track] = await reader
    .select()
    .from(judgingTracks)
    .where(
      and(eq(judgingTracks.id, trackId), eq(judgingTracks.eventId, who.eventId)),
    );
  const mine =
    track &&
    ((who.sponsor?.sponsorId === track.sponsorId && track.judgedBy === "sponsor") ||
      reviewerRow(who, track.id) ||
      (allowOrganizer && isOrganizer(who)));
  if (!mine) throw forbidden("That track isn't yours.");
  return track;
}

async function requireEntries(ctx: Ctx, trackId: string, projectIds: string[]) {
  const rows = await ctx.tx
    .select({ projectId: judgingEntries.projectId })
    .from(judgingEntries)
    .innerJoin(judgingProjects, eq(judgingProjects.id, judgingEntries.projectId))
    .where(
      and(
        eq(judgingEntries.trackId, trackId),
        eq(judgingProjects.status, "submitted"),
        inArray(judgingEntries.projectId, projectIds),
      ),
    );
  if (rows.length !== new Set(projectIds).size)
    throw forbidden("That team didn't enter this track.");
}

export type BookingOutcome = {
  projectId: string;
  status: "booked" | "already" | "waiting";
  startAt?: string;
  place?: string;
  reason?: string;
};

/** Books one team with a sponsor, or records that it needs an organizer. */
export async function bookSponsor(
  ctx: Ctx,
  loaded: Loaded,
  trackId: string,
  projectId: string,
  again = false,
): Promise<BookingOutcome> {
  const [track] = await ctx.tx
    .select()
    .from(judgingTracks)
    .where(eq(judgingTracks.id, trackId));
  if (!track) throw missing();
  const existing = [...loaded.rows.values()].find(
    (v) =>
      v.projectId === projectId &&
      v.trackId === trackId &&
      (["booked", "live", "done", "held"].includes(v.status) ||
        (v.status === "no_show" && !again)),
  );
  if (existing)
    return {
      projectId,
      status: existing.status === "held" ? "waiting" : "already",
      startAt: existing.startAt.toISOString(),
      place: placeName(loaded, existing.stationId),
    };

  const { world } = loaded;
  const tables = [...world.stations.values()]
    .filter((s) => s.kind === "sponsor" && s.sponsorId === track.sponsorId)
    .map((s) => s.id);
  const opening = earliestAcross(
    world,
    projectId,
    tables,
    track.visitSeconds * 1000,
    world.now + world.leadMs,
  );
  const reason = opening
    ? ""
    : tables.length
      ? "No open slot fits this team"
      : "No table is set up for this sponsor";
  const row = opening
    ? await insertVisit(
        ctx,
        loaded,
        { projectId, kind: "sponsor", trackId, ...opening },
        "Shortlisted",
      )
    : null;
  const outcome = {
    status: (row ? "booked" : "waiting") as "booked" | "waiting",
    visitId: row?.id ?? null,
    reason,
    resolvedBy: null,
    updatedAt: ctx.now,
  };
  await ctx.tx
    .insert(judgingRequests)
    .values({
      eventId: ctx.event.id,
      trackId,
      projectId,
      requestedBy: ctx.actor.name,
      ...outcome,
    })
    .onConflictDoUpdate({
      target: [judgingRequests.trackId, judgingRequests.projectId],
      set: outcome,
    });
  ctx.touch(`track:${trackId}`);
  return row
    ? {
        projectId,
        status: "booked",
        startAt: row.startAt.toISOString(),
        place: placeName(loaded, row.stationId),
      }
    : { projectId, status: "waiting", reason };
}

export const sponsorCommands = {
  "sponsor.rate": command({
    input: z.object({
      trackId: id,
      projectId: id,
      rating: z.number().int().min(1).max(10).nullable().optional(),
      note: z.string().max(2000).optional(),
      shortlisted: z.boolean().optional(),
    }),
    allow: hasScope,
    asSponsor: true,
    // The note is private, so the audit log records only what was touched.
    detail: ({ trackId, projectId, shortlisted }) => ({ trackId, projectId, shortlisted }),
    async run(ctx, input) {
      await requireTrack(ctx.tx, ctx.who, input.trackId);
      await requireEntries(ctx, input.trackId, [input.projectId]);
      const { trackId, projectId, ...fields } = input;
      const set = { ...fields, updatedBy: ctx.actor.name, updatedAt: ctx.now };
      await ctx.tx
        .insert(judgingSponsorRatings)
        .values({ trackId, projectId, ...set })
        .onConflictDoUpdate({
          target: [judgingSponsorRatings.trackId, judgingSponsorRatings.projectId],
          set,
        });
      ctx.touch(`track:${trackId}`);
    },
  }),

  "sponsor.book": command({
    input: z.object({ trackId: id, projectIds: z.array(id).min(1).max(100) }),
    allow: hasScope,
    asSponsor: true,
    lock: "schedule",
    async run(ctx, input) {
      await requireTrack(ctx.tx, ctx.who, input.trackId, true);
      await requirePublished(ctx);
      const projectIds = [...new Set(input.projectIds)];
      await requireEntries(ctx, input.trackId, projectIds);
      const loaded = await loadCtxWorld(ctx);
      const outcomes: BookingOutcome[] = [];
      for (const projectId of projectIds)
        outcomes.push(await bookSponsor(ctx, loaded, input.trackId, projectId));
      return { outcomes };
    },
  }),

  "request.close": command({
    input: z.object({
      requestId: id,
      reason: z.string().trim().min(3, "Add a short reason.").max(300),
    }),
    allow: requireOrganizer,
    async run(ctx, input) {
      const rows = await ctx.tx
        .update(judgingRequests)
        .set({
          status: "closed",
          reason: input.reason,
          resolvedBy: ctx.actor.name,
          updatedAt: ctx.now,
        })
        .where(
          and(
            eq(judgingRequests.id, input.requestId),
            eq(judgingRequests.eventId, ctx.event.id),
            eq(judgingRequests.status, "waiting"),
          ),
        )
        .returning({ trackId: judgingRequests.trackId });
      if (!rows.length) throw missing("That request was already handled.");
      ctx.touch(`track:${rows[0].trackId}`);
    },
  }),

  "sponsor.decide": command({
    input: z.object({
      trackId: id,
      ranking: z.array(id).max(3),
      prize: z.string().trim().max(200),
      delivery: z.string().trim().max(500),
      confirm: z.boolean(),
    }),
    allow: hasScope,
    asSponsor: true,
    async run(ctx, input) {
      const track = await requireTrack(ctx.tx, ctx.who, input.trackId);
      if (new Set(input.ranking).size !== input.ranking.length)
        throw new JudgingError("Rank each team once.");
      if (input.ranking.length)
        await requireEntries(ctx, input.trackId, input.ranking);
      if (input.confirm) {
        if (!input.ranking.length) throw new JudgingError("Choose a winner first.");
        if (!input.prize) throw new JudgingError("Name the prize.");
        if (!input.delivery) throw new JudgingError("Say how the prize is delivered.");
      }
      await ctx.tx
        .insert(judgingSponsorDecisions)
        .values({ trackId: track.id, eventId: ctx.event.id, ranking: [] })
        .onConflictDoNothing();
      const [current] = await ctx.tx
        .select()
        .from(judgingSponsorDecisions)
        .where(eq(judgingSponsorDecisions.trackId, track.id))
        .for("update");
      if (current.confirmedAt)
        throw new JudgingError(
          `Confirmed at ${formatTime(current.confirmedAt)}. Ask an organizer to reopen it.`,
          409,
        );
      await ctx.tx
        .update(judgingSponsorDecisions)
        .set({
          ranking: input.ranking,
          prize: input.prize,
          delivery: input.delivery,
          updatedAt: ctx.now,
          ...(input.confirm
            ? { confirmedAt: ctx.now, confirmedBy: ctx.actor.name }
            : {}),
        })
        .where(eq(judgingSponsorDecisions.trackId, track.id));
      ctx.touch(`track:${track.id}`);
    },
  }),
};
