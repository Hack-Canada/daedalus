import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { z } from "zod";

import { LedgerError } from "@/lib/betting/ledger";
import { fail, handleError } from "@/lib/betting/respond";
import { db } from "@/lib/db";
import { getUserPoints } from "@/lib/db/queries/points";
import { getUserById } from "@/lib/db/queries/user";
import { findPaidOrder, priceOrder, readOrder } from "@/lib/shop/orders";
import { isOrganizer } from "@/lib/utils";

const schema = z.object({ code: z.string().min(1).max(1000) });

export type OrderPreview = {
  hacker: { name: string; image: string | null };
  lines: { itemId: string; name: string; qty: number; price: number }[];
  total: number;
  balance: number;
};

/** What the organizer checks before handing anything over. Changes nothing. */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id || !isOrganizer(user.role))
      return fail("Only organizers can hand over store orders", 401);

    const { code } = schema.parse(await req.json());
    const order = readOrder(code);
    if ((await findPaidOrder(db, order)) !== null)
      throw new LedgerError("This order was already picked up", 409);
    const hacker = await getUserById(order.userId);
    if (!hacker) throw new LedgerError("That hacker doesn't exist", 404);

    const { lines, total } = await priceOrder(db, order.userId, order.lines);
    if (total !== order.total)
      throw new LedgerError(
        "Prices changed since this code was made. Ask for a new one.",
        409,
      );

    const data: OrderPreview = {
      hacker: { name: hacker.name, image: hacker.image },
      lines,
      total,
      balance: await getUserPoints(order.userId),
    };
    return NextResponse.json({ success: true, message: "Order found", data });
  } catch (error) {
    return handleError(error, "Shop order lookup error:");
  }
}
