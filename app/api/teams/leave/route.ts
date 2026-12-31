import { after, NextResponse } from "next/server";

import { ApiResponse } from "@/types/api";
import { guardSignedIn } from "@/lib/apply/guard";
import { leaveTeam } from "@/lib/db/queries/team";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";

export async function POST(): Promise<NextResponse<ApiResponse>> {
  const guard = await guardSignedIn();
  if (!guard.ok) return guard.response;

  const result = await leaveTeam(guard.userId);
  if (result.success) after(() => syncWalletPoints([guard.userId]));
  return NextResponse.json(
    { success: result.success, message: result.message },
    { status: result.success ? 200 : 400 },
  );
}
