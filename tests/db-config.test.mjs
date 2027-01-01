import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  migrationDatabaseConfig,
  runtimeDatabaseConfig,
} from "../lib/db/connection-config.ts";

const pooled =
  "postgresql://app:secret-marker@ep-example-pooler.us-east-2.aws.neon.tech/event?sslmode=require";
const direct = pooled.replace("-pooler", "");
const local = "postgres://dev:secret-marker@localhost:55432/judging";

test("runtime preserves pooled URL and existing driver defaults", () => {
  const config = runtimeDatabaseConfig({ DATABASE_URL: pooled }, true);
  assert.equal(config.route, "neon-pooled");
  assert.deepEqual(config.pool, {
    connectionString: pooled,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  assert.deepEqual(config.warnings, []);
  assert.equal(
    runtimeDatabaseConfig(
      {
        DATABASE_URL: pooled,
        DIRECT_DATABASE_URL: "ignored-invalid-migration-url",
      },
      true,
    ).pool.connectionString,
    pooled,
  );
});

test("direct Neon keeps runtime compatible but fails the strict preflight", () => {
  const config = runtimeDatabaseConfig({ DATABASE_URL: direct });
  assert.equal(config.pool.connectionString, direct);
  assert.equal(config.warnings.length, 1);
  assert.throws(
    () => runtimeDatabaseConfig({ DATABASE_URL: direct }, true),
    /pooled URL/,
  );
});

test("local Postgres and proxy addresses keep their URL and pool tuning", () => {
  for (const url of [
    local,
    "postgres://dev@127.0.0.1:5432/judging",
    "postgres://dev@[::1]:5432/judging",
    "postgres://app@database.internal/event",
  ]) {
    const config = runtimeDatabaseConfig(
      {
        DATABASE_URL: url,
        DB_POOL_MAX: "3",
        DB_POOL_IDLE_TIMEOUT_MS: "1000",
        DB_POOL_CONNECT_TIMEOUT_MS: "8000",
      },
      true,
    );
    assert.equal(config.route, "postgres");
    assert.deepEqual(config.pool, {
      connectionString: url,
      max: 3,
      idleTimeoutMillis: 1000,
      connectionTimeoutMillis: 8000,
    });
    assert.equal(
      migrationDatabaseConfig({ DATABASE_URL: url }).connectionString,
      url,
    );
  }
});

test("build import without a database remains possible; preflight requires configuration", () => {
  assert.equal(runtimeDatabaseConfig({}).route, "unconfigured");
  assert.throws(
    () => runtimeDatabaseConfig({}, true),
    /DATABASE_URL is not set/,
  );
  assert.throws(() => migrationDatabaseConfig({}), /Set DIRECT_DATABASE_URL/);
});

test("pool settings reject zero, junk, fractions, blanks and oversized limits", () => {
  for (const [key, values] of Object.entries({
    DB_POOL_MAX: ["0", "51", "3.5", "Infinity", "", " 3", "3connections"],
    DB_POOL_IDLE_TIMEOUT_MS: ["0", "999", "300001"],
    DB_POOL_CONNECT_TIMEOUT_MS: ["0", "99", "30001"],
  })) {
    for (const value of values)
      assert.throws(
        () => runtimeDatabaseConfig({ DATABASE_URL: pooled, [key]: value }),
        new RegExp(key),
      );
  }
});

test("malformed URLs and routing overrides fail without echoing secrets", () => {
  for (const value of [
    "secret-marker",
    "https://secret-marker@example.test/db",
    "postgres://secret-marker@example.test",
    `${pooled}&host=secret-marker`,
    `${pooled}&port=1234`,
  ]) {
    for (const run of [
      () => runtimeDatabaseConfig({ DATABASE_URL: value }),
      () => migrationDatabaseConfig({ DIRECT_DATABASE_URL: value }),
    ]) {
      assert.throws(
        run,
        (error) =>
          !error.message.includes("secret-marker") &&
          !error.message.includes("example.test"),
      );
    }
  }
});

test("only the Neon hostname determines routing; query strings and lookalike domains cannot spoof it", () => {
  assert.equal(
    runtimeDatabaseConfig(
      {
        DATABASE_URL: pooled.replace(
          "ep-example-pooler.us-east-2.aws.neon.tech",
          "EP-EXAMPLE-POOLER.US-EAST-2.AWS.NEON.TECH.",
        ),
      },
      true,
    ).route,
    "neon-pooled",
  );
  assert.throws(
    () =>
      migrationDatabaseConfig({
        DIRECT_DATABASE_URL: pooled.replace("neon.tech", "NEON.TECH."),
      }),
    /direct endpoint/,
  );
  assert.equal(
    runtimeDatabaseConfig({
      DATABASE_URL: `${direct}&application_name=-pooler`,
    }).route,
    "neon-direct",
  );
  assert.equal(
    runtimeDatabaseConfig({
      DATABASE_URL: "postgres://app@ep-name-pooler.neon.tech.example.test/db",
    }).route,
    "postgres",
  );
});

test("migrations select direct URL, permit a distinct role, and reject pooled or wrong targets", () => {
  const selected = migrationDatabaseConfig({
    DATABASE_URL: pooled,
    DIRECT_DATABASE_URL: direct.replace("app:", "migrator:"),
  });
  assert.equal(selected.source, "DIRECT_DATABASE_URL");
  assert.equal(selected.route, "neon-direct");
  assert.equal(
    migrationDatabaseConfig({ DATABASE_URL: direct }).source,
    "DATABASE_URL",
  );
  assert.equal(
    migrationDatabaseConfig({ DIRECT_DATABASE_URL: direct }).connectionString,
    direct,
  );
  assert.throws(
    () => migrationDatabaseConfig({ DATABASE_URL: pooled }),
    /direct endpoint/,
  );
  assert.throws(
    () => migrationDatabaseConfig({ DIRECT_DATABASE_URL: pooled }),
    /direct endpoint/,
  );
  for (const wrong of [
    direct.replace("ep-example", "ep-other"),
    direct.replace("/event", "/wrong"),
    local,
  ]) {
    assert.throws(
      () =>
        migrationDatabaseConfig({
          DATABASE_URL: pooled,
          DIRECT_DATABASE_URL: wrong,
        }),
      /same endpoint and database/,
    );
  }
});

const script = fileURLToPath(
  new URL("../scripts/db-check.mjs", import.meta.url),
);
test("preflight emits only sanitized config and exits nonzero for bad routing or capacity", () => {
  const cwd = mkdtempSync(join(tmpdir(), "daedalus-db-check-"));
  const env = {
    ...process.env,
    DATABASE_URL: pooled,
    DIRECT_DATABASE_URL: direct,
    DB_POOL_MAX: "10",
    DB_POOL_IDLE_TIMEOUT_MS: "30000",
    DB_POOL_CONNECT_TIMEOUT_MS: "2000",
  };
  const run = (overrides = {}, args = []) =>
    spawnSync(
      process.execPath,
      ["--experimental-strip-types", script, ...args],
      { cwd, env: { ...env, ...overrides }, encoding: "utf8" },
    );
  try {
    const success = run();
    assert.equal(success.status, 0, success.stderr);
    const output = JSON.parse(success.stdout);
    assert.equal(output.runtimeRoute, "neon-pooled");
    assert.equal(output.migrationRoute, "neon-direct");
    assert.equal(output.poolMaxPerProcess, 10);
    const planPath = join(cwd, "plan.json");
    writeFileSync(
      planPath,
      JSON.stringify({
        workloads: [{ maxProcesses: 10, poolMax: 10 }],
        otherPooledClients: 0,
        poolerClientLimit: 100,
        maxConnections: 100,
        poolerBackendBudget: 80,
        directConnectionBudget: 10,
        reservedConnections: 10,
        headroomPercent: 20,
      }),
    );
    const cases = [
      run({ DATABASE_URL: direct }),
      run({ DIRECT_DATABASE_URL: pooled }),
      run({ DATABASE_URL: "secret-marker" }),
      run({ DB_POOL_MAX: "secret-marker" }),
      run({}, ["--capacity", planPath]),
      run({}, ["--capacity", join(cwd, "secret-marker")]),
    ];
    writeFileSync(planPath, "secret-marker");
    cases.push(run({}, ["--capacity", planPath]));
    for (const result of [success, ...cases]) {
      assert.doesNotMatch(
        result.stdout + result.stderr,
        /secret-marker|ep-example|postgresql:\/\//,
      );
    }
    for (const result of cases) assert.equal(result.status, 1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
