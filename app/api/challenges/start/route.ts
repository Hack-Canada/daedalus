import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { z } from "zod";

import { fail, handleError } from "@/lib/betting/respond";
import { openChallenge } from "@/lib/challenges/evidence";
import { db } from "@/lib/db";
import { challengesInProgress } from "@/lib/db/schema";

const schema = z.object({ challengeId: z.string().uuid() });

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id) return fail("Sign in to start a challenge", 401);
    if (user.role === "unassigned")
      return fail("Only event participants can take part", 403);

    const { challengeId } = schema.parse(await req.json());
    await openChallenge(db, challengeId);
    await db
      .insert(challengesInProgress)
      .values({ userId: user.id, challengeId })
      .onConflictDoNothing();
    return NextResponse.json({ success: true, message: "Challenge started" });
  } catch (error) {
    return handleError(error, "Challenge start error:");
  }
}
