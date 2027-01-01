import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";
import { and, eq } from "drizzle-orm";

import { ApiResponse } from "@/types/api";
import { db } from "@/lib/db";
import { hackerApplications, rsvp, users } from "@/lib/db/schema";
import { wakeDelivery } from "@/lib/emails/delivery";
import { enqueue } from "@/lib/emails/enqueue";
import { revokeUserWalletPass } from "@/lib/wallet/sync";

export async function POST(
  req: NextRequest,
): Promise<NextResponse<ApiResponse>> {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser?.id) {
      return NextResponse.json({
        success: false,
        message: "You must be logged in to cancel your RSVP.",
      });
    }

    const accountId = currentUser.id;

    const body = await req.json();
    const { userId } = body;

    if (!userId) {
      return NextResponse.json({
        success: false,
        message: "User ID is required",
      });
    }

    if (currentUser.id !== userId) {
      return NextResponse.json({
        success: false,
        message: "You can only cancel your own RSVP.",
      });
    }

    if (currentUser.status !== "accepted") {
      return NextResponse.json({
        success: false,
        message: "You must have been accepted to cancel your acceptance.",
      });
    }

    if (!currentUser.email) {
      return NextResponse.json({
        success: false,
        message: "We couldn't find an email for this account.",
      });
    }

    const job = await db.transaction(async (tx) => {
      const [changed] = await tx
        .update(users)
        .set({
          role: "unassigned",
          rsvpAt: new Date(0), // Set to Unix epoch time
          applicationStatus: "cancelled",
          cancelledAt: new Date(),
        })
        .where(
          and(eq(users.id, accountId), eq(users.applicationStatus, "accepted")),
        )
        .returning({ id: users.id });
      if (!changed) return;

      await tx
        .update(hackerApplications)
        .set({
          internalResult: "cancelled",
        })
        .where(eq(hackerApplications.userId, accountId));

      await tx.delete(rsvp).where(eq(rsvp.userId, accountId));

      return enqueue(tx, "cancel", accountId, crypto.randomUUID());
    });
    if (!job)
      return NextResponse.json(
        { success: false, message: "This RSVP has already changed." },
        { status: 409 },
      );
    wakeDelivery(job);
    await revokeUserWalletPass(accountId);

    return NextResponse.json({
      success: true,
      message: "RSVP cancelled successfully",
    });
  } catch (error) {
    console.error("Error cancelling RSVP:", error);
    return NextResponse.json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Failed to cancel. Please try again later or contact us.",
    });
  }
}
