import { after, NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/lib/db";
import { betMarkets, bets } from "@/lib/db/schema";
import { isOrganizer } from "@/lib/utils";
import { LedgerError, lockBalance, movePoints } from "@/lib/betting/ledger";
import { fail, handleError } from "@/lib/betting/respond";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";

// Leaves time to update every winner's wallet pass after responding.
export const maxDuration = 60;

const schema = z.object({
  marketId: z.string().min(1),
  // "refund" gives everyone their points back, for markets that can't be settled
  outcome: z.enum(["yes", "no", "refund"]),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id || !isOrganizer(user.role)) return fail("Only organizers can settle markets", 401);
    const { marketId, outcome } = schema.parse(await req.json());

    const winners: string[] = [];
    const paid = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL lock_timeout='2s'`);
      await tx.execute(sql`SET LOCAL statement_timeout='10s'`);
      const deadline = Date.now() + 35_000;
      const [market] = await tx
        .select()
        .from(betMarkets)
        .where(eq(betMarkets.id, marketId))
        .for("update");
      if (!market) throw new LedgerError("That market doesn't exist", 404);
      if (market.status === "resolved") throw new LedgerError("This market is already settled");

      const all = await tx
        .select()
        .from(bets)
        .where(eq(bets.marketId, marketId))
        .orderBy(bets.userId, bets.id);
      const total = all.reduce((n, b) => n + b.amount, 0);
      const winPool = all.filter((b) => b.side === outcome).reduce((n, b) => n + b.amount, 0);
      const refund = outcome === "refund" || winPool === 0;

      const shares = all.map((b) =>
        refund ? b.amount : b.side === outcome ? Math.floor((b.amount * total) / winPool) : 0,
      );
      // Rounding down leaves a few points over; hand them to the biggest winners first
      let leftover = refund ? 0 : total - shares.reduce((n, x) => n + x, 0);
      const order = all
        .map((_, i) => i)
        .filter((i) => shares[i] > 0)
        .sort((a, b) => all[b].amount - all[a].amount);
      for (let k = 0; leftover > 0 && order.length > 0; k = (k + 1) % order.length, leftover--) shares[order[k]]++;

      let paidOut = 0;
      for (const [i, b] of all.entries()) {
        if (Date.now() > deadline)
          throw new LedgerError("Settlement timed out. No balances were changed.", 503);
        const payout = shares[i];
        await tx.update(bets).set({ payout }).where(eq(bets.id, b.id));
        if (payout > 0) {
          await lockBalance(tx, b.userId, { settlement: true });
          await movePoints(tx, b.userId, payout, b.id, {
            type: refund ? "bet_refund" : "bet_won",
            marketId,
            question: market.question,
          });
          paidOut += payout;
          winners.push(b.userId);
        }
      }

      await tx
        .update(betMarkets)
        .set({ status: "resolved", outcome: refund ? "refund" : outcome, resolvedAt: new Date() })
        .where(eq(betMarkets.id, marketId));
      return paidOut;
    });

    after(() => syncWalletPoints(winners));
    return NextResponse.json({ success: true, message: `Settled. Paid out ${paid} points.`, data: { paid } });
  } catch (error) {
    return handleError(error, "Bet resolve error:");
  }
}
