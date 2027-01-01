-- Resolve existing duplicate dinners before rollout. Never discard historical scans.
CREATE TABLE "deliveryJob" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"userId" text NOT NULL,
	"reference" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"nextAt" timestamp with time zone DEFAULT now() NOT NULL,
	"sentAt" timestamp with time zone,
	"failedAt" timestamp with time zone,
	"cancelledAt" timestamp with time zone
);

--> statement-breakpoint
CREATE TABLE "portalAllowance" (
	"key" text PRIMARY KEY NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"hits" integer NOT NULL
);

--> statement-breakpoint
CREATE TABLE "portalReceipt" (
	"actor" text NOT NULL,
	"id" uuid NOT NULL,
	"input" jsonb NOT NULL,
	"result" jsonb,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portalReceipt_actor_id_pk" PRIMARY KEY("actor","id")
);

--> statement-breakpoint
ALTER TABLE "emailVerificationToken" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "emailVerificationToken" ADD COLUMN "consumedAt" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "hackerApplication" ADD COLUMN "submittedAt" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "deliveryJob" ADD CONSTRAINT "deliveryJob_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "deliveryReady" ON "deliveryJob" USING btree ("nextAt") WHERE "deliveryJob"."sentAt" IS NULL AND "deliveryJob"."failedAt" IS NULL AND "deliveryJob"."cancelledAt" IS NULL;
--> statement-breakpoint
CREATE INDEX "expiredAllowances" ON "portalAllowance" USING btree ("expiresAt");
--> statement-breakpoint
CREATE UNIQUE INDEX "oneDinner" ON "checkIn" USING btree ("userId","eventName") WHERE "checkIn"."eventName" IN ('friday-dinner','saturday-dinner');
