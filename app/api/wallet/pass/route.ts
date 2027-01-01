import { NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";

import type { ApiResponse } from "@/types/api";
import { allow, busy } from "@/lib/admission";
import { getUserById } from "@/lib/db/queries/user";
import { withPortalCapacity } from "@/lib/portal-capacity";
import { ensureWalletShareUrl } from "@/lib/wallet/ensure-share";

type WalletPassResponse = {
  shareUrl: string;
};

async function handle(): Promise<
  NextResponse<ApiResponse<WalletPassResponse>>
> {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser?.id) {
      return NextResponse.json(
        {
          success: false,
          message: "You must be logged in to add a wallet pass.",
          error: "Unauthorized",
        },
        { status: 401 },
      );
    }

    const user = await getUserById(currentUser.id);
    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "User not found",
          error: "Invalid user",
        },
        { status: 404 },
      );
    }

    if (user.applicationStatus === "cancelled" || user.cancelledAt) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Wallet passes are available for hackers, judges, sponsors, and organizers.",
          error: "Forbidden",
        },
        { status: 403 },
      );
    }

    if (!(await allow("wallet-open", user.id, 10, 60))) return busy(60);
    const result = await ensureWalletShareUrl(user);
    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          message: result.message,
          error: result.error,
        },
        { status: result.status },
      );
    }

    return NextResponse.json({
      success: true,
      message: "Wallet pass ready",
      data: { shareUrl: result.shareUrl },
    });
  } catch (error) {
    console.error("Wallet pass error:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
        error: error instanceof Error ? error.message : "Unexpected error",
      },
      { status: 500 },
    );
  }
}

export const POST = withPortalCapacity(handle);
