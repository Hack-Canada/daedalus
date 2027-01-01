import { after, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/lib/db";
import { admitCommand, laneFor, takeSlot } from "@/lib/judging/admission";
import { runCommand } from "@/lib/judging/command";
import { findCommand } from "@/lib/judging/commands";
import { JudgingError, missing } from "@/lib/judging/errors";
import { errorResponse, readJson, requireSameOrigin } from "@/lib/judging/http";
import { announce } from "@/lib/judging/live/announce";
import { getJudging } from "@/lib/judging/session";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  let release: (() => void) | undefined;
  try {
    requireSameOrigin(req);
    const { name } = await params;
    const definition = findCommand(name);
    if (!definition) throw missing("Unknown judging command.");
    release = takeSlot(laneFor(name));
    const { opId, input, as } = await readJson(req);
    if (!z.string().uuid().safeParse(opId).success)
      throw new JudgingError("That request couldn't be read.");
    const judging = await getJudging();
    if (!judging) throw missing("Judging isn't set up yet.");
    if (!judging.who.user && !judging.who.sponsor)
      throw new JudgingError("Your session ended. Sign in again.", 401);
    // The page was opened by someone else, and another tab has since signed in.
    if (as !== undefined && as !== judging.who.user?.id)
      throw new JudgingError(
        "You're signed in as someone else. Sign in again.",
        401,
      );
    const result = await runCommand(
      db,
      judging.event,
      judging.who,
      name,
      definition,
      opId,
      input,
      // Sent once the answer is on its way, so nobody waits for it.
      (topics) => after(() => announce(judging.event.id, topics)),
      () => admitCommand(judging.who, name, definition.asSponsor),
    );
    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  } finally {
    release?.();
  }
}
