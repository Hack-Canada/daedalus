// THROWAWAY: apply committed drizzle migrations to the local container via node-postgres.
import pg from "pg"; const { Pool } = pg;
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
const pool = new Pool({ connectionString: "postgres://postgres:pw@localhost:55432/postgres", max: 1 });
await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
await pool.end();
console.log("migrated");
