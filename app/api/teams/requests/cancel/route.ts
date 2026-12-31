import { withApplicationWrite } from "@/lib/apply/write";
import { invalid, teamResponse } from "@/lib/apply/team-http";
import { cancelTeamRequest } from "@/lib/db/queries/team";
import { requestActionSchema, teamIssue } from "@/lib/validations/team";

export const POST = withApplicationWrite("edit", async (user, req) => {
  const parsed = requestActionSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));
  return teamResponse(
    await cancelTeamRequest(user.id, parsed.data.requestId),
  );
});
