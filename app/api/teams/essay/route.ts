import { NextResponse } from "next/server";

import { withApplicationEdit } from "@/lib/apply/guard";
import { saveTeamEssay } from "@/lib/db/queries/team";

export const POST = withApplicationEdit(async (user, req) => {
  const body = await req.json().catch(() => null);
  if (typeof body?.essay !== "string") {
    return NextResponse.json(
      { success: false, message: "Write the team answer first." },
      { status: 400 },
    );
  }

  const result = await saveTeamEssay(user.id, body.essay);
  return NextResponse.json(
    { success: result.success, message: result.message },
    { status: result.success ? 200 : 400 },
  );
});
