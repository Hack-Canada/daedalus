import type { ItineraryItem } from "../snapshots/team";

export const HEAD_OVER_MS = 10 * 60_000;

export type Stop = {
  item: ItineraryItem;
  state: "wait" | "go" | "here" | "late" | "live" | "leave" | "held" | "absent";
};

/** The one thing a team should do now. Trouble first, then whatever is next. */
export function nextStop(items: ItineraryItem[], now: number): Stop | null {
  const live = items.find((i) => i.status === "live");
  if (live) {
    const scoring = live.timer?.phases.find((p) => p.key === "questions");
    // Judges score in private once questions end.
    const leave = scoring && now >= Date.parse(scoring.endsAt);
    return { item: live, state: leave ? "leave" : "live" };
  }
  const booked = items.filter((i) => i.status === "booked");
  const soon = booked[0] && Date.parse(booked[0].startAt) - now <= HEAD_OVER_MS;
  if (!soon) {
    const held = items.find((i) => i.status === "held");
    if (held) return { item: held, state: "held" };
    const absent = items.findLast((i) => i.status === "no_show");
    // Rebooked no-shows have a new slot for the same demo.
    if (absent && !booked.some((b) => b.title === absent.title))
      return { item: absent, state: "absent" };
  }
  const [item] = booked;
  if (!item) return null;
  if (item.teamHere || item.checkedIn) return { item, state: "here" };
  if (!soon) return { item, state: "wait" };
  return { item, state: Date.parse(item.startAt) <= now ? "late" : "go" };
}

/** Which reminder is due. Each fires once for a given demo and start time. */
export function reminderDue(item: ItineraryItem, now: number): 10 | 3 | null {
  if (item.status !== "booked" || item.teamHere || item.checkedIn) return null;
  const left = Date.parse(item.startAt) - now;
  if (left <= 0) return null;
  if (left <= 3 * 60_000) return 3;
  return left <= HEAD_OVER_MS ? 10 : null;
}
