import { spawn } from "node:child_process";

import {
  createDatabase,
  databaseExists,
  migrateDatabase,
  REHEARSAL_DB,
  rehearsalEnv,
  ROOT,
  startCluster,
  stopCluster,
} from "./cluster";
import { startLive } from "./live-server";

const USAGE = `Judging rehearsal. Local only, synthetic data only.

  npm run judging -- reset [--teams 300] [--pairs 3,3,3,3] [--drafts 0]
                            Empty the rehearsal and seed it again
                            (--fresh also drops and rebuilds the database)
  npm run judging -- scene <submissions|setup|live|picks|finals|results>
                            Reseed, then jump to that part of the day. The last
                            three replay all 300 demos, which takes a minute
  npm run judging -- clock 10:05
                            Move the rehearsal clock on Sunday, January 10
  npm run judging -- play 11:00
                            Run demos and scores up to a time
  npm run judging -- dev    Start the app on port 3001 against the rehearsal
  npm run judging -- stop   Stop the local database`;

const [action, ...rest] = process.argv.slice(2);
const flag = (name: string, fallback: string) => {
  const at = rest.indexOf(`--${name}`);
  return at >= 0 ? (rest[at + 1] ?? fallback) : fallback;
};
const options = () => ({
  teams: Number(flag("teams", "300")),
  pairs: flag("pairs", "3,3,3,3").split(",").map(Number),
  drafts: Number(flag("drafts", "0")),
});

async function tools() {
  Object.assign(process.env, rehearsalEnv());
  const [{ db }, seed, drive] = await Promise.all([
    import("@/lib/db"),
    import("@/lib/judging/rehearsal/seed"),
    import("@/lib/judging/rehearsal/drive"),
  ]);
  return { db, ...seed, ...drive };
}

async function ready() {
  await startCluster();
  if (!(await databaseExists(REHEARSAL_DB))) await reset();
}

async function reset() {
  // Reseeding in place keeps a running app connected.
  if (rest.includes("--fresh") || !(await databaseExists(REHEARSAL_DB)))
    await createDatabase(REHEARSAL_DB);
  else await migrateDatabase(REHEARSAL_DB);
  const t = await tools();
  const summary = await t.seedRehearsal(t.db, options());
  await t.setClock(t.db, t.onDay("07:45"));
  console.log("Seeded", summary);
  return t;
}

async function scene(name: string) {
  const scenes = ["submissions", "setup", "live", "picks", "finals", "results"];
  if (!scenes.includes(name)) throw new Error(`Scenes: ${scenes.join(", ")}`);
  await startCluster();
  const t = await reset();
  if (name === "submissions") return;
  await t.setClock(t.db, t.onDay("09:10"));
  if (name === "setup") return;
  await t.publish(t.db);
  await t.setClock(t.db, t.onDay("09:52"));
  if (name === "live") return;
  console.log(`Played ${await t.playUntil(t.db, t.onDay("13:15"))} demos`);
  if (name === "picks") return;
  await t.playPicks(t.db);
  await t.playFinalists(t.db);
  await t.setClock(t.db, t.onDay("14:35"));
  if (name === "finals") return;
  await t.playBallots(t.db);
}

async function main() {
  switch (action) {
    case "reset":
      await startCluster();
      await reset();
      return;
    case "scene":
      return scene(rest[0]);
    case "clock": {
      await ready();
      const t = await tools();
      await t.setClock(t.db, t.onDay(rest[0]));
      console.log(`Rehearsal clock set to ${rest[0]}`);
      return;
    }
    case "play": {
      await ready();
      const t = await tools();
      console.log(`Played ${await t.playUntil(t.db, t.onDay(rest[0]))} demos`);
      return;
    }
    case "stop":
      return stopCluster();
    case "dev": {
      await ready();
      const live = await startLive("rehearsal-only-secret-not-used-anywhere-else");
      const app = spawn(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "dev"], {
        cwd: ROOT,
        stdio: "inherit",
        env: { ...process.env, ...rehearsalEnv(), ...live.env, NODE_ENV: "development" },
        shell: process.platform === "win32",
      });
      await new Promise((resolve) => app.on("exit", resolve));
      await live.close();
      return;
    }
    default:
      console.log(USAGE);
      process.exitCode = action ? 1 : 0;
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  // Closes the pool the seeding tools opened, so the process can end.
  await globalThis._pool?.end();
}
