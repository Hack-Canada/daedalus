import { NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";

import { getPassSchool } from "@/lib/db/queries/application";
import { getUserById } from "@/lib/db/queries/user";
import { artworkForRole, passFileName } from "@/lib/wallet/artwork";
import { hackerDesignForEmail } from "@/lib/wallet/hacker-design";
import { renderPassImage } from "@/lib/wallet/pass-image";

export const runtime = "nodejs";

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser?.id) {
    return NextResponse.json(
      { success: false, message: "You must be logged in to download your pass." },
      { status: 401 },
    );
  }

  const user = await getUserById(currentUser.id);
  if (!user) {
    return NextResponse.json(
      { success: false, message: "User not found" },
      { status: 404 },
    );
  }
  if (user.applicationStatus === "cancelled" || user.cancelledAt) {
    return NextResponse.json(
      { success: false, message: "This pass is no longer active." },
      { status: 403 },
    );
  }

  const image = await renderPassImage({
    role: user.role,
    name: user.name || "Guest",
    userId: user.id,
    school: await getPassSchool(user.id, user.role),
    design:
      user.role === "hacker"
        ? await hackerDesignForEmail(user.email)
        : undefined,
  });
  const headers = new Headers(image.headers);
  headers.set(
    "Content-Disposition",
    `attachment; filename="${passFileName(artworkForRole(user.role).roleLabel)}"`,
  );
  headers.set("Cache-Control", "private, no-store");
  return new NextResponse(image.body, { status: 200, headers });
}
