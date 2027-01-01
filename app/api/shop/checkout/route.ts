import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { z } from "zod";

import { ORDER_TTL_MINUTES } from "@/config/shop";
import { fail, handleError } from "@/lib/betting/respond";
import { db } from "@/lib/db";
import { getUserPoints } from "@/lib/db/queries/points";
import { encodeOrder } from "@/lib/shop/order-code";
import { linesSchema, priceOrder } from "@/lib/shop/orders";

const schema = z.object({ lines: linesSchema });

/** Turns a cart into a signed pickup code. No points or stock move until it's scanned. */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id) return fail("Sign in to order", 401);
    if (user.role === "unassigned")
      return fail("Only event participants can order", 403);

    const { lines } = schema.parse(await req.json());
    const { total } = await priceOrder(db, user.id, lines);
    const balance = await getUserPoints(user.id);
    if (balance < total)
      return fail(`You need ${total - balance} more points for this order`);

    const id = crypto.randomUUID();
    const expiresAt = Date.now() + ORDER_TTL_MINUTES * 60_000;
    const code = encodeOrder({ id, userId: user.id, total, expiresAt, lines });
    return NextResponse.json({
      success: true,
      message: "Order ready for pickup",
      data: { id, code, total, expiresAt },
    });
  } catch (error) {
    return handleError(error, "Shop checkout error:");
  }
}
