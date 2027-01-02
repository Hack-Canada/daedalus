import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";

import { configureLocalProxy } from "@/lib/db/local-proxy";

export const ROOT = path.resolve(import.meta.dirname, "../..");
const HOME = path.join(ROOT, ".rehearsal");
const RUNTIME = path.join(HOME, "runtime");
const DATA = path.join(HOME, "pg");
const PROXY_PID = path.join(HOME, "proxy.pid");
const PG_VERSION = "17.12.0-beta.19";

export const PG_PORT = Number(process.env.JUDGING_PG_PORT ?? 54329);
export const PROXY_PORT = Number(process.env.JUDGING_WS_PORT ?? 54330);
export const REHEARSAL_DB = "hc_judging_rehearsal";

export const databaseUrl = (name: string) =>
  `postgres://hc:hc@127.0.0.1:${PG_PORT}/${name}`;

function packageName() {
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  const os = process.platform === "win32" ? "windows" : process.platform;
  return `@embedded-postgres/${os}-${arch}`;
}

function binDir() {
  return path.join(RUNTIME, "node_modules", packageName(), "native", "bin");
}

function bin(name: string) {
  const file = path.join(binDir(), name);
  return process.platform === "win32" && existsSync(`${file}.exe`) ? `${file}.exe` : file;
}

function run(name: string, args: string[]) {
  return execFileSync(bin(name), args, {
    env: { ...process.env, LC_ALL: "C" },
    stdio: ["ignore", "ignore", "inherit"],
  });
}

function listening(port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });
}

async function waitFor(port: number) {
  for (let i = 0; i < 100; i++) {
    if (await listening(port)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Nothing is listening on 127.0.0.1:${port}`);
}

/** Starts the private Postgres and its proxy under .rehearsal/. Safe to repeat. */
export async function startCluster() {
  mkdirSync(RUNTIME, { recursive: true });
  if (!existsSync(bin("postgres"))) {
    console.log(`Downloading ${packageName()} into .rehearsal/runtime`);
    writeFileSync(path.join(RUNTIME, "package.json"), '{"private":true}\n');
    execFileSync(
      process.platform === "win32" ? "npm.cmd" : "npm",
      [
        "install",
        "--no-audit",
        "--no-fund",
        "--save-exact",
        `${packageName()}@${PG_VERSION}`,
      ],
      { cwd: RUNTIME, stdio: "inherit", shell: process.platform === "win32" },
    );
  }
  if (!existsSync(path.join(DATA, "PG_VERSION"))) {
    run("initdb", ["-D", DATA, "-U", "hc", "--auth=trust", "-E", "UTF8"]);
  }
  if (!(await listening(PG_PORT))) {
    run("pg_ctl", [
      "-D",
      DATA,
      "-l",
      path.join(HOME, "pg.log"),
      "-w",
      "-o",
      `-p ${PG_PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories= -c timezone=GMT -c max_connections=200 -c fsync=off`,
      "start",
    ]);
  }
  if (!(await listening(PROXY_PORT))) {
    const log = openSync(path.join(HOME, "proxy.log"), "a");
    const child = spawn(
      process.execPath,
      [
        path.join(ROOT, "scripts/judging/ws-proxy.mjs"),
        String(PROXY_PORT),
        String(PG_PORT),
      ],
      { detached: true, stdio: ["ignore", log, log] },
    );
    child.unref();
    writeFileSync(PROXY_PID, String(child.pid));
    await waitFor(PROXY_PORT);
  }
}

export async function stopCluster() {
  if (existsSync(PROXY_PID)) {
    try {
      process.kill(Number(readFileSync(PROXY_PID, "utf8")));
    } catch {
      // Already gone.
    }
    rmSync(PROXY_PID);
  }
  if (await listening(PG_PORT)) run("pg_ctl", ["-D", DATA, "-m", "fast", "stop"]);
}

export function openPool(name: string, max = 4) {
  process.env.JUDGING_DB_PROXY_PORT = String(PROXY_PORT);
  configureLocalProxy(databaseUrl(name));
  return new Pool({ connectionString: databaseUrl(name), max });
}

// Ports can belong to a different worktree or a developer's own database.
// Check the actual server before destructive commands or installing the marker.
async function requireOwnCluster(pool: Pool) {
  const { rows } = await pool.query("SHOW data_directory");
  const norm = (p: string) => (process.platform === "win32" ? path.resolve(p).toLowerCase() : path.resolve(p));
  if (norm(String(rows[0]?.data_directory ?? "")) !== norm(DATA))
    throw new Error("Rehearsal ports point to another Postgres cluster. Check JUDGING_PG_PORT and JUDGING_WS_PORT.");
}

async function admin(query: string) {
  const pool = openPool("postgres", 1);
  try {
    await requireOwnCluster(pool);
    return await pool.query(query);
  } finally {
    await pool.end();
  }
}

/** Drops and recreates one of this script's own databases, then migrates it. */
export async function createDatabase(name: string, migrationsFolder?: string) {
  if (!/^hc_judging_[a-z0-9_]+$/.test(name))
    throw new Error(`Refusing to recreate ${name}`);
  await admin(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await admin(`CREATE DATABASE "${name}"`);
  await migrateDatabase(name, migrationsFolder);
}

export async function cloneDatabase(from: string, name: string) {
  await dropDatabase(name);
  await admin(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${from}' AND state = 'idle'`,
  );
  await admin(`CREATE DATABASE "${name}" TEMPLATE "${from}"`);
}

export async function dropDatabase(name: string) {
  if (!/^hc_judging_[a-z0-9_]+$/.test(name))
    throw new Error(`Refusing to drop ${name}`);
  await admin(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
}

export async function databaseExists(name: string) {
  const result = await admin(
    `SELECT 1 FROM pg_database WHERE datname = '${name.replace(/'/g, "")}'`,
  );
  return result.rows.length > 0;
}

/** The committed baseline is empty: production tables predate it. */
async function baselineSql(): Promise<string[]> {
  const kit = createRequire(import.meta.url)("drizzle-kit/api");
  const first = JSON.parse(
    readFileSync(path.join(ROOT, "drizzle/meta/0000_snapshot.json"), "utf8"),
  );
  return kit.generateMigration(kit.generateDrizzleJson({}), first);
}

export async function migrateDatabase(name: string, migrationsFolder = path.join(ROOT, "drizzle")) {
  const pool = openPool(name, 1);
  try {
    await requireOwnCluster(pool);
    const { rows } = await pool.query(`SELECT to_regclass('public."user"') AS t`);
    if (!rows[0].t) {
      for (const statement of await baselineSql()) await pool.query(statement);
    }
    await migrate(drizzle({ client: pool }), {
      migrationsFolder,
    });
    // The seeder refuses any database without this marker.
    await pool.query(`CREATE SCHEMA IF NOT EXISTS rehearsal`);
    await pool.query(
      `CREATE TABLE IF NOT EXISTS rehearsal.marker (name text PRIMARY KEY)`,
    );
    await pool.query(
      `INSERT INTO rehearsal.marker VALUES ('${name}') ON CONFLICT DO NOTHING`,
    );
  } finally {
    await pool.end();
  }
}

/**
 * Environment for the app and tests. Every key found in a local .env file is
 * blanked, so real credentials on this machine are never loaded.
 */
export function rehearsalEnv(name = REHEARSAL_DB): Record<string, string> {
  const blanks: Record<string, string> = {};
  const known = [
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_S3_BUCKET_NAME",
    "AWS_SES_ACCESS_KEY_ID",
    "AWS_SES_SECRET_ACCESS_KEY",
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "WALLETWALLET_API_KEY",
    "JUDGING_GITHUB_TOKEN",
    "JUDGING_LIVE_URL",
    "JUDGING_LIVE_SOCKET",
    "JUDGING_LIVE_SECRET",
    "FORCE_HACKATHON_PHASE",
  ];
  for (const key of known) blanks[key] = "";
  for (const file of readdirSync(ROOT)) {
    if (!file.startsWith(".env") || file === ".env.example") continue;
    for (const line of readFileSync(path.join(ROOT, file), "utf8").split("\n")) {
      const key = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)?.[1];
      if (key) blanks[key] = "";
    }
  }
  // Auth.js reads an empty address as "don't trust this host", so a real one
  // is replaced instead. Without one it follows the request, phones included.
  for (const key of ["AUTH_URL", "NEXTAUTH_URL"])
    if (key in blanks || process.env[key]) blanks[key] = "http://localhost:3001";
  return {
    ...blanks,
    DATABASE_URL: databaseUrl(name),
    JUDGING_DB_PROXY_PORT: String(PROXY_PORT),
    JUDGING_REHEARSAL: "1",
    AUTH_SECRET: "rehearsal-only-secret-not-used-anywhere-else",
    AUTH_TRUST_HOST: "true",
    NEXT_PUBLIC_APP_URL: "http://localhost:3001",
    AWS_REGION: "us-east-1",
  };
}
