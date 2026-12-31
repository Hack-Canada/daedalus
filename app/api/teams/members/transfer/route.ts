import { withApplicationWrite } from "@/lib/apply/write";
import { invalid, teamResponse } from "@/lib/apply/team-http";
import { transferOwnership } from "@/lib/db/queries/team";
import { memberActionSchema, teamIssue } from "@/lib/validations/team";

export const POST = withApplicationWrite("edit", async (user, req) => {
  const parsed = memberActionSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));
  return teamResponse(
    await transferOwnership(user.id, parsed.data.userId),
  );
});
