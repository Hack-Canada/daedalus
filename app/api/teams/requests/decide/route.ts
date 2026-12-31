import { after, NextRequest } from "next/server";

import { guardSignedIn } from "@/lib/apply/guard";
import { invalid, notifyTeam, teamResponse } from "@/lib/apply/team-http";
import { decideTeamRequest } from "@/lib/db/queries/team";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";
import { decideRequestSchema, teamIssue } from "@/lib/validations/team";

export async function POST(req: NextRequest) {
  const guard = await guardSignedIn();
  if (!guard.ok) return guard.response;

  const parsed = decideRequestSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));

  const result = await decideTeamRequest(
    guard.userId,
    parsed.data.requestId,
    parsed.data.decision,
  );
  if (result.success) {
    await notifyTeam(result.mail);
    if (result.userId) after(() => syncWalletPoints([result.userId!]));
  }
  return teamResponse(result);
}
