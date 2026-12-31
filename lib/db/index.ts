import { Pool, types } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";

import { configureLocalProxy } from "./local-proxy";
import * as schema from "./schema";

declare global {
  var _pool: Pool | undefined;
  var _db: ReturnType<typeof drizzle<typeof schema>> | undefined;
  var _poolUrl: string | undefined;
}

// timestamp without time zone is UTC wall clock (session TimeZone is GMT).
types.setTypeParser(
  1114,
  (value: string) => new Date(`${value.replace(" ", "T")}Z`),
);

const connectionString = process.env.DATABASE_URL;
configureLocalProxy(connectionString);
// ponytail: the pool is process-global. Recreate it when DATABASE_URL changes,
// otherwise a dev env reload keeps talking to the previous database.
const reused =
  globalThis._pool && globalThis._db && globalThis._poolUrl === connectionString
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

// A disconnected idle client emits an error outside the request promise.
// The pool discards it. Keep that error from terminating the worker.
if (!reused) {
  pool.on("error", () => console.error("Idle database connection lost"));
}

export const db = reused?.db ?? drizzle({ client: pool, schema: schema });

globalThis._pool = pool;
globalThis._db = db;
globalThis._poolUrl = connectionString;
