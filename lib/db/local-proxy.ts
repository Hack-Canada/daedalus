import { neonConfig } from "@neondatabase/serverless";

const LOOPBACK = new Set(["localhost", "127.0.0.1"]);

/** True only for a database on this machine with the proxy port set. */
export function usesLocalProxy(connectionString = process.env.DATABASE_URL) {
  const port = process.env.JUDGING_DB_PROXY_PORT;
  if (!port || !/^\d+$/.test(port) || !connectionString) return false;
  try {
    return LOOPBACK.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

/**
 * The Neon driver speaks Postgres over WebSockets. A plain local Postgres needs
 * a proxy in front of it. This never changes how a remote database is reached.
 */
export function configureLocalProxy(connectionString?: string) {
  if (!usesLocalProxy(connectionString)) return;
  neonConfig.wsProxy = (host, port) =>
    `127.0.0.1:${process.env.JUDGING_DB_PROXY_PORT}/?address=${host}:${port}`;
  neonConfig.useSecureWebSocket = false;
  neonConfig.forceDisablePgSSL = true;
  neonConfig.pipelineConnect = false;
  neonConfig.pipelineTLS = false;
}
