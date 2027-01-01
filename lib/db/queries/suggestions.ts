import { and, desc, eq, sql } from "drizzle-orm";

import { LedgerError, type Tx } from "@/lib/betting/ledger";
import { db } from "@/lib/db";
import {
  marketSuggestions,
  marketSuggestionVotes,
  users,
} from "@/lib/db/schema";

export type SuggestionView = Awaited<
  ReturnType<typeof listSuggestions>
>[number];

/** Suggestions waiting for an organizer, newest first. */
export async function listSuggestions(userId: string) {
  const votes = db
    .select({
      suggestionId: marketSuggestionVotes.suggestionId,
      total: sql<number>`count(*)::int`.as("total"),
      voted:
        sql<boolean>`bool_or(${marketSuggestionVotes.userId} = ${userId})`.as(
          "voted",
        ),
    })
    .from(marketSuggestionVotes)
    .groupBy(marketSuggestionVotes.suggestionId)
    .as("votes");

  return db
    .select({
      id: marketSuggestions.id,
      question: marketSuggestions.question,
      description: marketSuggestions.description,
      createdAt: marketSuggestions.createdAt,
      hacker: users.name,
      mine: sql<boolean>`${marketSuggestions.userId} = ${userId}`,
      votes: sql<number>`coalesce(${votes.total}, 0)`,
      voted: sql<boolean>`coalesce(${votes.voted}, false)`,
    })
    .from(marketSuggestions)
    .innerJoin(users, eq(users.id, marketSuggestions.userId))
    .leftJoin(votes, eq(votes.suggestionId, marketSuggestions.id))
    .where(eq(marketSuggestions.status, "pending"))
    .orderBy(desc(marketSuggestions.createdAt));
}

/** Locks a suggestion so a vote, a delete and a decision can't overlap. */
export async function lockPendingSuggestion(tx: Tx, id: string) {
  const [row] = await tx
    .select()
    .from(marketSuggestions)
    .where(
      and(
        eq(marketSuggestions.id, id),
        eq(marketSuggestions.status, "pending"),
      ),
    )
    .for("update");
  if (!row)
    throw new LedgerError("This suggestion isn't on the board anymore", 409);
  return row;
}
