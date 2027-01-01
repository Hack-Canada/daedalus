import { desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { pointsTransactions, userBalance } from "@/lib/db/schema";

export async function getUserPoints(userId: string): Promise<number> {
  const [row] = await db
    .select({ points: userBalance.points })
    .from(userBalance)
    .where(eq(userBalance.userId, userId))
    .limit(1);
  return row?.points ?? 0;
}

/** Every change to a player's points, newest first. */
export function getPointsTransactions(userId: string) {
  return db
    .select()
    .from(pointsTransactions)
    .where(eq(pointsTransactions.userId, userId))
    .orderBy(desc(pointsTransactions.createdAt));
}
