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
  xUrl?: string | null;
  school: string | null;
};

// Pages on these sites that are not a person's profile.
const NOT_A_PROFILE = new Set([
  "feed",
  "notifications",
  "jobs",
  "messaging",
  "mynetwork",
  "company",
  "school",
  "login",
  "signup",
  "home",
  "explore",
  "settings",
]);

function parse(raw: string | null | undefined) {
  // Applications sometimes hold several links or a note. Use the first link.
  const first = raw?.trim().match(/^(?:https?:\/\/)?[^\s,]+/i)?.[0];
  if (!first || !first.includes(".")) return null;
  try {
    return new URL(`https://${first.replace(/^https?:\/\//i, "")}`);
  } catch {
    return null;
  }
}

function segments(url: URL) {
  return url.pathname
    .split("/")
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
}

function link(platform: Platform, url: string) {
  const parsed = profileIntegrationSchema.safeParse({ platform, url });
  return parsed.success ? [parsed.data] : [];
}

function githubLink(raw: string | null) {
  const url = parse(raw);
  if (!url || !/^(www\.)?github\.com$/i.test(url.hostname)) return [];
  const [user] = segments(url);
  return user ? link("github", `https://github.com/${user}`) : [];
}

function linkedinLink(raw: string | null) {
  const url = parse(raw);
  if (!url || !/^(www\.)?linkedin\.com$/i.test(url.hostname)) return [];
  const parts = segments(url);
  // Accept /in/name, /pub/name and a bare /name.
  const slug =
    parts[0] === "in" || parts[0] === "pub"
      ? parts[1]
      : parts.length === 1
        ? parts[0]
        : undefined;
  if (!slug || NOT_A_PROFILE.has(slug.toLowerCase())) return [];
  return link("linkedin", `https://www.linkedin.com/in/${encodeURIComponent(slug)}`);
}

function websiteLink(raw: string | null) {
  const url = parse(raw);
  if (!url) return [];
  url.hash = "";
  return link("portfolio", url.toString());
}

/** Values taken from the application. They only go public once saved. */
export function profilePrefill(
  application: ApplicationFields | null | undefined,
): ProfilePrefill {
  if (!application) return { bio: "", integrations: [] };
  const school = passSchool("hacker", application.school);
  return {
    bio: school ? `I go to ${school}.` : "",
    integrations: [
      ...githubLink(application.github),
      ...linkedinLink(application.linkedin),
      ...websiteLink(application.personalWebsite),
    ],
  };
}
