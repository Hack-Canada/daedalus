import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { handleError } from "@/lib/betting/respond";
import { requireSuggester } from "@/lib/betting/suggester";
import { db } from "@/lib/db";
import { lockPendingSuggestion } from "@/lib/db/queries/suggestions";
import { marketSuggestionVotes } from "@/lib/db/schema";

// Says what the vote should be instead of flipping it, so a repeat is harmless
const schema = z.object({ id: z.string().uuid(), voted: z.boolean() });

export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireSuggester();
    const { id, voted } = schema.parse(await req.json());
    await db.transaction(async (tx) => {
      await lockPendingSuggestion(tx, id);
      if (voted)
        await tx
          .insert(marketSuggestionVotes)
          .values({ suggestionId: id, userId })
          .onConflictDoNothing();
      else
        await tx
          .delete(marketSuggestionVotes)
          .where(
            and(
              eq(marketSuggestionVotes.suggestionId, id),
              eq(marketSuggestionVotes.userId, userId),
            ),
          );
    });
    return NextResponse.json({
      success: true,
      message: voted ? "Upvoted" : "Upvote removed",
    });
  } catch (error) {
    return handleError(error, "Suggestion vote error:");
  }
}
