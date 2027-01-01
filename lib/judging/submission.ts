import type { DraftFields, TrackQuestion } from "./types";

export const LIMITS = {
  name: 80,
  summary: 200,
  writeUp: 6000,
  aiDisclosure: 1500,
  answer: 1500,
  url: 500,
};

/** Only http(s) links reach a judge's screen. */
export function isSafeUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.hostname.includes(".") &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

/** Older entries sometimes supplied their Devpost page as the demo. */
export function devpostLink({ devpostUrl, demoUrl }: Pick<DraftFields, "devpostUrl" | "demoUrl">) {
  const value = devpostUrl || demoUrl;
  if (!isSafeUrl(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.port &&
    ["devpost.com", "www.devpost.com"].includes(url.hostname) &&
    /^\/software\/[a-z0-9_-]+\/?$/i.test(url.pathname) ? url.href : null;
}

/** owner and name from a GitHub repository link, or null. */
export function parseRepo(value: string) {
  if (!isSafeUrl(value)) return null;
  const url = new URL(value);
  if (url.hostname !== "github.com" && url.hostname !== "www.github.com")
    return null;
  const [owner, name] = url.pathname.split("/").filter(Boolean);
  const repo = name?.replace(/\.git$/, "");
  if (!owner || !repo) return null;
  if (!/^[A-Za-z0-9-]{1,39}$/.test(owner) || !/^[\w.-]{1,100}$/.test(repo))
    return null;
  if (/^\.+$/.test(repo)) return null;
  return { owner, repo };
}

/** What still blocks a submission, keyed by the field it sits beside. */
export function draftProblems(
  draft: DraftFields,
  tracks: { id: string; questions: TrackQuestion[] }[],
): Record<string, string> {
  const bad: Record<string, string> = {};
  const need = (key: string, value: string, message: string, limit: number) => {
    if (!value.trim()) bad[key] = message;
    else if (value.length > limit) bad[key] = `Keep this under ${limit} characters.`;
  };
  need("name", draft.name, "Name your project.", LIMITS.name);
  need("summary", draft.summary, "Say what it does in one line.", LIMITS.summary);
  need("writeUp", draft.writeUp, "Add a write-up.", LIMITS.writeUp);
  need(
    "aiDisclosure",
    draft.aiDisclosure,
    'Say which AI tools you used, or write "None".',
    LIMITS.aiDisclosure,
  );
  need("contact.name", draft.contact.name, "Add a contact.", 120);
  if (!/^\S+@\S+\.\S+$/.test(draft.contact.email))
    bad["contact.email"] = "Add a working email.";
  if (draft.contact.phone.replace(/\D/g, "").length < 10)
    bad["contact.phone"] = "Add a phone number we can reach on Sunday.";
  if (!isSafeUrl(draft.demoUrl))
    bad.demoUrl = "Add a full link, starting with https://";
  if (draft.devpostUrl && !devpostLink(draft))
    bad.devpostUrl = "Use your https://devpost.com/software/ project link.";
  if (!parseRepo(draft.repoUrl))
    bad.repoUrl = "Add a link like https://github.com/team/project";
  if (draft.videoUrl && !isSafeUrl(draft.videoUrl))
    bad.videoUrl = "Add a full link, or leave this empty.";
  for (const trackId of draft.trackIds) {
    const track = tracks.find((t) => t.id === trackId);
    if (!track) {
      bad.trackIds = "A track you chose is no longer open. Choose again.";
      continue;
    }
    for (const question of track.questions) {
      const answer = draft.answers[trackId]?.[question.id] ?? "";
      if (question.required && !answer.trim())
        bad[`answers.${trackId}.${question.id}`] = "Answer this to enter the track.";
      else if (answer.length > LIMITS.answer)
        bad[`answers.${trackId}.${question.id}`] =
          `Keep this under ${LIMITS.answer} characters.`;
    }
  }
  return bad;
}
