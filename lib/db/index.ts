import { runtimeDatabaseConfig } from "./connection-config";
import { Pool, types } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";

import { configureLocalProxy } from "./local-proxy";
import * as schema from "./schema";

declare global {
  var _pool: Pool | undefined;
  var _db: ReturnType<typeof drizzle<typeof schema>> | undefined;
  var _poolUrl: string | undefined;
  var _poolConfig: string | undefined;
}

// timestamp without time zone is UTC wall clock (session TimeZone is GMT).
types.setTypeParser(
  1114,
  (value: string) => new Date(`${value.replace(" ", "T")}Z`),
);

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
