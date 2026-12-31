import { NextResponse } from "next/server";

import { withApplicationEdit } from "@/lib/apply/guard";
import { saveMarsAnswer } from "@/lib/db/queries/team";

export const POST = withApplicationEdit(async (user, req) => {
  const body = await req.json().catch(() => null);
  if (typeof body?.marsAnswer !== "string") {
    return NextResponse.json(
      { success: false, message: "Write your Mars answer first." },
      { status: 400 },
    );
  }

  const result = await saveMarsAnswer(user.id, body.marsAnswer);
  return NextResponse.json(
    { success: result.success, message: result.message },
    { status: result.success ? 200 : 400 },
  );
});
