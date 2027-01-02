import { rehearsalEnabled } from "./guard";
import { parseRepo } from "./submission";

export type RepoCheck = "ok" | "missing" | "unverified";

/**
 * Asks GitHub whether a repository is public and has a README. Only
 * api.github.com is contacted. An outage or rate limit returns "unverified",
 * which lets the team submit and flags the entry for an organizer.
 */
export async function checkRepo(url: string): Promise<RepoCheck> {
  const parsed = parseRepo(url);
  if (!parsed) return "missing";
  // Rehearsals make no outside calls.
  if (rehearsalEnabled())
    return parsed.owner === "hc-rehearsal" ? "ok" : "unverified";
  const token = process.env.JUDGING_GITHUB_TOKEN;
  try {
    const response = await fetch(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/readme`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "hackathon-portal",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      },
    );
    if (response.ok) return "ok";
    return response.status === 404 ? "missing" : "unverified";
  } catch {
    return "unverified";
  }
}
