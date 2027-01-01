import { and, count, eq, sql } from "drizzle-orm";

import { beaverTablesReady } from "@/lib/beaver/ready";
import { LedgerError, type Tx } from "@/lib/betting/ledger";
import { db } from "@/lib/db";
import {
  challengeEvidence,
  challenges,
  challengesInProgress,
  challengesSubmitted,
  type Challenge,
} from "@/lib/db/schema";
import { evidenceStorageReady } from "@/lib/storage/evidence";

/** Evidence upload needs both the 0015 tables and S3 settings. */
export async function evidenceReady() {
  return evidenceStorageReady() && (await beaverTablesReady());
}

/** Challenges with a volunteer on the spot use a QR code. The rest need proof. */
export const needsEvidence = (challenge: Pick<Challenge, "qrCode">) =>
  !challenge.qrCode;

/** Loads a challenge that's live right now, or explains why it isn't. */
export async function openChallenge(tx: Tx | typeof db, challengeId: string) {
  const [challenge] = await tx
    .select()
    .from(challenges)
    .where(eq(challenges.id, challengeId));
  const now = new Date();
  if (!challenge?.enabled || (challenge.showTime && challenge.showTime > now))
    throw new LedgerError("That challenge doesn't exist", 404);
  if (challenge.deadlineStart && challenge.deadlineStart > now)
    throw new LedgerError("This challenge hasn't opened yet");
  if (challenge.deadlineEnd && challenge.deadlineEnd < now)
    throw new LedgerError("This challenge is closed");
  return challenge;
}

/** For the evidence routes: the challenge is open, takes evidence, and was started. */
export async function requireEvidenceTurn(userId: string, challengeId: string) {
  const challenge = await openChallenge(db, challengeId);
  if (!needsEvidence(challenge))
    throw new LedgerError("This challenge uses a QR code, not evidence");
  const [started] = await db
    .select({ id: challengesInProgress.id })
    .from(challengesInProgress)
    .where(
      and(
        eq(challengesInProgress.userId, userId),
        eq(challengesInProgress.challengeId, challengeId),
      ),
    );
  if (!started) throw new LedgerError("Start the challenge first");
  const [current] = await db
    .select()
    .from(challengeEvidence)
    .where(
      and(
        eq(challengeEvidence.userId, userId),
        eq(challengeEvidence.challengeId, challengeId),
      ),
    );
  if (current?.status === "pending")
    throw new LedgerError("Your evidence is already in review");
  if (current?.status === "approved")
    throw new LedgerError("Your evidence is already approved");
  return { challenge, current };
}

/** Spots used: everyone who has their points, plus approvals not yet claimed. */
export async function spotsTaken(tx: Tx | typeof db, challengeId: string) {
  const [[done], [waiting]] = await Promise.all([
    tx
      .select({ n: count() })
      .from(challengesSubmitted)
      .where(eq(challengesSubmitted.challengeId, challengeId)),
    tx
      .select({ n: count() })
      .from(challengeEvidence)
      .where(
        and(
          eq(challengeEvidence.challengeId, challengeId),
          eq(challengeEvidence.status, "approved"),
          sql`not exists (select 1 from ${challengesSubmitted} where ${challengesSubmitted.userId} = ${challengeEvidence.userId} and ${challengesSubmitted.challengeId} = ${challengeEvidence.challengeId})`,
        ),
      ),
  ]);
  return done.n + waiting.n;
}
