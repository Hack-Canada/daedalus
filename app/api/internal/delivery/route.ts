import { sql } from "drizzle-orm";

import { allow } from "@/lib/admission";
import { db } from "@/lib/db";
import { deliver } from "@/lib/emails/delivery";
import { deliverWallet } from "@/lib/wallet/ensure-share";

export const maxDuration = 60;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  const deadline = Date.now() + 35000;
  // Reconcile without rewriting history or exposing balances in logs.
  async function reconcile() {
    if (await allow("reconcile", "points", 1, 3600)) {
      const {
        rows: [audit],
      } = await db.execute(sql`
     SELECT count(*)::int AS mismatches FROM "userBalance" b
     FULL JOIN (SELECT "userId",sum(points) AS total FROM "pointsTransaction" GROUP BY "userId") t USING ("userId")
     WHERE coalesce(b.points,0)<>coalesce(t.total,0)`);
      if (audit.mismatches)
        console.warn("Point balances needing reconciliation", audit.mismatches);
    }
  }
  await reconcile().catch(() =>
    console.warn("Point reconciliation unavailable"),
  );
  await db.execute(
    sql`DELETE FROM "portalAllowance" WHERE key IN (SELECT key FROM "portalAllowance" WHERE "expiresAt"<now()-interval '1 hour' LIMIT 2000)`,
  );
  await db.execute(
    sql`DELETE FROM "emailVerificationToken" WHERE expires<now()-interval '1 hour'`,
  );
  let count = 0;
  while (count < 50 && Date.now() < deadline && (await deliver())) count++;
  let walletCount = 0;
  while (walletCount < 20 && Date.now() < deadline && (await deliverWallet()))
    walletCount++;
  return Response.json(
    { count, walletCount },
    { headers: { "Cache-Control": "no-store" } },
  );
}
