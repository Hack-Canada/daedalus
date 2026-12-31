import { NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/lib/db";
import { JudgingError, missing } from "@/lib/judging/errors";
import { rehearsalEnabled } from "@/lib/judging/guard";
import { errorResponse, readJson, requireSameOrigin } from "@/lib/judging/http";
import { announce } from "@/lib/judging/live/announce";
import { getActiveEvent } from "@/lib/judging/principal";

const Body = z.object({ at: z.string().regex(/^\d{2}:\d{2}$/) });

/** Moves the rehearsal clock. The marker check repeats inside setClock. */
export async function POST(req: Request) {
  try {
    if (!rehearsalEnabled()) throw missing();
    requireSameOrigin(req);
    const body = Body.safeParse(await readJson(req, 200));
    if (!body.success) throw new JudgingError("Pick a time.");
    const [{ setClock }, { onDay }] = await Promise.all([
      import("@/lib/judging/rehearsal/drive"),
      import("@/lib/judging/rehearsal/seed"),
    ]);
    await setClock(db, onDay(body.data.at));
    const event = await getActiveEvent(db);
    if (event) await announce(event.id, ["event"]);
    return NextResponse.json({});
  } catch (error) {
    return errorResponse(error);
  }
}
