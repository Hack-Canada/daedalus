-- These objects already exist in databases that ran the app, because request
-- paths and hand-written migrations created them. The snapshots never recorded
-- them. Every statement is a no-op there.
CREATE TABLE IF NOT EXISTS "acceptanceGrant" (
	"email" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"consumedAt" timestamp,
	"userId" text,
	"createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "emailTemplateRevision" (
	"id" text PRIMARY KEY NOT NULL,
	"templateId" text NOT NULL,
	"subject" text NOT NULL,
	"html" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"proposedById" text NOT NULL,
	"reviewedById" text,
	"createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"reviewedAt" timestamp
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "priorYear" (
	"email" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"rsvped" boolean NOT NULL,
	"checkedIn" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "walletPass" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"design" text NOT NULL,
	"serialNumber" text,
	"shareUrl" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "walletPass_userId_unique" UNIQUE("userId")
);
--> statement-breakpoint
ALTER TABLE "banner" ADD COLUMN IF NOT EXISTS "audience" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "decisionEmailSent" boolean;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "cancelledAt" timestamp;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "rsvpReminderSentAt" timestamp;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "acceptanceGrant" ADD CONSTRAINT "acceptanceGrant_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "emailTemplateRevision" ADD CONSTRAINT "emailTemplateRevision_proposedById_user_id_fk" FOREIGN KEY ("proposedById") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "emailTemplateRevision" ADD CONSTRAINT "emailTemplateRevision_reviewedById_user_id_fk" FOREIGN KEY ("reviewedById") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "walletPass" ADD CONSTRAINT "walletPass_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;