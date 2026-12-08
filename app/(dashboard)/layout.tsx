import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { getUserPoints } from "@/lib/db/queries/points";
import { getPhaseState } from "@/lib/phase";
import Navbar from "@/components/Navbar";
import { PageTransition } from "@/components/PageTransition";
import { PointsPill } from "@/components/PointsPill";
import Sidebar from "@/components/sidebar/Sidebar";

type Props = {
  children: React.ReactNode;
};

const EARLY_PHASES = new Set(["pre-registration", "registration-open"]);
const UNDECIDED = new Set(["not_applied", "pending"]);
const STAFF = new Set(["admin", "organizer", "mentor", "volunteer"]);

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
  const early =
    !awaitingRsvp &&
    (EARLY_PHASES.has(phase) ||
      (phase === "pre-event" &&
        !!user &&
        UNDECIDED.has(user.status) &&
        !STAFF.has(user.role)));

  if (early && !acceptedRsvp) {
    // Match /apply exactly. startsWith("/apply") also matches /applications,
    // and the closed apply page sends people there.
    const onApply = path === "/apply" || path.startsWith("/apply/");
    const onApplications =
      path === "/applications" || path.startsWith("/applications/");
    if (path && path !== "/" && !onApply && !onApplications) redirect("/apply");

    return (
      <div className="relative min-h-dvh bg-background">
        <PageTransition>{children}</PageTransition>
      </div>
    );
  }

  const points = user?.id ? await getUserPoints(user.id) : null;

  return (
    <div className="relative min-h-screen flex-1 bg-background">
      <Sidebar />
      <main className="relative z-10 h-full max-lg:pt-16 lg:ml-60">
        <Navbar points={points} />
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
