import { Pool, types } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";

import { runtimeDatabaseConfig } from "./connection-config";
import { configureLocalProxy } from "./local-proxy";
import * as schema from "./schema";

declare global {
  var _pool: Pool | undefined;
  var _db: ReturnType<typeof drizzle<typeof schema>> | undefined;
  var _poolUrl: string | undefined;
  var _poolConfig: string | undefined;
}

// timestamp without time zone is UTC wall clock (session TimeZone is GMT).
types.setTypeParser(1114, (value: string) => new Date(`${value.replace(" ", "T")}Z`));

const config = runtimeDatabaseConfig(process.env);
const { connectionString } = config.pool;
configureLocalProxy(connectionString);
// Include limits in the dev reuse key, so an env reload applies pool tuning too.
const poolConfig = JSON.stringify([
  config.pool.max,
  config.pool.idleTimeoutMillis,
  config.pool.connectionTimeoutMillis,
]);
// ponytail: the pool is process-global. Recreate it when DATABASE_URL changes,
// otherwise a dev env reload keeps talking to the previous database.
const reused =
  globalThis._pool &&
  globalThis._db &&
  globalThis._poolUrl === connectionString &&
  globalThis._poolConfig === poolConfig
    ? { pool: globalThis._pool, db: globalThis._db }
    : null;

if (!reused && globalThis._pool) {
  void globalThis._pool.end();
}

if (!reused) {
  for (const warning of config.warnings) console.warn(`[database] ${warning}`);
}

const pool = reused?.pool ?? new Pool(config.pool);

// A disconnected idle client emits an error outside the request promise.
// The pool discards it. Keep that error from terminating the worker.
if (!reused) {
  pool.on("error", (error) => {
    console.error("Database pool:", error instanceof Error ? error.message : error);
  });
}

export const db = reused?.db ?? drizzle({ client: pool, schema: schema });

globalThis._pool = pool;
globalThis._db = db;
globalThis._poolUrl = connectionString;
globalThis._poolConfig = poolConfig;

let decisionEmailColumn: Promise<unknown> | null = null;

export function ensureDecisionEmailColumn() {
  decisionEmailColumn ??= db.execute(sql`
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "decisionEmailSent" boolean
  `);
  return decisionEmailColumn;
}

let acceptanceGrantTable: Promise<unknown> | null = null;

export function ensureAcceptanceGrantTable() {
  acceptanceGrantTable ??= db.execute(sql`
    CREATE TABLE IF NOT EXISTS "acceptanceGrant" (
      "email" text PRIMARY KEY NOT NULL,
      "reason" text NOT NULL,
      "consumedAt" timestamp,
      "userId" text REFERENCES "user"("id") ON DELETE SET NULL,
      "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `);
  return acceptanceGrantTable;
}

let walletInstallColumns: Promise<unknown> | null = null;

export function ensureWalletInstallColumns() {
  walletInstallColumns ??= db.execute(sql`
    ALTER TABLE "walletPass"
      ADD COLUMN IF NOT EXISTS "installEventAt" timestamptz,
      ADD COLUMN IF NOT EXISTS "installRewarded" boolean NOT NULL DEFAULT false
  `);
  return walletInstallColumns;
}

let bettingTables: Promise<void> | null = null;

export function ensureBettingTables() {
  bettingTables ??= (async () => {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "betMarket" (
        "id" text PRIMARY KEY NOT NULL,
        "question" text NOT NULL,
        "description" text,
        "status" text DEFAULT 'open' NOT NULL,
        "outcome" text,
        "closesAt" timestamp,
        "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
        "resolvedAt" timestamp,
        "createdBy" text REFERENCES "user"("id") ON DELETE set null
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "bet" (
        "id" text PRIMARY KEY NOT NULL,
        "marketId" text NOT NULL REFERENCES "betMarket"("id") ON DELETE cascade,
        "userId" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
        "side" text NOT NULL,
        "amount" integer NOT NULL,
        "payout" integer,
        "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "miniGamePlay" (
        "id" text PRIMARY KEY NOT NULL,
        "userId" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
        "game" text NOT NULL,
        "stake" integer NOT NULL,
        "won" boolean NOT NULL,
        "delta" integer NOT NULL,
        "createdAt" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
      )
    `);
  })();
  return bettingTables;
}
