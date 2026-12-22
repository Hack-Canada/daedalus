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
ALTER TABLE "walletPass" ADD CONSTRAINT "walletPass_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
