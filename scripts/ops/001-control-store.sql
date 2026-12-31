-- Apply explicitly to a separate database. Never run from the portal migration journal.
BEGIN;
CREATE TABLE IF NOT EXISTS ops_control (
  id integer PRIMARY KEY CHECK (id = 1),
  config jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 0,
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
INSERT INTO ops_control (id, config) VALUES (1, '{"mode":"normal","disabled":[],"thresholds":{}}') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS ops_audit (
  revision integer PRIMARY KEY,
  actor text NOT NULL,
  reason text NOT NULL CHECK (length(reason) BETWEEN 8 AND 240),
  "before" jsonb NOT NULL,
  "after" jsonb NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
-- Application role must not own these tables. Grant SELECT, UPDATE on ops_control;
-- SELECT, INSERT on ops_audit. Never grant DELETE, TRUNCATE or UPDATE on ops_audit.
COMMIT;
