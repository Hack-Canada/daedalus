import { withPortalCapacity } from "@/lib/portal-capacity";
import { portalBody } from "@/lib/portal-body";
import { allow, busy } from "@/lib/admission";
import { optionalServiceEnabled } from "@/lib/ops/runtime";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";
import { render } from "@react-email/render";

import { ApiResponse } from "@/types/api";
import { getPassSchool } from "@/lib/db/queries/application";
import { getUserById } from "@/lib/db/queries/user";
import { sendEmailWithInlineImages } from "@/lib/emails/ses";
import { artworkForRole } from "@/lib/wallet/artwork";
import { hackerDesignForEmail } from "@/lib/wallet/hacker-design";
import { ensureWalletShareUrl } from "@/lib/wallet/ensure-share";
import { renderPassPng } from "@/lib/wallet/pass-image";
import { APP_URL } from "@/components/emails/EmailShell";
import QRCodeEmail from "@/components/emails/QRCodeEmail";

export const runtime = "nodejs";

async function handle(req: NextRequest): Promise<NextResponse<ApiResponse>> {
  try {
    if (!(await optionalServiceEnabled("passEmail"))) return NextResponse.json(
      { success: false, message: "This optional service is temporarily paused. Try again later." },
      { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } },
    );
    const currentUser = await getCurrentUser();

    if (!currentUser?.id || !currentUser.email) {
      return NextResponse.json(
        {
          success: false,
          message: "You must be logged in to send the pass email.",
        },
        { status: 401 },
      );
    }

    const body = await portalBody(req);
    if (body instanceof NextResponse) return body;
    const { userId } = body;

    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          message: "User ID is required",
        },
        { status: 400 },
      );
    }

    if (currentUser.id !== userId) {
      return NextResponse.json(
        {
          success: false,
          message: "You can only send a pass to your own email.",
        },
        { status: 403 },
      );
    }

    const user = await getUserById(currentUser.id);
    if (!user) {
      return NextResponse.json({ success: false, message: "User not found" }, { status: 404 });
    }
    if (user.applicationStatus === "cancelled" || user.cancelledAt) {
      return NextResponse.json(
        { success: false, message: "This pass is no longer active." },
        { status: 403 },
      );
    }

    if (!(await allow("pass-mail", user.id, 1, 60))) return busy(60);
    if (!(await allow("pass-mail-hour", user.id, 6, 3600))) return busy(600);
    const design = user.role === "hacker" ? await hackerDesignForEmail(user.email) : undefined;
    const art = artworkForRole(user.role, design);
    const png = await renderPassPng({
      role: user.role,
      name: user.name || "Guest",
      userId: user.id,
      school: await getPassSchool(user.id, user.role),
      design,
    });
    const passCid = "hack-canada-pass";
    let passHref = `${APP_URL}/qr-code`;
    if (art.wallet) {
      const wallet = await ensureWalletShareUrl(user);
      if (wallet.ok && wallet.shareUrl.startsWith("https://")) {
        passHref = wallet.shareUrl;
      }
    }

    const htmlBody = await render(
      QRCodeEmail({
        name: user.name?.split(" ")[0] || "there",
        roleLabel: art.roleLabel,
        passSrc: `cid:${passCid}`,
        passHref,
      }),
    );

    const result = await sendEmailWithInlineImages(
      currentUser.email,
      `Your Hack Canada 2027 ${art.roleLabel}`,
      htmlBody,
      [
        {
          cid: passCid,
          base64Data: png.toString("base64"),
          mimeType: "image/png",
        },
      ],
    );

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.error || "Failed to send email",
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      message: "Pass sent to your email!",
    });
  } catch (error) {
    console.error("Error sending pass email:", error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Failed to send pass email.",
      },
      { status: 500 },
    );
  }
}

export const POST = withPortalCapacity(handle);