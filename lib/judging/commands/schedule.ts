import { and, eq } from "drizzle-orm";
import { z } from "zod";

import {
  judgingEvents,
  judgingNotices,
  judgingProjects,
  judgingScheduleState,
  judgingStations,
  judgingVisits,
} from "@/lib/db/schema";

import { command, type Ctx } from "../command";
import { JudgingError, stale } from "../errors";
import { requireOrganizer } from "../principal";
import { requireRule, visitMs } from "../rules";
import { problems, type Problem } from "../scheduler/check";
import {
  alternatives,
  earliestAcross,
  earliestAt,
} from "../scheduler/opening";
import { planGeneral } from "../scheduler/plan";
import { settleLane, type Change } from "../scheduler/replan";
import { cloneWorld, MINUTE } from "../scheduler/world";
import { formatTime } from "../time";
import {
  applyChanges,
  changeVisit,
  loadCtxWorld,
  notify,
  placeName,
  recordRevision,
  requireRevision,
  setRequest,
  touchVisit,
  visitIn,
  type Loaded,
} from "../world";
import { requireOpenScoring } from "./scoring";

const id = z.string().min(1).max(64);
const reason = z.string().trim().min(3, "Add a short reason.").max(300);
const instant = z.coerce.date();

export async function submittedProjects(ctx: Pick<Ctx, "tx" | "event">) {
  return ctx.tx
    .select({ id: judgingProjects.id, number: judgingProjects.number })
    .from(judgingProjects)
    .where(
      and(
        eq(judgingProjects.eventId, ctx.event.id),
        eq(judgingProjects.status, "submitted"),
      ),
    )
    .orderBy(judgingProjects.number);
}

/** What publishing at this time would do. Shared by the preview and publish. */
export function planFrom(
  loaded: Loaded,
  projectIds: string[],
  startAt: number,
  durationMs: number,
) {
  const world = cloneWorld(loaded.world);
  // General demos are being replaced. Sponsor bookings stay where they are.
  for (const visit of world.visits.values())
    if (visit.kind === "general" && visit.status === "booked")
      world.visits.delete(visit.id);
  // A new publication replaces the old start but preserves each pair's own hours.
  world.stations = new Map(world.stations);
  for (const station of world.stations.values()) {
    if (station.kind !== "pair") continue;
    const opening = loaded.stations.get(station.id)?.opensAt;
    world.stations.set(station.id, {
      ...station,
      opensAt: Math.max(startAt, opening?.getTime() ?? startAt),
    });
  }
  return planGeneral(world, projectIds, startAt, durationMs);
}

const begun = (loaded: Loaded) =>
  [...loaded.rows.values()].some(
    (v) =>
      v.kind === "general" &&
      (v.status === "live" || v.status === "done" || v.status === "no_show"),
  );

export const scheduleCommands = {
  "schedule.publish": command({
    input: z.object({
      startAt: instant.nullable(),
      revision: z.number().int(),
      acceptUnplaced: z.number().int().min(0).default(0),
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      const timing = requireRule(ctx.rules, "timing", ctx.rehearsal);
      requireRule(ctx.rules, "walking", ctx.rehearsal);
      await requireRevision(ctx, input.revision);
      const loaded = await loadCtxWorld(ctx);
      if (begun(loaded))
        throw new JudgingError(
          "Judging has started. Move demos from the live board instead.",
          409,
        );
      // Null means start now, with the usual notice for teams.
      const startAt =
        input.startAt ??
        new Date(ctx.now.getTime() + timing.leadMinutes * MINUTE);
      if (startAt < ctx.now)
        throw new JudgingError("Pick a start time that hasn't passed.");
      if (startAt < ctx.event.judgingStartAt)
        await ctx.tx
          .update(judgingEvents)
          .set({ judgingStartAt: startAt })
          .where(eq(judgingEvents.id, ctx.event.id));

      const projects = await submittedProjects(ctx);
      if (!projects.length)
        throw new JudgingError("No projects have been submitted yet.");
      const plan = planFrom(
        loaded,
        projects.map((p) => p.id),
        startAt.getTime(),
        visitMs(ctx.rules),
      );
      if (!plan.lanes.length)
        throw new JudgingError("Assign judges to at least one pair first.");
      if (plan.unplaced.length !== input.acceptUnplaced)
        throw stale(
          `${plan.unplaced.length} teams don't fit. Add a pair, extend the day, or publish without them.`,
          { unplaced: plan.unplaced.length },
        );

      const old = [...loaded.rows.values()].filter(
        (v) => v.kind === "general" && v.status === "booked",
      );
      for (const row of old)
        await changeVisit(ctx, loaded, row, { status: "cancelled" }, "Rebuilt");
      const rows = await ctx.tx
        .insert(judgingVisits)
        .values(
          plan.placed.map((slot) => ({
            eventId: ctx.event.id,
            projectId: slot.projectId,
            stationId: slot.stationId,
            kind: "general" as const,
            startAt: new Date(slot.startAt),
            endAt: new Date(slot.endAt),
            promisedStartAt: new Date(slot.startAt),
            noticedStartAt: new Date(slot.startAt),
          })),
        )
        .returning();
      await recordRevision(ctx, rows, "Published");
      if (old.length)
        await ctx.tx.insert(judgingNotices).values(
          rows.map((row) => ({
            eventId: ctx.event.id,
            projectId: row.projectId,
            visitId: row.id,
            createdAt: ctx.now,
            body: `Your general demo is now ${formatTime(row.startAt)} in ${placeName(loaded, row.stationId)}.`,
          })),
        );
      await ctx.tx
        .update(judgingScheduleState)
        .set({ status: "published", startsAt: startAt, publishedAt: ctx.now })
        .where(eq(judgingScheduleState.eventId, ctx.event.id));
      ctx.touch("event");
      return {
        placed: rows.length,
        unplaced: plan.unplaced.length,
        finishAt: plan.finishAt,
      };
    },
  }),

  /** Books late submissions and anyone else without a general demo. */
  "schedule.fill": command({
    input: z.object({ projectIds: z.array(id).max(400).optional() }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      await requirePublished(ctx);
      const loaded = await loadCtxWorld(ctx);
      const booked = new Set(
        [...loaded.rows.values()]
          .filter(
            (v) =>
              v.kind === "general" &&
              v.status !== "cancelled" &&
              // Someone marked absent comes back only when named.
              (v.status !== "no_show" || !input.projectIds),
          )
          .map((v) => v.projectId),
      );
      const wanted = (await submittedProjects(ctx)).filter(
        (p) =>
          !booked.has(p.id) &&
          (!input.projectIds || input.projectIds.includes(p.id)),
      );
      let placed = 0;
      for (const project of wanted)
        if (await bookGeneral(ctx, loaded, project.id, "Added late")) placed++;
      return { placed, unplaced: wanted.length - placed };
    },
  }),

  "lane.delay": command({
    input: z.object({
      stationId: id,
      minutes: z.number().int().min(0).max(60),
      reason,
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      const loaded = await loadCtxWorld(ctx);
      const next = [...loaded.world.visits.values()]
        .filter(
          (v) => v.stationId === input.stationId && v.status === "booked",
        )
        .sort((a, b) => a.startAt - b.startAt)[0];
      const from = next
        ? Math.max(next.startAt, ctx.now.getTime()) + input.minutes * MINUTE
        : ctx.now.getTime();
      const { changes } = settleLane(loaded.world, input.stationId, from);
      await applyChanges(ctx, loaded, changes, input.reason);
      return summary(changes);
    },
  }),

  /** Takes a pair or table out and finds its teams other places. */
  "lane.close": command({
    input: z.object({ stationId: id, reason }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      const loaded = await loadCtxWorld(ctx);
      const live = [...loaded.rows.values()].some(
        (v) => v.stationId === input.stationId && v.status === "live",
      );
      if (live) throw new JudgingError("Finish the live demo first.", 409);
      await ctx.tx
        .update(judgingStations)
        .set({ active: false })
        .where(
          and(
            eq(judgingStations.id, input.stationId),
            eq(judgingStations.eventId, ctx.event.id),
          ),
        );
      ctx.touch("crew", "display");
      const world = loaded.world;
      const station = world.stations.get(input.stationId);
      if (station) station.closesAt = 0;
      const queue = [...world.visits.values()]
        .filter(
          (v) => v.stationId === input.stationId && v.status === "booked",
        )
        .sort((a, b) => a.startAt - b.startAt);
      for (const visit of queue) visit.status = "held";
      const changes: Change[] = queue.map((visit) => {
        const opening = earliestAcross(
          world,
          visit.projectId,
          alternatives(world, input.stationId),
          visit.endAt - visit.startAt,
          world.now + world.leadMs,
        );
        if (!opening) return { ...visit, visitId: visit.id, kind: "hold", reason: "This pair closed" };
        Object.assign(visit, opening, { status: "booked" });
        return { ...opening, visitId: visit.id, kind: "move", reason: "This pair closed" };
      });
      await applyChanges(ctx, loaded, changes, input.reason);
      return summary(changes);
    },
  }),

  "lane.open": command({
    input: z.object({ stationId: id }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      await ctx.tx
        .update(judgingStations)
        .set({ active: true })
        .where(
          and(
            eq(judgingStations.id, input.stationId),
            eq(judgingStations.eventId, ctx.event.id),
          ),
        );
      ctx.touch("crew", "display");
    },
  }),

  "visit.move": command({
    input: z.object({
      visitId: id,
      stationId: id,
      startAt: instant,
      revision: z.number().int(),
      reason: reason.optional(),
    }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      await requireRevision(ctx, input.revision);
      const loaded = await loadCtxWorld(ctx);
      const row = visitIn(loaded, input.visitId);
      const check = checkMove(loaded, row.id, input.stationId, input.startAt.getTime());
      if (check.problems.length)
        throw new JudgingError(check.problems[0].text, 409, {
          problems: check.problems,
        });
      const { startAt, endAt } = check.slot;
      await applyChanges(
        ctx,
        loaded,
        [{ visitId: row.id, kind: "move", stationId: input.stationId, startAt, endAt, reason: "" }],
        input.reason ?? "Moved by an organizer",
      );
    },
  }),

  /** Trades the slots of two demos. Both must work in the other's place. */
  "visit.swap": command({
    input: z.object({ visitId: id, withId: id, revision: z.number().int() }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      await requireRevision(ctx, input.revision);
      const loaded = await loadCtxWorld(ctx);
      const swap = checkSwap(loaded, input.visitId, input.withId);
      if (swap.problems.length)
        throw new JudgingError(swap.problems[0].text, 409, {
          problems: swap.problems,
        });
      await applyChanges(ctx, loaded, swap.changes, "Swapped by an organizer");
    },
  }),

  /** One tap for a held or awkward booking: the next slot that works. */
  "visit.next": command({
    input: z.object({ visitId: id }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      const loaded = await loadCtxWorld(ctx);
      const row = visitIn(loaded, input.visitId);
      if (row.status !== "held" && row.status !== "booked")
        throw new JudgingError("That demo has already happened.", 409);
      const { world } = loaded;
      const opening = earliestAcross(
        world,
        row.projectId,
        alternatives(world, row.stationId),
        row.endAt.getTime() - row.startAt.getTime(),
        world.now + world.leadMs,
        new Set([row.id]),
      );
      if (!opening) throw noSlot();
      await applyChanges(
        ctx,
        loaded,
        [{ visitId: row.id, kind: "move", reason: "", ...opening }],
        "Next opening",
      );
      return opening;
    },
  }),

  "visit.cancel": command({
    input: z.object({ visitId: id, reason }),
    allow: requireOrganizer,
    lock: "schedule",
    async run(ctx, input) {
      const loaded = await loadCtxWorld(ctx);
      const row = visitIn(loaded, input.visitId);
      if (row.status !== "booked" && row.status !== "held")
        throw new JudgingError("That demo has already started.", 409);
      await changeVisit(ctx, loaded, row, { status: "cancelled" }, input.reason);
      await setRequest(ctx, row.id, "closed", input.reason);
      await notify(
        ctx,
        { projectId: row.projectId },
        `Your ${formatTime(row.startAt)} demo was cancelled.`,
      );
    },
  }),
};

export async function requirePublished(ctx: Ctx) {
  const [state] = await ctx.tx
    .select()
    .from(judgingScheduleState)
    .where(eq(judgingScheduleState.eventId, ctx.event.id));
  if (state.status !== "published")
    throw new JudgingError("The schedule hasn't been published yet.", 409);
}

/** Next general slot on the shortest wait, or false when nothing fits. */
export async function bookGeneral(
  ctx: Ctx,
  loaded: Loaded,
  projectId: string,
  cause: string,
) {
  await requireOpenScoring(ctx);
  const { world } = loaded;
  const opening = earliestAcross(
    world,
    projectId,
    [...world.stations.values()]
      .filter((s) => s.kind === "pair" && s.people.length > 0)
      .map((s) => s.id),
    visitMs(ctx.rules),
    world.now + world.leadMs,
  );
  if (!opening) return false;
  await insertVisit(ctx, loaded, { projectId, kind: "general", trackId: null, ...opening }, cause);
  return true;
}

export async function insertVisit(
  ctx: Ctx,
  loaded: Loaded,
  slot: {
    projectId: string;
    stationId: string;
    kind: "general" | "sponsor";
    trackId: string | null;
    startAt: number;
    endAt: number;
  },
  cause: string,
) {
  const startAt = new Date(slot.startAt);
  const [row] = await ctx.tx
    .insert(judgingVisits)
    .values({
      ...slot,
      eventId: ctx.event.id,
      startAt,
      endAt: new Date(slot.endAt),
      promisedStartAt: startAt,
      noticedStartAt: startAt,
    })
    .returning();
  touchVisit(ctx, loaded, row);
  loaded.rows.set(row.id, row);
  loaded.world.visits.set(row.id, {
    id: row.id,
    projectId: slot.projectId,
    stationId: slot.stationId,
    kind: slot.kind,
    status: "booked",
    startAt: slot.startAt,
    endAt: slot.endAt,
    checkedIn: false,
  });
  await recordRevision(ctx, [row], cause);
  await notify(
    ctx,
    { projectId: slot.projectId, visitId: row.id },
    `New demo at ${formatTime(startAt)} in ${placeName(loaded, slot.stationId)}.`,
  );
  return row;
}

export const noSlot = () =>
  new JudgingError(
    "No open slot under the current plan. Move something or extend the day.",
    409,
  );

export function summary(changes: Change[]) {
  const count = (kind: Change["kind"]) =>
    changes.filter((c) => c.kind === kind).length;
  return { shifted: count("shift"), moved: count("move"), held: count("hold") };
}

export function explain(loaded: Loaded, problem: Problem) {
  const other = problem.visitId ? loaded.world.visits.get(problem.visitId) : null;
  const when = other
    ? `${formatTime(other.startAt)} in ${placeName(loaded, other.stationId)}`
    : "";
  const text = {
    past: "That time has passed.",
    closed: "That place is closed then.",
    break: "That runs into a break.",
    station: `That slot is taken until ${other ? formatTime(other.endAt) : ""}.`,
    team: `The team is already booked at ${when}.`,
    walk: `Not enough time to walk to or from ${when}.`,
    person: `A judge there is also needed at ${when}.`,
    interest: "A judge there has a conflict of interest with this team.",
  }[problem.kind];
  return { kind: problem.kind, text, visitId: problem.visitId ?? null };
}

export function checkMove(
  loaded: Loaded,
  visitId: string,
  stationId: string,
  startAt: number,
) {
  const row = visitIn(loaded, visitId);
  if (row.status !== "booked" && row.status !== "held")
    throw new JudgingError("That demo has already started.", 409);
  const to = loaded.stations.get(stationId);
  const from = loaded.stations.get(row.stationId);
  if (!to || to.kind !== from?.kind || to.sponsorId !== from?.sponsorId)
    throw new JudgingError("That demo can't happen there.", 409);
  const slot = {
    projectId: row.projectId,
    stationId,
    startAt,
    endAt: startAt + row.endAt.getTime() - row.startAt.getTime(),
  };
  const found = problems(loaded.world, slot, new Set([row.id]));
  if (to.kind === "pair" && !loaded.world.stations.get(stationId)!.people.length)
    found.push({ kind: "closed", clearAt: Infinity });
  const length = slot.endAt - slot.startAt;
  return {
    slot,
    problems: found.map((p) => explain(loaded, p)),
    suggestion: found.length
      ? earliestAt(loaded.world, row.projectId, stationId, length, startAt, new Set([row.id]))
      : null,
  };
}

export function checkSwap(loaded: Loaded, aId: string, bId: string) {
  const a = visitIn(loaded, aId);
  const b = visitIn(loaded, bId);
  if (a.status !== "booked" || b.status !== "booked" || a.kind !== b.kind)
    throw new JudgingError("Only two booked demos of the same kind can swap.", 409);
  const place = (from: typeof a, to: typeof a): Change => ({
    visitId: from.id,
    kind: "move",
    reason: "",
    stationId: to.stationId,
    startAt: to.startAt.getTime(),
    endAt: to.startAt.getTime() + from.endAt.getTime() - from.startAt.getTime(),
  });
  const changes = [place(a, b), place(b, a)];
  const world = cloneWorld(loaded.world);
  for (const change of changes)
    Object.assign(world.visits.get(change.visitId)!, {
      stationId: change.stationId,
      startAt: change.startAt,
      endAt: change.endAt,
    });
  const sponsor = loaded.stations.get(a.stationId)?.sponsorId;
  if (sponsor !== loaded.stations.get(b.stationId)?.sponsorId)
    throw new JudgingError("Those demos are for different sponsors.", 409);
  return {
    changes,
    problems: changes.flatMap((change) =>
      problems(world, world.visits.get(change.visitId)!, new Set([change.visitId])).map(
        (p) => explain({ ...loaded, world }, p),
      ),
    ),
  };
}
