import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { getHackerApplicationByUserId } from "@/lib/db/queries/application";
import { getTeamForUser } from "@/lib/db/queries/team";
import { getPhaseState } from "@/lib/phase";
import { ReviewApplication } from "@/components/applications/ReviewApplication";

export const metadata: Metadata = {
  title: "Your application",
};

export default async function HackerApplicationReviewPage() {
  const user = await getCurrentUser();
  if (!user?.id) redirect("/sign-in?callbackUrl=/apply/review");

  const [{ features }, application] = await Promise.all([
    getPhaseState(),
    getHackerApplicationByUserId(user.id),
  ]);
  const open = features.applicationSaving || features.applicationSubmission;
  if (application?.submissionStatus !== "submitted") {
    redirect(open ? "/apply" : "/applications");
  }

  const team = await getTeamForUser(user.id);

  return (
    <div id="application">
      <ReviewApplication
        application={application}
        team={team}
        backHref={open ? "/apply" : "/"}
      />
    </div>
  );
}
