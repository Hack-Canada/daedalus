import { sql } from "drizzle-orm";

import type { db } from "@/lib/db";

export type Kind =
  | "wallet"
  | "checkIn"
  | "verify"
  | "reset"
  | "application"
  | "rsvp"
  | "cancel";
// Store references only. Resolve the current recipient and challenge at delivery.
export async function enqueue(
  tx: Pick<typeof db, "execute">,
  kind: Kind,
  userId: string,
  reference: string,
) {
  const id = kind + ":" + reference;
  await tx.execute(
    sql`INSERT INTO "deliveryJob"(id,kind,"userId",reference) VALUES(${id},${kind},${userId},${reference}) ON CONFLICT DO NOTHING`,
  );
  return id;
}
