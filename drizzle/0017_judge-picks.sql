CREATE TABLE "judgingRoomSelection" (
	"roomId" text PRIMARY KEY NOT NULL,
	"projectIds" jsonb NOT NULL,
	"approvals" jsonb NOT NULL,
	"revision" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "judgingFinalist" DROP CONSTRAINT "judgingFinalist_seat";--> statement-breakpoint
ALTER TABLE "judgingRoomSelection" ADD CONSTRAINT "judgingRoomSelection_roomId_judgingRoom_id_fk" FOREIGN KEY ("roomId") REFERENCES "public"."judgingRoom"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judgingFinalist" ADD CONSTRAINT "judgingFinalist_seat" CHECK ("judgingFinalist"."seat" > 0);
--> statement-breakpoint
-- Propose the new card without rewriting approvals or changing a live rubric.
WITH latest AS (
  SELECT DISTINCT ON ("eventId") "eventId", "version", "value"
  FROM "judgingRule" WHERE "key" = 'scoring'
  ORDER BY "eventId", "version" DESC
), proposal AS (
  SELECT '{"max":10,"rubric":[{"key":"overall","label":"Overall","weight":100}]}'::jsonb AS card
)
INSERT INTO "judgingRule" ("eventId", "key", "version", "value", "createdBy")
SELECT "eventId", 'scoring', "version" + 1, card, 'Migration 0017'
FROM latest CROSS JOIN proposal
WHERE "value" = '{"max":10,"rubric":[
  {"key":"technical","label":"Technical execution","weight":40},
  {"key":"innovation","label":"Innovation","weight":25},
  {"key":"design","label":"Design and user experience","weight":20},
  {"key":"presentation","label":"Presentation","weight":15}
]}'::jsonb AND NOT EXISTS (
  SELECT 1 FROM "judgingScorecard" WHERE "eventId" = latest."eventId" AND "rubric" = 'general'
);
