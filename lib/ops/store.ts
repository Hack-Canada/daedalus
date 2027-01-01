import { Pool } from "@neondatabase/serverless";

import { configureLocalProxy } from "@/lib/db/local-proxy";

import {
  configSchema,
  defaultConfig,
  type Change,
  type OpsConfig,
} from "./model";

let pool: Pool | undefined;
export function controlPool() {
  const url = process.env.OPS_DATABASE_URL;
  if (!url) return null;
  const identity = (value: string) => {
    const parsed = new URL(value);
    return `${parsed.hostname.replace(/-pooler(?=\.)/, "")}:${parsed.port || "5432"}${parsed.pathname}`;
  };
  for (const primary of [
    process.env.DATABASE_URL,
    process.env.OPS_METRICS_DATABASE_URL,
  ])
    if (primary && identity(primary) === identity(url))
      throw new Error("Control store must use a separate database");
  if (!pool) {
    configureLocalProxy(url);
    pool = new Pool({
      connectionString: url,
      max: 2,
      connectionTimeoutMillis: 1500,
      idleTimeoutMillis: 10000,
      options: "-c statement_timeout=2000 -c lock_timeout=1000",
    });
    pool.on("error", () => {
      /* request reports unavailable; never log DSNs */
    });
  }
  return pool;
}
export async function readControl() {
  const pool = controlPool();
  if (!pool) return { config: defaultConfig, revision: 0, updatedAt: null };
  const result = await pool.query(
    'SELECT config, revision, "updatedAt" FROM ops_control WHERE id = 1',
  );
  if (result.rows.length !== 1)
    throw new Error("Control store is not initialized");
  const row = result.rows[0];
  return {
    config: configSchema.parse(row.config),
    revision: Number(row.revision),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}
export class Conflict extends Error {}
export async function writeControl(change: Change, actorId: string) {
  const pool = controlPool();
  if (!pool) throw new Error("Control store not configured");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const before = await client.query(
      "SELECT config, revision FROM ops_control WHERE id = 1 FOR UPDATE",
    );
    if (!before.rows[0] || Number(before.rows[0].revision) !== change.revision)
      throw new Conflict("Controls changed. Refresh before saving.");
    const revision = change.revision + 1;
    await client.query(
      'UPDATE ops_control SET config = $1, revision = $2, "updatedAt" = now() WHERE id = 1',
      [JSON.stringify(change.config), revision],
    );
    // Actor is pseudonymous. No names, email, IP, session or credentials are stored.
    const actor = Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(actorId),
        ),
      ),
    )
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 16);
    await client.query(
      'INSERT INTO ops_audit (revision, actor, reason, "before", "after") VALUES ($1,$2,$3,$4,$5)',
      [
        revision,
        actor,
        change.reason,
        JSON.stringify(before.rows[0].config),
        JSON.stringify(change.config),
      ],
    );
    await client.query("COMMIT");
    return revision;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export type AuditEntry = {
  revision: number;
  actor: string;
  reason: string;
  createdAt: string;
  before: OpsConfig;
  after: OpsConfig;
};
export async function readAudit(): Promise<AuditEntry[]> {
  const pool = controlPool();
  if (!pool) return [];
  const result = await pool.query(
    'SELECT revision, actor, reason, "createdAt", "before", "after" FROM ops_audit ORDER BY revision DESC LIMIT 20',
  );
  return result.rows.map((row) => ({
    ...row,
    revision: Number(row.revision),
    createdAt: new Date(row.createdAt).toISOString(),
    before: configSchema.parse(row.before),
    after: configSchema.parse(row.after),
  }));
}
