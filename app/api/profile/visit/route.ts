import { optionalServiceEnabled } from "@/lib/ops/runtime";
import { after, NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/auth";
import { and, count, eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { ApiResponse } from "@/types/api";
import { LedgerError, lockBalance, movePoints } from "@/lib/betting/ledger";
import { db } from "@/lib/db";
import { getUserById } from "@/lib/db/queries/user";
import { pointsTransactions, profileVisits } from "@/lib/db/schema";
import { PROFILE_VISIT_POINTS } from "@/lib/profile-reward";

// Kept on the server so the cap never reaches the browser.
const PROFILE_VISIT_POINTS_CAP = 50;
import { syncWalletPoints } from "@/lib/wallet/ensure-share";

const visitSchema = z.object({
  visitedUserId: z.string().uuid(),
});

export async function POST(
  req: NextRequest,
): Promise<NextResponse<ApiResponse<{ newVisit: boolean; totalVisits: number; pointsAwarded: number }>>> {
  try {
    if (!(await optionalServiceEnabled("profileTracking"))) return NextResponse.json(
      { success: false, message: "This optional service is temporarily paused. Try again later." },
      { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } },
    );
    const currentUser = await getCurrentUser();

    if (!currentUser?.id) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized",
          error: "Not authenticated",
        },
        { status: 401 },
      );
    }

    const visitorId = currentUser.id;

    // Only hackers can earn profile visit rewards
    if (currentUser.role !== "hacker") {
      return NextResponse.json(
        {
          success: false,
          message: "Only hackers can earn profile visit rewards",
          error: "Invalid role",
        },
        { status: 403 },
      );
    }

    const body = await req.json();
    const { visitedUserId } = visitSchema.parse(body);

    // Can't visit your own profile for rewards
    if (visitorId === visitedUserId) {
      return NextResponse.json(
        {
          success: false,
          message: "Cannot earn rewards for visiting your own profile",
          error: "Self-visit not allowed",
        },
        { status: 400 },
      );
    }

    // Check if visited user exists and is a hacker
    const visitedUser = await getUserById(visitedUserId);
    if (!visitedUser) {
      return NextResponse.json(
        {
          success: false,
          message: "User not found",
          error: "Invalid user ID",
        },
        { status: 404 },
      );
    }

    if (visitedUser.role !== "hacker") {
      return NextResponse.json(
        {
          success: false,
          message: "Can only earn rewards for visiting hacker profiles",
          error: "Invalid target role",
        },
        { status: 400 },
      );
    }

    const { newVisit, totalVisits, pointsAwarded } = await db.transaction(
      async (tx) => {
        // Also rejects people banned from earning points.
        await lockBalance(tx, visitorId);
        // The unique index on visitor and visited makes each person count once.
        const inserted = await tx
          .insert(profileVisits)
          .values({ visitorId, visitedUserId })
          .onConflictDoNothing()
          .returning({ id: profileVisits.id });
        const [visits] = await tx
          .select({ count: count() })
          .from(profileVisits)
          .where(eq(profileVisits.visitorId, visitorId));

        let pointsAwarded = 0;
        if (inserted.length > 0) {
          const [earned] = await tx
            .select({
              points: sql<number>`coalesce(sum(${pointsTransactions.points}), 0)`,
            })
            .from(pointsTransactions)
            .where(
              and(
                eq(pointsTransactions.userId, visitorId),
                sql`${pointsTransactions.metadata}->>'type' = 'profile_visit_reward'`,
              ),
            );
          if (Number(earned?.points ?? 0) < PROFILE_VISIT_POINTS_CAP) {
            pointsAwarded = PROFILE_VISIT_POINTS;
            await movePoints(tx, visitorId, pointsAwarded, visitedUserId, {
              type: "profile_visit_reward",
              visitCount: visits.count,
            });
          }
        }
        return {
          newVisit: inserted.length > 0,
          totalVisits: visits.count,
          pointsAwarded,
        };
      },
    );

    if (pointsAwarded > 0) after(() => syncWalletPoints([visitorId]));
    return NextResponse.json({
      success: true,
      message: !newVisit
        ? "Profile already visited"
        : pointsAwarded > 0
          ? `+${pointsAwarded} point! You've met ${totalVisits} ${totalVisits === 1 ? "hacker" : "hackers"}.`
          : `You've met ${totalVisits} hackers.`,
      data: {
        newVisit,
        totalVisits,
        pointsAwarded,
      },
    });
  } catch (error) {
    if (error instanceof LedgerError) {
      return NextResponse.json(
        { success: false, message: error.message, error: error.message },
        { status: error.status },
      );
    }

    console.error("Profile visit error:", error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid request data",
          error: error.errors[0].message,
        },
        { status: 400 },
      );
    }

    const errorMessage =
      error instanceof Error ? error.message : "An unexpected error occurred";

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
        error: errorMessage,
      },
      { status: 500 },
    );
  }
}
