import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { getHackerApplicationByUserId } from "@/lib/db/queries/application";
import { getTeamForUser } from "@/lib/db/queries/team";
import { getPhaseState } from "@/lib/phase";
import { ReviewApplication } from "@/components/applications/ReviewApplication";
import { EmptyPage } from "@/components/EmptyPage";

export const metadata: Metadata = {
  title: "Your application",
};

export default async function HackerApplicationReviewPage() {
  const user = await getCurrentUser();
  if (!user?.id) redirect("/sign-in?callbackUrl=/apply/review");

  const application = await getHackerApplicationByUserId(user.id);
  if (application?.submissionStatus !== "submitted") redirect("/apply");

  const [{ phase }, team] = await Promise.all([
    getPhaseState(),
    getTeamForUser(user.id),
  ]);
  const review = (
    <div id="application">
      <ReviewApplication application={application} team={team} />
    </div>
  );

  if (phase !== "pre-event") return review;

  return (
    <>
      <EmptyPage
        title="Applications are closed"
        message="Decisions are sent out on a rolling basis. Keep an eye on your home page for updates."
        action={{ href: "#application", label: "Review your application" }}
      />
      {review}
    </>
  );
}
