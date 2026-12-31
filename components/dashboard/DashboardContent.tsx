"use client";

import { useHackathonPhase } from "@/hooks/useHackathonPhase";

import PageWrapper from "../PageWrapper";
import { PhaseGuard } from "../phase/PhaseGuard";
import { HomeSign } from "@/components/judging/team/HomeSign";
import { BackButton } from "../ui/back-button";
import { ApplicationStatus } from "./ApplicationStatus";
import { ContactSection } from "./ContactSection";
import { CountdownSection } from "./CountdownSection";
import { DashboardHeader } from "./DashboardHeader";
import DashboardQRCode from "./DashboardQRCode";
import { HackathonConclusion } from "./HackathonConclusion";
import { HomeHero } from "./HomeHero";
import ProfileCard from "./ProfileCard";
import ProjectsCard from "./ProjectsCard";
import { ThankYouCard } from "./ThankYouCard";
import { PrepChecklist, TeamCard, VenueCard, type TeamSummary } from "./PreEventCards";
import { TravelCard } from "./TravelCard";
import type { Initial } from "@/lib/judging/client/snapshot";
import type { TodayView } from "@/lib/judging/snapshots/team";
import type { ProfileProgress } from "@/lib/profile-reward";
import type { TravelDecision } from "@/lib/travel-reimbursement";

interface DashboardContentProps {
  user: User;
  travel?: { decision: TravelDecision; from: { city: string; area: string } | null } | null;
  team?: TeamSummary;
  acceptedAt?: string | null;
  progress?: ProfileProgress | null;
  judging?: Initial<TodayView> | null;
}

export const DashboardContent = ({
  user,
  travel,
  team = null,
  acceptedAt = null,
  progress = null,
  judging = null,
}: DashboardContentProps) => {
  // Lock everything for unassigned users
  const isLocked = user.role === "unassigned";
  const { isPhase } = useHackathonPhase();
  const prep = user.status === "accepted" && (isPhase("registration-open") || isPhase("pre-event"));

  return (
    <PageWrapper>
      <DashboardHeader userName={user.name || "Hacker"} />
      {judging ? <HomeSign initial={judging} /> : !isLocked && <HomeHero />}
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-5">
          {/* Application Status - shown during pre-registration, registration and pre-event phases */}
          <PhaseGuard
            phases={["pre-registration", "registration-open", "pre-event"]}
          >
            <ApplicationStatus
              status={isPhase("pre-registration") ? "coming_soon" : user.status}
              role={user.role}
              acceptedAt={acceptedAt}
              canEarnProfile={progress ? !progress.rewarded : false}
            />
          </PhaseGuard>
          <div className="grid w-full grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {!isLocked && <DashboardQRCode isLocked={isLocked} userId={user.id!} />}
            {!isLocked && <ProfileCard isLocked={isLocked} userId={user.id!} progress={progress} />}
            <ProjectsCard />
          </div>
          {(travel || prep) && (
            <div className="grid grid-flow-dense grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {travel && <TravelCard decision={travel.decision} from={travel.from} />}
              {prep && (
                <>
                  <PrepChecklist
                    rsvped={user.role === "hacker"}
                    team={team}
                    travel={travel?.decision === "approved"}
                    acceptedAt={acceptedAt}
                    className="md:col-span-2"
                  />
                  <TeamCard team={team} />
                  <VenueCard
                    className={travel ? "md:col-span-2" : "md:col-span-1 xl:col-span-3"}
                  />
                </>
              )}
            </div>
          )}
        </div>

        {/* Post-Event Content */}
        <PhaseGuard phases={["post-event"]}>
          <div className="space-y-5">
            <HackathonConclusion role={user.role} />
            <ThankYouCard role={user.role} />
          </div>
        </PhaseGuard>
      </div>

      <div className="grid w-full grid-cols-1 gap-5 lg:grid-cols-3">
        <CountdownSection />
        <ContactSection />
      </div>
      <BackButton label="Back to landing page" href="https://hackcanada.org" />
    </PageWrapper>
  );
};
