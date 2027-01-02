ALTER TABLE "hackerApplication" ADD COLUMN IF NOT EXISTS "travelClaimAmount" integer;--> statement-breakpoint
ALTER TABLE "hackerApplication" ADD COLUMN IF NOT EXISTS "travelClaimGas" integer;--> statement-breakpoint
ALTER TABLE "hackerApplication" ADD COLUMN IF NOT EXISTS "travelClaimOrigin" text;--> statement-breakpoint
ALTER TABLE "hackerApplication" ADD COLUMN IF NOT EXISTS "travelClaimSubmittedAt" timestamp;
