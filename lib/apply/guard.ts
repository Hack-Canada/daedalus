import { NextResponse } from "next/server";

import { getPhaseState } from "@/lib/phase";

import { withApplicationWrite, WriteHandler } from "./write";

export function withApplicationEdit(handle: WriteHandler) {
  return withApplicationWrite("edit", async (user, request) => {
    const { features } = await getPhaseState();
    if (!features.applicationSaving && !features.applicationSubmission) {
      return NextResponse.json(
        { success: false, message: "Applications are closed." },
        { status: 403 },
      );
    }
    return handle(user, request);
  });
}
