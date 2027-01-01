type Environment = Record<string, string | undefined>;

export type DatabaseRoute = "neon-pooled" | "neon-direct" | "postgres";

function parseConnection(value: string, variable: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // URL errors can include the input, which contains credentials.
    throw new Error(`${variable} must be a valid PostgreSQL URL`);
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    url.pathname.length <= 1 ||
    ["host", "hostaddr", "port", "dbname", "database"].some((key) =>
      url.searchParams.has(key),
    )
  ) {
    throw new Error(
      `${variable} must specify its PostgreSQL host and database in the URL, without routing overrides`,
    );
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const neon = hostname.endsWith(".neon.tech");
  const pooled = neon && hostname.split(".")[0].endsWith("-pooler");
  return {
    route: (neon
      ? pooled
        ? "neon-pooled"
        : "neon-direct"
      : "postgres") as DatabaseRoute,
    // Only used for equality checks. Never log this or the original URL.
    target: `${neon ? hostname.replace(/-pooler(?=\.)/, "") : hostname}:${url.port || "5432"}${url.pathname}`,
  };
}

function integer(
  env: Environment,
  key: string,
  fallback: number,
  min: number,
  max: number,
) {
  const raw = env[key];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (
    !/^\d+$/.test(raw) ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(`${key} must be an integer between ${min} and ${max}`);
  }
  return value;
}

export function runtimeDatabaseConfig(env: Environment, strict = false) {
  const connectionString = env.DATABASE_URL;
  const route = connectionString
    ? parseConnection(connectionString, "DATABASE_URL").route
    : "unconfigured";
  const warnings: string[] = [];
  if (route === "unconfigured") {
    warnings.push(
      "DATABASE_URL is not set; configure it before serving requests",
    );
  } else if (route === "neon-direct") {
    warnings.push(
      "DATABASE_URL uses a direct Neon endpoint; use the pooled URL for runtime traffic",
    );
  }
  if (strict && warnings.length) throw new Error(warnings.join("; "));
  return {
    route,
    warnings,
    pool: {
      connectionString,
      max: integer(env, "DB_POOL_MAX", 10, 1, 50),
      idleTimeoutMillis: integer(
        env,
        "DB_POOL_IDLE_TIMEOUT_MS",
        30_000,
        1_000,
        300_000,
      ),
      connectionTimeoutMillis: integer(
        env,
        "DB_POOL_CONNECT_TIMEOUT_MS",
        // Neon WebSocket connects from a laptop often take longer than 2s.
        10_000,
        100,
        30_000,
      ),
    },
  };
}

export function migrationDatabaseConfig(env: Environment) {
  const source = env.DIRECT_DATABASE_URL
    ? "DIRECT_DATABASE_URL"
    : "DATABASE_URL";
  const connectionString = env[source];
  if (!connectionString)
    throw new Error(
      "Set DIRECT_DATABASE_URL or a direct DATABASE_URL for migrations",
    );
  const migration = parseConnection(connectionString, source);
  if (migration.route === "neon-pooled") {
    throw new Error(
      "Migrations require a direct endpoint; set DIRECT_DATABASE_URL to the Neon direct URL",
    );
  }
  if (env.DATABASE_URL && env.DIRECT_DATABASE_URL) {
    const runtime = parseConnection(env.DATABASE_URL, "DATABASE_URL");
    if (runtime.target !== migration.target) {
      throw new Error(
        "DATABASE_URL and DIRECT_DATABASE_URL must target the same endpoint and database",
      );
    }
  }
  return { source, route: migration.route, connectionString };
}
