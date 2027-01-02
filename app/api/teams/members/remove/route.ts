import { after, NextRequest } from "next/server";

import { guardSignedIn } from "@/lib/apply/guard";
import { invalid, teamResponse } from "@/lib/apply/team-http";
import { removeMember } from "@/lib/db/queries/team";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";
import { memberActionSchema, teamIssue } from "@/lib/validations/team";

export async function POST(req: NextRequest) {
  const guard = await guardSignedIn();
  if (!guard.ok) return guard.response;

  const parsed = memberActionSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));
  const result = await removeMember(guard.userId, parsed.data.userId);
  if (result.success) after(() => syncWalletPoints([parsed.data.userId]));
  return teamResponse(result);
}
