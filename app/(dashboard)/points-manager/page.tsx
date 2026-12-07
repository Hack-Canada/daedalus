import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { isOrganizer } from "@/lib/utils";
import { BackButton } from "@/components/ui/back-button";
import PageWrapper from "@/components/PageWrapper";
import { PointsManager } from "@/components/points-manager/PointsManager";

export default async function PointsManagerPage() {
  const currentUser = await getCurrentUser();

  if (!currentUser?.id) {
    redirect("/sign-in");
  }

  if (!isOrganizer(currentUser.role)) {
    redirect("/");
  }

  return (
    <PageWrapper>
      <div className="flex flex-col gap-6 md:gap-8">
        <div className="space-y-2">
          <div className="w-fit text-textPrimary">
            <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">Points Manager</h1>
          </div>
          <p className="text-textMuted max-md:text-sm">
            Search for a hacker and give or take back points.
          </p>
        </div>

        <PointsManager />
      </div>
      <BackButton />
    </PageWrapper>
  );
}
