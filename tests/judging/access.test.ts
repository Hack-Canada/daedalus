import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { eq } from "drizzle-orm";

import {
  judgingEntries,
  judgingEvents,
  judgingFinalists,
  judgingPanels,
  judgingReleases,
  judgingRules,
  judgingSponsorCodes,
  judgingStaff,
  judgingVisits,
  users,
} from "@/lib/db/schema";
import { runCommand } from "@/lib/judging/command";
import { commands, type CommandName } from "@/lib/judging/commands";
import { rehearsalEnabled } from "@/lib/judging/guard";
import { requireSameOrigin, snapshotResponse } from "@/lib/judging/http";
import { getActiveEvent, resolvePrincipal, type SessionFacts } from "@/lib/judging/principal";
import { act, publish, setClock } from "@/lib/judging/rehearsal/drive";
import { rehearsalCode } from "@/lib/judging/rehearsal/data";
import { onDay, seedRehearsal } from "@/lib/judging/rehearsal/seed";
import { findView } from "@/lib/judging/snapshots";
import { displayRoom, displayView } from "@/lib/judging/snapshots/display";
import { closeSponsorSession, openSponsorSession } from "@/lib/judging/sponsor-session";

import { refuses, testDatabase } from "./harness";

const db = await testDatabase("access");
const nobody: SessionFacts = { userId: null, googleSubject: null, googleEmail: null, sponsorToken: null };
const principal = async (facts: Partial<SessionFacts>) =>
  resolvePrincipal(db, (await getActiveEvent(db))!, { ...nobody, ...facts });
async function view(name: string, facts: Partial<SessionFacts>, params = ""): Promise<any> {
  const event = (await getActiveEvent(db))!;
  const who = await principal(facts);
  return findView(name)!({ reader: db, event, who, now: onDay("10:01"), params: new URLSearchParams(params) });
}

before(async () => {
  await seedRehearsal(db, { teams: 40, pairs: [3, 3, 3, 3], drafts: 2 });
  await setClock(db, onDay("09:40"));
  await publish(db);
});

test("each role reads its own view and is refused the others", async () => {
  const allowed: Record<string, string[]> = {
    lead: ["ops", "setup", "results", "volunteer", "plan"],
    judge01: ["judge", "picks", "finals"],
    timekeeper01: ["volunteer"],
    team001a: ["today", "team"],
  };
  const all = ["ops", "setup", "results", "plan", "judge", "picks", "finals", "volunteer", "sponsor"];
  for (const [userId, mine] of Object.entries(allowed))
    for (const name of all) {
      if (mine.includes(name)) await view(name, { userId });
      else await refuses(view(name, { userId }), /only|code first|judging lead/i);
    }
  await refuses(view("team", {}), /Sign in/);
  await refuses(view("volunteer", { userId: "timekeeper01" }, "station=pair-my360-a"), /aren't assigned/);
});

test("a portal role grants nothing", async () => {
  await db.update(users).set({ role: "admin" }).where(eq(users.id, "team002a"));
  assert.deepEqual((await principal({ userId: "team002a" })).staff, []);
});

test("a real judge needs the invited Google account, and it binds once", async () => {
  const email = "invited@example.com";
  await db.insert(users).values([
    { id: "google-user", name: "Ada", email, emailVerified: new Date() },
    { id: "other-user", name: "Eve", email: "eve@example.com", emailVerified: new Date() },
  ]);
  const { staffId } = await act(db, "lead", "staff.add", { kind: "judge", name: "Ada", email });
  // Right email, but signed in with a password.
  let who = await principal({ userId: "google-user" });
  assert.equal(who.staff.length, 0);
  assert.equal(who.needsGoogle, true);
  // Google session for some other address, attached to this account.
  who = await principal({ userId: "google-user", googleSubject: "g-9", googleEmail: "eve@example.com" });
  assert.equal(who.staff.length, 0);
  who = await principal({ userId: "google-user", googleSubject: "g-1", googleEmail: email });
  assert.equal(who.staff[0].id, staffId);
  const [row] = await db.select().from(judgingStaff).where(eq(judgingStaff.id, staffId));
  assert.equal(row.googleSubject, "g-1");
  // A different Google account later, or the same subject on another user, fails.
  assert.equal((await principal({ userId: "google-user", googleSubject: "g-2", googleEmail: email })).staff.length, 0);
  assert.equal((await principal({ userId: "other-user", googleSubject: "g-1", googleEmail: email })).staff.length, 0);
  await act(db, "lead", "staff.revoke", { staffId });
  assert.equal((await principal({ userId: "google-user", googleSubject: "g-1", googleEmail: email })).staff.length, 0);
});

test("rehearsal shortcuts vanish in a production build or against a remote database", async () => {
  const env = process.env as Record<string, string>;
  const url = env.DATABASE_URL;
  assert.equal(rehearsalEnabled(), true);
  env.DATABASE_URL = "postgres://u:p@ep-example.neon.tech/db";
  assert.equal(rehearsalEnabled(), false);
  env.DATABASE_URL = url;
  const event = (await getActiveEvent(db))!;
  const setRehearsal = (isRehearsal: boolean) =>
    db.update(judgingEvents)
      .set({ isRehearsal, clockOffsetMs: isRehearsal ? event.clockOffsetMs : 0 })
      .where(eq(judgingEvents.id, event.id));
  env.NODE_ENV = "production";
  try {
    assert.equal(rehearsalEnabled(), false);
    assert.equal(await getActiveEvent(db), null);
    await setRehearsal(false);
    // A seeded judge can't get in, and an unapproved rule blocks again.
    const who = await principal({ userId: "judge01" });
    assert.equal(who.staff.length, 0);
    assert.equal(who.needsGoogle, true);
    await refuses(publish(db), /needs a lead's approval/);
    await refuses(setClock(db, onDay("10:00")), /Rehearsal tools are off/);
  } finally {
    env.NODE_ENV = "test";
    await setRehearsal(true);
  }
});

test("changing a rule clears its approval", async () => {
  await act(db, "lead", "rule.approve", { key: "ballots", version: 0 });
  await refuses(act(db, "organizer", "rule.save", { key: "ballots", value: {} }), /judging lead/);
  await act(db, "lead", "rule.save", { key: "ballots", value: { points: [5, 3, 1], ties: "Lead decides" } });
  const rows = await db.select().from(judgingRules).where(eq(judgingRules.key, "ballots"));
  assert.deepEqual(rows.sort((a, b) => a.version - b.version).map((r) => !!r.approvedAt), [true, false]);
  await refuses(act(db, "lead", "rule.approve", { key: "ballots", version: 1 }), /rule changed/);
});

test("sponsor codes: wrong company, revoked, throttled, signed out", async () => {
  const event = (await getActiveEvent(db))!;
  const open = (sponsorId: string, code: string, from = "a") => openSponsorSession(db, event.id, from, { sponsorId, code });
  await refuses(open("sponsor-typesense", rehearsalCode("Photon")), /doesn't match/);
  const { token } = await open("sponsor-photon", rehearsalCode("Photon").toLowerCase());
  assert.equal((await principal({ sponsorToken: token })).sponsor?.sponsorId, "sponsor-photon");
  const data = await view("sponsor", { sponsorToken: token });
  assert.deepEqual(data.tracks.map((t: any) => t.id), ["track-photon"]);
  assert.ok(data.tracks[0].entries.length > 0);
  // Another sponsor's entry stays closed, and so do answers to other sponsors.
  await refuses(view("project", { sponsorToken: token }, "id=project-004"), /access/);
  const both = await view("project", { sponsorToken: token }, "id=project-001");
  assert.deepEqual(both.answers.map((a: any) => a.label), ["How does your project use Photon?", "What was hard about it?"]);
  await closeSponsorSession(db, token);
  assert.equal((await principal({ sponsorToken: token })).sponsor, null);
  const again = await open("sponsor-photon", rehearsalCode("Photon"));
  const [code] = await db.select().from(judgingSponsorCodes).where(eq(judgingSponsorCodes.sponsorId, "sponsor-photon"));
  await act(db, "lead", "code.revoke", { codeId: code.id });
  assert.equal((await principal({ sponsorToken: again.token })).sponsor, null);
  for (let i = 0; i < 10; i++) await refuses(open("sponsor-photon", "nope", "b"), /doesn't match/);
  await refuses(open("sponsor-typesense", rehearsalCode("Typesense"), "b"), /Too many tries/);
});

test("a table shared by two tracks shows and runs only the reader's own", async () => {
  const event = (await getActiveEvent(db))!;
  const { token } = await openSponsorSession(db, event.id, "t", { sponsorId: "sponsor-tencent", code: rehearsalCode("Tencent") });
  const { trackId } = await act(db, "lead", "track.save", {
    trackId: null, sponsorId: "sponsor-tencent", name: "Tencent cloud prize", prize: "", criteria: "", questions: [], rubric: [], judgedBy: "sponsor", visitSeconds: 300, confirmBy: null, active: true,
  });
  await db.insert(judgingEntries).values({ projectId: "project-002", trackId });
  await act(db, "lead", "sponsor.book", { trackId: "track-workbuddy", projectIds: ["project-006"] });
  await act(db, "lead", "sponsor.book", { trackId, projectIds: ["project-002"] });
  const rows = await db.select().from(judgingVisits).where(eq(judgingVisits.stationId, "table-4"));
  assert.equal(rows.length, 2);
  const of = (projectId: string) => rows.find((r) => r.projectId === projectId)!.id;
  const sponsor = await view("sponsor", { sponsorToken: token });
  const reviewer = await view("sponsor", { userId: "reviewer01" }, "as=reviewer");
  for (const [{ tables }, projectId] of [[sponsor, "project-002"], [reviewer, "project-006"]] as const) {
    assert.deepEqual(tables.flatMap((t: any) => t.visits.map((v: any) => v.projectId)), [projectId]);
    const table = tables.find((t: any) => t.stationId === "table-4");
    const own = rows.find((r) => r.projectId === projectId)!;
    const start = Math.max(own.startAt.getTime(), onDay("10:01").getTime());
    assert.equal(table.behindMs, start - own.promisedStartAt.getTime());
    assert.equal(Date.parse(table.finishAt), start + own.endAt.getTime() - own.startAt.getTime());
  }
  const run = async (facts: Partial<SessionFacts>, name: CommandName, input: object) =>
    runCommand(db, event, await principal(facts), name, commands[name], randomUUID(), input);
  for (const [name, more] of [["visit.checkIn", {}], ["visit.start", {}], ["visit.extend", { seconds: 30 }], ["visit.finish", {}], ["visit.noShow", { note: "Not here" }]] as const) {
    await refuses(run({ sponsorToken: token }, name, { visitId: of("project-006"), ...more }), /isn't yours/);
    await refuses(run({ userId: "reviewer01" }, name, { visitId: of("project-002"), ...more }), /isn't yours/);
  }
  await run({ sponsorToken: token }, "visit.checkIn", { visitId: of("project-002") });
  await run({ userId: "reviewer01" }, "visit.checkIn", { visitId: of("project-006") });
});

test("public screens carry only what the hallway needs", async () => {
  const event = (await getActiveEvent(db))!;
  const row = (await view("ops", { userId: "lead" })).lanes[0].visits[0];
  await setClock(db, onDay("10:00"));
  await act(db, "lead", "visit.start", { visitId: row.id });
  const room = (await displayRoom(db, event.id, "my350"))!;
  const data = await displayView(db, event, room, onDay("10:01"));
  const keys = new Set<string>();
  JSON.stringify(data, (key, value) => (key && !/^\d+$/.test(key) && keys.add(key), value));
  assert.deepEqual([...keys].sort(), ["delayMs", "endsAt", "key", "label", "name", "next", "now", "number", "open", "pairs", "phases", "room", "startAt", "wait"]);
  assert.doesNotMatch(JSON.stringify(data), /@|https?:|scoring|project-/);
  // Nothing shows before the announced time.
  const early = await displayView(db, event, room, onDay("09:20"));
  assert.ok(early!.pairs.every((p) => !p.now && !p.next && !p.wait.length));
  assert.equal(await displayRoom(db, event.id, "nope"), null);
});

test("a judge opens only their own teams and announced finalists", async () => {
  const rows = await db.select().from(judgingVisits).where(eq(judgingVisits.kind, "general"));
  const of = (stationId: string) => rows.filter((r) => r.stationId === stationId).map((r) => r.projectId);
  const [mine] = of("pair-my370-a"); // Pair 7, judges 13 and 14.
  const [room] = of("pair-my370-b");
  const [other, final] = of("pair-my380-a");
  const open = (userId: string, projectId: string) => view("project", { userId }, `id=${projectId}`);
  assert.equal((await open("judge13", mine)).projectId, mine);
  for (const p of [room, other, final]) await refuses(open("judge13", p), /access/);

  // Sharing a selection grants names and Devpost links. Project details still require a seat.
  const second = of("pair-my370-b")[1];
  for (const id of [room, second])
    await db.update(judgingVisits).set({ status: "done" }).where(eq(judgingVisits.projectId, id));
  const selection = await view("picks", { userId: "judge15" });
  await act(db, "judge15", "pick.select", { roomId: selection.station.id, revision: 0, projectIds: [room, second] });
  const shared = await view("picks", { userId: "judge13" });
  assert.deepEqual(shared.selected, [room, second]);
  assert.equal(shared.judges.length, 6);
  await refuses(open("judge13", room), /access/);
  await refuses(open("judge19", room), /access/);

  // Taken off the pair: nothing but what they already judged.
  const [seat] = await db.select().from(judgingVisits).where(eq(judgingVisits.projectId, mine));
  await db.insert(judgingPanels).values({ visitId: seat.id, staffId: "judge:judge14" });
  for (const n of ["13", "14"]) await act(db, "lead", "staff.assign", { staffId: `judge:judge${n}`, stationId: null });
  await refuses(open("judge13", mine), /access/);
  assert.equal((await open("judge14", mine)).projectId, mine);

  // Confirmed finalists stay private until they are announced.
  await db.insert(judgingFinalists).values({ eventId: "rehearsal", seat: 1, projectId: final, rationale: "", confirmedBy: "Lead", confirmedAt: new Date() });
  await refuses(open("judge13", final), /access/);
  await db.insert(judgingReleases).values({ eventId: "rehearsal", key: "finalists", snapshot: [], releasedBy: "Lead", releasedAt: new Date() });
  assert.equal((await open("judge13", final)).projectId, final);
  await refuses(open("judge13", other), /access/);
});

test("a new sponsor code is returned once and never stored", async () => {
  const { code } = await act(db, "lead", "code.create", { sponsorId: "sponsor-photon", representative: "New rep", hours: 4 });
  assert.match(code, /^[2-9A-Z]{4}(-[2-9A-Z]{4}){2}$/);
  const { sql } = await import("drizzle-orm");
  const found = await db.execute(sql`SELECT 1 FROM "judgingReceipt" WHERE result::text LIKE ${`%${code}%`} UNION ALL SELECT 1 FROM "judgingAudit" WHERE detail::text LIKE ${`%${code}%`}`);
  assert.equal(found.rows.length, 0);
});

test("judges never see contacts, emails or each other's scores", async () => {
  const judge = JSON.stringify([
    await view("judge", { userId: "judge01" }),
    await view("project", { userId: "judge01" }, "id=project-001"),
    await view("volunteer", { userId: "timekeeper01" }),
  ]);
  assert.doesNotMatch(judge, /@rehearsal|416-555/);
});

test("teams see no schedule before the announced time", async () => {
  const event = (await getActiveEvent(db))!;
  const who = await principal({ userId: "team001a" });
  const at = (now: Date) => findView("today")!({ reader: db, event, who, now, params: new URLSearchParams() }) as Promise<any>;
  assert.equal((await at(onDay("09:29"))).itinerary, null);
  assert.equal((await at(onDay("09:30"))).itinerary.length, 1);
});

test("a tag only matches for the same audience, and other sites can't post", async () => {
  const req = (tag?: string) => new Request("http://localhost:3001/x", { headers: tag ? { "if-none-match": tag } : {} });
  const now = new Date();
  const answer = (tag: string | undefined, audience: string, data: unknown = { a: 1 }) =>
    snapshotResponse(req(tag), { audience, now, stamp: null, pass: null, build: async () => data });
  const first = await answer(undefined, "judge|a");
  const tag = first.headers.get("etag")!;
  assert.match(first.headers.get("cache-control")!, /no-store/);
  assert.equal((await answer(tag, "judge|a")).status, 304);
  assert.equal((await answer(tag, "judge|a", { a: 2 })).status, 200);
  assert.equal((await answer(tag, "judge|b")).status, 200);
  const post = (origin: string | null) =>
    new Request("http://localhost:3001/x", { method: "POST", body: "{}", headers: { host: "localhost:3001", "content-type": "application/json", ...(origin ? { origin } : {}) } });
  requireSameOrigin(post("http://localhost:3001"));
  for (const bad of ["http://evil.example", null]) assert.throws(() => requireSameOrigin(post(bad)));
});
