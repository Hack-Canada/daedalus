import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { getUserAcceptedTime } from "@/lib/db/queries/user";
import { getTravelSummary } from "@/lib/db/queries/travel";
import PageWrapper from "@/components/PageWrapper";
import RSVPForm from "@/components/RSVPForm";
import { TravelCard } from "@/components/dashboard/TravelCard";

const RSVPPage = async () => {
  const currentUser = await getCurrentUser();

  if (!currentUser || !currentUser.id) {
    redirect("/");
  }

  // Accepted people are still unassigned. RSVP is what sets role to hacker.
  const canRsvp =
    currentUser.status === "accepted" && currentUser.role !== "hacker";

  if (!canRsvp) {
    redirect("/");
  }

  const acceptedAt = await getUserAcceptedTime(currentUser.id);

  if (!acceptedAt) {
    redirect("/");
  }

  // Calculate 7 days from the acceptedAt date
  const rsvpDeadline = new Date(acceptedAt);
  rsvpDeadline.setDate(rsvpDeadline.getDate() + 7);

  // Format the date for display
  const rsvpDeadlineFormatted = rsvpDeadline.toLocaleDateString("en-US", {
    timeZone: "America/Toronto",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  // TODO (maybe): If exactly 7 days has passed, process an automatic rejection

  const travel = await getTravelSummary(currentUser.id);

  return (
    <PageWrapper>
      <div className="flex max-w-3xl flex-col gap-6 md:gap-8">
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
            RSVP
          </h1>
          <p className="text-[15px] leading-relaxed text-textSecondary">
            Congratulations {currentUser.name?.split(" ")[0]}! Welcome to Hack
            Canada. Confirm your spot by {rsvpDeadlineFormatted}.
          </p>
        </div>

        {travel && (
          <TravelCard decision={travel.decision} from={travel.from} newTab className="min-h-0 max-w-xl" />
        )}

        <RSVPForm requireTravelTerms={travel?.decision === "approved"} />
      </div>
    </PageWrapper>
  );
};

export default RSVPPage;
