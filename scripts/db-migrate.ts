import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { Pool } from "@neondatabase/serverless";
import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";

loadEnvConfig(process.cwd());

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });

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
    "0015_beaver-games": `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'challengeEvidence'`,
  };

  const journal = JSON.parse(
    readFileSync("./drizzle/meta/_journal.json", "utf8"),
  ) as { entries: { tag: string; when: number }[] };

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

await recordAppliedMigrations();

const db = drizzle({ client: pool });
await migrate(db, { migrationsFolder: "./drizzle" });
await pool.end();
