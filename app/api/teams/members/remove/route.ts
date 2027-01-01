import { after } from "next/server";

import { withApplicationWrite } from "@/lib/apply/write";
import { invalid, teamResponse } from "@/lib/apply/team-http";
import { removeMember } from "@/lib/db/queries/team";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";
import { memberActionSchema, teamIssue } from "@/lib/validations/team";

export const POST = withApplicationWrite("edit", async (user, req) => {
  const parsed = memberActionSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));
  const result = await removeMember(user.id, parsed.data.userId);
  if (result.success) after(() => syncWalletPoints([parsed.data.userId]));
  return teamResponse(result);
});
