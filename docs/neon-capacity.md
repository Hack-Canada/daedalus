# Neon connection and capacity preflight

This is readiness item 18, independent of judging (#98) and application burst
protection (#99). It provides configuration validation and a capacity worksheet;
it does not set admission/query budgets, provision monitoring, change a plan,
resize compute, or establish measured event capacity.

## Runtime and migration routes

Set these **server-only** values in the correct deployment environment using
the host's secret management. Copy each connection URL from the intended Neon
branch's Connect dialog. Do not put real URLs in commands, screenshots, PRs,
logs, or this document.

```dotenv
# Normal requests: Neon pooled endpoint (hostname ends in -pooler.neon.tech,
# or -pooler.<region>.<provider>.neon.tech).
DATABASE_URL=<pooled URL from Neon>
# Migration job / Drizzle tooling only: direct endpoint, same branch/database.
DIRECT_DATABASE_URL=<direct URL from Neon>
# Optional per-process pool limits; defaults preserve previous behavior.
DB_POOL_MAX=10
DB_POOL_IDLE_TIMEOUT_MS=30000
DB_POOL_CONNECT_TIMEOUT_MS=10000
```

Runtime reads only `DATABASE_URL`; setting `DIRECT_DATABASE_URL` cannot redirect
ordinary requests. A direct Neon runtime URL produces a fixed warning but keeps
working, so this change does not interrupt an existing deployment. A missing URL
also warns, allowing Next's build-time imports without credentials; requests
still need a working database. Invalid URLs or pool settings fail with sanitized
messages. Allowed pool maximum: 1–50; idle timeout: 1,000–300,000 ms; connection
timeout: 100–30,000 ms. These are configuration guardrails, not validated capacity
recommendations. Defaults are unchanged and should be tuned only with evidence.

`db:migrate` and `drizzle.config.ts` select `DIRECT_DATABASE_URL`, falling back to
`DATABASE_URL` for existing direct/local configurations. A Neon pooled migration
URL is rejected before creating a driver or running SQL. When both URLs exist,
the normalized endpoint, port and database must match; different migration roles
are allowed. Credentials are neither inferred nor rewritten. The migration pool
has one client, a 10-second connection timeout and closes on success or failure.
Drizzle Studio/generation also load this configuration and need a direct URL.

The Neon WebSocket driver and Drizzle transaction API remain in place. Local,
IPv4/IPv6 loopback and non-Neon URLs remain accepted. Local Postgres still needs
a compatible WebSocket proxy; this PR does not add TCP support or alter judging's
proxy configuration. When merging #98, preserve its `configureLocalProxy` call
before Pool construction. Dev pool reuse also checks tuning settings, so an env
reload replaces a pool whose URL **or limits** changed.

Run the explicit preflight in an already authorized environment with its normal
secret injection (Node 22.18+; it strips TypeScript types):

```sh
npm run db:check
npm run db:test
```

Preflight does **not** import the database client, connect, run migrations, fetch
secrets, or change infrastructure. It fails for a missing/direct Neon runtime URL,
missing/pooled migration URL, different targets, or invalid settings. Output is
limited to route classifications, variable name and numeric settings. A
`postgres` classification means a non-Neon URL whose pooling status requires
manual verification; it does not prove centralized pooling. Likewise, a
`neon-pooled` classification verifies URL shape, not DNS, credentials or access.
The check is explicit and is not inserted into the production build automatically.

## Capacity worksheet

Copy `docs/neon-capacity.example.json` to a temporary local file and replace every
number with verified limits. **All example numbers are synthetic**, including
the pooler limit. They are not this project's production configuration. Run:

```sh
npm run db:check -- --capacity /absolute/path/to/capacity.json
```

Inventory every client sharing this compute: hacker portal, admin, judging,
workers, scripts, previews, migration/Studio sessions and other roles/databases.
Each `workloads` entry describes a pooled-client deployment, with its maximum
simultaneous Node processes and pool maximum. Count both old and new deployments
during rollout, multiple regions and independent function bundles/pools. Request
concurrency is not the same as process count. Unknown host scaling ceilings mean
the inventory is incomplete; an average or current replica count is insufficient.

The check uses two separate constraints:

- Worst pooled clients = sum of `maxProcesses × poolMax` + `otherPooledClients`.
  This must fit the verified `poolerClientLimit` after `headroomPercent`.
- Backend commitment = `poolerBackendBudget` + `directConnectionBudget` +
  `reservedConnections`. This must fit the verified PostgreSQL `maxConnections`.
  `poolerBackendBudget` is the **aggregate** backend budget across all active
  user/database pairs, not a per-pair value. Direct budgets include migrations,
  admin tools and any clients bypassing pooling. Reserve includes PostgreSQL's
  reserved slots plus operational headroom. The calculator does not change limits
  to make these budgets hold.

Overcommitment exits nonzero. A pass means only that supplied connection budgets
fit; it cannot prove throughput, query/lock latency, CPU capacity or completeness
of the inventory. Record input sources and observation time alongside the local
worksheet. Do not claim readiness while a required value is unknown.

Neon's [pooling documentation](https://neon.com/docs/connect/connection-pooling)
distinguishes pooler client slots, per-user/database backend pools and PostgreSQL
connections. A large client limit is not equivalent query capacity. Transaction
pooling returns a backend after each transaction; avoid session-dependent state.
Use transaction-local settings and transaction-scoped locks. Migrations and tools
needing persistent session state use the direct route.

## Read-only production evidence to collect

Use an existing authorized Neon Console/API session and host metadata; do not
create credentials, connect through a different account or run a load test.
Record the selected project/branch/compute privately, then collect:

- Current compute size, autoscaling minimum/maximum, suspend policy and region;
  production function region(s), maximum processes and rollout overlap.
- Actual `max_connections`, reserved slots, pooler client limit and per-pair
  backend limits; all other clients sharing the compute.
- Peak active/idle/waiting pooler clients, pooler backend connections and total
  PostgreSQL connections; pool acquisition latency and timeout counts from the app.
- Query p50/p95/p99, transaction duration, lock waits/deadlocks, CPU/RAM and
  cold-start behavior over a relevant busy window. Note the observation window
  and retention gaps. An idle snapshot cannot establish event capacity.

The [Neon monitoring dashboard](https://neon.com/docs/introduction/monitoring-page)
separates client, pooler-server and total PostgreSQL connections. Collect those
alongside CPU/RAM and waiting clients; database activity alone cannot reveal all
clients queued at PgBouncer. Dashboard implementation belongs to item 20.

If SQL metadata access is already authorized, these queries return aggregates
without user identities, query text or application rows. Run manually via the
trusted SQL console, once; do not make a recurring polling job from them:

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '3s';
SELECT current_setting('max_connections')::int AS max_connections,
       current_setting('superuser_reserved_connections')::int AS superuser_reserved_connections,
       current_setting('reserved_connections', true) AS reserved_connections;
SELECT count(*) AS backends,
       count(*) FILTER (WHERE state = 'active') AS active,
       count(*) FILTER (WHERE state = 'idle in transaction') AS idle_in_transaction,
       count(*) FILTER (WHERE wait_event_type = 'Lock') AS waiting_on_lock
FROM pg_stat_activity
WHERE backend_type = 'client backend';
COMMIT;
```

Statistics visibility depends on permissions; partial visibility is not zero
usage. The observer itself adds a connection. These queries do not identify
PgBouncer's client queue or replace historical monitoring.

## Transaction compatibility and deployment

Static inspection on the base main revision found Drizzle callback transactions
and row locks, with no runtime session advisory locks, `LISTEN`, SQL `PREPARE`,
temporary tables or session `SET` dependencies. PostgreSQL `ON DELETE SET NULL`
is unrelated. Runtime schema helpers still exist on main and are owned by item 8.
The [serverless driver](https://neon.com/docs/serverless/serverless-driver) retains
interactive transactions over WebSockets; this PR does not replace them with HTTP.
Static inspection and unit tests do not prove behavior against a live pooler.

1. Verify the intended host environment and secret injection, inventory capacity,
   then run `db:check` there without printing values. Store only sanitized output.
   Resolve warnings before event readiness sign-off; do not change infrastructure
   or a paid plan as part of this PR.
2. In an isolated staging database with a real pooler, test auth, a committed and
   rolled-back transaction, concurrent row locking, application submit, shop
   redemption, wallet synchronization, and judging once #98 is merged. Confirm
   migrations target its direct endpoint. Use staging-only credentials/data.
3. Deploy through normal review. Check sanitized routing warnings, driver errors,
   acquisition waits and database metrics during ordinary traffic. The client
   connection timeout does not bound SQL execution or PgBouncer query waits;
   request/query admission and deadlines belong to item 4.
4. Reconcile function and Neon regions. Measure latency and cold starts before
   proposing any minimum compute, suspension or autoscaling change. A representative
   **staging-only** rehearsal needs separate authorization; no production load test
   is part of this work.
5. Roll back application code via the normal deployment path if needed. This PR
   creates no database migration or schema change. Keep secrets in their existing
   owner; never copy a runtime pooled URL into the migration variable.

## Evidence and limits (2026-12-31)

- Based on main `1c549b6806be28c3168e0fef42f474c4b886c061`, without #98/#99.
- Authorized Vercel CLI project/deployment metadata confirmed Hack Canada's
  `daedalus-hacker-portal`, repository `Hack-Canada/daedalus`, production branch
  `main`, Node 22.x, Bun install/build, and latest READY production revision
  matching that main commit. Deployment inspection listed sampled function outputs
  in `iad1`; this does not establish every function's region or the database region.
  This is host metadata, not database evidence.
- No production secret values were inspected or downloaded. No authorized Neon
  management/monitoring source was available in this worktree. Deployed routing,
  compute/autoscaling/suspend settings, connection limits, region alignment,
  historical utilization and latency remain **unverified**.
- Automated checks cover routing, tuning, target mismatch, local compatibility,
  secret-free output and both capacity constraints. They use synthetic URLs and
  limits and make no database connections. No live migrations, production traffic
  rehearsal, infrastructure or plan changes were performed.
- Validation: 14 tests passed on Node 22.18 and Node 26; targeted ESLint and
  `tsc --noEmit` passed. `npm run build` completed without database credentials,
  with Edge-runtime warnings in existing AWS/bcrypt/auth imports, an existing
  PassCard lint warning, and database-unconfigured fallback errors during page
  generation. This was a build check, not a successful database smoke test.
