import { Pool } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";

import * as schema from "./schema";

declare global {
  var _pool: Pool | undefined;
  var _db: ReturnType<typeof drizzle<typeof schema>> | undefined;
  var _poolUrl: string | undefined;
}

const connectionString = process.env.DATABASE_URL;
// ponytail: the pool is process-global. Recreate it when DATABASE_URL changes,
// otherwise a dev env reload keeps talking to the previous database.
const reused =
  globalThis._pool &&
  globalThis._db &&
  globalThis._poolUrl === connectionString
    ? { pool: globalThis._pool, db: globalThis._db }
    : null;

if (!reused && globalThis._pool) {
  void globalThis._pool.end();
}

const pool =
  reused?.pool ??
  new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  });

export const db = reused?.db ?? drizzle({ client: pool, schema: schema });

if (process.env.NODE_ENV !== "production") {
  globalThis._pool = pool;
  globalThis._db = db;
  globalThis._poolUrl = connectionString;
}

let decisionEmailColumn: Promise<unknown> | null = null;

export function ensureDecisionEmailColumn() {
  decisionEmailColumn ??= db.execute(sql`
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "decisionEmailSent" boolean
  `);
  return decisionEmailColumn;
}
