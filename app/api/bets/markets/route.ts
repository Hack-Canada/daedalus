import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";

import { fail, handleError } from "@/lib/betting/respond";
import { db } from "@/lib/db";
import { betMarkets } from "@/lib/db/schema";
import { isOrganizer } from "@/lib/utils";
import { marketInput } from "@/lib/validations/market";

const updateSchema = z.object({
  marketId: z.string().min(1),
  status: z.enum(["open", "closed"]),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id || !isOrganizer(user.role))
      return fail("Only organizers can open markets", 401);
    const { question, description, closesAt } = marketInput.parse(
      await req.json(),
    );
    const [market] = await db
      .insert(betMarkets)
      .values({
        question,
        description: description || null,
        closesAt: closesAt ? new Date(closesAt) : null,
        createdBy: user.id,
      })
      .returning();
    return NextResponse.json({
      success: true,
      message: "Market opened",
      data: market,
    });
  } catch (error) {
    return handleError(error, "Market create error:");
  }
}

/** Pause or reopen betting on a market before it's settled. */
export async function PATCH(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id || !isOrganizer(user.role))
      return fail("Only organizers can change markets", 401);
    const { marketId, status } = updateSchema.parse(await req.json());
    const [market] = await db
      .update(betMarkets)
      .set({ status })
      .where(
        and(eq(betMarkets.id, marketId), ne(betMarkets.status, "resolved")),
      )
      .returning();
    if (!market)
      return fail("That market doesn't exist or is already settled", 404);
    return NextResponse.json({
      success: true,
      message: `Market ${status}`,
      data: market,
    });
  } catch (error) {
    return handleError(error, "Market update error:");
  }
}
