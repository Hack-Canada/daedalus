import type { RubricRow, ScoreMap } from "./types";

export function scoreProblems(rubric: RubricRow[], max: number, scores: ScoreMap) {
  const keys = new Set(rubric.map((row) => row.key));
  return Object.entries(scores)
    .filter(
      ([key, value]) =>
        !keys.has(key) || !Number.isInteger(value) || value < 0 || value > max,
    )
    .map(([key]) => key);
}

/** Zero is a score. Only an absent row counts as missing. */
export function missingRows(rubric: RubricRow[], scores: ScoreMap) {
  return rubric.filter((row) => scores[row.key] === undefined);
}

/** Every room sends one team to the finals. Organizers choose the fifth. */
export const ROOM_PICKS = 4;

/** Weighted total out of 100, or null until every row has a score. */
export function weightedTotal(
  rubric: RubricRow[],
  max: number,
  scores: ScoreMap,
): number | null {
  if (!rubric.length || missingRows(rubric, scores).length) return null;
  const weights = rubric.reduce((sum, row) => sum + row.weight, 0);
  const total = rubric.reduce(
    (sum, row) => sum + (scores[row.key] / max) * row.weight,
    0,
  );
  return Math.round((total / weights) * 1000) / 10;
}

export type Ballot = { stationId: string; ranking: string[] };

export type Tally = {
  /** Places 1 to 5. Teams the ballots left level share a tie group. */
  rows: { projectId: string; points: number; votes: [number, number, number] }[];
  /** Groups still level after any matching tie-break. */
  ties: string[][];
};

/**
 * Every pair counts equally. Level points are never split automatically, not
 * even fourth and fifth: a lead's recorded order for exactly those teams is
 * the only thing that separates them.
 */
export function tallyBallots(
  finalists: string[],
  ballots: Ballot[],
  points: [number, number, number],
  tieBreaks: string[][],
): Tally {
  const rows = finalists.map((projectId) => {
    const votes: [number, number, number] = [0, 0, 0];
    for (const ballot of ballots) {
      const place = ballot.ranking.indexOf(projectId);
      if (place >= 0 && place < 3) votes[place]++;
    }
    return {
      projectId,
      votes,
      points: votes.reduce((sum, n, i) => sum + n * points[i], 0),
    };
  });

  const groups = new Map<number, typeof rows>();
  for (const row of rows)
    groups.set(row.points, [...(groups.get(row.points) ?? []), row]);

  const ordered: typeof rows = [];
  const ties: string[][] = [];
  for (const score of [...groups.keys()].sort((a, b) => b - a)) {
    const group = groups.get(score)!;
    if (group.length > 1) {
      const ids = new Set(group.map((row) => row.projectId));
      const order = tieBreaks.findLast(
        (o) => o.length === ids.size && o.every((id) => ids.has(id)),
      );
      if (order)
        group.sort(
          (a, b) => order.indexOf(a.projectId) - order.indexOf(b.projectId),
        );
      else ties.push([...ids]);
    }
    ordered.push(...group);
  }
  return { rows: ordered, ties };
}
