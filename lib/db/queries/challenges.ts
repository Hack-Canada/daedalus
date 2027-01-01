import { and, asc, count, eq, gte, isNull, or, sql } from "drizzle-orm";

import { evidenceReady, needsEvidence } from "@/lib/challenges/evidence";
import type { ChallengeStatus } from "@/lib/challenges/status";
import { db } from "@/lib/db";
import {
  challengeEvidence,
  challenges,
  challengesInProgress,
  challengesSubmitted,
  users,
  type Challenge,
  type ChallengeEvidence,
} from "@/lib/db/schema";

export type ChallengeView = Challenge & {
  /** 1 for the first challenge on the list, shown as "TASK 01". */
  task: number;
  status: ChallengeStatus;
  /** Null means unlimited. */
  left: number | null;
  /** Hackers upload proof for this one, and uploads are switched on. */
  takesEvidence: boolean;
  evidence: ChallengeEvidence | null;
};

export async function getChallengesFor(
  userId: string,
): Promise<ChallengeView[]> {
  const uploads = await evidenceReady();
  const [list, done, started, totals, evidence] = await Promise.all([
    db
      .select()
      .from(challenges)
      .where(
        and(
          eq(challenges.enabled, true),
          or(
            gte(sql`CURRENT_TIMESTAMP`, challenges.showTime),
            isNull(challenges.showTime),
          ),
        ),
      )
      .orderBy(sql`${challenges.showTime} asc nulls first`, asc(challenges.id)),
    db
      .select({ id: challengesSubmitted.challengeId })
      .from(challengesSubmitted)
      .where(eq(challengesSubmitted.userId, userId)),
    db
      .select({ id: challengesInProgress.challengeId })
      .from(challengesInProgress)
      .where(eq(challengesInProgress.userId, userId)),
    db
      .select({ id: challengesSubmitted.challengeId, n: count() })
      .from(challengesSubmitted)
      .groupBy(challengesSubmitted.challengeId),
    uploads
      ? db
          .select()
          .from(challengeEvidence)
          .where(eq(challengeEvidence.userId, userId))
      : [],
  ]);
  const doneIds = new Set(done.map((d) => d.id));
  const startedIds = new Set(started.map((s) => s.id));
  const totalBy = new Map(totals.map((t) => [t.id, t.n]));
  const evidenceBy = new Map(evidence.map((e) => [e.challengeId, e]));
  const now = new Date();

  return list.map((c, i): ChallengeView => {
    const mine = evidenceBy.get(c.id) ?? null;
    const left =
      c.maxCompletions === null
        ? null
        : Math.max(c.maxCompletions - (totalBy.get(c.id) ?? 0), 0);
    const status = (): ChallengeStatus => {
      if (doneIds.has(c.id)) return "completed";
      if (mine?.status === "approved") return "approved";
      if (mine?.status === "pending") return "in_review";
      if (c.deadlineEnd && now > c.deadlineEnd) return "closed";
      if (c.deadlineStart && now < c.deadlineStart) return "not_open";
      if (left === 0) return "full";
      if (mine?.status === "rejected") return "sent_back";
      return startedIds.has(c.id) ? "in_progress" : "not_started";
    };
    return {
      ...c,
      task: i + 1,
      status: status(),
      left,
      takesEvidence: uploads && needsEvidence(c),
      evidence: mine,
    };
  });
}

/** Evidence waiting for a volunteer, oldest first. */
export async function getEvidenceQueue() {
  return db
    .select({
      id: challengeEvidence.id,
      userId: challengeEvidence.userId,
      files: challengeEvidence.files,
      submittedAt: challengeEvidence.submittedAt,
      hacker: users.name,
      image: users.image,
      challenge: challenges.name,
      instructions: challenges.instructions,
      points: challenges.points,
    })
    .from(challengeEvidence)
    .innerJoin(users, eq(users.id, challengeEvidence.userId))
    .innerJoin(challenges, eq(challenges.id, challengeEvidence.challengeId))
    .where(eq(challengeEvidence.status, "pending"))
    .orderBy(asc(challengeEvidence.submittedAt))
    .limit(50);
}

export type QueuedEvidence = Awaited<
  ReturnType<typeof getEvidenceQueue>
>[number];
