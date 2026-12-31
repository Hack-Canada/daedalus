CREATE TABLE "applicationWriteLimit" (
	"userId" text NOT NULL,
	"action" text NOT NULL,
	"nextAt" timestamp with time zone NOT NULL,
	CONSTRAINT "applicationWriteLimit_userId_action_pk" PRIMARY KEY("userId","action")
);
--> statement-breakpoint
ALTER TABLE "applicationWriteLimit" ADD CONSTRAINT "applicationWriteLimit_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;