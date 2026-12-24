import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";
import { eq, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { getHackerApplicationByUserId } from "@/lib/db/queries/application";
import {
  getProfileWithUser,
  type ProfileWithUser,
} from "@/lib/db/queries/profile";
import { getUserById } from "@/lib/db/queries/user";
import { profilePrefill } from "@/lib/profile-prefill";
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

async function applicationProfile(
  userId: string,
): Promise<ProfileWithUser | null> {
  const user = await getUserById(userId);
  if (!user) return null;
  const application =
    user.role === "hacker" ? await getHackerApplicationByUserId(userId) : null;
  const prefill = profilePrefill(application);
  const name =
    [application?.firstName, application?.lastName]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" ") || user.name;
  return {
    id: "",
    bio: prefill.bio || null,
    hobbies: null,
    skills: [],
    askMeAbout: null,
    integrations: prefill.integrations,
    user: { id: user.id, name, role: user.role, image: user.image },
  };
}

export default async function ProfilePage(props: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await props.params;
  const currentUser = await getCurrentUser();
  if (currentUser?.role === "unassigned") redirect("/");

  const isOwner = currentUser?.id === userId;
  const saved = await getProfileWithUser(userId);
  // Before someone saves a profile, show the bio and links from their
  // application. Nothing is stored, so it earns no points.
  const profile = saved ?? (await applicationProfile(userId));

  if (!profile) {
    return (
      <EmptyPage
        title="No profile here"
        message="We couldn't find this person."
      />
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
