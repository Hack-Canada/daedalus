import { after } from "next/server";

import { withApplicationWrite } from "@/lib/apply/write";
import { invalid, teamResponse } from "@/lib/apply/team-http";
import { getTeamForUser, updateTeamSettings } from "@/lib/db/queries/team";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";
import { teamIssue, teamSettingsSchema } from "@/lib/validations/team";

export const POST = withApplicationWrite("edit", async (user, req) => {
  const parsed = teamSettingsSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));

  const result = await updateTeamSettings(
    user.id,
    parsed.data.name,
    parsed.data.isPublic,
    parsed.data.lookingFor ?? "",
  );
  if (result.success) {
    const team = await getTeamForUser(user.id);
    after(() =>
      syncWalletPoints(
        team?.members.flatMap((member) =>
          member.userId ? [member.userId] : [],
        ) ?? [],
      ),
    );
  }
  return teamResponse(result);
});
