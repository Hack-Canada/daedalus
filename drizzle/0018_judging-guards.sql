CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
-- A station or a team can never hold two overlapping reservations. Deferrable,
-- so one command can shift a whole lane before the check runs.
ALTER TABLE "judgingVisit" ADD CONSTRAINT "judgingVisit_station_overlap"
  EXCLUDE USING gist ("stationId" WITH =, tstzrange("startAt", "endAt") WITH &&)
  WHERE ("status" IN ('booked', 'live')) DEFERRABLE INITIALLY IMMEDIATE;--> statement-breakpoint
ALTER TABLE "judgingVisit" ADD CONSTRAINT "judgingVisit_team_overlap"
  EXCLUDE USING gist ("projectId" WITH =, tstzrange("startAt", "endAt") WITH &&)
  WHERE ("status" IN ('booked', 'live')) DEFERRABLE INITIALLY IMMEDIATE;--> statement-breakpoint
CREATE FUNCTION "judging_reject_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows cannot be changed', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END $$;--> statement-breakpoint
CREATE TRIGGER "judgingSubmission_immutable" BEFORE UPDATE OR DELETE ON "judgingSubmission"
  FOR EACH ROW EXECUTE FUNCTION "judging_reject_change"();--> statement-breakpoint
CREATE TRIGGER "judgingRelease_immutable" BEFORE UPDATE OR DELETE ON "judgingRelease"
  FOR EACH ROW EXECUTE FUNCTION "judging_reject_change"();--> statement-breakpoint
CREATE TRIGGER "judgingAudit_immutable" BEFORE UPDATE OR DELETE ON "judgingAudit"
  FOR EACH ROW EXECUTE FUNCTION "judging_reject_change"();--> statement-breakpoint
CREATE TRIGGER "judgingVisitRevision_immutable" BEFORE UPDATE OR DELETE ON "judgingVisitRevision"
  FOR EACH ROW EXECUTE FUNCTION "judging_reject_change"();
