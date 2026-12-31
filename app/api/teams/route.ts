import { after, NextRequest } from "next/server";

import { guardSignedIn } from "@/lib/apply/guard";
import { invalid, teamResponse } from "@/lib/apply/team-http";
import { createTeam } from "@/lib/db/queries/team";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";
import { teamIssue, teamSettingsSchema } from "@/lib/validations/team";

export async function POST(req: NextRequest) {
  const guard = await guardSignedIn();
  if (!guard.ok) return guard.response;

  const parsed = teamSettingsSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));

  const result = await createTeam(
    guard.userId,
    parsed.data.name,
    parsed.data.isPublic,
    parsed.data.lookingFor ?? "",
  );
  if (result.success) after(() => syncWalletPoints([guard.userId]));
  return teamResponse(result);
}
