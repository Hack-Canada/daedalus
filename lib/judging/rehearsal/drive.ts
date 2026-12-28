import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";

import {
  judgingEvents,
  judgingPanels,
  judgingScheduleState,
  judgingStations,
  judgingVisits,
} from "@/lib/db/schema";

import { runCommand } from "../command";
import { commands, type CommandName } from "../commands";
import { roomPicks } from "../commands/scoring";
import { finalistsOf, votingPairs } from "../commands/results";
import { getActiveEvent, resolvePrincipal, type Db } from "../principal";
import { missingScores } from "../missing";
import { requireRehearsalDatabase } from "./marker";
import { onDay } from "./seed";

/** Points the rehearsal clock at a moment. Real time then runs on from there. */
export async function setClock(db: Db, at: Date) {
  await requireRehearsalDatabase(db);
  await db
    .update(judgingEvents)
    .set({ clockOffsetMs: at.getTime() - Date.now() })
    .where(eq(judgingEvents.isRehearsal, true));
}

/** Runs a real command as a seeded person, through the same path as the API. */
export async function act(
  db: Db,
  userId: string,
  name: CommandName,
  input: unknown,
  opId: string = randomUUID(),
): Promise<any> {
  const event = (await getActiveEvent(db))!;
  const who = await resolvePrincipal(db, event, {
    userId,
    googleSubject: null,
    googleEmail: null,
    sponsorToken: null,
  });
  return runCommand(db, event, who, name, commands[name], opId, input);
}

export async function publish(db: Db, startAt = onDay("10:00"), by = "lead") {
  const [state] = await db.select().from(judgingScheduleState);
  return act(db, by, "schedule.publish", { startAt, revision: state.revision });
}

/** A repeatable score, so two runs of a rehearsal agree. */
const scoreFor = (project: number, judge: number, row: number) => {
  // A team has a strength that both judges mostly agree on, give or take one.
  const mix = (n: number) => (Math.imul(n ^ (n >>> 7), 0x9e3779b1) >>> 16) / 65536;
  const strength = 4 + mix(project * 31 + 7) * 4 + mix(project * 17 + row * 101) * 2;
  return Math.min(10, Math.max(0, Math.round(strength + mix(project * 53 + judge * 389 + row * 997) * 2 - 1)));
};

/**
 * Plays demos through the real start, finish and score commands until the
 * given time. Rooms run side by side.
 */
export async function playUntil(db: Db, until: Date) {
  await requireRehearsalDatabase(db);
  const lanes = await db
    .select({ id: judgingStations.id })
    .from(judgingStations)
    .where(eq(judgingStations.kind, "pair"));
  let played = 0;
  for (;;) {
    const visits = await db
      .select()
      .from(judgingVisits)
      .where(eq(judgingVisits.kind, "general"));
    const next = lanes
      .map((lane) =>
        visits
          .filter((v) => v.stationId === lane.id && v.status === "booked")
          .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())[0],
      )
      .filter((v) => v && v.startAt < until)
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
    if (!next.length) return played;
    const round = next.filter((v) => v.startAt.getTime() === next[0].startAt.getTime());
    await setClock(db, round[0].startAt);
    await Promise.all(round.map((v) => act(db, "lead", "visit.start", { visitId: v.id })));
    await setClock(db, new Date(round[0].endAt.getTime() - 5000));
    await Promise.all(
      round.map(async (visit) => {
        const panel = await db
          .select()
          .from(judgingPanels)
          .where(eq(judgingPanels.visitId, visit.id));
        for (const { staffId } of panel) {
          const judge = Number(staffId.replace(/\D/g, ""));
          const project = Number(visit.projectId.replace(/\D/g, ""));
          await act(db, staffId.split(":")[1], "score.save", {
            projectId: visit.projectId,
            rubric: "general",
            baseRevision: 0,
            submit: true,
            scores: Object.fromEntries(
              ["technical", "innovation", "design", "presentation"].map((key, row) => [
                key,
                scoreFor(project, judge, row),
              ]),
            ),
            strength: "Clear problem and a demo that worked the first time.",
            suggestion: "Show what happens when the network drops.",
            privateNote: "",
          });
        }
        await act(db, "lead", "visit.finish", { visitId: visit.id });
      }),
    );
    played += round.length;
  }
}

/** Every pair and room agrees on a team, through the judges' own commands. */
export async function playPicks(db: Db) {
  const event = (await getActiveEvent(db))!;
  const visits = await db.select().from(judgingVisits).where(eq(judgingVisits.status, "done"));
  const judges = await db.query.judgingStaff.findMany({
    where: (s, { eq: is }) => is(s.kind, "judge"),
  });
  await Promise.all(
    judges.map((j) => {
      const seen = visits
        .filter((v) => v.stationId === j.stationId)
        .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
      return act(db, j.userId!, "pick.nominate", { projectId: seen[4 % seen.length].projectId });
    }),
  );
  for (const room of await roomPicks(db, event.id))
    for (const pair of room.pairs) {
      const judge = judges.find((j) => j.stationId === pair.stationId)!;
      await act(db, judge.userId!, "pick.room", { projectId: room.pairs[0].pickId });
    }
}

export async function playFinalists(db: Db) {
  const event = (await getActiveEvent(db))!;
  const rooms = await roomPicks(db, event.id);
  const taken = new Set(rooms.map((r) => r.agreedId));
  const extra = rooms.flatMap((r) => r.pairs.map((p) => p.pickId)).filter((p) => p && !taken.has(p));
  const seats = [...taken, ...extra].slice(0, 5);
  const missing = await missingScores(db, event.id);
  await act(db, "lead", "finalists.confirm", {
    seats: seats.map((projectId) => ({ projectId, reason: taken.has(projectId!) ? "" : "Strongest of the remaining pair picks." })),
    missingScores: missing.length,
  });
  await act(db, "lead", "finalists.release", {});
}

export async function playBallots(db: Db) {
  const event = (await getActiveEvent(db))!;
  const finalists = (await finalistsOf(db, event.id)).map((f) => f.projectId);
  const judges = await db.query.judgingStaff.findMany({
    where: (s, { eq: is }) => is(s.kind, "judge"),
  });
  for (const [i, pair] of (await votingPairs(db, event.id)).entries()) {
    const judge = judges.find((j) => j.stationId === pair.stationId)!;
    const order = [0, 1, 2].map((k) => finalists[(k * (1 + (i % 2)) + (i % 5)) % 5]);
    await act(db, judge.userId!, "ballot.submit", { ranking: order, baseRevision: 0 });
  }
}
