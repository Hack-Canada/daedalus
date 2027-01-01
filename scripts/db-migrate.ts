import { migrationDatabaseConfig } from "../lib/db/connection-config";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { Pool } from "@neondatabase/serverless";
import nextEnv from "@next/env";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";

import { configureLocalProxy } from "../lib/db/local-proxy";

nextEnv.loadEnvConfig(process.cwd());

const { connectionString } = migrationDatabaseConfig(process.env);

// Drizzle compares timestamps against the newest recorded migration. A lower
// timestamp on a merged branch would silently skip that migration on upgrade.
const journal = JSON.parse(
  readFileSync("./drizzle/meta/_journal.json", "utf8"),
) as { entries: { idx: number; tag: string; when: number }[] };
for (const [i, entry] of journal.entries.entries()) {
  if (
    entry.idx !== i ||
    !entry.tag.startsWith(String(i).padStart(4, "0") + "_") ||
    !Number.isSafeInteger(entry.when) ||
    (i > 0 && entry.when <= journal.entries[i - 1].when)
  ) {
    throw new Error(`Invalid migration order at ${entry.tag}`);
  }
}

configureLocalProxy(connectionString);
const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 10_000 });

// Existing databases were built before this journal was recorded. An empty
// journal would replay 0001 and fail on the account primary key.
async function recordAppliedMigrations() {
  await pool.query(`CREATE SCHEMA IF NOT EXISTS drizzle`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )
  `);
  const recorded = await pool.query(
    `select 1 from drizzle.__drizzle_migrations limit 1`,
  );
  if (recorded.rowCount) return;

  const exists = async (sql: string) =>
    Boolean((await pool.query(sql)).rowCount);
  if (!(await exists(`select 1 from information_schema.tables where table_schema = 'public' and table_name = 'user'`))) {
    return;
  }

  const applied: Record<string, string> = {
    "0000_baseline": `select 1`,
    "0001_auth-keys": `select 1 from pg_constraint where conname = 'account_provider_providerAccountId_pk'`,
    "0002_event-config": `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'eventConfig'`,
    "0003_tan_klaw": `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'team'`,
    "0004_team-requests": `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'teamRequest'`,
    "0005_drop-join-code": `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'team' and not exists (select 1 from information_schema.columns where table_name = 'team' and column_name = 'joinCode')`,
    "0006_team-answers-lock": `select 1 from information_schema.columns where table_name = 'team' and column_name = 'answersLocked'`,
    "0007_drop-unused-application-columns": `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'hackerApplication' and not exists (select 1 from information_schema.columns where table_name = 'hackerApplication' and column_name = 'pronouns')`,
    "0008_travel-decision": `select 1 from information_schema.columns where table_name = 'hackerApplication' and column_name = 'travelDecision'`,
    "0009_betting-and-mini-games": `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'betMarket'`,
    "0010_travel-claim": `select 1 from information_schema.columns where table_name = 'hackerApplication' and column_name = 'travelClaimAmount'`,
    "0011_travel-terms": `select 1 from information_schema.columns where table_name = 'rsvp' and column_name = 'travelTermsAgreed'`,
    "0012_wallet-pass": `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'walletPass'`,
    "0013_banner-audience": `select 1 from information_schema.columns where table_name = 'banner' and column_name = 'audience'`,
    "0014_wallet-install-reward": `select 1 from information_schema.columns where table_name = 'walletPass' and column_name = 'installEventAt'`,
  };

  for (const entry of journal.entries) {
    const check = applied[entry.tag];
    if (!check || !(await exists(check))) break;
    const hash = createHash("sha256")
      .update(readFileSync(`./drizzle/${entry.tag}.sql`))
      .digest("hex");
    await pool.query(
      `insert into drizzle.__drizzle_migrations ("hash", "created_at") values ($1, $2)`,
      [hash, entry.when],
    );
  }
}

async function verifySchema() {
  await pool.query('SELECT "submittedAt" FROM "hackerApplication" LIMIT 0');
  await pool.query('SELECT "attempts", "consumedAt" FROM "emailVerificationToken" LIMIT 0');
  await pool.query('SELECT 1 FROM "deliveryJob", "portalAllowance", "portalReceipt" LIMIT 0');
  await pool.query(`SELECT 'public."oneDinner"'::regclass`);
  await pool.query('SELECT 1 FROM "challengeEvidence", "shopItemMeta", "marketSuggestion", "marketSuggestionVote" LIMIT 0');
  // Exercise the columns used by the routes, even when migrate() did no work.
  await pool.query('SELECT "installEventAt", "installRewarded" FROM "walletPass" LIMIT 0');
  await pool.query('SELECT "userId", "action", "nextAt" FROM "applicationWriteLimit" LIMIT 0');
  const limits = await pool.query(`
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public."applicationWriteLimit"'::regclass AND convalidated
      AND conname IN ('applicationWriteLimit_userId_action_pk', 'applicationWriteLimit_userId_user_id_fk')
  `);
  if (limits.rowCount !== 2) {
    throw new Error("Missing application write limit primary or foreign key");
  }

  await pool.query('SELECT "draftRevision" FROM "judgingProject" LIMIT 0');
  await pool.query('SELECT "approvals" FROM "judgingRoomSelection" LIMIT 0');
  await pool.query('SELECT "version" FROM "judgingVersion" LIMIT 0');
  const guards = await pool.query(`
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public."judgingVisit"'::regclass AND contype = 'x' AND convalidated
      AND conname IN ('judgingVisit_station_overlap', 'judgingVisit_team_overlap')
      AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'btree_gist')
      AND EXISTS (SELECT 1 FROM pg_index
                  WHERE indexrelid = 'public."judgingSubmission_revision"'::regclass
                    AND indisvalid AND indisunique)
  `);
  if (guards.rowCount !== 2) {
    throw new Error("Missing judging overlap guards, btree_gist or submission revision index");
  }
}

try {
  await recordAppliedMigrations();
  await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
  await verifySchema();
} finally {
  await pool.end();
}
