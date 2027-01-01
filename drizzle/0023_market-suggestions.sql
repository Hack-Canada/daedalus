CREATE TABLE IF NOT EXISTS "marketSuggestion" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
	"question" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"marketId" text REFERENCES "betMarket"("id") ON DELETE set null,
	"createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"reviewedAt" timestamp,
	"reviewedBy" text REFERENCES "user"("id") ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketSuggestionVote" (
	"suggestionId" text NOT NULL REFERENCES "marketSuggestion"("id") ON DELETE cascade,
	"userId" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
	"createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "marketSuggestionVote_suggestionId_userId_pk" PRIMARY KEY("suggestionId","userId")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketSuggestion_status_idx" ON "marketSuggestion" ("status","userId");
