import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { and, eq, like, sql } from "drizzle-orm";

import {
  judgingAudit,
  judgingScorecards,
  judgingVisits,
} from "@/lib/db/schema";
import { exportTrack } from "@/lib/judging/export";
import { missingScores } from "@/lib/judging/missing";
import { roomPicks } from "@/lib/judging/commands/picks";
import { getActiveEvent, resolvePrincipal } from "@/lib/judging/principal";
import { act, playPicks, playUntil, publish, setClock } from "@/lib/judging/rehearsal/drive";
import { onDay, seedRehearsal } from "@/lib/judging/rehearsal/seed";
import { buildRules, RULES } from "@/lib/judging/rules";
import { tallyBallots, weightedTotal } from "@/lib/judging/scoring";
import { findView } from "@/lib/judging/snapshots";

import { refuses, testDatabase } from "./harness";

const db = await testDatabase("results");
const event = async () => (await getActiveEvent(db))!;
const principal = async (userId: string) =>
  resolvePrincipal(db, await event(), { userId, googleSubject: null, googleEmail: null, sponsorToken: null });
const view = async (userId: string, name: string, params = ""): Promise<any> =>
  findView(name)!({ reader: db, event: await event(), who: await principal(userId), now: onDay("12:00"), params: new URLSearchParams(params) });
const scores = { overall: 8 };
const card = (projectId: string, over = {}) => ({
  projectId, rubric: "general", scores, strength: "Good demo", suggestion: "Slow down", privateNote: "PRIVATE-NOTE", baseRevision: 0, submit: true, ...over,
});
let first: typeof judgingVisits.$inferSelect;

before(async () => {
  // Four rooms with one pair each, five teams a pair.
  await seedRehearsal(db, { teams: 20, pairs: [1, 1, 1, 1], drafts: 0 });
  await setClock(db, onDay("09:40"));
  await publish(db);
  [first] = await db.select().from(judgingVisits).where(eq(judgingVisits.stationId, "pair-my350-a")).orderBy(judgingVisits.startAt);
});

test("a judge scores only a demo they sat in on", async () => {
  await refuses(act(db, "judge01", "score.save", card(first.projectId)), /once its demo starts/);
  const preview = await view("judge01", "judge");
  assert.match(preview.projects[first.projectId].devpost, /^https:\/\/devpost.com\/software\//);
  assert.ok(preview.projects[first.projectId].members.length);
  assert.doesNotMatch(JSON.stringify(preview.projects), /@rehearsal/);
  const next = preview.lane.visits[1].projectId;
  const draft = card(next, { submit: false, scores: {} });
  await refuses(act(db, "judge03", "score.save", draft), /once its demo starts/);
  await act(db, "judge01", "score.save", draft);
  await act(db, "lead", "staff.assign", { staffId: "judge:judge01", stationId: null });
  const unassigned = await view("judge01", "judge");
  assert.equal(unassigned.station, null);
  assert.equal(unassigned.cards[0].privateNote, draft.privateNote);
  assert.equal(unassigned.projects, undefined);
  await act(db, "lead", "staff.assign", { staffId: "judge:judge01", stationId: "pair-my350-a" });
  await refuses(act(db, "judge01", "score.save", card(next, { baseRevision: 1 })), /once its demo starts/);
  await db.delete(judgingScorecards).where(eq(judgingScorecards.projectId, next));
  await setClock(db, onDay("10:00"));
  await act(db, "lead", "visit.start", { visitId: first.id });
  const { station, pending } = await view("judge01", "picks");
  assert.equal(pending, true);
  await refuses(act(db, "judge01", "pick.submit", { roomId: station.id, revision: 0, projectIds: [] }), /Finish all room demos/);
  await refuses(act(db, "judge03", "score.save", card(first.projectId)), /once its demo starts/);
  await refuses(act(db, "team001a", "score.save", card(first.projectId)), /Judges only/);
  await refuses(act(db, "judge01", "score.save", card(first.projectId, { rubric: "track-workbuddy" })), /reviewing that track/);
});

test("a score survives a lost reply, and two devices can't overwrite each other", async () => {
  const opId = randomUUID();
  const draft = card(first.projectId, { submit: false, scores: { overall: 8 } });
  const saved = await act(db, "judge01", "score.save", draft, opId);
  // The phone never heard back, so it sends the same thing again.
  assert.deepEqual(await act(db, "judge01", "score.save", draft, opId), saved);
  assert.equal(saved.revision, 1);
  // The laptop still thinks nothing is saved.
  const error = await refuses(act(db, "judge01", "score.save", card(first.projectId, { baseRevision: 0 })), /another device/);
  assert.equal(error.extra.current.revision, 1);
  assert.deepEqual(error.extra.current.scores, { overall: 8 });
  const done = await act(db, "judge01", "score.save", card(first.projectId, { baseRevision: 1 }));
  assert.equal(done.status, "submitted");
});

test("zero is a score, a blank row isn't, and out of range is refused", async () => {
  assert.equal(weightedTotal([{ key: "a", label: "A", weight: 100 }], 10, { a: 0 }), 0);
  await refuses(act(db, "judge02", "score.save", card(first.projectId, { scores: {} })), /Score Overall first/);
  for (const bad of [11, -1, 5.5])
    await refuses(act(db, "judge02", "score.save", card(first.projectId, { scores: { overall: bad } })), /whole numbers from 0 to 10/);
  await refuses(act(db, "judge01", "score.save", card(first.projectId, { baseRevision: 2, submit: false, scores: {} })), /Keep every row/);
});

test("a finished demo reports exactly who still owes a score", async () => {
  await act(db, "lead", "visit.finish", { visitId: first.id });
  const owed = await missingScores(db, "rehearsal");
  assert.deepEqual(owed.map((m) => m.staffId), ["judge:judge02"]);
  // The judge's sheet is typed in by an organizer, never over a real card.
  await refuses(act(db, "organizer", "score.paper", { ...card(first.projectId), staffId: "judge:judge01", paperSheet: "12", reason: "Dead laptop" }), /already submitted/);
  const paper = await act(db, "organizer", "score.paper", { ...card(first.projectId), staffId: "judge:judge02", paperSheet: "12", reason: "Dead laptop" });
  assert.equal("privateNote" in paper, false);
  assert.deepEqual(await missingScores(db, "rehearsal"), []);
});

test("a paper sheet never lands on a score submitted while it was being typed", async () => {
  const mine = and(eq(judgingScorecards.staffId, "judge:judge02"), eq(judgingScorecards.projectId, first.projectId));
  const [filed] = await db.select().from(judgingScorecards).where(mine);
  await db.update(judgingScorecards).set({ status: "draft", paperSheet: null }).where(mine);
  let paper!: Promise<string>;
  await db.transaction(async (tx) => {
    // The judge's phone is back and its score is about to commit.
    await tx.update(judgingScorecards).set({ status: "submitted", scores: { ...scores, overall: 10 } }).where(mine);
    paper = act(db, "organizer", "score.paper", { ...card(first.projectId), staffId: "judge:judge02", paperSheet: "13", reason: "Dead phone" }).then(() => "wrote", (e) => e.message);
    for (let i = 0; i < 100; i++) {
      const { rows } = await db.execute(sql`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
      if (rows.length) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("The paper sheet never waited for the judge");
  });
  assert.match(await paper, /already submitted/);
  const [kept] = await db.select().from(judgingScorecards).where(mine);
  assert.deepEqual([kept.scores.overall, kept.paperSheet], [10, null]);
  await db.update(judgingScorecards).set(filed).where(mine);
});

test("every judge owes their own card, whatever an old rule says", async () => {
  const old = buildRules([{ key: "scoring", version: 1, approvedAt: null, value: { ...RULES.scoring.value, mode: "shared" } }]);
  assert.deepEqual(old.scoring.value, RULES.scoring.value);
});

test("scores and private notes stay with their author", async () => {
  const partner = JSON.stringify([await view("judge02", "picks"), await view("judge03", "judge"), await view("team001a", "today")]);
  assert.doesNotMatch(partner, /PRIVATE-NOTE/);
  const organizer = JSON.stringify([await view("lead", "results"), await view("lead", "ops")]);
  assert.doesNotMatch(organizer, /PRIVATE-NOTE/);
  const audit = JSON.stringify(await db.select().from(judgingAudit).where(like(judgingAudit.action, "score.%")));
  assert.doesNotMatch(audit, /PRIVATE-NOTE|"scores"|Good demo/);
});

test("shared picks require each judge to approve the same two teams", async () => {
  await playUntil(db, onDay("13:15"));
  // Three judges in this room. Timekeepers have no vote.
  await act(db, "lead", "staff.assign", { staffId: "judge:judge03", stationId: "pair-my350-a" });
  const page = (user = "judge01") => view(user, "picks");
  const { station, options, judges } = await page();
  assert.equal(judges.length, 3);
  const [a, b, c] = options.map((o: any) => o.projectId);
  const first = { roomId: station.id, revision: 0, projectIds: [a,b] };
  const submit = (user: string, revision: number, projectIds = [a,b]) =>
    act(db, user, "pick.submit", { roomId: station.id, revision, projectIds });
  await refuses(act(db, "judge04", "pick.select", first), /that room/);
  await refuses(act(db, "judge01", "pick.select", { ...first, projectIds: [a,a] }), /different projects/);
  await refuses(act(db, "judge01", "pick.select", { ...first, projectIds: [a,(await page("judge04")).options[0].projectId] }), /different projects/);
  await act(db, "judge01", "pick.select", first);
  assert.deepEqual((await page("judge02")).selected, [a,b]);
  await refuses(submit("judge01", 1, [a,c]), /both picks/);
  await submit("judge01", 1);
  await submit("judge01", 1);
  assert.equal((await page()).judges.filter((j: any) => j.approved).length, 1);
  await act(db, "judge02", "pick.select", { ...first, revision: 1, projectIds: [a,c] });
  assert.ok((await page()).judges.every((j: any) => !j.approved));
  await refuses(submit("judge01", 1), /changed/);
  await Promise.all(["judge01", "judge02"].map((user) => submit(user, 2, [a,c])));
  assert.equal((await page()).submitted, false);
  assert.deepEqual((await view("lead", "results")).rooms[0].picks, []);
  // An approval stays on this revision if a judge briefly changes rooms.
  await act(db, "lead", "staff.assign", { staffId: "judge:judge02", stationId: "pair-my360-a" });
  await submit("judge03", 2, [a,c]);
  await act(db, "lead", "staff.assign", { staffId: "judge:judge02", stationId: "pair-my350-a" });
  assert.equal((await page()).submitted, true);
  await refuses(act(db, "judge02", "pick.select", { ...first, revision: 2 }), /already submitted/);
  await act(db, "lead", "staff.assign", { staffId: "judge:judge03", stationId: "pair-my360-a" });
  assert.equal((await page()).submitted, true);
  assert.ok((await page()).judges.every((j: any) => j.approved));
});

let seats: { projectId: string }[];
test("two finalists per room, no wildcard, with a current score count and one shared schedule", async () => {
  const confirm = (projectIds: string[], missingScores = 0) => act(db, "lead", "finalists.confirm", { projectIds, missingScores });
  await refuses(confirm(["a", "b"]), /still choosing/);
  await playPicks(db);
  const picks = (await roomPicks(db, "rehearsal")).flatMap((r) => r.selected);
  assert.equal(new Set(picks).size, 8);
  seats = picks.map((projectId) => ({ projectId }));
  await act(db, "lead", "lane.close", { stationId: "pair-my350-a", reason: "Judge left" });
  const rooms = (await view("lead", "results")).rooms;
  assert.equal(rooms.length, 4);
  assert.equal(rooms[0].total, 0);
  await refuses(confirm(picks.slice(2)), /needs active judges/);
  await act(db, "lead", "lane.open", { stationId: "pair-my350-a" });
  await refuses(confirm([...picks,"extra"]), /finalists changed/);
  await refuses(confirm(picks.slice(0, 6)), /finalists changed/);
  await refuses(confirm(picks.toReversed()), /finalists changed/);
  await refuses(confirm(picks, 3), /Missing scores changed/);
  await refuses(act(db, "organizer", "finalists.confirm", { projectIds: picks, missingScores: 0 }), /judging lead/);
  await confirm(picks);
  await act(db, "lead", "finalists.reopen", { reason: "Recheck choices" });
  assert.equal((await view("judge01", "finals")).needsPicks, true);
  assert.ok((await roomPicks(db, "rehearsal")).every((r) => !r.submitted && r.judges.every((j) => !j.approved)));
  await playPicks(db);
  await confirm(picks);
  await refuses(act(db, "judge01", "score.save", card(first.projectId, { baseRevision: 2 })), /scores are closed/);
  // Confirmed isn't announced: teams and judges see nothing yet.
  const winner = `team${seats[0].projectId.slice(-3)}a`;
  assert.equal((await view(winner, "today")).finalist, false);
  assert.equal((await view("judge01", "finals")).finalists, null);
  await refuses(act(db, "judge01", "ballot.submit", { stationId: "pair-my350-a", ranking: seats.slice(0, 3).map((s) => s.projectId), baseRevision: 0 }), /aren't out yet/);
  await act(db, "lead", "staff.assign", { staffId: "judge:judge03", stationId: "pair-my350-a" });
  assert.equal((await view("judge01", "finals")).needsPicks, false);
  await act(db, "lead", "finalists.release", {});
  await act(db, "lead", "staff.assign", { staffId: "judge:judge03", stationId: "pair-my360-a" });
  await refuses(act(db, "lead", "event.times", { times: {}, finalsRoom: "New auditorium" }), /schedule is locked/);
  assert.equal((await view(winner, "today")).finalist, true);
  const finals = await view("judge01", "finals");
  assert.equal(finals.finalists[0].startAt, finals.startsAt);
  assert.equal(finals.finalists.at(-1).endAt, onDay("15:26").toISOString());
  for (const [i, slot] of finals.finalists.entries()) {
    assert.match(slot.devpost, /^https:\/\/devpost.com\/software\//);
    assert.equal(slot.projectId, seats[i].projectId);
    assert.equal(Date.parse(slot.endAt) - Date.parse(slot.startAt), 7 * 60_000);
    if (i) assert.equal(slot.startAt, finals.finalists[i-1].endAt);
  }
  await refuses(act(db, "judge01", "pick.select", { roomId: "my350", revision: 1, projectIds: [] }), /scores are closed/);
});

test("one ballot a pair, no silent gaps, and ties wait for a person", async () => {
  const [a, b, c, d, e] = seats.map((s) => s.projectId);
  const vote = async (judge: string, ranking: string[], baseRevision = 0) =>
    act(db, judge, "ballot.submit", { stationId: (await view(judge, "finals")).pair.stationId, ranking, baseRevision });
  const oldPair = (await view("judge01", "finals")).pair.stationId;
  await act(db, "lead", "staff.assign", { staffId: "judge:judge01", stationId: "pair-my360-a" });
  await refuses(act(db, "judge01", "ballot.submit", { stationId: oldPair, ranking: [a, b, c], baseRevision: 0 }), /pair changed/);
  await act(db, "lead", "staff.assign", { staffId: "judge:judge01", stationId: oldPair });
  await refuses(vote("judge01", [a, a, b]), /three different/);
  await vote("judge01", [a, b, c]);
  await refuses(vote("judge02", [b, a, c]), /partner just changed/);
  await vote("judge03", [b, a, c]);
  await refuses(act(db, "lead", "placements.release", {}), /2 ballots are still missing/);
  await vote("judge05", [a, b, d]);
  await refuses(act(db, "lead", "ballot.excuse", { stationId: "pair-my370-a", reason: "Left" }), /already filed/);
  await act(db, "lead", "ballot.excuse", { stationId: "pair-my380-a", reason: "Both judges left" });
  // a: 3+2+3 = 8, b: 2+3+2 = 7, c: 1+1 = 2, d: 1, e: 0.
  const { tally, ties } = await view("lead", "results");
  assert.deepEqual(tally.slice(0, 5).map((r: any) => [r.projectId, r.points]), [[a, 8], [b, 7], [c, 2], [d, 1], [e, 0]]);
  assert.equal(ties[0].length, 4);
  // Changing one ballot leaves c, d and e level on one point each.
  await vote("judge04", [b, a, e], 1);
  await refuses(act(db, "lead", "placements.release", {}), /tied teams/);
  await refuses(act(db, "lead", "tie.break", { order: [a, b], reason: "Discussion" }), /tie changed/);
  for (const tie of (await view("lead", "results")).ties) {
    const order = tie.map((t: any) => t.projectId).reverse();
    await act(db, "lead", "tie.break", { order, reason: "Panel discussion" });
  }
  await refuses(act(db, "lead", "feedback.release", {}), /placements first/);
  await act(db, "lead", "placements.release", {});
  await refuses(vote("judge01", [e, d, c], 1), /Voting has closed/);
  assert.equal((await view(`team${a.slice(-3)}a`, "today")).place, 1);
});

test("a tie break counts only for exactly the teams that tied", () => {
  const ballots = [{ stationId: "1", ranking: ["a", "b", "c"] }, { stationId: "2", ranking: ["b", "a", "c"] }];
  assert.deepEqual(tallyBallots(["a", "b", "c", "d", "e"], ballots, [3, 2, 1], [["a", "b", "c"]]).ties, [["a", "b"], ["d", "e"]]);
  const settled = tallyBallots(["a", "b", "c", "d", "e"], ballots, [3, 2, 1], [["b", "a"], ["e", "d"]]);
  assert.deepEqual(settled.ties, []);
  assert.deepEqual(settled.rows.map((r) => r.projectId), ["b", "a", "c", "e", "d"]);
});

test("feedback reaches the team only after release, without scores or names", async () => {
  const userId = `team${first.projectId.slice(-3)}a`;
  assert.deepEqual((await view(userId, "today")).feedback, []);
  await act(db, "lead", "feedback.release", {});
  const { feedback } = await view(userId, "today");
  assert.deepEqual(feedback, Array(2).fill({ strength: "Good demo", suggestion: "Slow down" }));
});

test("Tencent's winner waits for Tencent, and its sheet lists every entry", async () => {
  const entry = "project-001"; // Every fifth team entered WorkBuddy.
  const rubric = { usefulness: 9, integration: 8, polish: 7 };
  await act(db, "reviewer01", "score.save", card(entry, { rubric: "track-workbuddy", scores: rubric, strength: "=HYPERLINK(1)" }));
  const decision = { trackId: "track-workbuddy", ranking: [entry], prize: "Trip", delivery: "By email", confirm: true };
  await refuses(act(db, "lead", "partner.confirm", { trackId: "track-workbuddy", reference: "Email" }), /confirmed decision/);
  // The people who judged the track name its winner. A lead only releases it.
  await refuses(act(db, "lead", "sponsor.decide", decision), /isn't yours/);
  await act(db, "reviewer01", "sponsor.decide", decision);
  await refuses(act(db, "reviewer02", "sponsor.decide", decision), /reopen/);
  await refuses(act(db, "lead", "track.release", { trackId: "track-workbuddy" }), /Wait for Tencent/);
  await act(db, "lead", "partner.confirm", { trackId: "track-workbuddy", reference: "Email, Jan 10" });
  // Reopening drops the confirmation, which was for the old winner.
  await act(db, "lead", "decision.reopen", { trackId: "track-workbuddy", reason: "Wrong team" });
  await act(db, "reviewer01", "sponsor.decide", decision);
  await refuses(act(db, "lead", "track.release", { trackId: "track-workbuddy" }), /Wait for Tencent/);
  await act(db, "lead", "partner.confirm", { trackId: "track-workbuddy", reference: "Email, Jan 11" });
  await act(db, "lead", "track.release", { trackId: "track-workbuddy" });
  await refuses(exportTrack(db, await event(), await principal("organizer"), "track-workbuddy"), /judging lead/);
  const { csv } = await exportTrack(db, await event(), await principal("lead"), "track-workbuddy");
  assert.equal(csv.split("\r\n").length, 5);
  assert.match(csv, /"'=HYPERLINK\(1\)"/);
  assert.equal(csv.match(/Not scored/g)?.length, 3);
});

test("a judge who moves pairs mid-day keeps their finished scores", async () => {
  const cards = await db.select().from(judgingScorecards).where(and(eq(judgingScorecards.staffId, "judge:judge03"), eq(judgingScorecards.rubric, "general")));
  assert.equal(cards.length, 5);
  await act(db, "lead", "staff.assign", { staffId: "judge:judge03", stationId: "pair-my350-a" });
  const moved = await view("judge03", "judge");
  assert.equal(moved.cards.length, 5);
  assert.ok(cards.every((card) => moved.projects[card.projectId].devpost));
});
