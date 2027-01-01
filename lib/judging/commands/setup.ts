import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import {
  judgingBlocks,
  judgingConflicts,
  judgingEvents,
  judgingFinalists,
  judgingProjects,
  judgingRooms,
  judgingRules,
  judgingSponsorCodes,
  judgingSponsors,
  judgingSponsorSessions,
  judgingStaff,
  judgingStations,
  judgingTracks,
  judgingTravel,
  judgingVisits,
} from "@/lib/db/schema";

import { command, type Ctx } from "../command";
import { JudgingError, missing } from "../errors";
import { requireLead, requireOrganizer } from "../principal";
import { RULE_KEYS, RULES, type RuleKey } from "../rules";
import { proposePairs } from "../scheduler/plan";
import { hashSecret, newSponsorCode, normalizeCode } from "../secrets";

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1, "Enter a name.").max(120);
const instant = z.coerce.date();
const email = z.string().trim().toLowerCase().email("Enter an email.");

export const EVENT_TIMES = [
  ["submissionOpensAt", "Submissions open"],
  ["submissionCutoffAt", "Submissions close"],
  ["schedulePublishAt", "Schedule shown to teams"],
  ["judgingStartAt", "Judging starts"],
  ["judgingEndAt", "Judging should finish"],
  ["recoveryEndAt", "Last demo must end"],
  ["finalistsDueAt", "Finalists announced"],
  ["finalsStartAt", "Finals start"],
  ["finalsEndAt", "Finals end"],
] as const;
type TimeKey = (typeof EVENT_TIMES)[number][0];

/** New version, unapproved, so a change always goes back for a decision. */
async function saveRule(ctx: Ctx, key: RuleKey, value: unknown) {
  await ctx.tx.insert(judgingRules).values({
    eventId: ctx.event.id,
    key,
    version: ctx.rules[key].version + 1,
    value,
    createdBy: ctx.actor.name,
  });
}

async function staffRow(ctx: Ctx, staffId: string) {
  const [row] = await ctx.tx
    .select()
    .from(judgingStaff)
    .where(
      and(
        eq(judgingStaff.id, staffId),
        eq(judgingStaff.eventId, ctx.event.id),
        isNull(judgingStaff.revokedAt),
      ),
    );
  if (!row) throw missing("That person no longer has access.");
  return row;
}

async function ownedStation(ctx: Ctx, stationId: string) {
  const [row] = await ctx.tx
    .select()
    .from(judgingStations)
    .where(
      and(
        eq(judgingStations.id, stationId),
        eq(judgingStations.eventId, ctx.event.id),
      ),
    );
  if (!row) throw missing();
  return row;
}

async function requireNotLive(ctx: Ctx, stationId: string | null) {
  if (!stationId) return;
  const [live] = await ctx.tx
    .select({ id: judgingVisits.id })
    .from(judgingVisits)
    .where(
      and(eq(judgingVisits.stationId, stationId), eq(judgingVisits.status, "live")),
    );
  if (live)
    throw new JudgingError("Wait for the live demo there to finish.", 409);
}

export const setupCommands = {
  "event.times": command({
    input: z.object({
      times: z.record(
        z.enum(EVENT_TIMES.map(([key]) => key) as [TimeKey, ...TimeKey[]]),
        instant,
      ),
      finalsRoom: name.optional(),
    }),
    allow: requireLead,
    lock: "schedule",
    async run(ctx, input) {
      ctx.touch("event");
      const next = { ...ctx.event, ...input.times };
      if (next.finalsStartAt.getTime() !== ctx.event.finalsStartAt.getTime() ||
          next.finalsEndAt.getTime() !== ctx.event.finalsEndAt.getTime() ||
          (input.finalsRoom && input.finalsRoom !== ctx.event.finalsRoom)) {
        const [confirmed] = await ctx.tx.select({ seat: judgingFinalists.seat })
          .from(judgingFinalists).where(eq(judgingFinalists.eventId, ctx.event.id)).limit(1);
        if (confirmed) throw new JudgingError("The finals schedule is locked.", 409);
      }
      const early: [TimeKey, TimeKey][] = [
        ["submissionOpensAt", "submissionCutoffAt"],
        ["submissionCutoffAt", "judgingStartAt"],
        ["judgingStartAt", "judgingEndAt"],
        ["finalsStartAt", "finalsEndAt"],
      ];
      for (const [a, b] of early)
        if (next[a] >= next[b])
          throw new JudgingError(
            `${labelOf(b)} has to come after ${labelOf(a).toLowerCase()}.`,
          );
      if (next.recoveryEndAt < next.judgingEndAt)
        throw new JudgingError("The last demo can't end before judging finishes.");
      await ctx.tx
        .update(judgingEvents)
        .set({
          ...input.times,
          ...(input.finalsRoom ? { finalsRoom: input.finalsRoom } : {}),
        })
        .where(eq(judgingEvents.id, ctx.event.id));
      await saveRule(ctx, "timing", ctx.rules.timing.value);
    },
  }),

  "rule.save": command({
    input: z.object({
      key: z.enum(RULE_KEYS as [RuleKey, ...RuleKey[]]),
      value: z.unknown(),
    }),
    allow: requireLead,
    async run(ctx, input) {
      ctx.touch("crew");
      const parsed = RULES[input.key].schema.safeParse(input.value);
      if (!parsed.success)
        throw new JudgingError(parsed.error.issues[0].message);
      await saveRule(ctx, input.key, parsed.data);
    },
  }),

  "rule.approve": command({
    input: z.object({
      key: z.enum(RULE_KEYS as [RuleKey, ...RuleKey[]]),
      version: z.number().int().min(0),
    }),
    allow: requireLead,
    async run(ctx, input) {
      ctx.touch("crew");
      const rule = ctx.rules[input.key];
      if (rule.version !== input.version)
        throw new JudgingError("That rule changed. Read it again first.", 409);
      const approval = { approvedAt: ctx.now, approvedBy: ctx.actor.name };
      if (rule.version === 0)
        await ctx.tx.insert(judgingRules).values({
          eventId: ctx.event.id,
          key: input.key,
          version: 1,
          value: rule.value,
          createdBy: ctx.actor.name,
          ...approval,
        });
      else
        await ctx.tx
          .update(judgingRules)
          .set(approval)
          .where(
            and(
              eq(judgingRules.eventId, ctx.event.id),
              eq(judgingRules.key, input.key),
              eq(judgingRules.version, rule.version),
            ),
          );
    },
  }),

  "staff.add": command({
    input: z.object({
      kind: z.enum(["lead", "organizer", "judge", "reviewer", "timekeeper"]),
      name,
      email,
      affiliation: z.string().trim().max(120).default(""),
      stationId: id.nullable().default(null),
      trackId: id.nullable().default(null),
    }),
    allow(who, input) {
      if (input.kind === "lead" || input.kind === "organizer") requireLead(who);
      else requireOrganizer(who);
    },
    lock: "schedule",
    async run(ctx, input) {
      ctx.touch("crew");
      if (input.kind === "reviewer" && !input.trackId)
        throw new JudgingError("Choose the track they review.");
      if (input.stationId) await ownedStation(ctx, input.stationId);
      if (input.trackId) await ownedTrack(ctx, input.trackId);
      const rows = await ctx.tx
        .insert(judgingStaff)
        .values({
          ...input,
          trackId: input.kind === "reviewer" ? input.trackId : null,
          eventId: ctx.event.id,
          createdBy: ctx.actor.name,
        })
        .onConflictDoNothing()
        .returning({ id: judgingStaff.id });
      if (!rows.length) throw new JudgingError("They already have that access.", 409);
      return { staffId: rows[0].id };
    },
  }),

  "staff.revoke": command({
    input: z.object({ staffId: id }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      ctx.touch("crew");
      const row = await staffRow(ctx, input.staffId);
      if (row.kind === "lead" || row.kind === "organizer") {
        requireLead(ctx.who);
        if (row.userId && row.userId === ctx.who.user?.id)
          throw new JudgingError("Ask another lead to remove you.", 409);
      }
      if (row.kind === "judge") await requireNotLive(ctx, row.stationId);
      await ctx.tx
        .update(judgingStaff)
        .set({ revokedAt: ctx.now, stationId: null })
        .where(eq(judgingStaff.id, row.id));
    },
  }),

  "staff.checkIn": command({
    input: z.object({ staffId: id, here: z.boolean() }),
    allow: requireOrganizer,
    async run(ctx, input) {
      const row = await staffRow(ctx, input.staffId);
      await ctx.tx
        .update(judgingStaff)
        .set({ checkedInAt: input.here ? ctx.now : null })
        .where(eq(judgingStaff.id, row.id));
    },
  }),

  /** Moves a judge or timekeeper to a station, or takes them off one. */
  "staff.assign": command({
    input: z.object({ staffId: id, stationId: id.nullable() }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      ctx.touch("crew");
      const row = await staffRow(ctx, input.staffId);
      if (row.kind !== "judge" && row.kind !== "timekeeper")
        throw new JudgingError("Only judges and timekeepers have a station.");
      if (input.stationId) {
        const station = await ownedStation(ctx, input.stationId);
        if (row.kind === "judge" && station.kind !== "pair")
          throw new JudgingError("Judges sit at a judging pair.");
      }
      if (row.kind === "judge") {
        await requireNotLive(ctx, row.stationId);
        await requireNotLive(ctx, input.stationId);
      }
      await ctx.tx
        .update(judgingStaff)
        .set({ stationId: input.stationId })
        .where(eq(judgingStaff.id, row.id));
    },
  }),

  /** Pairs up everyone checked in. Replaces the current assignments. */
  "pairs.apply": command({
    input: z.object({}),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx) {
      ctx.touch("crew");
      const [started] = await ctx.tx
        .select({ id: judgingVisits.id })
        .from(judgingVisits)
        .where(
          and(
            eq(judgingVisits.eventId, ctx.event.id),
            sql`${judgingVisits.status} IN ('live', 'done')`,
          ),
        )
        .limit(1);
      if (started)
        throw new JudgingError("Judging has started. Move judges one at a time.", 409);
      const judges = await ctx.tx
        .select()
        .from(judgingStaff)
        .where(
          and(
            eq(judgingStaff.eventId, ctx.event.id),
            eq(judgingStaff.kind, "judge"),
            isNull(judgingStaff.revokedAt),
          ),
        );
      const here = judges.filter((j) => j.checkedInAt);
      if (here.length < 2) throw new JudgingError("Check in at least two judges first.");
      // First pair in every room, then the second, so rooms fill evenly.
      const stations = await ctx.tx
        .select({ id: judgingStations.id, room: judgingRooms.sortOrder, sort: judgingStations.sortOrder, roomId: judgingStations.roomId })
        .from(judgingStations)
        .innerJoin(judgingRooms, eq(judgingRooms.id, judgingStations.roomId))
        .where(
          and(
            eq(judgingStations.eventId, ctx.event.id),
            eq(judgingStations.kind, "pair"),
            eq(judgingStations.active, true),
          ),
        )
        .orderBy(judgingRooms.sortOrder, judgingStations.sortOrder);
      const depth = new Map<string, number>();
      const ordered = stations
        .map((s) => {
          const at = depth.get(s.roomId) ?? 0;
          depth.set(s.roomId, at + 1);
          return { ...s, at };
        })
        .sort((a, b) => a.at - b.at || a.room - b.room);
      const plan = proposePairs(here, ordered.map((s) => s.id));
      const seat = new Map(
        plan.assignments.flatMap((a) => a.staffIds.map((s) => [s, a.stationId])),
      );
      for (const judge of judges)
        await ctx.tx
          .update(judgingStaff)
          .set({ stationId: seat.get(judge.id) ?? null })
          .where(eq(judgingStaff.id, judge.id));
      return { pairs: plan.assignments.length, unassigned: plan.unassigned.length };
    },
  }),

  "conflict.set": command({
    input: z.object({
      staffId: id,
      projectId: id,
      on: z.boolean(),
      reason: z.string().trim().max(300).default(""),
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      await staffRow(ctx, input.staffId);
      const [project] = await ctx.tx
        .select({ id: judgingProjects.id })
        .from(judgingProjects)
        .where(
          and(
            eq(judgingProjects.id, input.projectId),
            eq(judgingProjects.eventId, ctx.event.id),
          ),
        );
      if (!project) throw missing();
      const pair = and(
        eq(judgingConflicts.staffId, input.staffId),
        eq(judgingConflicts.projectId, input.projectId),
      );
      if (!input.on) await ctx.tx.delete(judgingConflicts).where(pair);
      else
        await ctx.tx
          .insert(judgingConflicts)
          .values({
            eventId: ctx.event.id,
            staffId: input.staffId,
            projectId: input.projectId,
            reason: input.reason,
          })
          .onConflictDoNothing();
    },
  }),

  "room.save": command({
    input: z.object({
      roomId: id.nullable(),
      name,
      kind: z.enum(["judging", "sponsor"]),
      pairs: z.number().int().min(0).max(4).default(0),
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      ctx.touch("event");
      const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!slug) throw new JudgingError("Use letters or numbers in the name.");
      if (input.roomId) {
        await ctx.tx
          .update(judgingRooms)
          .set({ name: input.name, slug })
          .where(
            and(eq(judgingRooms.id, input.roomId), eq(judgingRooms.eventId, ctx.event.id)),
          );
        return;
      }
      const [{ next }] = await ctx.tx
        .select({ next: sql<number>`coalesce(max(${judgingRooms.sortOrder}), 0) + 1` })
        .from(judgingRooms)
        .where(eq(judgingRooms.eventId, ctx.event.id));
      const [room] = await ctx.tx
        .insert(judgingRooms)
        .values({
          eventId: ctx.event.id,
          name: input.name,
          slug,
          kind: input.kind,
          sortOrder: Number(next),
        })
        .returning();
      for (let i = 0; i < input.pairs; i++)
        await addStation(ctx, { roomId: room.id, kind: "pair", sponsorId: null });
    },
  }),

  "station.add": command({
    input: z.object({
      roomId: id,
      kind: z.enum(["pair", "sponsor"]),
      sponsorId: id.nullable().default(null),
      label: z.string().trim().max(60).optional(),
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      ctx.touch("crew", "display");
      const [room] = await ctx.tx
        .select()
        .from(judgingRooms)
        .where(
          and(eq(judgingRooms.id, input.roomId), eq(judgingRooms.eventId, ctx.event.id)),
        );
      if (!room) throw missing();
      if (input.kind === "sponsor" && !input.sponsorId)
        throw new JudgingError("Choose the sponsor for this table.");
      return { stationId: await addStation(ctx, input) };
    },
  }),

  "station.window": command({
    input: z.object({
      stationId: id,
      opensAt: instant.nullable(),
      closesAt: instant.nullable(),
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      await ownedStation(ctx, input.stationId);
      if (input.opensAt && input.closesAt && input.opensAt >= input.closesAt)
        throw new JudgingError("It has to close after it opens.");
      await ctx.tx
        .update(judgingStations)
        .set({ opensAt: input.opensAt, closesAt: input.closesAt })
        .where(eq(judgingStations.id, input.stationId));
    },
  }),

  "break.add": command({
    input: z.object({
      stationId: id.nullable(),
      label: name,
      startAt: instant,
      endAt: instant,
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      if (input.startAt >= input.endAt)
        throw new JudgingError("A break has to end after it starts.");
      if (input.stationId) await ownedStation(ctx, input.stationId);
      await ctx.tx.insert(judgingBlocks).values({ eventId: ctx.event.id, ...input });
    },
  }),

  "break.remove": command({
    input: z.object({ breakId: id }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      await ctx.tx
        .delete(judgingBlocks)
        .where(
          and(eq(judgingBlocks.id, input.breakId), eq(judgingBlocks.eventId, ctx.event.id)),
        );
    },
  }),

  "travel.set": command({
    input: z.object({
      fromRoomId: id,
      toRoomId: id,
      seconds: z.number().int().min(0).max(3600),
      bothWays: z.boolean().default(true),
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      const rooms = await ctx.tx
        .select({ id: judgingRooms.id })
        .from(judgingRooms)
        .where(eq(judgingRooms.eventId, ctx.event.id));
      const known = new Set(rooms.map((r) => r.id));
      if (!known.has(input.fromRoomId) || !known.has(input.toRoomId)) throw missing();
      const legs = [[input.fromRoomId, input.toRoomId]];
      if (input.bothWays) legs.push([input.toRoomId, input.fromRoomId]);
      for (const [fromRoomId, toRoomId] of legs)
        await ctx.tx
          .insert(judgingTravel)
          .values({ eventId: ctx.event.id, fromRoomId, toRoomId, seconds: input.seconds })
          .onConflictDoUpdate({
            target: [judgingTravel.fromRoomId, judgingTravel.toRoomId],
            set: { seconds: input.seconds },
          });
      await saveRule(ctx, "walking", ctx.rules.walking.value);
    },
  }),

  "sponsor.add": command({
    input: z.object({ name }),
    allow: requireOrganizer,
    async run(ctx, input) {
      const [row] = await ctx.tx
        .insert(judgingSponsors)
        .values({ eventId: ctx.event.id, name: input.name })
        .returning();
      return { sponsorId: row.id };
    },
  }),

  "track.save": command({
    input: z.object({
      trackId: id.nullable(),
      sponsorId: id,
      name,
      prize: z.string().trim().max(200),
      criteria: z.string().trim().max(3000),
      questions: z
        .array(z.object({ id, label: name, required: z.boolean() }))
        .max(8),
      visitSeconds: z.number().int().min(60).max(3600),
      judgedBy: z.enum(["sponsor", "reviewers"]),
      rubric: z
        .array(z.object({ key: id, label: name, weight: z.number().int().min(1).max(100) }))
        .max(10),
      confirmBy: z.string().trim().max(80).nullable(),
      active: z.boolean(),
    }),
    allow: requireOrganizer,
    async run(ctx, { trackId, ...values }) {
      ctx.touch("event");
      if (values.judgedBy === "reviewers" && !values.rubric.length)
        throw new JudgingError("Reviewers need a rubric for this track.");
      const [sponsor] = await ctx.tx
        .select({ id: judgingSponsors.id })
        .from(judgingSponsors)
        .where(
          and(
            eq(judgingSponsors.id, values.sponsorId),
            eq(judgingSponsors.eventId, ctx.event.id),
          ),
        );
      if (!sponsor) throw missing();
      if (!trackId) {
        const [row] = await ctx.tx
          .insert(judgingTracks)
          .values({ eventId: ctx.event.id, ...values })
          .returning();
        return { trackId: row.id };
      }
      await ownedTrack(ctx, trackId);
      await ctx.tx
        .update(judgingTracks)
        .set(values)
        .where(eq(judgingTracks.id, trackId));
      return { trackId };
    },
  }),

  /** The code is returned once and only its hash is kept. */
  "code.create": command({
    secret: true,
    input: z.object({
      sponsorId: id,
      representative: name,
      hours: z.number().int().min(1).max(240),
    }),
    allow: requireOrganizer,
    async run(ctx, input) {
      const [sponsor] = await ctx.tx
        .select({ id: judgingSponsors.id })
        .from(judgingSponsors)
        .where(
          and(
            eq(judgingSponsors.id, input.sponsorId),
            eq(judgingSponsors.eventId, ctx.event.id),
          ),
        );
      if (!sponsor) throw missing();
      const code = newSponsorCode();
      await ctx.tx.insert(judgingSponsorCodes).values({
        eventId: ctx.event.id,
        sponsorId: sponsor.id,
        representative: input.representative,
        codeHash: hashSecret(normalizeCode(code)),
        expiresAt: new Date(Date.now() + input.hours * 3_600_000),
        createdBy: ctx.actor.name,
      });
      return { code };
    },
  }),

  "code.revoke": command({
    input: z.object({ codeId: id }),
    allow: requireOrganizer,
    async run(ctx, input) {
      const rows = await ctx.tx
        .update(judgingSponsorCodes)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(judgingSponsorCodes.id, input.codeId),
            eq(judgingSponsorCodes.eventId, ctx.event.id),
          ),
        )
        .returning({ id: judgingSponsorCodes.id });
      if (!rows.length) throw missing();
      await ctx.tx
        .update(judgingSponsorSessions)
        .set({ revokedAt: new Date() })
        .where(eq(judgingSponsorSessions.codeId, input.codeId));
      ctx.touch(`code:${input.codeId}`);
    },
  }),
};

const labelOf = (key: TimeKey) => EVENT_TIMES.find(([k]) => k === key)![1];

async function ownedTrack(ctx: Ctx, trackId: string) {
  const [row] = await ctx.tx
    .select({ id: judgingTracks.id })
    .from(judgingTracks)
    .where(
      and(eq(judgingTracks.id, trackId), eq(judgingTracks.eventId, ctx.event.id)),
    );
  if (!row) throw missing();
}

async function addStation(
  ctx: Ctx,
  input: { roomId: string; kind: "pair" | "sponsor"; sponsorId: string | null; label?: string },
) {
  const existing = await ctx.tx
    .select({
      sort: judgingStations.sortOrder,
      kind: judgingStations.kind,
      roomId: judgingStations.roomId,
    })
    .from(judgingStations)
    .where(eq(judgingStations.eventId, ctx.event.id));
  // Letters restart in each room. A pair is always shown with its room.
  const same = existing.filter(
    (s) => s.kind === input.kind && s.roomId === input.roomId,
  ).length;
  const label =
    input.label ||
    (input.kind === "pair" ? `Pair ${letters(same)}` : `Table ${same + 1}`);
  const [row] = await ctx.tx
    .insert(judgingStations)
    .values({
      eventId: ctx.event.id,
      roomId: input.roomId,
      kind: input.kind,
      sponsorId: input.kind === "sponsor" ? input.sponsorId : null,
      label,
      sortOrder: Math.max(0, ...existing.map((s) => s.sort)) + 1,
    })
    .returning({ id: judgingStations.id });
  return row.id;
}

export const letters = (n: number): string =>
  n < 26
    ? String.fromCharCode(65 + n)
    : letters(Math.floor(n / 26) - 1) + letters(n % 26);
