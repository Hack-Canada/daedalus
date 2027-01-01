import { after, NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";

import { LedgerError, lockBalanceRow, type Tx } from "@/lib/betting/ledger";
import { fail, handleError } from "@/lib/betting/respond";
import { getUserById } from "@/lib/db/queries/user";
import {
  pointsTransactions,
  shopItems,
  shopPurchases,
  userBalance,
} from "@/lib/db/schema";
import { optionalServiceEnabled } from "@/lib/ops/runtime";
import { portalBody } from "@/lib/portal-body";
import { withReceipt } from "@/lib/receipt";
import { findPaidOrder, priceOrder, readOrder } from "@/lib/shop/orders";
import { isOrganizer } from "@/lib/utils";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";

const schema = z.object({ code: z.string().min(1).max(1000) });

/**
 * The organizer's scan: charges the whole order and takes it off the shelf, once.
 * Retrying with the same Idempotency-Key returns the first answer again.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await optionalServiceEnabled("shop")))
      return NextResponse.json(
        {
          success: false,
          message:
            "This optional service is temporarily paused. Try again later.",
        },
        {
          status: 503,
          headers: { "Retry-After": "60", "Cache-Control": "no-store" },
        },
      );
    const user = await getCurrentUser();
    if (!user?.id || !isOrganizer(user.role))
      return fail("Only organizers can hand over store orders", 401);

    const id = z.string().uuid().parse(req.headers.get("Idempotency-Key"));
    const body = await portalBody(req);
    if (body instanceof NextResponse) return body;
    const { code } = schema.parse(body);
    const order = readOrder(code);
    const hacker = await getUserById(order.userId);
    if (!hacker) throw new LedgerError("That hacker doesn't exist", 404);
    if (hacker.role === "unassigned")
      throw new LedgerError("This person doesn't have a role at the event yet");

    const charge = async (tx: Tx) => {
      const balance = await lockBalanceRow(tx, order.userId);
      // Checked under the lock and before stock and limits, so a second scan
      // of the same code hears that it's done instead of a limit error
      if ((await findPaidOrder(tx, order)) !== null)
        throw new LedgerError("This order was already picked up", 409);
      const { lines, total } = await priceOrder(
        tx,
        order.userId,
        order.lines,
        true,
      );
      if (total !== order.total)
        throw new LedgerError(
          "Prices changed since this code was made. Ask for a new one.",
          409,
        );
      if (balance < total)
        throw new LedgerError(
          `${hacker.name} has ${balance} points and needs ${total}`,
        );

      await tx
        .update(userBalance)
        .set({ points: sql`${userBalance.points} - ${total}` })
        .where(eq(userBalance.userId, order.userId));
      await tx.insert(pointsTransactions).values(
        lines.map((l) => ({
          userId: order.userId,
          points: 0 - l.price * l.qty,
          referenceId: l.itemId,
          metadata: {
            type: "shop_redemption",
            itemName: l.qty > 1 ? `${l.name} x${l.qty}` : l.name,
            orderId: order.id,
          },
        })),
      );
      await tx.insert(shopPurchases).values(
        lines.flatMap((l) =>
          Array.from({ length: l.qty }, () => ({
            userId: order.userId,
            itemId: l.itemId,
            pointsSpent: l.price,
          })),
        ),
      );
      for (const l of lines) {
        await tx
          .update(shopItems)
          .set({ stock: sql`${shopItems.stock} - ${l.qty}` })
          .where(and(eq(shopItems.id, l.itemId), isNotNull(shopItems.stock)));
      }
      return {
        total,
        balance: balance - total,
        items: lines.reduce((n, l) => n + l.qty, 0),
      };
    };

    return await withReceipt(
      user.id,
      id,
      { orderId: order.id },
      async (tx) => {
        const result = await charge(tx);
        return NextResponse.json({
          success: true,
          message: `Handed over ${result.items} ${result.items === 1 ? "item" : "items"} for ${result.total} points`,
          data: result,
          userName: hacker.name,
        });
      },
      () => after(() => syncWalletPoints([order.userId])),
    );
  } catch (error) {
    return handleError(error, "Shop redemption error:");
  }
}
