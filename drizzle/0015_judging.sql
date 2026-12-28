CREATE TABLE "judgingAttempt" (
	"key" text PRIMARY KEY NOT NULL,
	"windowStart" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingAudit" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"actor" text NOT NULL,
	"actorName" text NOT NULL,
	"action" text NOT NULL,
	"entityId" text,
	"detail" jsonb,
	"reason" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingBallot" (
	"eventId" text NOT NULL,
	"stationId" text NOT NULL,
	"ranking" jsonb NOT NULL,
	"excusedReason" text,
	"submittedBy" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judgingBallot_eventId_stationId_pk" PRIMARY KEY("eventId","stationId")
);
--> statement-breakpoint
CREATE TABLE "judgingBlock" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"stationId" text,
	"label" text NOT NULL,
	"startAt" timestamp with time zone NOT NULL,
	"endAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingConflict" (
	"eventId" text NOT NULL,
	"staffId" text NOT NULL,
	"projectId" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judgingConflict_staffId_projectId_pk" PRIMARY KEY("staffId","projectId")
);
--> statement-breakpoint
CREATE TABLE "judgingDemoFix" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"projectId" text NOT NULL,
	"note" text NOT NULL,
	"url" text DEFAULT '' NOT NULL,
	"createdBy" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingEntry" (
	"projectId" text NOT NULL,
	"trackId" text NOT NULL,
	CONSTRAINT "judgingEntry_projectId_trackId_pk" PRIMARY KEY("projectId","trackId")
);
--> statement-breakpoint
CREATE TABLE "judgingEvent" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"isRehearsal" boolean DEFAULT false NOT NULL,
	"clockOffsetMs" bigint DEFAULT 0 NOT NULL,
	"submissionOpensAt" timestamp with time zone NOT NULL,
	"submissionCutoffAt" timestamp with time zone NOT NULL,
	"schedulePublishAt" timestamp with time zone NOT NULL,
	"judgingStartAt" timestamp with time zone NOT NULL,
	"judgingEndAt" timestamp with time zone NOT NULL,
	"recoveryEndAt" timestamp with time zone NOT NULL,
	"finalistsDueAt" timestamp with time zone NOT NULL,
	"finalsStartAt" timestamp with time zone NOT NULL,
	"finalsEndAt" timestamp with time zone NOT NULL,
	"finalsRoom" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judgingEvent_clock_rehearsal_only" CHECK ("judgingEvent"."isRehearsal" OR "judgingEvent"."clockOffsetMs" = 0)
);
--> statement-breakpoint
CREATE TABLE "judgingFinalist" (
	"eventId" text NOT NULL,
	"seat" integer NOT NULL,
	"projectId" text NOT NULL,
	"roomId" text,
	"rationale" text DEFAULT '' NOT NULL,
	"confirmedBy" text NOT NULL,
	"confirmedAt" timestamp with time zone NOT NULL,
	CONSTRAINT "judgingFinalist_eventId_seat_pk" PRIMARY KEY("eventId","seat"),
	CONSTRAINT "judgingFinalist_seat" CHECK ("judgingFinalist"."seat" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "judgingIssue" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"kind" text NOT NULL,
	"projectId" text,
	"visitId" text,
	"stationId" text,
	"note" text NOT NULL,
	"raisedBy" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"disposition" text,
	"resolution" text,
	"resolvedBy" text,
	"resolvedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "judgingMember" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"projectId" text NOT NULL,
	"userId" text,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"joinedAt" timestamp with time zone,
	"removedAt" timestamp with time zone,
	"promoConsent" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingNomination" (
	"staffId" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"stationId" text NOT NULL,
	"projectId" text NOT NULL,
	"agreedId" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingNotice" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"projectId" text,
	"stationId" text,
	"visitId" text,
	"body" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingPanel" (
	"visitId" text NOT NULL,
	"staffId" text NOT NULL,
	"excusedReason" text,
	CONSTRAINT "judgingPanel_visitId_staffId_pk" PRIMARY KEY("visitId","staffId")
);
--> statement-breakpoint
CREATE TABLE "judgingProject" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"number" integer NOT NULL,
	"sourceTeamId" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"draft" jsonb NOT NULL,
	"draftRevision" integer DEFAULT 0 NOT NULL,
	"submissionId" text,
	"extraTravelSeconds" integer DEFAULT 0 NOT NULL,
	"publicLabel" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingReceipt" (
	"eventId" text NOT NULL,
	"actor" text NOT NULL,
	"opId" text NOT NULL,
	"command" text NOT NULL,
	"payloadHash" text NOT NULL,
	"result" jsonb,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judgingReceipt_eventId_actor_opId_pk" PRIMARY KEY("eventId","actor","opId")
);
--> statement-breakpoint
CREATE TABLE "judgingRelease" (
	"eventId" text NOT NULL,
	"key" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"releasedBy" text NOT NULL,
	"releasedAt" timestamp with time zone NOT NULL,
	CONSTRAINT "judgingRelease_eventId_key_pk" PRIMARY KEY("eventId","key")
);
--> statement-breakpoint
CREATE TABLE "judgingRequest" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"trackId" text NOT NULL,
	"projectId" text NOT NULL,
	"status" text NOT NULL,
	"visitId" text,
	"reason" text DEFAULT '' NOT NULL,
	"requestedBy" text NOT NULL,
	"resolvedBy" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingRoomVote" (
	"stationId" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"roomId" text NOT NULL,
	"projectId" text NOT NULL,
	"staffId" text NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingRoom" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingRule" (
	"eventId" text NOT NULL,
	"key" text NOT NULL,
	"version" integer NOT NULL,
	"value" jsonb NOT NULL,
	"approvedAt" timestamp with time zone,
	"approvedBy" text,
	"createdBy" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judgingRule_eventId_key_version_pk" PRIMARY KEY("eventId","key","version")
);
--> statement-breakpoint
CREATE TABLE "judgingScheduleState" (
	"eventId" text PRIMARY KEY NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"startsAt" timestamp with time zone,
	"publishedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "judgingScorecard" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"projectId" text NOT NULL,
	"staffId" text NOT NULL,
	"rubric" text NOT NULL,
	"ruleVersion" integer DEFAULT 0 NOT NULL,
	"scores" jsonb NOT NULL,
	"strength" text DEFAULT '' NOT NULL,
	"suggestion" text DEFAULT '' NOT NULL,
	"privateNote" text DEFAULT '' NOT NULL,
	"status" text NOT NULL,
	"revision" integer NOT NULL,
	"paperSheet" text,
	"submittedAt" timestamp with time zone,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingSponsorCode" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"sponsorId" text NOT NULL,
	"representative" text NOT NULL,
	"codeHash" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"revokedAt" timestamp with time zone,
	"createdBy" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judgingSponsorCode_codeHash_unique" UNIQUE("codeHash")
);
--> statement-breakpoint
CREATE TABLE "judgingSponsorDecision" (
	"trackId" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"ranking" jsonb NOT NULL,
	"prize" text DEFAULT '' NOT NULL,
	"delivery" text DEFAULT '' NOT NULL,
	"confirmedAt" timestamp with time zone,
	"confirmedBy" text,
	"partnerConfirmedAt" timestamp with time zone,
	"partnerReference" text,
	"partnerRecordedBy" text,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingSponsorRating" (
	"trackId" text NOT NULL,
	"projectId" text NOT NULL,
	"rating" integer,
	"note" text DEFAULT '' NOT NULL,
	"shortlisted" boolean DEFAULT false NOT NULL,
	"updatedBy" text NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judgingSponsorRating_trackId_projectId_pk" PRIMARY KEY("trackId","projectId"),
	CONSTRAINT "judgingSponsorRating_range" CHECK ("judgingSponsorRating"."rating" IS NULL OR "judgingSponsorRating"."rating" BETWEEN 1 AND 10)
);
--> statement-breakpoint
CREATE TABLE "judgingSponsorSession" (
	"id" text PRIMARY KEY NOT NULL,
	"codeId" text NOT NULL,
	"tokenHash" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"revokedAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judgingSponsorSession_tokenHash_unique" UNIQUE("tokenHash")
);
--> statement-breakpoint
CREATE TABLE "judgingSponsor" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"name" text NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingStaff" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"affiliation" text DEFAULT '' NOT NULL,
	"userId" text,
	"googleSubject" text,
	"nameConfirmedAt" timestamp with time zone,
	"checkedInAt" timestamp with time zone,
	"stationId" text,
	"trackId" text,
	"revokedAt" timestamp with time zone,
	"createdBy" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingStation" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"roomId" text NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"sponsorId" text,
	"active" boolean DEFAULT true NOT NULL,
	"opensAt" timestamp with time zone,
	"closesAt" timestamp with time zone,
	"sortOrder" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingSubmission" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"projectId" text NOT NULL,
	"revision" integer NOT NULL,
	"payload" jsonb NOT NULL,
	"roster" jsonb NOT NULL,
	"repoCheck" text NOT NULL,
	"submittedBy" text NOT NULL,
	"receivedAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingTieBreak" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"order" jsonb NOT NULL,
	"reason" text NOT NULL,
	"decidedBy" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingTimer" (
	"visitId" text PRIMARY KEY NOT NULL,
	"startedAt" timestamp with time zone NOT NULL,
	"phases" jsonb NOT NULL,
	"extendedSeconds" integer DEFAULT 0 NOT NULL,
	"startedBy" text NOT NULL,
	"endedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "judgingTrack" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"sponsorId" text NOT NULL,
	"name" text NOT NULL,
	"prize" text DEFAULT '' NOT NULL,
	"criteria" text DEFAULT '' NOT NULL,
	"questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"visitSeconds" integer DEFAULT 480 NOT NULL,
	"judgedBy" text DEFAULT 'sponsor' NOT NULL,
	"rubric" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"confirmBy" text,
	"active" boolean DEFAULT true NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "judgingTravel" (
	"eventId" text NOT NULL,
	"fromRoomId" text NOT NULL,
	"toRoomId" text NOT NULL,
	"seconds" integer NOT NULL,
	CONSTRAINT "judgingTravel_fromRoomId_toRoomId_pk" PRIMARY KEY("fromRoomId","toRoomId")
);
--> statement-breakpoint
CREATE TABLE "judgingVisitRevision" (
	"visitId" text NOT NULL,
	"revision" integer NOT NULL,
	"stationId" text NOT NULL,
	"status" text NOT NULL,
	"startAt" timestamp with time zone NOT NULL,
	"endAt" timestamp with time zone NOT NULL,
	"cause" text NOT NULL,
	"actor" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judgingVisitRevision_visitId_revision_pk" PRIMARY KEY("visitId","revision")
);
--> statement-breakpoint
CREATE TABLE "judgingVisit" (
	"id" text PRIMARY KEY NOT NULL,
	"eventId" text NOT NULL,
	"projectId" text NOT NULL,
	"stationId" text NOT NULL,
	"kind" text NOT NULL,
	"trackId" text,
	"status" text DEFAULT 'booked' NOT NULL,
	"startAt" timestamp with time zone NOT NULL,
	"endAt" timestamp with time zone NOT NULL,
	"promisedStartAt" timestamp with time zone NOT NULL,
	"noticedStartAt" timestamp with time zone NOT NULL,
	"holdReason" text,
	"teamHereAt" timestamp with time zone,
	"checkedInAt" timestamp with time zone,
	"teamDoneAt" timestamp with time zone,
	"actualStartAt" timestamp with time zone,
	"actualEndAt" timestamp with time zone,
	"revision" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "judgingVisit_span" CHECK ("judgingVisit"."endAt" > "judgingVisit"."startAt")
);
--> statement-breakpoint
ALTER TABLE "judgingBallot" ADD CONSTRAINT "judgingBallot_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingBallot" ADD CONSTRAINT "judgingBallot_stationId_judgingStation_id_fk" FOREIGN KEY ("stationId") REFERENCES "public"."judgingStation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingBlock" ADD CONSTRAINT "judgingBlock_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingBlock" ADD CONSTRAINT "judgingBlock_stationId_judgingStation_id_fk" FOREIGN KEY ("stationId") REFERENCES "public"."judgingStation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingConflict" ADD CONSTRAINT "judgingConflict_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingConflict" ADD CONSTRAINT "judgingConflict_staffId_judgingStaff_id_fk" FOREIGN KEY ("staffId") REFERENCES "public"."judgingStaff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingConflict" ADD CONSTRAINT "judgingConflict_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingDemoFix" ADD CONSTRAINT "judgingDemoFix_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingDemoFix" ADD CONSTRAINT "judgingDemoFix_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingEntry" ADD CONSTRAINT "judgingEntry_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingEntry" ADD CONSTRAINT "judgingEntry_trackId_judgingTrack_id_fk" FOREIGN KEY ("trackId") REFERENCES "public"."judgingTrack"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingFinalist" ADD CONSTRAINT "judgingFinalist_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingFinalist" ADD CONSTRAINT "judgingFinalist_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingFinalist" ADD CONSTRAINT "judgingFinalist_roomId_judgingRoom_id_fk" FOREIGN KEY ("roomId") REFERENCES "public"."judgingRoom"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingIssue" ADD CONSTRAINT "judgingIssue_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingIssue" ADD CONSTRAINT "judgingIssue_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingIssue" ADD CONSTRAINT "judgingIssue_visitId_judgingVisit_id_fk" FOREIGN KEY ("visitId") REFERENCES "public"."judgingVisit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingIssue" ADD CONSTRAINT "judgingIssue_stationId_judgingStation_id_fk" FOREIGN KEY ("stationId") REFERENCES "public"."judgingStation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingMember" ADD CONSTRAINT "judgingMember_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingMember" ADD CONSTRAINT "judgingMember_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingMember" ADD CONSTRAINT "judgingMember_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingNomination" ADD CONSTRAINT "judgingNomination_staffId_judgingStaff_id_fk" FOREIGN KEY ("staffId") REFERENCES "public"."judgingStaff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingNomination" ADD CONSTRAINT "judgingNomination_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingNomination" ADD CONSTRAINT "judgingNomination_stationId_judgingStation_id_fk" FOREIGN KEY ("stationId") REFERENCES "public"."judgingStation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingNomination" ADD CONSTRAINT "judgingNomination_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingNomination" ADD CONSTRAINT "judgingNomination_agreedId_judgingProject_id_fk" FOREIGN KEY ("agreedId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingNotice" ADD CONSTRAINT "judgingNotice_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingNotice" ADD CONSTRAINT "judgingNotice_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingNotice" ADD CONSTRAINT "judgingNotice_stationId_judgingStation_id_fk" FOREIGN KEY ("stationId") REFERENCES "public"."judgingStation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingNotice" ADD CONSTRAINT "judgingNotice_visitId_judgingVisit_id_fk" FOREIGN KEY ("visitId") REFERENCES "public"."judgingVisit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingPanel" ADD CONSTRAINT "judgingPanel_visitId_judgingVisit_id_fk" FOREIGN KEY ("visitId") REFERENCES "public"."judgingVisit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingPanel" ADD CONSTRAINT "judgingPanel_staffId_judgingStaff_id_fk" FOREIGN KEY ("staffId") REFERENCES "public"."judgingStaff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingProject" ADD CONSTRAINT "judgingProject_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRelease" ADD CONSTRAINT "judgingRelease_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRequest" ADD CONSTRAINT "judgingRequest_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRequest" ADD CONSTRAINT "judgingRequest_trackId_judgingTrack_id_fk" FOREIGN KEY ("trackId") REFERENCES "public"."judgingTrack"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRequest" ADD CONSTRAINT "judgingRequest_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRequest" ADD CONSTRAINT "judgingRequest_visitId_judgingVisit_id_fk" FOREIGN KEY ("visitId") REFERENCES "public"."judgingVisit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRoomVote" ADD CONSTRAINT "judgingRoomVote_stationId_judgingStation_id_fk" FOREIGN KEY ("stationId") REFERENCES "public"."judgingStation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRoomVote" ADD CONSTRAINT "judgingRoomVote_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRoomVote" ADD CONSTRAINT "judgingRoomVote_roomId_judgingRoom_id_fk" FOREIGN KEY ("roomId") REFERENCES "public"."judgingRoom"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRoomVote" ADD CONSTRAINT "judgingRoomVote_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRoom" ADD CONSTRAINT "judgingRoom_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingRule" ADD CONSTRAINT "judgingRule_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingScorecard" ADD CONSTRAINT "judgingScorecard_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingScorecard" ADD CONSTRAINT "judgingScorecard_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingScorecard" ADD CONSTRAINT "judgingScorecard_staffId_judgingStaff_id_fk" FOREIGN KEY ("staffId") REFERENCES "public"."judgingStaff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingSponsorCode" ADD CONSTRAINT "judgingSponsorCode_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingSponsorCode" ADD CONSTRAINT "judgingSponsorCode_sponsorId_judgingSponsor_id_fk" FOREIGN KEY ("sponsorId") REFERENCES "public"."judgingSponsor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingSponsorDecision" ADD CONSTRAINT "judgingSponsorDecision_trackId_judgingTrack_id_fk" FOREIGN KEY ("trackId") REFERENCES "public"."judgingTrack"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingSponsorDecision" ADD CONSTRAINT "judgingSponsorDecision_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingSponsorRating" ADD CONSTRAINT "judgingSponsorRating_trackId_judgingTrack_id_fk" FOREIGN KEY ("trackId") REFERENCES "public"."judgingTrack"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingSponsorRating" ADD CONSTRAINT "judgingSponsorRating_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingSponsorSession" ADD CONSTRAINT "judgingSponsorSession_codeId_judgingSponsorCode_id_fk" FOREIGN KEY ("codeId") REFERENCES "public"."judgingSponsorCode"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingSponsor" ADD CONSTRAINT "judgingSponsor_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingStaff" ADD CONSTRAINT "judgingStaff_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingStaff" ADD CONSTRAINT "judgingStaff_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingStaff" ADD CONSTRAINT "judgingStaff_stationId_judgingStation_id_fk" FOREIGN KEY ("stationId") REFERENCES "public"."judgingStation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingStaff" ADD CONSTRAINT "judgingStaff_trackId_judgingTrack_id_fk" FOREIGN KEY ("trackId") REFERENCES "public"."judgingTrack"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingStation" ADD CONSTRAINT "judgingStation_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingStation" ADD CONSTRAINT "judgingStation_roomId_judgingRoom_id_fk" FOREIGN KEY ("roomId") REFERENCES "public"."judgingRoom"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingStation" ADD CONSTRAINT "judgingStation_sponsorId_judgingSponsor_id_fk" FOREIGN KEY ("sponsorId") REFERENCES "public"."judgingSponsor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingSubmission" ADD CONSTRAINT "judgingSubmission_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingSubmission" ADD CONSTRAINT "judgingSubmission_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingTieBreak" ADD CONSTRAINT "judgingTieBreak_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingTimer" ADD CONSTRAINT "judgingTimer_visitId_judgingVisit_id_fk" FOREIGN KEY ("visitId") REFERENCES "public"."judgingVisit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingTrack" ADD CONSTRAINT "judgingTrack_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingTrack" ADD CONSTRAINT "judgingTrack_sponsorId_judgingSponsor_id_fk" FOREIGN KEY ("sponsorId") REFERENCES "public"."judgingSponsor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingTravel" ADD CONSTRAINT "judgingTravel_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingTravel" ADD CONSTRAINT "judgingTravel_fromRoomId_judgingRoom_id_fk" FOREIGN KEY ("fromRoomId") REFERENCES "public"."judgingRoom"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingTravel" ADD CONSTRAINT "judgingTravel_toRoomId_judgingRoom_id_fk" FOREIGN KEY ("toRoomId") REFERENCES "public"."judgingRoom"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingVisitRevision" ADD CONSTRAINT "judgingVisitRevision_visitId_judgingVisit_id_fk" FOREIGN KEY ("visitId") REFERENCES "public"."judgingVisit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingVisit" ADD CONSTRAINT "judgingVisit_eventId_judgingEvent_id_fk" FOREIGN KEY ("eventId") REFERENCES "public"."judgingEvent"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingVisit" ADD CONSTRAINT "judgingVisit_projectId_judgingProject_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."judgingProject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingVisit" ADD CONSTRAINT "judgingVisit_stationId_judgingStation_id_fk" FOREIGN KEY ("stationId") REFERENCES "public"."judgingStation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingVisit" ADD CONSTRAINT "judgingVisit_trackId_judgingTrack_id_fk" FOREIGN KEY ("trackId") REFERENCES "public"."judgingTrack"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "judgingAudit_event" ON "judgingAudit" USING btree ("eventId","createdAt");--> statement-breakpoint
CREATE INDEX "judgingEntry_track" ON "judgingEntry" USING btree ("trackId");--> statement-breakpoint
CREATE UNIQUE INDEX "judgingEvent_one_active" ON "judgingEvent" USING btree ("active") WHERE "judgingEvent"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "judgingFinalist_project" ON "judgingFinalist" USING btree ("eventId","projectId");--> statement-breakpoint
CREATE INDEX "judgingIssue_open" ON "judgingIssue" USING btree ("eventId","resolvedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "judgingMember_one_project" ON "judgingMember" USING btree ("eventId","userId") WHERE "judgingMember"."joinedAt" IS NOT NULL AND "judgingMember"."removedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "judgingMember_project" ON "judgingMember" USING btree ("projectId");--> statement-breakpoint
CREATE INDEX "judgingNomination_station" ON "judgingNomination" USING btree ("stationId");--> statement-breakpoint
CREATE INDEX "judgingNotice_project" ON "judgingNotice" USING btree ("projectId","createdAt");--> statement-breakpoint
CREATE INDEX "judgingNotice_station" ON "judgingNotice" USING btree ("stationId","createdAt");--> statement-breakpoint
CREATE INDEX "judgingPanel_staff" ON "judgingPanel" USING btree ("staffId");--> statement-breakpoint
CREATE UNIQUE INDEX "judgingProject_number" ON "judgingProject" USING btree ("eventId","number");--> statement-breakpoint
CREATE UNIQUE INDEX "judgingRequest_pair" ON "judgingRequest" USING btree ("trackId","projectId");--> statement-breakpoint
CREATE UNIQUE INDEX "judgingRoom_slug" ON "judgingRoom" USING btree ("eventId","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "judgingScorecard_one" ON "judgingScorecard" USING btree ("projectId","staffId","rubric");--> statement-breakpoint
CREATE UNIQUE INDEX "judgingStaff_active_grant" ON "judgingStaff" USING btree ("eventId","email","kind",coalesce("trackId", '')) WHERE "judgingStaff"."revokedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "judgingStaff_user" ON "judgingStaff" USING btree ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "judgingSubmission_revision" ON "judgingSubmission" USING btree ("projectId","revision");--> statement-breakpoint
CREATE UNIQUE INDEX "judgingVisit_one_general" ON "judgingVisit" USING btree ("projectId") WHERE "judgingVisit"."kind" = 'general' AND "judgingVisit"."status" IN ('booked','held','live','done');--> statement-breakpoint
CREATE UNIQUE INDEX "judgingVisit_one_per_track" ON "judgingVisit" USING btree ("projectId","trackId") WHERE "judgingVisit"."kind" = 'sponsor' AND "judgingVisit"."status" IN ('booked','held','live','done');--> statement-breakpoint
CREATE UNIQUE INDEX "judgingVisit_one_live" ON "judgingVisit" USING btree ("stationId") WHERE "judgingVisit"."status" = 'live';--> statement-breakpoint
CREATE INDEX "judgingVisit_station" ON "judgingVisit" USING btree ("stationId","startAt");