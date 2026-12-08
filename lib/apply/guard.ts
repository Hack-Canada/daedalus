import { NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";

import { ApiResponse } from "@/types/api";
import { getPhaseState } from "@/lib/phase";

async function signedIn() {
  const user = await getCurrentUser();

  if (!user?.id) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { success: false, message: "You must be logged in." },
        { status: 401 },
      ) satisfies NextResponse<ApiResponse>,
    };
  }

  return { ok: true as const, userId: user.id, user };
}

export async function guardSignedIn() {
  return signedIn();
}

export async function guardApplicationEdit() {
  const guard = await signedIn();
  if (!guard.ok) return guard;

  const { features } = await getPhaseState();
  if (!features.applicationSaving && !features.applicationSubmission) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { success: false, message: "Applications are closed." },
        { status: 403 },
      ),
    };
  }

  return guard;
}
