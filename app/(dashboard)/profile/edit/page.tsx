import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { getHackerApplicationByUserId } from "@/lib/db/queries/application";
import { getProfileWithUser } from "@/lib/db/queries/profile";
import { hasProfileReward } from "@/lib/db/queries/profile-reward";
import { profilePrefill } from "@/lib/profile-prefill";
import { BackButton } from "@/components/ui/back-button";
import PageWrapper from "@/components/PageWrapper";
import { ProfileForm } from "@/components/profile/ProfileForm";

export default async function EditProfilePage() {
  const user = await getCurrentUser();

  if (!user?.id) {
    redirect("/sign-in");
  }

  // Only assigned users can have profiles (e.g. hackers, orgs, mentors)
  if (user.role === "unassigned") {
    redirect("/");
  }

  const [profile, application, rewarded] = await Promise.all([
    getProfileWithUser(user.id),
    getHackerApplicationByUserId(user.id),
    hasProfileReward(user.id),
  ]);

  return (
    <PageWrapper className="3xl:max-w-screen-lg max-w-screen-lg">
      <div className="mb-8">
        <div className="text-textPrimary  w-fit">
          <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
            Update your profile
          </h1>
        </div>
        <p className="mt-2 text-[15px] text-textSecondary">
          Your profile is public. Anyone who scans your pass or has your link
          can see it.
        </p>
      </div>

      <ProfileForm
        prefill={profilePrefill(application)}
        canEarn={user.role === "hacker" && !rewarded}
        initialData={
          profile
            ? {
                bio: profile.bio,
                hobbies: profile.hobbies || "",
                skills: profile.skills || [],
                askMeAbout: profile.askMeAbout,
                integrations: profile.integrations,
              }
            : undefined
        }
      />
      <BackButton />
    </PageWrapper>
  );
}
