import { sql } from "drizzle-orm";

import { allow } from "@/lib/admission";
import { db } from "@/lib/db";

import type { Kind } from "./enqueue";

export type Job = {
  id: string;
  kind: Kind;
  userId: string;
  reference: string;
  attempts: number;
};

export async function deliverJob(
  send: (job: Job) => Promise<{ success: boolean } | undefined>,
  id?: string,
  wallet = false,
) {
  // Claim in one statement. No database lock survives the network call.
  const {
    rows: [job],
  } = await db.execute<Job>(sql`
 UPDATE "deliveryJob" SET "nextAt"=now()+interval '2 minutes', attempts=attempts+1
 WHERE id=(SELECT id FROM "deliveryJob" WHERE "sentAt" IS NULL AND "failedAt" IS NULL AND "cancelledAt" IS NULL AND "nextAt"<=now()
 AND (kind IN ('wallet','checkIn'))=${wallet}
 ${id ? sql`AND id=${id}` : sql``} ORDER BY "nextAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
 RETURNING id,kind,"userId",reference,attempts`);
  if (!job) return false;
  if (!wallet && !(await allow("outbound-mail", "core", 240, 60))) {
    await db.execute(
      sql`UPDATE "deliveryJob" SET attempts=attempts-1,"nextAt"=now()+interval '1 minute' WHERE id=${job.id} AND attempts=${job.attempts}`,
    );
    return false;
  }
  let state: "sent" | "cancelled" | "retry" = "retry";
  try {
    if (job.attempts <= 5) {
      const result = await send(job);
      if (!result) state = "cancelled";
      else if (result.success) state = "sent";
    }
  } catch {
    console.error("Delivery unavailable", job.kind);
  }
  await db.execute(sql`UPDATE "deliveryJob" SET
 "sentAt"=CASE WHEN ${state === "sent"} THEN now() END,
 "cancelledAt"=CASE WHEN ${state === "cancelled"} THEN now() END,
 "failedAt"=CASE WHEN ${state === "retry" && job.attempts >= 5} THEN now() END,
 "nextAt"=now()+make_interval(secs=>${30 * 2 ** Math.min(job.attempts, 5)})
 WHERE id=${job.id} AND attempts=${job.attempts}`);
  return true;
}
