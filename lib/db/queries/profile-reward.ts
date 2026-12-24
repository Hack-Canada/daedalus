import { and, count, eq, sql } from "drizzle-orm";

import { LedgerError, lockBalance, movePoints } from "@/lib/betting/ledger";
import { db } from "@/lib/db";
import { pointsTransactions, profileVisits } from "@/lib/db/schema";
import {
  missingSteps,
  PROFILE_COMPLETE_POINTS,
  profileSteps,
  type ProfileProgress,
} from "@/lib/profile-reward";

import { getProfileWithUser } from "./profile";

const REWARD_TYPE = "profile_complete";

const rewardOf = (userId: string) =>
  and(
    eq(pointsTransactions.userId, userId),
    sql`${pointsTransactions.metadata}->>'type' = ${REWARD_TYPE}`,
  );

export async function hasProfileReward(userId: string) {
  const [row] = await db
    .select({ id: pointsTransactions.id })
    .from(pointsTransactions)
    .where(rewardOf(userId))
    .limit(1);
  return Boolean(row);
}

/** Pays the completion points once per person. Returns what was paid. */
export async function awardProfileComplete(userId: string): Promise<number> {
  try {
    return await db.transaction(async (tx) => {
      // The row lock makes simultaneous saves wait, so only the first one pays.
      await lockBalance(tx, userId);
      const [paid] = await tx
        .select({ id: pointsTransactions.id })
        .from(pointsTransactions)
        .where(rewardOf(userId))
        .limit(1);
      if (paid) return 0;
      await movePoints(tx, userId, PROFILE_COMPLETE_POINTS, userId, {
        type: REWARD_TYPE,
      });
      return PROFILE_COMPLETE_POINTS;
    });
  } catch (error) {
    // The profile is already saved. Saving again retries the points.
    if (!(error instanceof LedgerError)) {
      console.error("Profile reward failed:", error);
    }
    return 0;
  }
}

export async function getProfileProgress(
  userId: string,
): Promise<ProfileProgress> {
  const [profile, rewarded, [visits]] = await Promise.all([
    getProfileWithUser(userId),
    hasProfileReward(userId),
    db
      .select({ met: count() })
      .from(profileVisits)
      .where(eq(profileVisits.visitorId, userId)),
  ]);
  const steps = profileSteps(profile);
  return {
    done: steps.filter((step) => step.done).length,
    total: steps.length,
    missing: missingSteps(profile),
    rewarded,
    met: visits?.met ?? 0,
  };
}
