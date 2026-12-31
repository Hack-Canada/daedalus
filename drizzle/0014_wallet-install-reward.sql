ALTER TABLE "walletPass"
  ADD COLUMN IF NOT EXISTS "installEventAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "installRewarded" boolean NOT NULL DEFAULT false;
