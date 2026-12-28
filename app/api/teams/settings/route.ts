import { after, NextRequest } from "next/server";

import { guardSignedIn } from "@/lib/apply/guard";
import { invalid, teamResponse } from "@/lib/apply/team-http";
import { getTeamForUser, updateTeamSettings } from "@/lib/db/queries/team";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";
import { teamIssue, teamSettingsSchema } from "@/lib/validations/team";

export async function POST(req: NextRequest) {
  const guard = await guardSignedIn();
  if (!guard.ok) return guard.response;

  const parsed = teamSettingsSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));

  const result = await updateTeamSettings(
    guard.userId,
    parsed.data.name,
    parsed.data.isPublic,
    parsed.data.lookingFor ?? "",
  );
  if (result.success) {
    const team = await getTeamForUser(guard.userId);
    after(() =>
      syncWalletPoints(
        team?.members.flatMap((member) =>
          member.userId ? [member.userId] : [],
        ) ?? [],
      ),
    );
  }
  return teamResponse(result);
}
