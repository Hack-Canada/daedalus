-- An early application preview may already have this table and its limits.
CREATE TABLE IF NOT EXISTS "applicationWriteLimit" (
	"userId" text NOT NULL,
	"action" text NOT NULL,
	"nextAt" timestamp with time zone NOT NULL,
	CONSTRAINT "applicationWriteLimit_userId_action_pk" PRIMARY KEY("userId","action"),
	CONSTRAINT "applicationWriteLimit_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action
);
