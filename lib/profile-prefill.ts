import {
  profileIntegrationSchema,
  type Platform,
  type ProfileIntegration,
} from "@/lib/validations/profile";
import { passSchool } from "@/lib/wallet/artwork";

export type ProfilePrefill = {
  bio: string;
  integrations: ProfileIntegration[];
};

type ApplicationFields = {
  github: string | null;
  linkedin: string | null;
  personalWebsite: string | null;
  school: string | null;
};

function link(platform: Platform, raw: string | null) {
  const value = raw?.trim();
  if (!value) return [];
  // Applications accept links without a scheme. Profiles need https.
  let url = `https://${value.replace(/^https?:\/\//i, "")}`;
  if (platform === "portfolio" && /^http:\/\//i.test(value)) url = value;
  const parsed = profileIntegrationSchema.safeParse({ platform, url });
  return parsed.success ? [parsed.data] : [];
}

/** Suggested values for the edit form. Nothing is public until the user saves. */
export function profilePrefill(
  application: ApplicationFields | null | undefined,
): ProfilePrefill {
  if (!application) return { bio: "", integrations: [] };
  const school = passSchool("hacker", application.school);
  return {
    bio: school ? `I go to ${school}.` : "",
    integrations: [
      ...link("github", application.github),
      ...link("linkedin", application.linkedin),
      ...link("portfolio", application.personalWebsite),
    ],
  };
}
