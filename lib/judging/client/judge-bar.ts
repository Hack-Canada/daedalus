/**
 * What a judge's bottom bar offers once a demo is under way. Whoever runs the
 * clock can always end the live demo, whichever project is on screen.
 */
export function judgeBar({
  canRun,
  liveId,
  shownId,
  scorable,
  filed,
  hasNext,
}: {
  /** This judge runs the clock, because no timekeeper does. */
  canRun: boolean;
  liveId: string | null;
  shownId: string | null;
  scorable: boolean;
  /** Submitted, and safe on this device or the server. */
  filed: boolean;
  /** There is another team to go to. */
  hasNext: boolean;
}) {
  const finish = canRun && !!liveId;
  const save = scorable && (!filed || hasNext);
  // One button leads. Scoring comes first until this card is in.
  const lead = finish && (!save || filed || liveId !== shownId) ? "finish" : "save";
  return { finish, save, lead } as const;
}
