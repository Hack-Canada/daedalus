import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { getChallengesFor } from "@/lib/db/queries/challenges";
import { getUserPoints } from "@/lib/db/queries/points";
import { requireDuringEvent } from "@/lib/phase";
import { BeaverPage } from "@/components/beaver/BeaverPage";
import { ChallengeList } from "@/components/challenges/ChallengeList";
import { EmptyPage } from "@/components/EmptyPage";
import { CartLink } from "@/components/shop/CartPill";

export const metadata: Metadata = { title: "Challenges" };

export default async function ChallengesPage() {
  const user = await getCurrentUser();
  if (!user?.id) redirect("/sign-in");
  await requireDuringEvent();
  if (user.role === "unassigned")
    return (
      <EmptyPage
        title="Challenges"
        message="Sorry, this feature is only available to participants."
      />
    );

  const [challenges, points] = await Promise.all([
    getChallengesFor(user.id),
    getUserPoints(user.id),
  ]);
  const ready = challenges.filter((c) => c.status === "approved");

  return (
    <BeaverPage
      crumb="MISSIONS / ACTIVE"
      title="Challenges"
      points={points}
      actions={<CartLink userId={user.id} />}
      notice={
        ready.length > 0 && (
          <Link
            href={`/challenges/${ready[0].id}`}
            className="bg-bv-ok font-data text-bv-ok-ink block px-4 py-3 text-center text-[13px] font-bold hover:underline"
          >
            {ready.length === 1
              ? `${ready[0].name} is approved. Show your code to a volunteer to claim ${ready[0].points} pts.`
              : `${ready.length} challenges are approved. Show each code to a volunteer to claim ${ready.reduce((n, c) => n + c.points, 0)} pts.`}
          </Link>
        )
      }
    >
      <ChallengeList challenges={challenges} userId={user.id} />
    </BeaverPage>
  );
}
