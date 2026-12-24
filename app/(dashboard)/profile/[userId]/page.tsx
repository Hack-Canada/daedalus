import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";
import { eq, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { getProfileWithUser } from "@/lib/db/queries/profile";
import { challenges, challengesSubmitted, rsvp } from "@/lib/db/schema";
import { sharedTopics, splitHobbies } from "@/lib/profile-prompts";
import { isOrganizer } from "@/lib/utils";
import { BackButton } from "@/components/ui/back-button";
import { EmptyPage } from "@/components/EmptyPage";
import PageWrapper from "@/components/PageWrapper";
import { EmergencyContacts } from "@/components/profile/EmergencyContacts";
import { ProfileHero } from "@/components/profile/ProfileHero";
import { ProfileTopics } from "@/components/profile/ProfileTopics";
import { ProfileVisitTracker } from "@/components/profile/ProfileVisitTracker";

export default async function ProfilePage(props: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await props.params;
  const currentUser = await getCurrentUser();
  if (currentUser?.role === "unassigned") redirect("/");

  const isOwner = currentUser?.id === userId;
  const profile = await getProfileWithUser(userId);

  if (!profile) {
    if (isOwner) redirect("/profile/edit");

    return (
      <>
        {/* Meeting someone counts even before they fill in a profile. The API
            checks that this is a real hacker. */}
        {currentUser && (
          <ProfileVisitTracker
            visitedUserId={userId}
            visitorRole={currentUser.role}
            isOwner={false}
            visitedUserRole="hacker"
          />
        )}
        <EmptyPage
          title="No profile here yet"
          message="This hacker hasn't filled in their profile."
        />
      </>
    );
  }

  const [viewer, [challengeStats], [emergencyContact]] = await Promise.all([
    currentUser?.id && !isOwner ? getProfileWithUser(currentUser.id) : null,
    db
      .select({
        totalPoints: sql<number>`COALESCE(SUM(${challenges.points}), 0)`,
        completedCount: sql<number>`COUNT(${challengesSubmitted.id})`,
      })
      .from(challengesSubmitted)
      .innerJoin(challenges, eq(challengesSubmitted.challengeId, challenges.id))
      .where(eq(challengesSubmitted.userId, userId)),
    currentUser?.id && isOrganizer(currentUser.role)
      ? db
          .select({
            name: rsvp.emergencyContactName,
            phone: rsvp.emergencyContactPhoneNumber,
            relation: rsvp.relationshipToParticipant,
          })
          .from(rsvp)
          .where(eq(rsvp.userId, userId))
          .limit(1)
      : [],
  ]);

  // The page is public, so only the first name leaves the server.
  const name = profile.user.name.trim().split(/\s+/)[0] || "Hacker";
  const skills = profile.skills ?? [];
  const hobbies = splitHobbies(profile.hobbies);
  const shared = sharedTopics(
    [...skills, ...hobbies],
    [...(viewer?.skills ?? []), ...splitHobbies(viewer?.hobbies)],
  );
  const completed = Number(challengeStats?.completedCount ?? 0);

  return (
    <PageWrapper>
      {/* Track profile visits for hacker-to-hacker networking rewards */}
      {currentUser && (
        <ProfileVisitTracker
          visitedUserId={userId}
          visitorRole={currentUser.role}
          isOwner={isOwner}
          visitedUserRole={profile.user.role}
        />
      )}
      <ProfileHero
        name={name}
        role={profile.user.role}
        image={profile.user.image}
        bio={profile.bio}
        skills={skills}
        integrations={profile.integrations}
        isOwner={isOwner}
      />
      <ProfileTopics
        name={name}
        askMeAbout={profile.askMeAbout}
        skills={skills}
        hobbies={hobbies}
        shared={shared}
        isOwner={isOwner}
      >
        {completed > 0 && (
          <p className="text-lg text-textSecondary">
            {name} has finished{" "}
            <strong className="text-textPrimary">
              {completed} {completed === 1 ? "challenge" : "challenges"}
            </strong>{" "}
            for{" "}
            <strong className="text-textPrimary tabular-nums">
              {Number(challengeStats.totalPoints)} points
            </strong>
            .
          </p>
        )}
      </ProfileTopics>
      {!currentUser && profile.user.role === "hacker" && (
        <p className="text-textSecondary">
          Just met {name}?{" "}
          <Link
            href={`/sign-in?callbackUrl=${encodeURIComponent(`/profile/${userId}`)}`}
            className="font-medium text-primary underline underline-offset-4"
          >
            Sign in to get your point
          </Link>
        </p>
      )}
      {emergencyContact && <EmergencyContacts contact={emergencyContact} />}
      <BackButton />
    </PageWrapper>
  );
}
