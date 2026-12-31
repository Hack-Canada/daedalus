import { after } from "next/server";

import { withApplicationWrite } from "@/lib/apply/write";
import { invalid, notifyTeam, teamResponse } from "@/lib/apply/team-http";
import { decideTeamRequest } from "@/lib/db/queries/team";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";
import { decideRequestSchema, teamIssue } from "@/lib/validations/team";

export const POST = withApplicationWrite("edit", async (user, req) => {
  const parsed = decideRequestSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));

  const result = await decideTeamRequest(
    user.id,
    parsed.data.requestId,
    parsed.data.decision,
  );
  if (result.success) {
    after(() => notifyTeam(result.mail));
    if (result.userId) after(() => syncWalletPoints([result.userId!]));
  }
  return teamResponse(result);
});
