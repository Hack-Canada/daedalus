// app/challenges/page.tsx
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";
import { and, eq, gte, isNull, or, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  Challenge,
  challenges,
  challengesInProgress,
  challengesSubmitted,
} from "@/lib/db/schema";
import { BackButton } from "@/components/ui/back-button";
import { ChallengeGrid } from "@/components/challenges/ChallengeGrid";
import { requireDuringEvent } from "@/lib/phase";
import { EmptyPage } from "@/components/EmptyPage";
import PageWrapper from "@/components/PageWrapper";

export type ChallengeStatus =
  | "completed"
  | "in_progress"
  | "not_started"
  | "deadline_passed"
  | "not_yet_available";

export type ChallengeWithStatus = Challenge & {
  status: ChallengeStatus;
};

export default async function ChallengesPage() {
  const currentUser = await getCurrentUser();

  if (!currentUser?.id) {
    redirect("/sign-in");
  }

  await requireDuringEvent();

  // Determine user's application status to block if needed
  if (currentUser.role === "unassigned") {
    return (
      <EmptyPage
        title="Challenges"
        message="Sorry, this feature is only available to participants."
      />
    );
  }

  // Fetch all challenges which are enabled
  // And fetch this user's submissions to determine status

  const [challengesData, submissions, inProgress] = await Promise.all([
    db
      .select()
      .from(challenges)
      .where(
        and(
          eq(challenges.enabled, true),
          or(
            gte(sql`CURRENT_TIMESTAMP`, challenges.showTime),
            isNull(challenges.showTime),
          ),
        ),
      ),
    db
      .select()
      .from(challengesSubmitted)
      .where(eq(challengesSubmitted.userId, currentUser.id)),
    db
      .select()
      .from(challengesInProgress)
      .where(eq(challengesInProgress.userId, currentUser.id)),
  ]);

  const completedSet = new Set(submissions.map((s) => s.challengeId));
  const progressSet = new Set(inProgress.map((s) => s.challengeId));

  // Augment challenges with status
  const now = new Date();
  const challengesWithStatus: ChallengeWithStatus[] = challengesData.map(
    (c) => {
      let status: ChallengeStatus;
      if (completedSet.has(c.id)) {
        status = "completed";
      } else if (c.deadlineEnd && now > c.deadlineEnd) {
        status = "deadline_passed";
      } else if (c.deadlineStart && now < c.deadlineStart) {
        status = "not_yet_available";
      } else if (progressSet.has(c.id)) {
        status = "in_progress";
      } else {
        status = "not_started";
      }

      return {
        ...c,
        status,
      };
    },
  );

  return (
    <PageWrapper>
      <div className="flex flex-col gap-6 md:gap-8">
        <div className="space-y-1">
          <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
            Challenges
          </h1>
          <p className="max-w-2xl text-[15px] leading-relaxed text-textSecondary">
            Finish missions around the venue to earn points for the shop.
          </p>
        </div>
        {/* Challenge Grid */}
        <ChallengeGrid
          challenges={challengesWithStatus}
          currentUser={currentUser}
        />

        <BackButton />
      </div>
    </PageWrapper>
  );
}
