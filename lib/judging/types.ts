export type TrackQuestion = {
  id: string;
  label: string;
  required: boolean;
};

export type RubricRow = { key: string; label: string; weight: number };

export type ScoreMap = Record<string, number>;

export type TimerPhaseKey = "setup" | "pitch" | "questions" | "scoring";

export type TimerPhase = { key: TimerPhaseKey; endsAt: string };

export type Contact = { name: string; email: string; phone: string };

/** Everything a team types. Saved as-is, valid or not. */
export type DraftFields = {
  name: string;
  summary: string;
  writeUp: string;
  demoUrl: string;
  devpostUrl?: string;
  repoUrl: string;
  videoUrl: string;
  aiDisclosure: string;
  contact: Contact;
  trackIds: string[];
  answers: Record<string, Record<string, string>>;
};

export type SubmissionPayload = DraftFields & {
  tracks: { id: string; name: string; sponsor: string }[];
};

export type RosterEntry = {
  userId: string | null;
  name: string;
  email: string;
};

export const EMPTY_DRAFT: DraftFields = {
  name: "",
  summary: "",
  writeUp: "",
  demoUrl: "",
  devpostUrl: "",
  repoUrl: "",
  videoUrl: "",
  aiDisclosure: "",
  contact: { name: "", email: "", phone: "" },
  trackIds: [],
  answers: {},
};
