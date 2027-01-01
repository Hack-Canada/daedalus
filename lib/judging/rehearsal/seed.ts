import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";

import {
  eventConfig,
  judgingEntries,
  judgingEvents,
  judgingMembers,
  judgingProjects,
  judgingRooms,
  judgingScheduleState,
  judgingSponsorCodes,
  judgingSponsors,
  judgingStaff,
  judgingStations,
  judgingSubmissions,
  judgingTracks,
  judgingTravel,
  teamMembers,
  teams,
  users,
} from "@/lib/db/schema";

import { letters } from "../commands/setup";
import type { Db } from "../principal";
import { hashSecret, normalizeCode } from "../secrets";
import { fromToronto } from "../time";
import type { DraftFields, SubmissionPayload } from "../types";
import {
  address,
  ORGS,
  pad,
  personName,
  projectFor,
  REHEARSAL_PASSWORD,
  rehearsalCode,
  teamSize,
} from "./data";
import { requireRehearsalDatabase } from "./marker";

export const DAY = "2027-01-10";
export const onDay = (clock: string) => fromToronto(`${DAY}T${clock.padStart(5, "0")}`);

export type SeedOptions = {
  teams: number;
  /** Pairs per room, such as [3, 3, 3, 3] or an uneven [3, 3, 3, 2]. */
  pairs: number[];
  /** Leave this many projects as unfinished drafts. */
  drafts: number;
};

const chunk = <T>(rows: T[], size = 500) =>
  Array.from({ length: Math.ceil(rows.length / size) }, (_, i) =>
    rows.slice(i * size, (i + 1) * size),
  );

/** Empties a marked rehearsal database and fills it with synthetic people. */
export async function seedRehearsal(db: Db, options: SeedOptions) {
  await requireRehearsalDatabase(db);
  if (options.teams > 300) throw new Error("There are 300 synthetic projects at most.");
  // TRUNCATE skips the row triggers that protect submissions and history.
  await db.execute(sql`
    DO $$ DECLARE names text; BEGIN
      SELECT string_agg(format('%I.%I', schemaname, tablename), ', ') INTO names
      FROM pg_tables WHERE schemaname = 'public';
      EXECUTE 'TRUNCATE ' || names || ' CASCADE';
    END $$`);

  const password = await bcrypt.hash(REHEARSAL_PASSWORD, 4);
  const verified = new Date();
  const user = (id: string, name: string, role: string) => ({
    id,
    name,
    email: address(id),
    password,
    role,
    emailVerified: verified,
    applicationStatus: role === "hacker" ? "accepted" : "not_applied",
  });

  await db.insert(eventConfig).values({
    id: "default",
    phase: "during-event",
    registrationOpen: onDay("00:00"),
    registrationClose: onDay("00:01"),
    eventStart: onDay("00:02"),
    eventEnd: onDay("23:00"),
  });
  const eventId = "rehearsal";
  await db.insert(judgingEvents).values({
    id: eventId,
    name: "Hack Canada 2027 rehearsal",
    isRehearsal: true,
    submissionOpensAt: onDay("00:00"),
    submissionCutoffAt: onDay("08:30"),
    schedulePublishAt: onDay("09:30"),
    judgingStartAt: onDay("10:00"),
    judgingEndAt: onDay("12:30"),
    recoveryEndAt: onDay("13:15"),
    finalistsDueAt: onDay("14:00"),
    finalsStartAt: onDay("14:30"),
    finalsEndAt: onDay("15:30"),
    finalsRoom: "MY380",
  });
  await db.insert(judgingScheduleState).values({ eventId });

  // Rooms, pairs, tables and measured walks.
  const roomNames = ["MY350", "MY360", "MY370", "MY380"].slice(0, options.pairs.length);
  const rooms = [
    ...roomNames.map((name, i) => ({
      id: `room-${name.toLowerCase()}`,
      eventId,
      slug: name.toLowerCase(),
      name,
      kind: "judging" as const,
      sortOrder: i,
    })),
    {
      id: "room-sponsors",
      eventId,
      slug: "sponsor-hall",
      name: "Sponsor hall",
      kind: "sponsor" as const,
      sortOrder: 9,
    },
  ];
  await db.insert(judgingRooms).values(rooms);
  await db.insert(judgingTravel).values(
    rooms.flatMap((from, i) =>
      rooms
        .map((to, j) => ({
          eventId,
          fromRoomId: from.id,
          toRoomId: to.id,
          // Up the stairs to the judging floor takes longer than down.
          seconds:
            to.kind === "sponsor" ? 180 : from.kind === "sponsor" ? 240 : 60 + 30 * Math.abs(i - j),
          same: i === j,
        }))
        .filter((leg) => !leg.same)
        .map(({ same: _same, ...leg }) => leg),
    ),
  );

  const sponsors = ["Photon", "Typesense", "Northwind Cloud", "Tencent"].map(
    (name, i) => ({
      id: `sponsor-${name.toLowerCase().split(" ")[0]}`,
      eventId,
      name,
      sortOrder: i,
    }),
  );
  await db.insert(judgingSponsors).values(sponsors);
  const pairs = options.pairs.flatMap((n, room) =>
    Array.from({ length: n }, (_, i) => ({
      id: `pair-${roomNames[room].toLowerCase()}-${letters(i).toLowerCase()}`,
      eventId,
      roomId: rooms[room].id,
      kind: "pair" as const,
      label: `Pair ${letters(i)}`,
      sortOrder: room * 10 + i,
    })),
  );
  await db.insert(judgingStations).values(pairs);
  await db.insert(judgingStations).values(
    sponsors.map((s, i) => ({
      id: `table-${i + 1}`,
      eventId,
      roomId: "room-sponsors",
      kind: "sponsor" as const,
      sponsorId: s.id,
      label: `Table ${i + 1}`,
      sortOrder: 100 + i,
    })),
  );
  const question = (id: string, label: string, required = true) => ({ id, label, required });
  const tracks = [
    {
      id: "track-photon",
      sponsorId: "sponsor-photon",
      name: "Best use of Photon",
      prize: "Four mechanical keyboards",
      criteria: "Photon does real work in the project. The integration is original and holds up in a live demo.",
      questions: [question("how", "How does your project use Photon?"), question("hard", "What was hard about it?", false)],
    },
    {
      id: "track-typesense",
      sponsorId: "sponsor-typesense",
      name: "Best search with Typesense",
      prize: "$1,000 split across the team",
      criteria: "Search is central to the product, fast, and tolerant of messy queries.",
      questions: [question("how", "What do people search for, and how is it indexed?")],
    },
    {
      id: "track-northwind-data",
      sponsorId: "sponsor-northwind",
      name: "Northwind data prize",
      prize: "Cloud credits",
      criteria: "A thoughtful use of a public data set.",
      questions: [question("data", "Which data set did you use?")],
    },
    {
      id: "track-northwind-green",
      sponsorId: "sponsor-northwind",
      name: "Northwind climate prize",
      prize: "Cloud credits",
      criteria: "A measurable effect on energy or waste.",
      questions: [],
    },
    {
      id: "track-workbuddy",
      sponsorId: "sponsor-tencent",
      name: "Tencent WorkBuddy challenge",
      prize: "To be confirmed by Tencent",
      criteria: "Scored by Hack Canada reviewers with Tencent's rubric.",
      questions: [question("how", "How does WorkBuddy fit into your project?")],
      judgedBy: "reviewers" as const,
      confirmBy: "Tencent",
      rubric: [
        { key: "usefulness", label: "Usefulness at work", weight: 40 },
        { key: "integration", label: "WorkBuddy integration", weight: 35 },
        { key: "polish", label: "Polish", weight: 25 },
      ],
    },
  ].map((t, sortOrder) => ({ ...t, eventId, sortOrder }));
  await db.insert(judgingTracks).values(tracks);
  await db.insert(judgingSponsorCodes).values(
    sponsors.map((s) => ({
      eventId,
      sponsorId: s.id,
      representative: `${s.name} rep`,
      codeHash: hashSecret(normalizeCode(rehearsalCode(s.name))),
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    })),
  );

  // Staff. Judges hold a seeded stand-in for the Google subject, which only a
  // local rehearsal accepts.
  const staff: (typeof judgingStaff.$inferInsert)[] = [];
  const staffUsers: ReturnType<typeof user>[] = [];
  const grant = (
    id: string,
    name: string,
    row: Omit<typeof judgingStaff.$inferInsert, "eventId" | "name" | "email">,
  ) => {
    if (!staffUsers.some((u) => u.id === id)) staffUsers.push(user(id, name, "unassigned"));
    staff.push({ id: `${row.kind}:${id}`, eventId, name, email: address(id), userId: id, ...row });
  };
  grant("lead", "Robin Lead", { kind: "lead" });
  grant("organizer", "Sam Organizer", { kind: "organizer" });
  pairs.forEach((pair, i) => {
    for (const seat of [0, 1]) {
      const n = i * 2 + seat;
      const id = `judge${pad(n + 1, 2)}`;
      grant(id, personName(n * 7 + 3), {
        kind: "judge",
        affiliation: ORGS[(n + seat) % ORGS.length],
        stationId: pair.id,
        googleSubject: `rehearsal:${id}`,
        checkedInAt: verified,
        // The first pair confirms its own names, to exercise that step.
        nameConfirmedAt: i === 0 ? null : verified,
      });
    }
    grant(`timekeeper${pad(i + 1, 2)}`, personName(i * 5 + 11), {
      kind: "timekeeper",
      stationId: pair.id,
    });
  });
  for (const n of [1, 2])
    grant(`reviewer${pad(n, 2)}`, personName(n * 13), {
      kind: "reviewer",
      trackId: "track-workbuddy",
      googleSubject: `rehearsal:reviewer${pad(n, 2)}`,
      nameConfirmedAt: verified,
    });

  const people: ReturnType<typeof user>[] = [];
  const portalTeams: (typeof teams.$inferInsert)[] = [];
  const portalMembers: (typeof teamMembers.$inferInsert)[] = [];
  const projects: (typeof judgingProjects.$inferInsert)[] = [];
  const members: (typeof judgingMembers.$inferInsert)[] = [];
  const submissions: (typeof judgingSubmissions.$inferInsert)[] = [];
  const entries: (typeof judgingEntries.$inferInsert)[] = [];
  let person = 0;
  for (let i = 0; i < options.teams; i++) {
    const n = pad(i + 1);
    const size = teamSize(i);
    const mine = Array.from({ length: size }, (_, m) =>
      user(`team${n}${"abcd"[m]}`, personName(person++), "hacker"),
    );
    people.push(...mine);
    const sourceTeamId = size > 1 ? `portal-team-${n}` : null;
    if (sourceTeamId) {
      portalTeams.push({ id: sourceTeamId, name: `Team ${n}`, inviteToken: `rehearsal-${n}`, createdBy: mine[0].id });
      portalMembers.push(...mine.map((u) => ({ teamId: sourceTeamId, userId: u.id })));
    }
    const isDraft = i >= options.teams - options.drafts;
    const entered = tracks.filter((_, t) => [i % 2 === 0, i % 3 === 0, i % 7 === 0, i % 11 === 0, i % 5 === 0][t]);
    const draft: DraftFields = {
      ...projectFor(i),
      contact: { name: mine[0].name, email: mine[0].email, phone: `416-555-${pad(i, 4)}` },
      trackIds: entered.map((t) => t.id),
      answers: Object.fromEntries(
        entered.map((t) => [
          t.id,
          Object.fromEntries(t.questions.map((q) => [q.id, `It handles the part people touch most. Team ${n} can show it live.`])),
        ]),
      ),
      ...(isDraft ? { demoUrl: "", writeUp: "" } : {}),
    };
    const id = `project-${n}`;
    projects.push({
      id,
      eventId,
      number: i + 1,
      sourceTeamId,
      status: isDraft ? "draft" : "submitted",
      draft,
      draftRevision: 1,
      submissionId: isDraft ? null : `submission-${n}`,
      // One team needs longer to get between rooms.
      extraTravelSeconds: i === 17 ? 180 : 0,
    });
    members.push(
      ...mine.map((u) => ({ eventId, projectId: id, userId: u.id, name: u.name, email: u.email, joinedAt: onDay("00:10") })),
    );
    if (isDraft) continue;
    const payload: SubmissionPayload = {
      ...draft,
      tracks: entered.map((t) => ({ id: t.id, name: t.name, sponsor: sponsors.find((s) => s.id === t.sponsorId)!.name })),
    };
    submissions.push({
      id: `submission-${n}`,
      eventId,
      projectId: id,
      revision: 1,
      payload,
      roster: mine.map((u) => ({ userId: u.id, name: u.name, email: u.email })),
      repoCheck: i % 60 === 59 ? "unverified" : "ok",
      submittedBy: mine[0].name,
      receivedAt: new Date(onDay("06:00").getTime() + i * 20_000),
    });
    entries.push(...entered.map((t) => ({ projectId: id, trackId: t.id })));
  }
  // Two confirmed hackers with no project, for trying a submission from scratch.
  people.push(user("newhacker1", "Jules Starter", "hacker"), user("newhacker2", "Ren Starter", "hacker"));
  portalTeams.push({ id: "portal-team-new", name: "Fresh Start", inviteToken: "rehearsal-new", createdBy: "newhacker1" });
  portalMembers.push(
    { teamId: "portal-team-new", userId: "newhacker1" },
    { teamId: "portal-team-new", userId: "newhacker2" },
  );

  for (const rows of chunk([...staffUsers, ...people])) await db.insert(users).values(rows);
  await db.insert(judgingStaff).values(staff);
  for (const rows of chunk(portalTeams)) await db.insert(teams).values(rows);
  for (const rows of chunk(portalMembers)) await db.insert(teamMembers).values(rows);
  for (const rows of chunk(projects)) await db.insert(judgingProjects).values(rows);
  for (const rows of chunk(members)) await db.insert(judgingMembers).values(rows);
  for (const rows of chunk(submissions, 200)) await db.insert(judgingSubmissions).values(rows);
  for (const rows of chunk(entries)) await db.insert(judgingEntries).values(rows);
  return {
    teams: projects.length,
    submitted: submissions.length,
    hackers: people.length,
    judges: pairs.length * 2,
    pairs: pairs.length,
    entries: entries.length,
  };
}
