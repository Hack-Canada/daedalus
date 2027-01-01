import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { fail, handleError } from "@/lib/betting/respond";
import { requireSuggester } from "@/lib/betting/suggester";
import { db } from "@/lib/db";
import { lockPendingSuggestion } from "@/lib/db/queries/suggestions";
import { betMarkets, marketSuggestions } from "@/lib/db/schema";
import { isOrganizer } from "@/lib/utils";
import { marketInput } from "@/lib/validations/market";

const schema = z.discriminatedUnion("decision", [
  // Anything left out keeps the hacker's wording
  marketInput.partial().extend({
    id: z.string().uuid(),
    decision: z.literal("approve"),
    closesAt: marketInput.shape.closesAt.refine(
      (at) => !at || new Date(at) > new Date(),
      "Pick a closing time that hasn't passed",
    ),
  }),
  z.object({ id: z.string().uuid(), decision: z.literal("decline") }),
]);

/** Approving opens the market for betting in the same step. */
export async function POST(req: NextRequest) {
  try {
    const { userId, role } = await requireSuggester();
    if (!isOrganizer(role))
      return fail("Only organizers can review suggestions", 403);
    const body = schema.parse(await req.json());

    await db.transaction(async (tx) => {
      const suggestion = await lockPendingSuggestion(tx, body.id);
      let marketId: string | null = null;
      if (body.decision === "approve") {
        const [market] = await tx
          .insert(betMarkets)
          .values({
            question: body.question ?? suggestion.question,
            description: (body.description ?? suggestion.description) || null,
            closesAt: body.closesAt ? new Date(body.closesAt) : null,
            createdBy: userId,
          })
          .returning({ id: betMarkets.id });
        marketId = market.id;
      }
      await tx
        .update(marketSuggestions)
        .set({
          status: body.decision === "approve" ? "approved" : "declined",
          marketId,
          reviewedAt: new Date(),
          reviewedBy: userId,
        })
        .where(eq(marketSuggestions.id, body.id));
    });
    return NextResponse.json({
      success: true,
      message:
        body.decision === "approve"
          ? "Approved. Betting is open."
          : "Suggestion declined",
    });
  } catch (error) {
    return handleError(error, "Suggestion review error:");
  }
}
