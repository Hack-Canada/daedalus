import { and, eq, gt, isNull, sql } from "drizzle-orm";

import {
  judgingAttempts,
  judgingSponsorCodes,
  judgingSponsorSessions,
} from "@/lib/db/schema";

import { JudgingError } from "./errors";
import type { Db } from "./principal";
import { hashSecret, newToken, normalizeCode } from "./secrets";

const WINDOW_MINUTES = 15;
const PER_ADDRESS = 10;
// Sponsors share venue Wi-Fi, so the event-wide limit only stops a flood.
const PER_EVENT = 300;

/** Counts one try. The count is kept even when the try fails. */
async function countAttempt(db: Db, key: string, limit: number) {
  const fresh = sql`${judgingAttempts.windowStart} < now() - make_interval(mins => ${WINDOW_MINUTES})`;
  const [row] = await db
    .insert(judgingAttempts)
    .values({ key, windowStart: sql`now()`, count: 1 })
    .onConflictDoUpdate({
      target: judgingAttempts.key,
      set: {
        count: sql`CASE WHEN ${fresh} THEN 1 ELSE ${judgingAttempts.count} + 1 END`,
        windowStart: sql`CASE WHEN ${fresh} THEN now() ELSE ${judgingAttempts.windowStart} END`,
      },
    })
    .returning({ count: judgingAttempts.count });
  if (row.count > limit)
    throw new JudgingError("Too many tries. Wait 15 minutes, or ask an organizer.", 429);
}

/** Swaps a representative's code for a session token. The code stays reusable. */
export async function openSponsorSession(
  db: Db,
  eventId: string,
  address: string,
  input: { sponsorId: string; code: string },
) {
  await countAttempt(db, `sponsor:${hashSecret(address)}`, PER_ADDRESS);
  await countAttempt(db, `sponsor-event:${eventId}`, PER_EVENT);
  const [code] = await db
    .select()
    .from(judgingSponsorCodes)
    .where(
      and(
        eq(judgingSponsorCodes.eventId, eventId),
        eq(judgingSponsorCodes.sponsorId, input.sponsorId),
        eq(judgingSponsorCodes.codeHash, hashSecret(normalizeCode(input.code))),
        isNull(judgingSponsorCodes.revokedAt),
        gt(judgingSponsorCodes.expiresAt, new Date()),
      ),
    );
  // One answer for wrong, expired, revoked and another company's code.
  if (!code) throw new JudgingError("That code doesn't match. Check it with an organizer.", 401);
  const token = newToken();
  const expiresAt = new Date(
    Math.min(code.expiresAt.getTime(), Date.now() + 16 * 3_600_000),
  );
  await db.insert(judgingSponsorSessions).values({
    codeId: code.id,
    tokenHash: hashSecret(token),
    expiresAt,
  });
  await db
    .delete(judgingAttempts)
    .where(eq(judgingAttempts.key, `sponsor:${hashSecret(address)}`));
  return { token, expiresAt };
}

export async function closeSponsorSession(db: Db, token: string) {
  await db
    .update(judgingSponsorSessions)
    .set({ revokedAt: new Date() })
    .where(eq(judgingSponsorSessions.tokenHash, hashSecret(token)));
}
