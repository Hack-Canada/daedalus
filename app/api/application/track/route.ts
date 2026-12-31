import { NextResponse } from "next/server";

import { isApplyTrack } from "@/config/apply";
import { withApplicationEdit } from "@/lib/apply/guard";
import { setApplicationTrack } from "@/lib/db/queries/team";

export const POST = withApplicationEdit(async (user, req) => {
  if (user.role !== "unassigned" || user.status !== "not_applied") {
    return NextResponse.json({
      success: false,
      message: "This application can no longer change tracks.",
    });
  }

  const body = await req.json().catch(() => null);
  const track = body?.applicationType;

  if (typeof track !== "string" || !isApplyTrack(track)) {
    return NextResponse.json(
      { success: false, message: "Choose Quick, Normal, or Team." },
      { status: 400 },
    );
  }

  const result = await setApplicationTrack(user.id, track);
  return NextResponse.json(
    { success: result.success, message: result.message },
    { status: result.success ? 200 : 400 },
  );
});
