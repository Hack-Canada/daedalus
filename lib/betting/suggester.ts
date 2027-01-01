import { getCurrentUser } from "@/auth";

import { requireBeaverTables, suggestionsReady } from "@/lib/beaver/ready";
import { getPhaseState } from "@/lib/phase";

import { LedgerError } from "./ledger";

/** For the suggestion routes: the signed-in participant, or an error to show them. */
export async function requireSuggester() {
  const user = await getCurrentUser();
  if (!user?.id) throw new LedgerError("Sign in to use the board", 401);
  if (user.role === "unassigned")
    throw new LedgerError("Only event participants can use the board", 403);
  if ((await getPhaseState()).phase !== "during-event")
    throw new LedgerError("The board is only open during the event", 403);
  await requireBeaverTables(suggestionsReady);
  return { userId: user.id, role: user.role };
}
