import { NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";

import { fail, handleError } from "@/lib/betting/respond";
import { db } from "@/lib/db";
import { findPaidOrder } from "@/lib/shop/orders";

export const dynamic = "force-dynamic";

/** The hacker's open pickup code asks this until an organizer scans it. */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user?.id) return fail("Sign in first", 401);
    const { id } = await params;
    const spent = await findPaidOrder(db, { id, userId: user.id });
    return NextResponse.json(
      { success: true, data: { done: spent !== null, spent } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleError(error, "Shop order status error:");
  }
}
