import type { TimerPhaseKey } from "../types";

export type Clock = { startedAt?: string; phases: { key: string; endsAt: string }[] };

export const PHASE_NAMES: Record<TimerPhaseKey, string> = {
  setup: "Setup",
  pitch: "Pitch",
  questions: "Questions",
  scoring: "Scoring",
};

/** Where a running demo is, worked out from the server's deadlines. */
export function readClock(clock: Clock, startAt: number, now: number) {
  let from = startAt;
  const parts = clock.phases.map((p) => {
    const endsAt = Date.parse(p.endsAt);
    const length = Math.max(1, endsAt - from);
    const done = Math.min(1, Math.max(0, (now - from) / length));
    from = endsAt;
    return { key: p.key as TimerPhaseKey, length, done, endsAt };
  });
  const index = parts.findIndex((p) => p.endsAt > now);
  const last = parts.at(-1);
  return {
    parts,
    current: index === -1 ? null : parts[index],
    /** Left in this phase, or how far past the end it has run. */
    leftMs: index === -1 ? 0 : parts[index].endsAt - now,
    overMs: index === -1 && last ? now - last.endsAt : 0,
  };
}
