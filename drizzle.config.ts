import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";

import { migrationDatabaseConfig } from "./lib/db/connection-config";

loadEnvConfig(process.cwd());

const { connectionString } = migrationDatabaseConfig(process.env);

export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: connectionString,
  },
});
