import { after } from "node:test";

import type { Db } from "@/lib/judging/principal";
import {
  cloneDatabase,
  dropDatabase,
  rehearsalEnv,
} from "@/scripts/judging/cluster";

/** A private copy of the migrated template, dropped when the file ends. */
export async function testDatabase(name: string): Promise<Db> {
  const database = `hc_judging_test_${name}`;
  await cloneDatabase("hc_judging_template", database);
  Object.assign(process.env, rehearsalEnv(database));
  const { db } = await import("@/lib/db");
  after(async () => {
    await globalThis._pool?.end();
    await dropDatabase(database);
  });
  return db;
}

export async function refuses(work: Promise<unknown>, pattern: RegExp) {
  try {
    await work;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (pattern.test(message)) return error as Error & { status?: number; extra?: any };
    throw new Error(`Refused for the wrong reason: ${message}`);
  }
  throw new Error(`Expected a refusal matching ${pattern}`);
}
