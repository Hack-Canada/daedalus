import { readFileSync } from "node:fs";
import nextEnv from "@next/env";

import { assessCapacity } from "../lib/db/capacity.ts";
import {
  migrationDatabaseConfig,
  runtimeDatabaseConfig,
} from "../lib/db/connection-config.ts";

// Intentionally no DB driver imports or network calls. Never print environment
// values, URLs, hostnames, credentials, file contents or raw caught exceptions.
nextEnv.loadEnvConfig(process.cwd());

try {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--capacity")) {
    throw new Error(
      "Usage: npm run db:check -- [--capacity path/to/plan.json]",
    );
  }
  const runtime = runtimeDatabaseConfig(process.env, true);
  const migration = migrationDatabaseConfig(process.env);
  console.log(
    JSON.stringify(
      {
        runtimeRoute: runtime.route,
        migrationRoute: migration.route,
        migrationSource: migration.source,
        poolMaxPerProcess: runtime.pool.max,
        idleTimeoutMs: runtime.pool.idleTimeoutMillis,
        connectTimeoutMs: runtime.pool.connectionTimeoutMillis,
        verification: "configuration only; no connection attempted",
      },
      null,
      2,
    ),
  );
  if (args.length) {
    let plan;
    try {
      plan = JSON.parse(readFileSync(args[1], "utf8"));
    } catch {
      throw new Error("Capacity file must be readable JSON");
    }
    const result = assessCapacity(plan);
    console.log(
      JSON.stringify(
        {
          capacity: result,
          verification:
            "operator-supplied limits; throughput and live capacity remain unverified",
        },
        null,
        2,
      ),
    );
    if (result.issues.length) process.exitCode = 1;
  }
} catch (error) {
  // All messages thrown above are fixed text, never driver errors or inputs.
  console.error(`[db:check] ${error.message}`);
  process.exitCode = 1;
}
