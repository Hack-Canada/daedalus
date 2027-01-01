CREATE TABLE "judgingVersion" (
	"eventId" text NOT NULL,
	"topic" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "judgingVersion_eventId_topic_pk" PRIMARY KEY("eventId","topic")
);
