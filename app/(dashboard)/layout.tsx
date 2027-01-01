import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { getUserPoints } from "@/lib/db/queries/points";
import { getTravelSummary } from "@/lib/db/queries/travel";
import { portalJudging } from "@/lib/judging/home";
import { getPhaseState } from "@/lib/phase";
import Navbar from "@/components/Navbar";
import { PageTransition } from "@/components/PageTransition";
import { PointsPill } from "@/components/PointsPill";
import Sidebar from "@/components/sidebar/Sidebar";

type Props = {
  children: React.ReactNode;
};

const EARLY_PHASES = new Set(["pre-registration", "registration-open"]);

const DashboardLayout = async ({ children }: Props) => {
  const [{ phase }, user] = await Promise.all([
    getPhaseState(),
    getCurrentUser(),
  ]);
  const path = (await headers()).get("x-pathname") ?? "";
  // Role stays unassigned until RSVP, which is what promotes them to hacker.
  const awaitingRsvp =
    !!user && user.status === "accepted" && user.role !== "hacker";
  // The RSVP URL itself also stays open while applications are still open.
  const acceptedRsvp =
    phase === "registration-open" &&
    user?.status === "accepted" &&
    (path === "/rsvp" || path.startsWith("/rsvp/"));
  // Once applications close, not-applied and pending users get the normal shell.
  const early = !awaitingRsvp && EARLY_PHASES.has(phase);

  if (early && !acceptedRsvp && path !== "/schedule") {
    // Match /apply exactly. startsWith("/apply") also matches /applications,
    // and the closed apply page sends people there.
    const onApply = path === "/apply" || path.startsWith("/apply/");
    const onApplications =
      path === "/applications" || path.startsWith("/applications/");
    const onTravel = path === "/travel" || path.startsWith("/travel/");
    if (path && path !== "/" && !onApply && !onApplications && !onTravel)
      redirect("/apply");

    return (
      <div className="relative min-h-dvh bg-background">
        <PageTransition>{children}</PageTransition>
      </div>
    );
  }

  const [points, travel, judging] = await Promise.all([
    user?.id ? getUserPoints(user.id) : null,
    user?.id ? getTravelSummary(user.id) : null,
    user?.id ? portalJudging() : null,
  ]);

  return (
    <div className="relative min-h-screen flex-1 bg-background">
      <Sidebar showTravel={travel != null} showJudging={judging != null} />
      <main data-dashboard-main className="relative z-10 h-full max-lg:pt-16 lg:ml-60">
        <Navbar points={points} showTravel={travel != null} showJudging={judging != null} />
        {points != null && (
          <div className="mx-auto hidden max-w-[1180px] items-center justify-end px-10 pt-6 lg:flex">
            <PointsPill points={points} />
          </div>
        )}
        <PageTransition>{children}</PageTransition>
      </main>
    </div>
  );
};

export default DashboardLayout;
