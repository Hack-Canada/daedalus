import type { Metadata } from "next";
import { getCurrentUser } from "@/auth";

import { DashboardContent } from "@/components/dashboard/DashboardContent";
import { UnauthorizedState } from "@/components/dashboard/UnauthorizedState";
import { getProfileProgress } from "@/lib/db/queries/profile-reward";
import { getTravelSummary } from "@/lib/db/queries/travel";
import { getTeamForUser } from "@/lib/db/queries/team";
import { getUserAcceptedTime } from "@/lib/db/queries/user";
import { portalJudging } from "@/lib/judging/home";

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


  const [travel, team, acceptedAt, progress, judging] = user.id
    ? await Promise.all([
        getTravelSummary(user.id),
        getTeamForUser(user.id),
        user.status === "accepted" ? getUserAcceptedTime(user.id) : null,
        user.role === "hacker" ? getProfileProgress(user.id) : null,
        portalJudging(),
      ])
    : [null, null, null, null, null];

  return (
    <DashboardContent
      user={user}
      travel={travel && { decision: travel.decision, from: travel.from }}
      team={team && { name: team.name, members: team.members.map((member) => member.firstName) }}
      progress={progress}
      judging={judging?.initial ?? null}
      acceptedAt={acceptedAt ? acceptedAt.toISOString() : null}
    />
  );
};

export default Home;
