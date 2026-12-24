export const PROFILE_COMPLETE_POINTS = 15;
export const PROFILE_VISIT_POINTS = 1;

type ProfileFields = {
  bio?: string | null;
  skills?: string[] | null;
  hobbies?: string | null;
  askMeAbout?: string | null;
  integrations?: { url: string }[];
};

/** What a profile needs before it earns the completion points. */
export function profileSteps(profile: ProfileFields | null | undefined) {
  return [
    { label: "a bio", done: Boolean(profile?.bio?.trim()) },
    { label: "a skill", done: Boolean(profile?.skills?.length) },
    { label: "an interest", done: Boolean(profile?.hobbies?.trim()) },
    {
      label: "something to ask you about",
      done: Boolean(profile?.askMeAbout?.trim()),
    },
    {
      label: "a link",
      done: Boolean(profile?.integrations?.some((link) => link.url.trim())),
    },
  ];
}

export function isProfileComplete(profile: ProfileFields | null | undefined) {
  return profileSteps(profile).every((step) => step.done);
}

/** "a bio, a skill and a link" */
export function missingSteps(profile: ProfileFields | null | undefined) {
  return new Intl.ListFormat("en-CA", { type: "conjunction" }).format(
    profileSteps(profile)
      .filter((step) => !step.done)
      .map((step) => step.label),
  );
}

export type ProfileProgress = {
  done: number;
  total: number;
  missing: string;
  rewarded: boolean;
  met: number;
};
