import { withApplicationWrite } from "@/lib/apply/write";
import { teamResponse } from "@/lib/apply/team-http";
import { resetInvite } from "@/lib/db/queries/team";

export const POST = withApplicationWrite("edit", async (user) => {  return teamResponse(await resetInvite(user.id));
});
