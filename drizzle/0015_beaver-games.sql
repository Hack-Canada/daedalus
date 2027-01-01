CREATE TABLE IF NOT EXISTS "shopItemMeta" (
	"itemId" text PRIMARY KEY NOT NULL REFERENCES "shopItem"("id") ON DELETE cascade,
	"category" text NOT NULL,
	"featured" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "challengeEvidence" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
	"challengeId" text NOT NULL REFERENCES "challenges"("id") ON DELETE cascade,
	"status" text DEFAULT 'pending' NOT NULL,
	"files" jsonb NOT NULL,
	"note" text,
	"submittedAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"reviewedAt" timestamp,
	"reviewedBy" text REFERENCES "user"("id") ON DELETE set null,
	CONSTRAINT "challengeEvidence_userId_challengeId_unique" UNIQUE("userId","challengeId")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "challengeEvidence_status_idx" ON "challengeEvidence" ("status","submittedAt");
