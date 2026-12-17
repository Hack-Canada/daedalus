import { and, eq, isNull } from "drizzle-orm";
import type { NeonDatabase } from "drizzle-orm/neon-serverless";

import { db, ensureAcceptanceGrantTable } from "@/lib/db";
import { acceptanceGrants, auditLogs, users } from "@/lib/db/schema";
import type * as schema from "@/lib/db/schema";

type GrantDb = NeonDatabase<typeof schema>;

export function normalizeGrantEmail(email: string) {
  return email.trim().toLowerCase();
}

/** Claim an unconsumed grant and accept the user. No-op when the email has none. */
export async function consumeAcceptanceGrant(
  userId: string,
  email: string,
  database?: GrantDb,
) {
  await ensureAcceptanceGrantTable();
  const run = (tx: GrantDb) => claimGrant(tx, userId, email);
  if (database) return run(database);
  return db.transaction(run);
}

async function claimGrant(tx: GrantDb, userId: string, email: string) {
  const normalized = normalizeGrantEmail(email);
  const [grant] = await tx
    .update(acceptanceGrants)
    .set({ consumedAt: new Date(), userId })
    .where(
      and(
        eq(acceptanceGrants.email, normalized),
        isNull(acceptanceGrants.consumedAt),
      ),
    )
    .returning({ reason: acceptanceGrants.reason });
  if (!grant) return null;

  const now = new Date();
  await tx
    .update(users)
    .set({
      applicationStatus: "accepted",
      acceptedAt: now,
      decisionEmailSent: false,
      updatedAt: now,
    })
    .where(eq(users.id, userId));

  await tx.insert(auditLogs).values({
    userId,
    action: "update",
    entityType: "user",
    entityId: userId,
    previousValue: JSON.stringify({ applicationStatus: "not_applied" }),
    newValue: JSON.stringify({
      applicationStatus: "accepted",
      decisionEmailSent: false,
    }),
    metadata: JSON.stringify({
      description: `Accepted from a ${grant.reason === "ctf" ? "CTF" : "referral"} grant on signup.`,
      reason: grant.reason,
    }),
  });

  return grant.reason;
}

function selfCheck() {
  if (normalizeGrantEmail("  Ada@Hack.CA ") !== "ada@hack.ca") {
    throw new Error("grant email normalize");
  }
}

selfCheck();
