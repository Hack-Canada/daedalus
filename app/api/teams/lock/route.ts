import { withApplicationEdit } from "@/lib/apply/guard";
import { invalid, teamResponse } from "@/lib/apply/team-http";
import { setAnswersLocked } from "@/lib/db/queries/team";
import { lockAnswersSchema, teamIssue } from "@/lib/validations/team";

export const POST = withApplicationEdit(async (user, req) => {
  const parsed = lockAnswersSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) return invalid(teamIssue(parsed.error));
  return teamResponse(await setAnswersLocked(user.id, parsed.data.locked));
});
