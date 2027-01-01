import { after, NextResponse } from "next/server";

import { withApplicationWrite } from "@/lib/apply/write";
import { leaveTeam } from "@/lib/db/queries/team";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";

export const POST = withApplicationWrite("edit", async (user) => {
  const result = await leaveTeam(user.id);
  if (result.success) after(() => syncWalletPoints([user.id]));
  return NextResponse.json(
    { success: result.success, message: result.message },
    { status: result.success ? 200 : 400 },
  );
});
