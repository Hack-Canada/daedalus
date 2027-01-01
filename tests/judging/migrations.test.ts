import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  createDatabase,
  dropDatabase,
  openPool,
  rehearsalEnv,
  ROOT,
} from "@/scripts/judging/cluster";

const journal = JSON.parse(
  readFileSync(path.join(ROOT, "drizzle/meta/_journal.json"), "utf8"),
) as {
  entries: { tag: string; when: number }[];
};

function deploy(name: string) {
  return spawnSync(
    process.execPath,
    ["--import", "./scripts/judging/register.mjs", "scripts/db-migrate.ts"],
    {
      cwd: ROOT,
      env: { ...process.env, ...rehearsalEnv(name) },
      encoding: "utf8",
    },
  );
}

// The 0000 SQL file is empty. createDatabase restores its snapshot first,
// exactly as it does for the rest of the rehearsal suite.
for (const count of [0, 15, 17]) {
  test(`deploy and rerun after ${count} recorded migrations`, async (t) => {
    const folder = mkdtempSync(path.join(tmpdir(), "daedalus-migrations-"));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    const entries = journal.entries.slice(0, count);
    mkdirSync(path.join(folder, "meta"));
    writeFileSync(
      path.join(folder, "meta/_journal.json"),
      JSON.stringify({ ...journal, entries }),
    );
    for (const { tag } of entries) {
      copyFileSync(
        path.join(ROOT, "drizzle", tag + ".sql"),
        path.join(folder, tag + ".sql"),
      );
    }

    const name = "hc_judging_upgrade_" + count;
    await createDatabase(name, folder);
    const pool = openPool(name);
    t.after(async () => {
      await pool.end();
      await dropDatabase(name);
    });
    for (let run = 0; run < 2; run++) {
      const result = deploy(name);
      assert.equal(result.status, 0, result.stderr);
    }
    const { rows } = await pool.query(
      "SELECT created_at FROM drizzle.__drizzle_migrations ORDER BY id",
    );
    assert.deepEqual(
      rows.map((r) => Number(r.created_at)),
      journal.entries.map((e) => e.when),
    );

    if (count === 15) {
      // A correct-looking ledger must not hide a missing database guard.
      await pool.query(
        'ALTER TABLE "judgingVisit" DROP CONSTRAINT "judgingVisit_team_overlap"',
      );
      const broken = deploy(name);
      assert.notEqual(broken.status, 0);
      assert.match(broken.stderr, /Missing judging overlap guards/);
    }
  });
}
