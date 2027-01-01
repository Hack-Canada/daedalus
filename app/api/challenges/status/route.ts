import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { and, eq } from "drizzle-orm";

import { fail, handleError } from "@/lib/betting/respond";
import { db } from "@/lib/db";
import { challengesSubmitted } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

/** An open challenge QR code asks this until a volunteer scans it. */
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user?.id) return fail("Sign in first", 401);
    const challengeId = req.nextUrl.searchParams.get("challengeId") ?? "";
    const [row] = await db
      .select({ id: challengesSubmitted.id })
      .from(challengesSubmitted)
      .where(
        and(
          eq(challengesSubmitted.userId, user.id),
          eq(challengesSubmitted.challengeId, challengeId),
        ),
      );
    return NextResponse.json(
      { success: true, data: { done: Boolean(row) } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleError(error, "Challenge status error:");
  }
}
