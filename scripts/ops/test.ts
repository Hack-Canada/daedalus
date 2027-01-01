// Isolated local databases only. Never loads .env or provider credentials.
import { spawn } from "node:child_process";

process.env.JUDGING_PG_PORT = process.env.JUDGING_PG_PORT ?? "54439";
process.env.JUDGING_WS_PORT = process.env.JUDGING_WS_PORT ?? "54440";
const {
  startCluster,
  createDatabase,
  stopCluster,
  ROOT,
  databaseUrl,
  PROXY_PORT,
} = await import("../judging/cluster");
await startCluster();
try {
  await createDatabase("hc_judging_ops_data");
  await createDatabase("hc_judging_ops_control");
  const child = spawn(
    process.execPath,
    [
      "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
      "--import",
      "./scripts/judging/register.mjs",
      "--test",
      "tests/ops/model.test.ts",
      "tests/ops/providers.test.ts",
      "tests/ops/integration.test.ts",
    ],
    {
      cwd: ROOT,
      stdio: "inherit",
      env: {
        PATH: process.env.PATH,
        NODE_ENV: "test",
        DATABASE_URL: databaseUrl("hc_judging_ops_data"),
        OPS_METRICS_DATABASE_URL: databaseUrl("hc_judging_ops_data"),
        OPS_TEST_CONTROL_ADMIN_URL: databaseUrl("hc_judging_ops_control"),
        OPS_DATABASE_URL: databaseUrl("hc_judging_ops_control").replace(
          "hc:hc@",
          "ops_runtime:unused@",
        ),
        JUDGING_DB_PROXY_PORT: String(PROXY_PORT),
        AUTH_SECRET: "isolated-ops-test-secret-not-for-deployment",
        OPS_ADMIN_IDS: "admin-1",
        OPS_VIEWER_IDS: "organizer-1",
        OPS_ORIGIN: "http://localhost:3001",
      },
    },
  );
  process.exitCode = await new Promise<number>((resolve) =>
    child.on("exit", (code) => resolve(code ?? 1)),
  );
} finally {
  await stopCluster();
}
