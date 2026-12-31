import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type {
  DraftFields,
  RosterEntry,
  RubricRow,
  ScoreMap,
  SubmissionPayload,
  TimerPhase,
  TrackQuestion,
} from "../judging/types";
import { users } from "./schema";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at("createdAt").notNull().defaultNow();

/** Instants are timestamptz. The app shows them in Toronto time. */
export const judgingEvents = pgTable(
  "judgingEvent",
  {
    id: id(),
    name: text("name").notNull(),
    active: boolean("active").notNull().default(true),
    isRehearsal: boolean("isRehearsal").notNull().default(false),
    // Rehearsal only. Added to the database clock to jump to a point in the day.
    clockOffsetMs: bigint("clockOffsetMs", { mode: "number" })
      .notNull().default(0),
    submissionOpensAt: at("submissionOpensAt").notNull(),
    submissionCutoffAt: at("submissionCutoffAt").notNull(),
    schedulePublishAt: at("schedulePublishAt").notNull(),
    judgingStartAt: at("judgingStartAt").notNull(),
    judgingEndAt: at("judgingEndAt").notNull(),
    recoveryEndAt: at("recoveryEndAt").notNull(),
    finalistsDueAt: at("finalistsDueAt").notNull(),
    finalsStartAt: at("finalsStartAt").notNull(),
    finalsEndAt: at("finalsEndAt").notNull(),
    finalsRoom: text("finalsRoom").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("judgingEvent_one_active")
      .on(t.active)
      .where(sql`${t.active}`),
    check(
      "judgingEvent_clock_rehearsal_only",
      sql`${t.isRehearsal} OR ${t.clockOffsetMs} = 0`,
    ),
  ],
);

const eventId = () =>
  text("eventId")
    .notNull()
    .references(() => judgingEvents.id);

/** One row per event. Every command that changes occupancy locks it. */
export const judgingScheduleState = pgTable("judgingScheduleState", {
  eventId: text("eventId").primaryKey(),
  revision: integer("revision").notNull().default(0),
  // draft: nothing booked. published: bookings are visible.
  status: text("status").$type<"draft" | "published">().notNull().default("draft"),
  startsAt: at("startsAt"),
  publishedAt: at("publishedAt"),
});

export const judgingRules = pgTable(
  "judgingRule",
  {
    eventId: eventId(),
    key: text("key").notNull(),
    version: integer("version").notNull(),
    value: jsonb("value").notNull(),
    approvedAt: at("approvedAt"),
    approvedBy: text("approvedBy"),
    createdBy: text("createdBy"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.key, t.version] })],
);

export const judgingRooms = pgTable(
  "judgingRoom",
  {
    id: id(),
    eventId: eventId(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    kind: text("kind").$type<"judging" | "sponsor">().notNull(),
    sortOrder: integer("sortOrder").notNull().default(0),
  },
  (t) => [uniqueIndex("judgingRoom_slug").on(t.eventId, t.slug)],
);

/** Measured walking time, one row per direction. */
export const judgingTravel = pgTable(
  "judgingTravel",
  {
    eventId: eventId(),
    fromRoomId: text("fromRoomId")
      .notNull()
      .references(() => judgingRooms.id),
    toRoomId: text("toRoomId")
      .notNull()
      .references(() => judgingRooms.id),
    seconds: integer("seconds").notNull(),
  },
  (t) => [primaryKey({ columns: [t.fromRoomId, t.toRoomId] })],
);

export const judgingSponsors = pgTable("judgingSponsor", {
  id: id(),
  eventId: eventId(),
  name: text("name").notNull(),
  sortOrder: integer("sortOrder").notNull().default(0),
});

export const judgingTracks = pgTable("judgingTrack", {
  id: id(),
  eventId: eventId(),
  sponsorId: text("sponsorId")
    .notNull()
    .references(() => judgingSponsors.id),
  name: text("name").notNull(),
  prize: text("prize").notNull().default(""),
  criteria: text("criteria").notNull().default(""),
  questions: jsonb("questions").$type<TrackQuestion[]>().notNull().default([]),
  visitSeconds: integer("visitSeconds").notNull().default(480),
  // reviewers: Hack Canada judges score with the partner's rubric.
  judgedBy: text("judgedBy").$type<"sponsor" | "reviewers">().notNull().default("sponsor"),
  rubric: jsonb("rubric").$type<RubricRow[]>().notNull().default([]),
  // Named party that must confirm before the winner can be announced.
  confirmBy: text("confirmBy"),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sortOrder").notNull().default(0),
});

/** A place a team visits: a judging pair in a room, or a sponsor table. */
export const judgingStations = pgTable("judgingStation", {
  id: id(),
  eventId: eventId(),
  roomId: text("roomId")
    .notNull()
    .references(() => judgingRooms.id),
  kind: text("kind").$type<"pair" | "sponsor">().notNull(),
  label: text("label").notNull(),
  sponsorId: text("sponsorId").references(() => judgingSponsors.id),
  active: boolean("active").notNull().default(true),
  opensAt: at("opensAt"),
  closesAt: at("closesAt"),
  sortOrder: integer("sortOrder").notNull().default(0),
});

/** Breaks. A null station applies to every station. */
export const judgingBlocks = pgTable("judgingBlock", {
  id: id(),
  eventId: eventId(),
  stationId: text("stationId").references(() => judgingStations.id),
  label: text("label").notNull(),
  startAt: at("startAt").notNull(),
  endAt: at("endAt").notNull(),
});

export type StaffKind = "lead" | "organizer" | "judge" | "reviewer" | "timekeeper";

/** Event grants. Portal roles never stand in for these. */
export const judgingStaff = pgTable(
  "judgingStaff",
  {
    id: id(),
    eventId: eventId(),
    kind: text("kind").$type<StaffKind>().notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    affiliation: text("affiliation").notNull().default(""),
    userId: text("userId").references(() => users.id, { onDelete: "set null" }),
    // Google subject bound on first entry. Judges cannot enter without it.
    googleSubject: text("googleSubject"),
    nameConfirmedAt: at("nameConfirmedAt"),
    checkedInAt: at("checkedInAt"),
    stationId: text("stationId").references(() => judgingStations.id),
    trackId: text("trackId").references(() => judgingTracks.id),
    revokedAt: at("revokedAt"),
    createdBy: text("createdBy"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("judgingStaff_active_grant")
      .on(t.eventId, t.email, t.kind, sql`coalesce(${t.trackId}, '')`)
      .where(sql`${t.revokedAt} IS NULL`),
    index("judgingStaff_user").on(t.userId),
  ],
);

/** A judge who must not see a project. */
export const judgingConflicts = pgTable(
  "judgingConflict",
  {
    eventId: eventId(),
    staffId: text("staffId")
      .notNull()
      .references(() => judgingStaff.id),
    projectId: text("projectId")
      .notNull()
      .references(() => judgingProjects.id),
    reason: text("reason").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.staffId, t.projectId] })],
);

export const judgingSponsorCodes = pgTable("judgingSponsorCode", {
  id: id(),
  eventId: eventId(),
  sponsorId: text("sponsorId")
    .notNull()
    .references(() => judgingSponsors.id),
  representative: text("representative").notNull(),
  codeHash: text("codeHash").notNull().unique(),
  expiresAt: at("expiresAt").notNull(),
  revokedAt: at("revokedAt"),
  createdBy: text("createdBy"),
  createdAt: createdAt(),
});

export const judgingSponsorSessions = pgTable("judgingSponsorSession", {
  id: id(),
  codeId: text("codeId")
    .notNull()
    .references(() => judgingSponsorCodes.id),
  tokenHash: text("tokenHash").notNull().unique(),
  expiresAt: at("expiresAt").notNull(),
  revokedAt: at("revokedAt"),
  createdAt: createdAt(),
});

export const judgingAttempts = pgTable("judgingAttempt", {
  key: text("key").primaryKey(),
  windowStart: at("windowStart").notNull(),
  count: integer("count").notNull(),
});

/** The competition roster. sourceTeamId is a note, never a foreign key. */
export const judgingProjects = pgTable(
  "judgingProject",
  {
    id: id(),
    eventId: eventId(),
    number: integer("number").notNull(),
    sourceTeamId: text("sourceTeamId"),
    status: text("status")
      .$type<"draft" | "submitted" | "withdrawn">()
      .notNull()
      .default("draft"),
    draft: jsonb("draft").$type<DraftFields>().notNull(),
    draftRevision: integer("draftRevision").notNull().default(0),
    submissionId: text("submissionId"),
    extraTravelSeconds: integer("extraTravelSeconds").notNull().default(0),
    // Shown on public screens in place of the project name when set.
    publicLabel: text("publicLabel"),
    createdAt: createdAt(),
    updatedAt: at("updatedAt").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("judgingProject_number").on(t.eventId, t.number)],
);

export const judgingMembers = pgTable(
  "judgingMember",
  {
    id: id(),
    eventId: eventId(),
    projectId: text("projectId")
      .notNull()
      .references(() => judgingProjects.id),
    userId: text("userId").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    // Null while an invite is waiting. Only joined members count.
    joinedAt: at("joinedAt"),
    removedAt: at("removedAt"),
    promoConsent: boolean("promoConsent").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("judgingMember_one_project")
      .on(t.eventId, t.userId)
      .where(sql`${t.joinedAt} IS NOT NULL AND ${t.removedAt} IS NULL`),
    index("judgingMember_project").on(t.projectId),
  ],
);

/** Immutable. A trigger rejects updates and deletes. */
export const judgingSubmissions = pgTable(
  "judgingSubmission",
  {
    id: id(),
    eventId: eventId(),
    projectId: text("projectId")
      .notNull()
      .references(() => judgingProjects.id),
    revision: integer("revision").notNull(),
    payload: jsonb("payload").$type<SubmissionPayload>().notNull(),
    roster: jsonb("roster").$type<RosterEntry[]>().notNull(),
    repoCheck: text("repoCheck").$type<"ok" | "unverified">().notNull(),
    submittedBy: text("submittedBy").notNull(),
    receivedAt: at("receivedAt").notNull(),
  },
  (t) => [uniqueIndex("judgingSubmission_revision").on(t.projectId, t.revision)],
);

/** Tracks entered by the current submission. */
export const judgingEntries = pgTable(
  "judgingEntry",
  {
    projectId: text("projectId")
      .notNull()
      .references(() => judgingProjects.id),
    trackId: text("trackId")
      .notNull()
      .references(() => judgingTracks.id),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.trackId] }),
    index("judgingEntry_track").on(t.trackId),
  ],
);

export const judgingDemoFixes = pgTable("judgingDemoFix", {
  id: id(),
  eventId: eventId(),
  projectId: text("projectId")
    .notNull()
    .references(() => judgingProjects.id),
  note: text("note").notNull(),
  url: text("url").notNull().default(""),
  createdBy: text("createdBy").notNull(),
  createdAt: createdAt(),
});

export type VisitStatus =
  | "booked"
  | "held"
  | "live"
  | "done"
  | "no_show"
  | "cancelled";

/**
 * One demo appointment. startAt/endAt reserve time; actualStartAt/actualEndAt
 * record what happened. Migration SQL adds deferrable exclusion constraints so
 * a team or station can never hold two overlapping booked or live visits.
 */
export const judgingVisits = pgTable(
  "judgingVisit",
  {
    id: id(),
    eventId: eventId(),
    projectId: text("projectId")
      .notNull()
      .references(() => judgingProjects.id),
    stationId: text("stationId")
      .notNull()
      .references(() => judgingStations.id),
    kind: text("kind").$type<"general" | "sponsor">().notNull(),
    trackId: text("trackId").references(() => judgingTracks.id),
    status: text("status").$type<VisitStatus>().notNull().default("booked"),
    startAt: at("startAt").notNull(),
    endAt: at("endAt").notNull(),
    // The time first promised to the team. Lateness is measured from it.
    promisedStartAt: at("promisedStartAt").notNull(),
    // The time in the last notice sent, so a few seconds of drift stays quiet.
    noticedStartAt: at("noticedStartAt").notNull(),
    holdReason: text("holdReason"),
    teamHereAt: at("teamHereAt"),
    checkedInAt: at("checkedInAt"),
    teamDoneAt: at("teamDoneAt"),
    actualStartAt: at("actualStartAt"),
    actualEndAt: at("actualEndAt"),
    revision: integer("revision").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: at("updatedAt").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("judgingVisit_one_general")
      .on(t.projectId)
      .where(sql`${t.kind} = 'general' AND ${t.status} IN ('booked','held','live','done')`),
    uniqueIndex("judgingVisit_one_per_track")
      .on(t.projectId, t.trackId)
      .where(sql`${t.kind} = 'sponsor' AND ${t.status} IN ('booked','held','live','done')`),
    uniqueIndex("judgingVisit_one_live")
      .on(t.stationId)
      .where(sql`${t.status} = 'live'`),
    index("judgingVisit_station").on(t.stationId, t.startAt),
    check("judgingVisit_span", sql`${t.endAt} > ${t.startAt}`),
  ],
);

export const judgingVisitRevisions = pgTable(
  "judgingVisitRevision",
  {
    visitId: text("visitId")
      .notNull()
      .references(() => judgingVisits.id),
    revision: integer("revision").notNull(),
    stationId: text("stationId").notNull(),
    status: text("status").$type<VisitStatus>().notNull(),
    startAt: at("startAt").notNull(),
    endAt: at("endAt").notNull(),
    cause: text("cause").notNull(),
    actor: text("actor").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.visitId, t.revision] })],
);

/** Judges present when a demo started. They owe it a scorecard. */
export const judgingPanels = pgTable(
  "judgingPanel",
  {
    visitId: text("visitId")
      .notNull()
      .references(() => judgingVisits.id),
    staffId: text("staffId")
      .notNull()
      .references(() => judgingStaff.id),
    excusedReason: text("excusedReason"),
  },
  (t) => [
    primaryKey({ columns: [t.visitId, t.staffId] }),
    index("judgingPanel_staff").on(t.staffId),
  ],
);

export const judgingTimers = pgTable("judgingTimer", {
  visitId: text("visitId")
    .primaryKey()
    .references(() => judgingVisits.id),
  startedAt: at("startedAt").notNull(),
  phases: jsonb("phases").$type<TimerPhase[]>().notNull(),
  extendedSeconds: integer("extendedSeconds").notNull().default(0),
  startedBy: text("startedBy").notNull(),
  endedAt: at("endedAt"),
});

/** What a sponsor asked for and what came of it. */
export const judgingRequests = pgTable(
  "judgingRequest",
  {
    id: id(),
    eventId: eventId(),
    trackId: text("trackId")
      .notNull()
      .references(() => judgingTracks.id),
    projectId: text("projectId")
      .notNull()
      .references(() => judgingProjects.id),
    status: text("status")
      .$type<"booked" | "waiting" | "closed">()
      .notNull(),
    visitId: text("visitId").references(() => judgingVisits.id),
    reason: text("reason").notNull().default(""),
    requestedBy: text("requestedBy").notNull(),
    resolvedBy: text("resolvedBy"),
    createdAt: createdAt(),
    updatedAt: at("updatedAt").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("judgingRequest_pair").on(t.trackId, t.projectId)],
);

export const judgingIssues = pgTable(
  "judgingIssue",
  {
    id: id(),
    eventId: eventId(),
    kind: text("kind").$type<"help" | "conflict" | "no_show">().notNull(),
    projectId: text("projectId").references(() => judgingProjects.id),
    visitId: text("visitId").references(() => judgingVisits.id),
    stationId: text("stationId").references(() => judgingStations.id),
    note: text("note").notNull(),
    raisedBy: text("raisedBy").notNull(),
    createdAt: createdAt(),
    disposition: text("disposition"),
    resolution: text("resolution"),
    resolvedBy: text("resolvedBy"),
    resolvedAt: at("resolvedAt"),
  },
  (t) => [index("judgingIssue_open").on(t.eventId, t.resolvedAt)],
);

/** rubric is "general" or a track id. */
export const judgingScorecards = pgTable(
  "judgingScorecard",
  {
    id: id(),
    eventId: eventId(),
    projectId: text("projectId")
      .notNull()
      .references(() => judgingProjects.id),
    staffId: text("staffId")
      .notNull()
      .references(() => judgingStaff.id),
    rubric: text("rubric").notNull(),
    ruleVersion: integer("ruleVersion").notNull().default(0),
    scores: jsonb("scores").$type<ScoreMap>().notNull(),
    strength: text("strength").notNull().default(""),
    suggestion: text("suggestion").notNull().default(""),
    privateNote: text("privateNote").notNull().default(""),
    status: text("status").$type<"draft" | "submitted">().notNull(),
    revision: integer("revision").notNull(),
    // Set when an organizer typed it in from a numbered paper sheet.
    paperSheet: text("paperSheet"),
    submittedAt: at("submittedAt"),
    updatedAt: at("updatedAt").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("judgingScorecard_one").on(t.projectId, t.staffId, t.rubric),
  ],
);

/** How many times each topic changed. See lib/judging/live/topics.ts. */
export const judgingVersions = pgTable(
  "judgingVersion",
  {
    eventId: text("eventId").notNull(),
    topic: text("topic").notNull(),
    version: integer("version").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.topic] })],
);

/** Result of every accepted command, so a retry returns the first answer. */
export const judgingReceipts = pgTable(
  "judgingReceipt",
  {
    eventId: text("eventId").notNull(),
    actor: text("actor").notNull(),
    opId: text("opId").notNull(),
    command: text("command").notNull(),
    payloadHash: text("payloadHash").notNull(),
    result: jsonb("result"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.actor, t.opId] })],
);

/** One shared selection. Approvals belong to this exact revision. */
export const judgingRoomSelections = pgTable("judgingRoomSelection", {
  roomId: text("roomId").primaryKey().references(() => judgingRooms.id),
  projectIds: jsonb("projectIds").$type<string[]>().notNull(),
  approvals: jsonb("approvals").$type<string[]>().notNull(),
  revision: integer("revision").notNull(),
});

/** Historical nominations from the retired pair vote. */
export const judgingNominations = pgTable(
  "judgingNomination",
  {
    staffId: text("staffId")
      .primaryKey()
      .references(() => judgingStaff.id),
    eventId: eventId(),
    stationId: text("stationId")
      .notNull()
      .references(() => judgingStations.id),
    projectId: text("projectId")
      .notNull()
      .references(() => judgingProjects.id),
    agreedId: text("agreedId").references(() => judgingProjects.id),
    createdAt: createdAt(),
    updatedAt: at("updatedAt").notNull().defaultNow(),
  },
  (t) => [index("judgingNomination_station").on(t.stationId)],
);

/** Historical room votes. */
export const judgingRoomVotes = pgTable("judgingRoomVote", {
  stationId: text("stationId")
    .primaryKey()
    .references(() => judgingStations.id),
  eventId: eventId(),
  roomId: text("roomId")
    .notNull()
    .references(() => judgingRooms.id),
  projectId: text("projectId")
    .notNull()
    .references(() => judgingProjects.id),
  staffId: text("staffId").notNull(),
  updatedAt: at("updatedAt").notNull().defaultNow(),
});

export const judgingFinalists = pgTable(
  "judgingFinalist",
  {
    eventId: eventId(),
    seat: integer("seat").notNull(),
    projectId: text("projectId")
      .notNull()
      .references(() => judgingProjects.id),
    roomId: text("roomId").references(() => judgingRooms.id),
    rationale: text("rationale").notNull().default(""),
    confirmedBy: text("confirmedBy").notNull(),
    confirmedAt: at("confirmedAt").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.eventId, t.seat] }),
    uniqueIndex("judgingFinalist_project").on(t.eventId, t.projectId),
    check("judgingFinalist_seat", sql`${t.seat} > 0`),
  ],
);

export const judgingBallots = pgTable(
  "judgingBallot",
  {
    eventId: eventId(),
    stationId: text("stationId")
      .notNull()
      .references(() => judgingStations.id),
    ranking: jsonb("ranking").$type<string[]>().notNull(),
    excusedReason: text("excusedReason"),
    submittedBy: text("submittedBy").notNull(),
    revision: integer("revision").notNull().default(1),
    updatedAt: at("updatedAt").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.stationId] })],
);

/** An order chosen by a lead for teams the ballots left level. */
export const judgingTieBreaks = pgTable("judgingTieBreak", {
  id: id(),
  eventId: eventId(),
  order: jsonb("order").$type<string[]>().notNull(),
  reason: text("reason").notNull(),
  decidedBy: text("decidedBy").notNull(),
  createdAt: createdAt(),
});

export const judgingSponsorRatings = pgTable(
  "judgingSponsorRating",
  {
    trackId: text("trackId")
      .notNull()
      .references(() => judgingTracks.id),
    projectId: text("projectId")
      .notNull()
      .references(() => judgingProjects.id),
    rating: integer("rating"),
    note: text("note").notNull().default(""),
    shortlisted: boolean("shortlisted").notNull().default(false),
    updatedBy: text("updatedBy").notNull(),
    updatedAt: at("updatedAt").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.trackId, t.projectId] }),
    check(
      "judgingSponsorRating_range",
      sql`${t.rating} IS NULL OR ${t.rating} BETWEEN 1 AND 10`,
    ),
  ],
);

export const judgingSponsorDecisions = pgTable("judgingSponsorDecision", {
  trackId: text("trackId")
    .primaryKey()
    .references(() => judgingTracks.id),
  eventId: eventId(),
  ranking: jsonb("ranking").$type<string[]>().notNull(),
  prize: text("prize").notNull().default(""),
  delivery: text("delivery").notNull().default(""),
  confirmedAt: at("confirmedAt"),
  confirmedBy: text("confirmedBy"),
  // Outside confirmation, such as Tencent's, with where it can be found.
  partnerConfirmedAt: at("partnerConfirmedAt"),
  partnerReference: text("partnerReference"),
  partnerRecordedBy: text("partnerRecordedBy"),
  updatedAt: at("updatedAt").notNull().defaultNow(),
});

/** Published results. key is "finalists", "placements", "feedback" or a track id. */
export const judgingReleases = pgTable(
  "judgingRelease",
  {
    eventId: eventId(),
    key: text("key").notNull(),
    snapshot: jsonb("snapshot").notNull(),
    releasedBy: text("releasedBy").notNull(),
    releasedAt: at("releasedAt").notNull(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.key] })],
);

export const judgingNotices = pgTable(
  "judgingNotice",
  {
    id: id(),
    eventId: eventId(),
    // Exactly one of these names who sees it.
    projectId: text("projectId").references(() => judgingProjects.id),
    stationId: text("stationId").references(() => judgingStations.id),
    visitId: text("visitId").references(() => judgingVisits.id),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("judgingNotice_project").on(t.projectId, t.createdAt),
    index("judgingNotice_station").on(t.stationId, t.createdAt),
  ],
);

export const judgingAudit = pgTable(
  "judgingAudit",
  {
    id: id(),
    eventId: text("eventId").notNull(),
    actor: text("actor").notNull(),
    actorName: text("actorName").notNull(),
    action: text("action").notNull(),
    entityId: text("entityId"),
    detail: jsonb("detail"),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (t) => [index("judgingAudit_event").on(t.eventId, t.createdAt)],
);
