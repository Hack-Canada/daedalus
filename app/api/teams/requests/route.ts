import { after } from "next/server";
import { withApplicationWrite } from "@/lib/apply/write";
import { invalid, notifyTeam, teamResponse } from "@/lib/apply/team-http";
import { createTeamRequest } from "@/lib/db/queries/team";
import { teamIssue, teamRequestSchema } from "@/lib/validations/team";

export const POST = withApplicationWrite("edit", async (user, req) => {
  const parsed = teamRequestSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));

  const result = await createTeamRequest(user.id, {
    teamId: parsed.data.teamId,
    token: parsed.data.token,
    message: parsed.data.message ?? "",
  });
  if (result.success) after(() => notifyTeam(result.mail));
  return teamResponse(result);
});
