// Runs the judging tests. Each file gets its own copy of a migrated database.
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";

import { createDatabase, ROOT, startCluster } from "./cluster";

const wanted = process.argv.slice(2);
const dir = path.join(ROOT, "tests/judging");
const files = readdirSync(dir)
  .filter((f) => f.endsWith(".test.ts"))
  .filter((f) => !wanted.length || wanted.some((w) => f.includes(w)))
  .map((f) => path.join(dir, f));

await startCluster();
await createDatabase("hc_judging_template");
// Not spawnSync: it would block before the migration's connection has closed,
// and a database in use can't be copied.
const child = spawn(process.execPath, [...process.execArgv, "--test", ...files], {
  stdio: "inherit",
  cwd: ROOT,
});
process.exitCode = await new Promise<number>((done) =>
  child.on("exit", (code) => done(code ?? 1)),
);
