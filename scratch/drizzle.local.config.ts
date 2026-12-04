// THROWAWAY: push the committed schema.ts to the local container (the committed
// 0000 baseline migration is empty, so migrations alone can't build a fresh DB).
import { defineConfig } from "drizzle-kit";
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema.ts",
  dbCredentials: { url: "postgres://postgres:pw@localhost:55432/postgres" },
});
