export const BET_MIN = 5;
export const BET_MAX = 100;
/** How many suggestions a hacker can have waiting at once. */
export const SUGGESTION_MAX = 3;

export type BetSide = "yes" | "no";

/** What a bet would pay back in total if its side wins, given the pools before it. */
export function projectedReturn(
  amount: number,
  side: BetSide,
  yesPool: number,
  noPool: number,
) {
  const total = yesPool + noPool + amount;
  const sidePool = (side === "yes" ? yesPool : noPool) + amount;
  return Math.floor((amount * total) / sidePool);
}
