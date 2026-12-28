import { z } from "zod";

import { JudgingError } from "./errors";

const seconds = z.number().int().min(0).max(3600);
const minutes = z.number().int().min(0).max(120);

/**
 * Policy the organizers own. Defaults are proposals. Outside a rehearsal an
 * unapproved rule blocks whatever depends on it.
 */
export const RULES = {
  timing: {
    label: "Demo timing",
    blocks: "Publishing the schedule",
    schema: z.object({
      setupSeconds: seconds,
      pitchSeconds: seconds.min(1),
      questionSeconds: seconds,
      scoringSeconds: seconds,
      leadMinutes: minutes,
      protectMinutes: minutes,
    }),
    value: {
      setupSeconds: 60,
      pitchSeconds: 180,
      questionSeconds: 60,
      scoringSeconds: 60,
      leadMinutes: 5,
      protectMinutes: 5,
    },
  },
  walking: {
    label: "Walking time",
    blocks: "Publishing the schedule",
    schema: z.object({ sameRoomSeconds: seconds, unknownRouteSeconds: seconds }),
    value: { sameRoomSeconds: 60, unknownRouteSeconds: 300 },
  },
  scoring: {
    label: "Scorecards",
    blocks: "Submitting scores",
    schema: z.object({
      max: z.number().int().min(4).max(10),
      rubric: z
        .array(
          z.object({
            key: z.string().min(1),
            label: z.string().min(1),
            weight: z.number().int().min(1).max(100),
          }),
        )
        .min(1)
        .refine(
          (rows) => rows.reduce((sum, row) => sum + row.weight, 0) === 100,
          "Weights must add up to 100",
        ),
    }),
    value: {
      max: 10,
      rubric: [
        { key: "technical", label: "Technical execution", weight: 40 },
        { key: "innovation", label: "Innovation", weight: 25 },
        { key: "design", label: "Design and user experience", weight: 20 },
        { key: "presentation", label: "Presentation", weight: 15 },
      ],
    },
  },
  lateTeams: {
    label: "Late teams and no-shows",
    blocks: "Closing a no-show",
    schema: z.object({ owner: z.string().max(120) }),
    value: { owner: "" },
  },
  demoFixes: {
    label: "Demo fixes after the cutoff",
    blocks: "Logging a demo fix",
    schema: z.object({ allowed: z.boolean() }),
    value: { allowed: true },
  },
  fifthFinalist: {
    label: "Fifth finalist",
    blocks: "Confirming finalists",
    schema: z.object({ method: z.string().min(1).max(300) }),
    value: { method: "Organizer panel, with a written reason" },
  },
  ballots: {
    label: "Final ballots",
    blocks: "Releasing placements",
    schema: z.object({
      points: z.tuple([
        z.number().int().min(1),
        z.number().int().min(1),
        z.number().int().min(1),
      ]),
      ties: z.string().min(1).max(300),
    }),
    value: {
      points: [3, 2, 1] as [number, number, number],
      ties: "A lead orders tied teams and records why",
    },
  },
  sponsorResults: {
    label: "Sponsor results deadline",
    blocks: "Announcing sponsor winners",
    schema: z.object({ dueAt: z.string().max(40) }),
    value: { dueAt: "" },
  },
  feedback: {
    label: "Judge feedback to teams",
    blocks: "Releasing feedback",
    schema: z.object({ share: z.boolean() }),
    value: { share: true },
  },
};

export type RuleKey = keyof typeof RULES;
export type RuleValue<K extends RuleKey> = (typeof RULES)[K]["value"];
export type RuleState = {
  [K in RuleKey]: { value: RuleValue<K>; version: number; approved: boolean };
};
export const RULE_KEYS = Object.keys(RULES) as RuleKey[];

export function buildRules(
  rows: { key: string; version: number; value: unknown; approvedAt: Date | null }[],
): RuleState {
  const state: Record<string, unknown> = {};
  for (const key of RULE_KEYS) {
    const row = rows
      .filter((r) => r.key === key)
      .sort((a, b) => b.version - a.version)[0];
    state[key] = {
      value: row ? RULES[key].schema.parse(row.value) : RULES[key].value,
      version: row?.version ?? 0,
      approved: !!row?.approvedAt,
    };
  }
  return state as RuleState;
}

/** Returns the rule, or refuses when it still needs a decision. */
export function requireRule<K extends RuleKey>(
  rules: RuleState,
  key: K,
  rehearsal: boolean,
): RuleValue<K> {
  const rule = rules[key];
  if (!rule.approved && !rehearsal)
    throw new JudgingError(
      `${RULES[key].label} needs a lead's approval first.`,
      409,
      { rule: key },
    );
  return rule.value;
}

export function visitMs(rules: RuleState) {
  const t = rules.timing.value;
  return (
    (t.setupSeconds + t.pitchSeconds + t.questionSeconds + t.scoringSeconds) *
    1000
  );
}
