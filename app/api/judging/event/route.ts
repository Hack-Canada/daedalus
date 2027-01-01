import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";

import { db } from "@/lib/db";
import { bootstrapEvent } from "@/lib/judging/bootstrap";
import { JudgingError } from "@/lib/judging/errors";
import { errorResponse, readJson, requireSameOrigin } from "@/lib/judging/http";

const Body = z.object({
  name: z.string().trim().min(1, "Name the event.").max(120),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a day."),
  finalsRoom: z.string().trim().min(1, "Enter the finals room.").max(60),
});

/** Before an event exists there is no lead, so this can't be a command. */
export async function POST(req: Request) {
  try {
    requireSameOrigin(req);
    const body = Body.safeParse(await readJson(req, 2000));
    if (!body.success) throw new JudgingError(body.error.issues[0].message);
    const session = await auth();
    return NextResponse.json(
      await bootstrapEvent(db, session?.user?.id ?? null, body.data),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
