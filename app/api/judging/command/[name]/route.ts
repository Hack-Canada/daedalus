import { after, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/lib/db";
import { databaseNow, runCommand } from "@/lib/judging/command";
import { findCommand } from "@/lib/judging/commands";
import { JudgingError, missing } from "@/lib/judging/errors";
import { errorResponse, readJson, requireSameOrigin } from "@/lib/judging/http";
import { announce, isWide, type LivePatch } from "@/lib/judging/live/announce";
import { liveConfig } from "@/lib/judging/live/pass";
import type { Topic } from "@/lib/judging/live/topics";
import { getJudging } from "@/lib/judging/session";
import { projectPatches } from "@/lib/judging/snapshots/team";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  try {
    requireSameOrigin(req);
    const { name } = await params;
    const definition = findCommand(name);
    const judging = await getJudging();
    if (!definition || !judging) throw missing("Judging isn't set up yet.");
    if (!judging.who.user && !judging.who.sponsor)
      throw new JudgingError("Your session ended. Sign in again.", 401);
    const { opId, input, as } = await readJson(req);
    // The page was opened by someone else, and another tab has since signed in.
    if (as !== undefined && as !== judging.who.user?.id)
      throw new JudgingError("You're signed in as someone else. Sign in again.", 401);
    if (!z.string().uuid().safeParse(opId).success)
      throw new JudgingError("That request couldn't be read.");
    const result = await runCommand(
      db,
      judging.event,
      judging.who,
      name,
      definition,
      opId,
      input,
      // Sent once the answer is on its way, so nobody waits for it.
      (changed) =>
        after(async () => {
          const topics = [...changed.keys()];
          let patches: Map<Topic, LivePatch> | undefined;
          if (definition.lock === "schedule" && liveConfig() && !isWide(topics)) {
            try {
              const ids = topics.flatMap((topic) =>
                topic.startsWith("project:") ? [topic.slice("project:".length)] : [],
              );
              if (ids.length) {
                const built = await projectPatches(
                  db,
                  judging.event,
                  ids,
                  await databaseNow(db, judging.event),
                );
                patches = new Map();
                for (const [id, patch] of built) {
                  const topic = `project:${id}` as Topic;
                  const v = changed.get(topic);
                  if (v != null) patches.set(topic, { v, patch });
                }
              }
            } catch (error) {
              console.error("[judging] patches", error instanceof Error ? error.message : error);
            }
          }
          await announce(judging.event.id, topics, patches);
        }),
    );
    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
