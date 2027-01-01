import { allow } from "@/lib/admission";
import { admitDatabase } from "@/lib/apply/write-limit";

import { JudgingError } from "./errors";
import { actorOf, type Principal } from "./principal";

const active = { priority: 0, read: 0, edit: 0, submit: 0 };
type Lane = keyof typeof active;
const capacity = { priority: 4, read: 4, edit: 3, submit: 3 };

export function laneFor(name: string): Lane {
  if (name === "project.submit") return "submit";
  if (/^(score|visit|lane|schedule|ballot|pick)\./.test(name))
    return "priority";
  return "edit";
}
function overloaded() {
  return new JudgingError("The portal is busy. Please retry shortly.", 503);
}

// Bound work before resolving the session. Ordinary requests share the
// application's six slots. Scoring and room operations have separate capacity.
export function takeSlot(lane: Lane) {
  if (active[lane] >= capacity[lane]) throw overloaded();
  const release = lane === "priority" ? () => {} : admitDatabase(false);
  if (!release) throw overloaded();
  active[lane]++;
  return () => {
    active[lane]--;
    release();
  };
}

export async function admitCommand(
  who: Principal,
  name: string,
  sponsor = false,
) {
  const lane = laneFor(name);
  const { key } = actorOf(who, sponsor);
  const refuse = () =>
    new JudgingError("Too many changes. Please retry shortly.", 429);
  if (!(await allow("judging-" + lane, key, lane === "submit" ? 3 : 40, 10)))
    throw refuse();
  if (
    lane === "submit" &&
    who.user?.projectId &&
    !(await allow("project-submit", who.user.projectId, 4, 10))
  )
    throw refuse();
  // Independent budgets shared by workers. Never make a room clock
  // compete with a burst of edits for the same counter.
  if (!(await allow("judging-capacity", lane, lane === "submit" ? 40 : 120, 1)))
    throw overloaded();
}
