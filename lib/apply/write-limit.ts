import { sql } from "drizzle-orm";

import { db } from "@/lib/db";

// Allow a short sequence of human edits. A save never spends the submit slot.
const policy = {
  edit: { burst: 6, seconds: 1, parallel: 2, readers: 12 },
  submit: { burst: 1, seconds: 2, parallel: 1, readers: 12 },
  resume: { burst: 3, seconds: 10, parallel: 1, readers: 8 },
};
export type WriteAction = keyof typeof policy;
type Account = { id: string; role: string; status: string };

function createState() {
  return {
    active: { edit: 0, submit: 0, resume: 0 },
    accounts: new Map<string, { next: number; active: number }>(),
    database: 0,
    next: 0,
  };
}
const worker = globalThis as typeof globalThis & {
  applicationWrites?: ReturnType<typeof createState>;
};
const state = (worker.applicationWrites ??= createState());

export function admitLocal(action: WriteAction, id: string) {
  const { burst, seconds, parallel, readers } = policy[action];
  const key = action + ":" + id;
  const now = performance.now();
  const account = state.accounts.get(key) ?? { next: 0, active: 0 };
  if (account.active >= parallel || state.active[action] >= readers) return;
  const next = Math.max(now, account.next);
  if (next > now + (burst - 1) * seconds * 1000) return;

  if (state.accounts.size >= 4096 && !state.accounts.has(key)) {
    for (const [oldest, bucket] of state.accounts) {
      if (bucket.active === 0) {
        state.accounts.delete(oldest);
        break;
      }
    }
  }
  account.next = next + seconds * 1000;
  account.active++;
  state.accounts.set(key, account);
  state.active[action]++;
  return () => {
    account.active--;
    state.active[action]--;
  };
}

// Leave headroom in the 10-connection pool. No queue behind busy requests.
export function admitDatabase(charge = true) {
  const now = performance.now();
  if (state.database >= 6 || (charge && state.next > now + 1000)) return;
  if (charge) state.next = Math.max(now, state.next) + 1000 / 60;
  state.database++;
  return () => {
    state.database--;
  };
}

// Submission releases admission during S3 I/O. Reserve a slot only for its
// queries, without charging the worker throughput budget twice.
export async function withDatabaseSlot<T>(run: () => Promise<T>) {
  const release = admitDatabase(false);
  if (!release) throw new Error("Database busy");
  try {
    return await run();
  } finally {
    release();
  }
}

// Same allowance across workers. Each admitted request moves nextAt forward
// one interval. Skip busy rows, including the foreign key check on the user.
// Read fresh account state here, never from the JWT's role or status.
export async function admitAccount(action: WriteAction, userId: string) {
  const { burst, seconds } = policy[action];
  const result = await db.execute<Account>(sql`
    WITH account AS (
      SELECT id, role, "applicationStatus" AS status FROM "user"
      WHERE id = ${userId} FOR KEY SHARE SKIP LOCKED
    ), admitted AS (
      INSERT INTO "applicationWriteLimit" AS quota ("userId", action, "nextAt")
      SELECT id, ${action}, now() + make_interval(secs => ${seconds}) FROM account
      WHERE pg_try_advisory_xact_lock(hashtext(id), hashtext(${action}))
      ON CONFLICT ("userId", action) DO UPDATE
      SET "nextAt" = greatest(now(), quota."nextAt") + make_interval(secs => ${seconds})
      WHERE quota."nextAt" <= now() + make_interval(secs => ${(burst - 1) * seconds})
      RETURNING 1
    )
    SELECT account.* FROM account CROSS JOIN admitted
  `);
  return result.rows[0];
}

export function retrySeconds(action: WriteAction) {
  return policy[action].seconds;
}
