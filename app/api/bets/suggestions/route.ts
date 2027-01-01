import { NextResponse, type NextRequest } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";

import { SUGGESTION_MAX } from "@/config/betting";
import { LedgerError } from "@/lib/betting/ledger";
import { handleError } from "@/lib/betting/respond";
import { requireSuggester } from "@/lib/betting/suggester";
import { db } from "@/lib/db";
import { lockPendingSuggestion } from "@/lib/db/queries/suggestions";
import {
  marketSuggestions,
  marketSuggestionVotes,
  users,
} from "@/lib/db/schema";
import { marketInput } from "@/lib/validations/market";

const createSchema = marketInput.pick({ question: true, description: true });
const deleteSchema = z.object({ id: z.string().uuid() });

/** Puts a question on the board with its author's vote already on it. */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireSuggester();
    const { question, description } = createSchema.parse(await req.json());

    await db.transaction(async (tx) => {
      // Hold the author's row so two quick submits can't both pass the limit
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .for("no key update");
      const [{ waiting }] = await tx
        .select({ waiting: count() })
        .from(marketSuggestions)
        .where(
          and(
            eq(marketSuggestions.userId, userId),
            eq(marketSuggestions.status, "pending"),
          ),
        );
      if (waiting >= SUGGESTION_MAX)
        throw new LedgerError(
          `You already have ${SUGGESTION_MAX} suggestions waiting. Delete one to make room.`,
        );
      const [{ id }] = await tx
        .insert(marketSuggestions)
        .values({ userId, question, description: description || null })
        .returning({ id: marketSuggestions.id });
      await tx
        .insert(marketSuggestionVotes)
        .values({ suggestionId: id, userId });
    });
    return NextResponse.json({ success: true, message: "Suggestion posted" });
  } catch (error) {
    return handleError(error, "Suggestion create error:");
  }
}

/** Lets a hacker take back their own suggestion before it's decided. */
export async function DELETE(req: NextRequest) {
  try {
    const { userId } = await requireSuggester();
    const { id } = deleteSchema.parse(await req.json());
    await db.transaction(async (tx) => {
      const suggestion = await lockPendingSuggestion(tx, id);
      if (suggestion.userId !== userId)
        throw new LedgerError("You can only delete your own suggestions", 403);
      await tx.delete(marketSuggestions).where(eq(marketSuggestions.id, id));
    });
    return NextResponse.json({ success: true, message: "Suggestion deleted" });
  } catch (error) {
    return handleError(error, "Suggestion delete error:");
  }
}
