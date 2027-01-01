import type { Tone } from "@/components/beaver/styles";

export type ChallengeStatus =
  | "completed" // points are in
  | "approved" // evidence passed, points waiting for a scan
  | "in_review"
  | "sent_back"
  | "in_progress"
  | "not_started"
  | "full"
  | "closed"
  | "not_open";

export const statusChip: Partial<
  Record<ChallengeStatus, { text: string; tone: Tone }>
> = {
  completed: { text: "Done", tone: "ok" },
  approved: { text: "Approved", tone: "ok" },
  in_review: { text: "In review", tone: "warn" },
  sent_back: { text: "Needs another try", tone: "bad" },
  in_progress: { text: "Started", tone: "info" },
  full: { text: "All spots taken", tone: "gray" },
  closed: { text: "Closed", tone: "gray" },
  not_open: { text: "Opens soon", tone: "gray" },
};

export const spotsText = (left: number | null) =>
  left === null ? "unlimited" : `${left} left`;
