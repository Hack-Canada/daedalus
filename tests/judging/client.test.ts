import assert from "node:assert/strict";
import { test } from "node:test";

import { addPatch, changedSince, mergeDraft } from "@/lib/judging/client/draft";
import { judgeBar } from "@/lib/judging/client/judge-bar";
import { nextStop, reminderDue } from "@/lib/judging/client/next-stop";
import { readClock } from "@/lib/judging/client/timer";
import type { ItineraryItem } from "@/lib/judging/snapshots/team";
import type { DraftFields } from "@/lib/judging/types";

const T = Date.parse("2027-01-10T15:00:00Z");
const at = (minutes: number) => new Date(T + minutes * 60_000).toISOString();
const item = (start: number, set: Partial<ItineraryItem> = {}): ItineraryItem => ({
  id: `v${start}`, kind: "general", title: "General judging", room: "MY350", label: "Pair A",
  status: "booked", startAt: at(start), endAt: at(start + 6), teamHere: false, checkedIn: false,
  teamDone: false, timer: null, ...set,
});

test("a team is told one thing at a time, and trouble comes first", () => {
  const state = (items: ItineraryItem[]) => nextStop(items, T)?.state ?? null;
  assert.equal(state([]), null);
  assert.equal(state([item(30)]), "wait");
  assert.equal(state([item(9)]), "go");
  assert.equal(state([item(-1)]), "late");
  assert.equal(state([item(9, { teamHere: true })]), "here");
  assert.equal(state([item(-20, { status: "held" }), item(30)]), "held");
  // A demo that is about to start beats an old problem.
  assert.equal(state([item(-20, { status: "held" }), item(5)]), "go");
  assert.equal(state([item(-20, { status: "no_show" })]), "absent");
  assert.equal(state([item(-20, { status: "no_show" }), item(40)]), "wait");
  assert.equal(state([item(-20, { status: "done" })]), null);
});

test("a live team is asked to leave when questions end", () => {
  const phases = [["setup", 1], ["pitch", 4], ["questions", 5], ["scoring", 6]].map(([key, m]) => ({ key: key as string, endsAt: at(m as number) }));
  const live = item(0, { status: "live", timer: { startedAt: at(0), phases, extendedSeconds: 0 } });
  assert.equal(nextStop([live], T + 4.9 * 60_000)?.state, "live");
  assert.equal(nextStop([live], T + 5 * 60_000)?.state, "leave");
});

test("reminders are due at ten and three minutes, and never after arrival", () => {
  assert.equal(reminderDue(item(11), T), null);
  assert.equal(reminderDue(item(10), T), 10);
  assert.equal(reminderDue(item(3), T), 3);
  assert.equal(reminderDue(item(0), T), null);
  assert.equal(reminderDue(item(3, { teamHere: true }), T), null);
});

test("the clock names the phase, then counts the overrun", () => {
  const clock = { phases: [{ key: "setup", endsAt: at(1) }, { key: "pitch", endsAt: at(4) }] };
  const early = readClock(clock, T, T + 30_000);
  assert.equal(early.current?.key, "setup");
  assert.equal(early.leftMs, 30_000);
  assert.equal(early.parts[0].done, 0.5);
  assert.equal(readClock(clock, T, T + 60_000).current?.key, "pitch");
  const over = readClock(clock, T, T + 5 * 60_000);
  assert.equal(over.current, null);
  assert.equal(over.overMs, 60_000);
});

test("a judge running the clock can always finish, even on the last demo", () => {
  const bar = (over: Partial<Parameters<typeof judgeBar>[0]> = {}) =>
    judgeBar({ canRun: true, liveId: "a", shownId: "a", scorable: true, filed: false, hasNext: true, ...over });
  assert.deepEqual(bar(), { finish: true, save: true, lead: "save" });
  assert.deepEqual(bar({ filed: true }), { finish: true, save: true, lead: "finish" });
  // The last demo, scored: finishing is all that is left.
  assert.deepEqual(bar({ filed: true, hasNext: false }), { finish: true, save: false, lead: "finish" });
  assert.deepEqual(bar({ hasNext: false }), { finish: true, save: true, lead: "save" });
  assert.equal(bar({ shownId: "b" }).lead, "finish");
  assert.equal(bar({ canRun: false }).finish, false);
  assert.equal(bar({ liveId: null }).finish, false);
});

test("two teammates editing different fields keep both edits", () => {
  const draft: DraftFields = {
    name: "Old", summary: "", writeUp: "", demoUrl: "", repoUrl: "", videoUrl: "", aiDisclosure: "",
    contact: { name: "A", email: "", phone: "" }, trackIds: ["t"], answers: { t: { q1: "one" } },
  } as DraftFields;
  const mine = addPatch({ contact: { phone: "1" } }, { answers: { t: { q2: "two" } } });
  const merged = mergeDraft({ ...draft, name: "Theirs" }, mine);
  assert.equal(merged.name, "Theirs");
  assert.deepEqual(merged.contact, { name: "A", email: "", phone: "1" });
  assert.deepEqual(merged.answers.t, { q1: "one", q2: "two" });
  assert.equal(changedSince(draft, draft), false);
  assert.equal(changedSince(merged, draft), true);
});
