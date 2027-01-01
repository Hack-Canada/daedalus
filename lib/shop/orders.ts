import { and, count, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { CART_MAX_LINES, CART_MAX_QTY } from "@/config/shop";
import { LedgerError, type Tx } from "@/lib/betting/ledger";
import { db } from "@/lib/db";
import { pointsTransactions, shopItems, shopPurchases } from "@/lib/db/schema";
import { decodeOrder, type Order, type OrderLine } from "@/lib/shop/order-code";

export const linesSchema = z
  .array(
    z.object({
      itemId: z.string().uuid(),
      qty: z.number().int().min(1).max(CART_MAX_QTY),
    }),
  )
  .min(1, "Your cart is empty")
  .max(CART_MAX_LINES, `One order can hold ${CART_MAX_LINES} different items`)
  .refine(
    (lines) => new Set(lines.map((l) => l.itemId)).size === lines.length,
    "Each item can only be listed once",
  );

/** Reads a scanned code, or explains why it can't be used. */
export function readOrder(code: string): Order {
  const order = decodeOrder(code);
  if (!order) throw new LedgerError("That isn't a pickup code from the store");
  if (order.expiresAt < Date.now())
    throw new LedgerError(
      "This code expired. Ask the hacker to make a new one.",
    );
  return order;
}

/** Has this order already been handed over? The ledger is the record, so no extra table. */
export async function findPaidOrder(
  tx: Tx | typeof db,
  order: { id: string; userId: string },
) {
  const [row] = await tx
    .select({ spent: sql<number>`-sum(${pointsTransactions.points})::int` })
    .from(pointsTransactions)
    .where(
      and(
        eq(pointsTransactions.userId, order.userId),
        sql`${pointsTransactions.metadata}->>'orderId' = ${order.id}`,
      ),
    );
  return row?.spent ?? null;
}

/**
 * Prices an order against the live shelf and checks stock and per-hacker limits.
 * With `lock`, the item rows stay locked until the transaction ends.
 */
export async function priceOrder(
  tx: Tx | typeof db,
  userId: string,
  lines: OrderLine[],
  lock = false,
) {
  const ids = lines.map((l) => l.itemId);
  // Always in id order, so two overlapping orders can't deadlock
  const query = tx
    .select()
    .from(shopItems)
    .where(inArray(shopItems.id, ids))
    .orderBy(shopItems.id);
  const items = await (lock ? query.for("update") : query);
  const bought = await tx
    .select({ itemId: shopPurchases.itemId, n: count() })
    .from(shopPurchases)
    .where(
      and(eq(shopPurchases.userId, userId), inArray(shopPurchases.itemId, ids)),
    )
    .groupBy(shopPurchases.itemId);

  const priced = lines.map(({ itemId, qty }) => {
    const item = items.find((i) => i.id === itemId);
    if (!item || !item.enabled)
      throw new LedgerError(
        "An item in this order isn't in the store anymore",
        404,
      );
    if (item.stock !== null && item.stock < qty)
      throw new LedgerError(
        item.stock > 0
          ? `Only ${item.stock} ${item.itemName} left`
          : `${item.itemName} is sold out`,
      );
    const had = bought.find((b) => b.itemId === itemId)?.n ?? 0;
    if (item.maxPerUser !== null && had + qty > item.maxPerUser)
      throw new LedgerError(
        `${item.itemName} is limited to ${item.maxPerUser} per hacker${had ? `, and ${had} already went out` : ""}`,
      );
    return {
      itemId,
      qty,
      name: item.itemName,
      price: item.purchasePrice,
      stock: item.stock,
    };
  });
  return {
    lines: priced,
    total: priced.reduce((n, l) => n + l.price * l.qty, 0),
  };
}
