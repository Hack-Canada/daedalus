import { redirect } from "next/navigation";

import { db } from "@/lib/db";

import { databaseNow } from "./command";
import { JudgingError } from "./errors";
import { isRehearsal, requireJudge } from "./principal";
import { getJudging } from "./session";
import { findView, type ViewName } from "./snapshots";

/** What every judging screen's header needs. */
export type Viewer = {
  eventId: string;
  userId: string | null;
  name: string;
  rehearsal: boolean;
};

/**
 * First paint for a live page, from the same query its polling uses. Anyone
 * the view refuses goes to /judging, which knows where they belong.
 */
export async function loadPage<T>(name: ViewName, params: Record<string, string> = {}) {
  const judging = await getJudging();
  if (!judging) redirect("/judging");
  const { event, who } = judging;
  const now = await databaseNow(db, event);
  const search = new URLSearchParams(params);
  try {
    if ((name === "picks" || name === "finals") && !requireJudge(who).nameConfirmedAt)
      redirect("/judging/judge");
    const data = (await findView(name)!({ reader: db, event, who, now, params: search })) as T;
    const viewer: Viewer = {
      eventId: event.id,
      userId: who.user?.id ?? null,
      name: who.user?.name ?? who.sponsor?.representative ?? "",
      rehearsal: isRehearsal(event),
    };
    // Through JSON, so the first paint matches what polling returns.
    return { viewer, initial: { data: JSON.parse(JSON.stringify(data)) as T, now: now.getTime() } };
  } catch (error) {
    if (error instanceof JudgingError && error.status < 500) redirect("/judging");
    throw error;
  }
}
