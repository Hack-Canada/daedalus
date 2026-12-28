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
import { roomPicks } from "@/lib/judging/commands/scoring";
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
const scores = { technical: 8, innovation: 7, design: 0, presentation: 9 };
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
  await setClock(db, onDay("10:00"));
  await act(db, "lead", "visit.start", { visitId: first.id });
  await refuses(act(db, "judge03", "score.save", card(first.projectId)), /once its demo starts/);
  await refuses(act(db, "team001a", "score.save", card(first.projectId)), /Judges only/);
  await refuses(act(db, "judge01", "score.save", card(first.projectId, { rubric: "track-workbuddy" })), /reviewing that track/);
});

test("a score survives a lost reply, and two devices can't overwrite each other", async () => {
  const opId = randomUUID();
  const draft = card(first.projectId, { submit: false, scores: { technical: 8 } });
  const saved = await act(db, "judge01", "score.save", draft, opId);
  // The phone never heard back, so it sends the same thing again.
  assert.deepEqual(await act(db, "judge01", "score.save", draft, opId), saved);
  assert.equal(saved.revision, 1);
  // The laptop still thinks nothing is saved.
  const error = await refuses(act(db, "judge01", "score.save", card(first.projectId, { baseRevision: 0 })), /another device/);
  assert.equal(error.extra.current.revision, 1);
  assert.deepEqual(error.extra.current.scores, { technical: 8 });
  const done = await act(db, "judge01", "score.save", card(first.projectId, { baseRevision: 1 }));
  assert.equal(done.status, "submitted");
});

test("zero is a score, a blank row isn't, and out of range is refused", async () => {
  assert.equal(weightedTotal([{ key: "a", label: "A", weight: 100 }], 10, { a: 0 }), 0);
  await refuses(act(db, "judge02", "score.save", card(first.projectId, { scores: { technical: 5, innovation: 5, design: 5 } })), /Score Presentation first/);
  for (const bad of [11, -1, 5.5])
    await refuses(act(db, "judge02", "score.save", card(first.projectId, { scores: { ...scores, design: bad } })), /whole numbers from 0 to 10/);
  await refuses(act(db, "judge01", "score.save", card(first.projectId, { baseRevision: 2, submit: false, scores: { technical: 1 } })), /Keep every row/);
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
    await tx.update(judgingScorecards).set({ status: "submitted", scores: { ...scores, technical: 10 } }).where(mine);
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
  assert.deepEqual([kept.scores.technical, kept.paperSheet], [10, null]);
  await db.update(judgingScorecards).set(filed).where(mine);
});

test("every judge owes their own card, whatever an old rule says", async () => {
  const old = buildRules([{ key: "scoring", version: 1, approvedAt: null, value: { ...RULES.scoring.value, mode: "shared" } }]);
  assert.deepEqual(old.scoring.value, RULES.scoring.value);
});

test("scores and private notes stay with their author", async () => {
  const partner = JSON.stringify([await view("judge02", "picks"), await view("judge03", "judge"), await view("team001a", "team")]);
  assert.doesNotMatch(partner, /PRIVATE-NOTE/);
  const organizer = JSON.stringify([await view("lead", "results"), await view("lead", "ops")]);
  assert.doesNotMatch(organizer, /PRIVATE-NOTE/);
  const audit = JSON.stringify(await db.select().from(judgingAudit).where(like(judgingAudit.action, "score.%")));
  assert.doesNotMatch(audit, /PRIVATE-NOTE|"scores"|Good demo/);
});

test("a pick stays private until the partner has chosen", async () => {
  await playUntil(db, onDay("13:15"));
  const seen = (await view("judge01", "picks")).options.map((o: any) => o.projectId);
  assert.equal(seen.length, 5);
  await refuses(act(db, "judge01", "pick.nominate", { projectId: (await view("judge03", "picks")).options[0].projectId }), /your pair has seen/);
  await act(db, "judge01", "pick.nominate", { projectId: seen[0] });
  let partner = await view("judge02", "picks");
  assert.deepEqual(partner.partners, [{ name: partner.partners[0].name, chosen: true, pick: null, agreed: null }]);
  for (const text of [JSON.stringify(await view("lead", "results")).split('"rooms"')[1].split('"board"')[0], JSON.stringify(await db.select().from(judgingAudit).where(eq(judgingAudit.action, "pick.nominate")))])
    assert.ok(!text.includes(seen[0]), "nomination leaked");
  await refuses(act(db, "judge01", "pick.agree", { projectId: seen[0] }), /Wait for your partner/);
  await act(db, "judge02", "pick.nominate", { projectId: seen[1] });
  partner = await view("judge02", "picks");
  assert.equal(partner.partners[0].pick.projectId, seen[0]);
  // Shown now, so neither can quietly change the first choice.
  await refuses(act(db, "judge01", "pick.nominate", { projectId: seen[2] }), /already shown/);
  await refuses(act(db, "judge01", "pick.agree", { projectId: seen[2] }), /one of your two/);
  await act(db, "judge01", "pick.agree", { projectId: seen[1] });
  assert.equal((await view("judge01", "picks")).pairPick, null);
  await act(db, "judge02", "pick.agree", { projectId: seen[1] });
  assert.equal((await view("judge01", "picks")).pairPick.projectId, seen[1]);
});

let seats: { projectId: string; reason: string }[];
test("five finalists need every room's pick, a reason for the fifth, and a current count", async () => {
  await db.delete((await import("@/lib/db/schema")).judgingNominations);
  await refuses(act(db, "lead", "finalists.confirm", { seats: Array.from({ length: 5 }, (_, i) => ({ projectId: `project-00${i + 1}`, reason: "Because" })), missingScores: 0 }), /hasn't agreed/);
  await playPicks(db);
  const picks = (await roomPicks(db, "rehearsal")).map((r) => r.agreedId!);
  assert.equal(new Set(picks).size, 4);
  const extra = Array.from({ length: 20 }, (_, i) => `project-0${String(i + 1).padStart(2, "0")}`).find((p) => !picks.includes(p))!;
  seats = [...picks, extra].map((projectId) => ({ projectId, reason: "" }));
  const confirm = (over: object) => act(db, "lead", "finalists.confirm", { seats, missingScores: 0, ...over });
  await refuses(confirm({}), /takes the fifth seat/);
  seats[4].reason = "Panel choice";
  await refuses(confirm({ seats: seats.slice(0, 4) }), /exactly five/);
  await refuses(confirm({ seats: [...seats.slice(0, 4), seats[0]] }), /own seat/);
  await refuses(confirm({ missingScores: 3 }), /Missing scores changed/);
  // A reason doesn't buy out a room's pick.
  const another = Array.from({ length: 20 }, (_, i) => `project-0${String(i + 1).padStart(2, "0")}`).find((p) => !picks.includes(p) && p !== extra)!;
  await refuses(confirm({ seats: [{ projectId: another, reason: "Stronger demo" }, ...seats.slice(1)] }), /pick has to be a finalist/);
  // Nor can a room drop out and free up a seat.
  await act(db, "lead", "lane.close", { stationId: "pair-my350-a", reason: "Room lost" });
  await refuses(confirm({ seats: [{ projectId: another, reason: "Stronger demo" }, ...seats.slice(1)] }), /pick from 4 rooms. 3 have one/);
  await act(db, "lead", "lane.open", { stationId: "pair-my350-a" });
  await refuses(act(db, "organizer", "finalists.confirm", { seats, missingScores: 0 }), /judging lead/);
  await confirm({});
  await refuses(act(db, "judge01", "score.save", card(first.projectId, { baseRevision: 2 })), /scores are closed/);
  // Confirmed isn't announced: teams and judges see nothing yet.
  const winner = `team${seats[0].projectId.slice(-3)}a`;
  assert.equal((await view(winner, "team")).finalist, false);
  assert.equal((await view("judge01", "finals")).finalists, null);
  await refuses(act(db, "judge01", "ballot.submit", { ranking: seats.slice(0, 3).map((s) => s.projectId), baseRevision: 0 }), /aren't out yet/);
  await act(db, "lead", "finalists.release", {});
  assert.equal((await view(winner, "team")).finalist, true);
});

test("one ballot a pair, no silent gaps, and ties wait for a person", async () => {
  const [a, b, c, d, e] = seats.map((s) => s.projectId);
  const vote = (judge: string, ranking: string[], baseRevision = 0) => act(db, judge, "ballot.submit", { ranking, baseRevision });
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
  assert.deepEqual(tally.map((r: any) => [r.projectId, r.points]), [[a, 8], [b, 7], [c, 2], [d, 1], [e, 0]]);
  assert.deepEqual(ties, []);
  // Changing one ballot leaves c, d and e level on one point each.
  await vote("judge04", [b, a, e], 1);
  await refuses(act(db, "lead", "placements.release", {}), /tied teams/);
  await refuses(act(db, "lead", "tie.break", { order: [a, b], reason: "Discussion" }), /tie changed/);
  const [tie] = (await view("lead", "results")).ties;
  const order = tie.map((t: any) => t.projectId).reverse();
  await act(db, "lead", "tie.break", { order, reason: "Panel discussion" });
  await refuses(act(db, "lead", "feedback.release", {}), /placements first/);
  await act(db, "lead", "placements.release", {});
  await refuses(vote("judge01", [e, d, c], 1), /Voting has closed/);
  assert.equal((await view(`team${a.slice(-3)}a`, "team")).place, 1);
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
  assert.deepEqual((await view(userId, "team")).feedback, []);
  await act(db, "lead", "feedback.release", {});
  const { feedback } = await view(userId, "team");
  assert.deepEqual(feedback, Array(2).fill({ strength: "Good demo", suggestion: "Slow down" }));
});

test("Tencent's winner waits for Tencent, and its sheet lists every entry", async () => {
  const entry = "project-001"; // Every fifth team entered WorkBuddy.
  const rubric = { usefulness: 9, integration: 8, polish: 7 };
  await refuses(act(db, "judge01", "score.save", card(entry, { rubric: "track-workbuddy", scores: rubric })), /reviewing that track/);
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
  assert.equal((await view("judge03", "judge")).cards.length, 5);
});
