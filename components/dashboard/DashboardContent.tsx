"use client";

import { cn } from "@/lib/utils";
import { useHackathonPhase } from "@/hooks/useHackathonPhase";

import PageWrapper from "../PageWrapper";
import { PhaseGuard } from "../phase/PhaseGuard";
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
import { TravelCard } from "./TravelCard";
import type { TravelDecision } from "@/lib/travel-reimbursement";

interface DashboardContentProps {
  user: User;
  travel?: { decision: TravelDecision; from: { city: string; area: string } | null } | null;
}

export const DashboardContent = ({ user, travel }: DashboardContentProps) => {
  // Lock everything for unassigned users
  const isLocked = user.role === "unassigned";
  const { isPhase } = useHackathonPhase();

  return (
    <PageWrapper>
      <DashboardHeader userName={user.name || "Hacker"} />
      {!isLocked && <HomeHero />}
      <div
        className={cn("flex flex-col gap-5", {
          "flex-col-reverse": user.role === "hacker",
        })}
      >
        <div className="flex flex-col gap-5">
          {/* Application Status - shown during pre-registration, registration and pre-event phases */}
          <PhaseGuard
            phases={["pre-registration", "registration-open", "pre-event"]}
          >
            <ApplicationStatus
              status={isPhase("pre-registration") ? "coming_soon" : user.status}
              role={user.role}
            />
          </PhaseGuard>
          {travel && <TravelCard decision={travel.decision} from={travel.from} />}
        </div>

        {/* Post-Event Content */}
        <PhaseGuard phases={["post-event"]}>
          <div className="space-y-5">
            <HackathonConclusion role={user.role} />
            <ThankYouCard role={user.role} />
          </div>
        </PhaseGuard>

        <div className="grid w-full grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {!isLocked && <DashboardQRCode isLocked={isLocked} userId={user.id!} />}
          {!isLocked && <ProfileCard isLocked={isLocked} userId={user.id!} />}
          <ProjectsCard />
        </div>
      </div>

      <div className="grid w-full grid-cols-1 gap-5 lg:grid-cols-3">
        <CountdownSection />
        <ContactSection />
      </div>
      <BackButton label="Back to landing page" href="https://hackcanada.org" />
    </PageWrapper>
  );
};
