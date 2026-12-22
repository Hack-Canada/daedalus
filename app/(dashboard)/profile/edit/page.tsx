import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { getProfileWithUser } from "@/lib/db/queries/profile";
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

  const profile = await getProfileWithUser(user.id);

  return (
    <PageWrapper className="3xl:max-w-screen-lg max-w-screen-lg">
      <div className="mb-8">
        <div className="text-textPrimary  w-fit">
          <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
            Edit Profile
          </h1>
        </div>
        <p className="mt-2 text-[15px] text-textSecondary">
          Update your profile to share your interests, hobbies, and connect with
          others during the hackathon.
        </p>
      </div>

      <ProfileForm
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
