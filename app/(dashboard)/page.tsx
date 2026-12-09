import type { Metadata } from "next";
import { getCurrentUser } from "@/auth";

import { DashboardContent } from "@/components/dashboard/DashboardContent";
import { UnauthorizedState } from "@/components/dashboard/UnauthorizedState";
import { getTravelSummary } from "@/lib/db/queries/travel";
import { getTeamForUser } from "@/lib/db/queries/team";

export const metadata: Metadata = {
  title: "Hacker Dashboard",
  description: "Your Hack Canada Hacker Portal dashboard. Access your application status, hacker package, QR code, profile, and all event information in one place.",
  keywords: [
    "Hack Canada dashboard",
    "HC dashboard",
    "hacker portal",
    "hackathon dashboard",
    "Hack Canada profile",
    "HC hacker dashboard",
  ],
};

const Home = async () => {
  const user = await getCurrentUser();

  if (!user) {
    return <UnauthorizedState />;
  }


  const [travel, team] = user.id
    ? await Promise.all([getTravelSummary(user.id), getTeamForUser(user.id)])
    : [null, null];

  return (
    <DashboardContent
      user={user}
      travel={travel && { decision: travel.decision, from: travel.from }}
      team={team && { name: team.name, members: team.members.map((member) => member.firstName) }}
    />
  );
};

export default Home;
