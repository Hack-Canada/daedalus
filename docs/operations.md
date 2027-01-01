# Event operations

`/operations` is an enrolled organizer/administrator workspace for usage, availability, freshness, costs, thresholds, in-app alerts and emergency controls. It is separate from the portal shell so a primary database failure does not prevent an already signed-in operator from opening it. No analytics/session replay runs on this route. The navigation uses a full page load to leave the portal's analytics context.

This PR is stacked on `feat/judging-live-updates` (#98). It does not deploy infrastructure, change production configuration, send notifications, buy capacity or apply migrations. Provider adapters are opt-in and issue reads only.

See [Native usage and billing integrations](operations-providers.md) for source coverage, scopes, billing limitations, permissions and setup. Native collectors supply Vercel FOCUS, Neon consumption, AWS CloudWatch/Cost Explorer, SES statistics and WalletWallet usage. The strict external telemetry adapter remains optional for additional instrumentation and invoice observations.

## What is measured

| Source          | Built-in observation                                                      | Additional telemetry supported                                                           |
| --------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Vercel          | FOCUS charge feed and metered usage when configured                                      | Requests, invocations, duration, p95 latency, error rate, bandwidth, cost, availability  |
| Neon / Postgres | Database size, database-local sessions and lock waits                     | CPU, query p95 latency, compute hours, cost, availability                                |
| SES             | Rolling 24-hour sends, send quota, maximum send rate                      | Bounces, complaints, failed sends, cost, availability                                    |
| S3              | Bucket access check with `HeadBucket`; no object listing or content reads | Stored bytes, requests, upload volume/failures, cost, availability                       |
| AppSync         | FOCUS charge feed and metered usage when configured                                      | Messages, active connections, connection minutes, errors, reconnects, cost, availability |
| Judging         | Active event project count, submitted scorecards, unresolved issues       | Successful score saves, missing scorecards, sync p95 delay                               |
| Applications    | Submitted and draft counts                                                | Duplicate suppression and failures                                                       |
| Wallet          | Issued and pending pass records                                           | Issuance failures, sync p95 delay, cost, external availability                           |
| Delivery queue  | Pending/failed jobs, oldest pending age, attempts on pending jobs         | Aggregate adapter observations                                                           |

A successful aggregate query means those tables can be read; it does **not** certify end-to-end application or external provider health. The wallet record query does not probe WalletWallet. Missing judging events produce no project/score metrics, rather than invented zero measurements. Postgres sessions are not a Neon account connection cap. Costs are provider-reported USD observations, not estimates or a complete invoice. Different billing windows are shown individually and are never added into a misleading total.

Snapshot counts use the observation instant as their interval. Provider usage keeps the adapter's actual interval. Database/optional telemetry values older than five minutes are marked stale and stop producing threshold alerts. Native metrics have source-specific freshness windows, including 2–3 days for daily billing/storage observations. Unconfigured capabilities never become zero or “healthy.” Check failures and failed telemetry generate alerts. Quotas alert at 80%/95%; administrators can add absolute warning/critical values in each metric's displayed unit. Alerts appear only in this dashboard; no email, webhook or notification is sent. There is no background monitoring job: an open visible dashboard refreshes once per minute, and data collection is coalesced/cached for 60 seconds per server process. Multiple serverless instances can each refresh once per minute. It is not a historical metrics store.

Configuration keys are listed in [operations.env.example](operations.env.example).

## Enrollment and outage access

Set `OPS_VIEWER_IDS` to the internal account IDs of allowed organizers/admins. Set `OPS_ADMIN_IDS` to allowed administrators. A decrypted, unexpired existing Auth.js session must carry the corresponding staff role **and** its ID must be enrolled. Only an administrator in `OPS_ADMIN_IDS` can write. Judges, volunteers, hackers, sponsors and unenrolled staff cannot read or write this API. The dashboard never returns user records, account IDs, tokens, DSNs, bucket names or provider errors. Audit actors use a stable truncated SHA-256 identifier, not names or email. Do not put personal data or secrets in change reasons.

This intentionally avoids the normal Auth.js callback, which refreshes roles through the primary DB. Enrollment is a separate operations grant. Removing a role in the primary DB does not revoke an already-issued operations session immediately: remove the ID from the deployment allowlist (or rotate the auth secret to revoke all sessions). Remove ops enrollment as part of staff offboarding. During an outage, existing valid sessions work; new sign-in still needs the normal authentication service. Enroll and sign in before an incident. There is no unauthenticated bypass or recovery password.

Set `OPS_ORIGIN` to the exact public HTTPS origin (or `http://localhost:3001` for local work). Writes require this Origin, a non-cross-site fetch, JSON, a bounded 16 KiB body, a current revision, an explicit reason and an administrator grant. Missing origin configuration refuses writes. API and page responses are private/no-store/noindex. The page requires access independently of middleware. HTTP API responses check enrollment before collecting any data.

## Independent control store

Provision a separate Postgres database in a separate failure domain from the primary DB. A different database on the **same** Neon compute does not protect against that compute's outage. No resource is provisioned by this code. Set `OPS_DATABASE_URL` only after applying `scripts/ops/001-control-store.sql` explicitly to that database. It is rerunnable, outside the portal's Drizzle journal, and has no `0021` collision with the parent release. Runtime never creates tables or runs DDL.

Use a dedicated non-owner runtime role. As the control-store administrator, grant only:

```sql
GRANT USAGE ON SCHEMA public TO ops_runtime;
GRANT SELECT, UPDATE ON ops_control TO ops_runtime;
GRANT SELECT, INSERT ON ops_audit TO ops_runtime;
```

Do not grant DELETE/TRUNCATE/UPDATE on `ops_audit` or use the table owner/superuser as the application role. Back up this small independent store under the organization's existing policy. Config and audit insert commit in the same transaction. If audit insertion fails, the configuration update rolls back. Revision compare-and-swap rejects concurrent stale edits with HTTP 409. The UI preserves pending edits, requires confirmation and records the latest 20 revisions including saved values. The audit table retains all revisions.

Controls are coalesced/cached for at most five seconds per server process. The writing instance invalidates its own cache immediately. A configured store that fails, times out or returns invalid configuration falls back to essential mode rather than reopening optional work. Restoring it automatically restores its saved configuration after the cache expires. If no store is configured, normal mode preserves existing behavior and the dashboard disables editing.

Environment restrictions provide a deployment-controlled fallback without the primary DB: `OPS_FORCE_MODE=normal|reduced|essential` and `OPS_DISABLED_SERVICES=walletUpdates,passEmail,...`. These settings only make saved settings more restrictive. A force of `normal` cannot override saved essential mode. Invalid mode/service names pause all optional work to avoid a typo reopening a service. These environment edits require the organization's normal deployment process; they are not part of this PR's execution. The dashboard reports when environment restrictions are active.

## Controls and preserved paths

| Service                                                        | Normal           | Reduced    | Essential  | Enforcement                                                                                               |
| -------------------------------------------------------------- | ---------------- | ---------- | ---------- | --------------------------------------------------------------------------------------------------------- |
| Authentication, verification/reset email                       | On               | On         | On         | No operational gate                                                                                       |
| Check-in, judging scores, clocks, submissions, public schedule | On               | On         | On         | No operational gate                                                                                       |
| Judging AppSync live updates                                   | On               | On         | Paused     | No new live passes or publications; existing clients drop subscriptions on their next successful snapshot |
| Passive judging refresh floor                                  | Existing cadence | 15 seconds | 30 seconds | `X-Judging-Poll-Min` honored on 200 and 304; commands still refresh immediately                           |
| Shop redemptions                                               | On               | On         | Paused     | Server redemption entry point                                                                             |
| Application reminders                                          | On               | Paused     | Paused     | Reminder sender before rendering/sending                                                                  |
| Pass email                                                     | On               | Paused     | Paused     | Server route before rendering/sending                                                                     |
| Wallet point/check-in updates                                  | On               | Paused     | Paused     | Sync entry points and pass refresh                                                                        |
| Games                                                          | On               | Paused     | Paused     | Cups game server route                                                                                    |
| Betting                                                        | On               | Paused     | Paused     | New bet server route; organizer settlement remains available                                              |
| Profile visit rewards                                          | On               | Paused     | Paused     | Server reward route; profile viewing remains available                                                    |

Every optional service also has its own pause toggle. Unchecking one cannot bypass a restrictive mode or environment restriction. Existing phase/eligibility/permission rules still apply when a service is enabled. “Running” means operationally allowed, not a provider health guarantee. The mode draft shows proposed states; the running/paused column always shows current effective states.

The live update switch is paired with a passive refresh floor so stopping AppSync does not increase polling. Timers still tick locally from server time, score and clock commands run normally, and action-triggered refreshes remain immediate. An already-connected device learns the new mode on its next successful snapshot (up to its existing 60-second safety poll). The five-second propagation bound applies to server-side control reads, not immediate delivery to sleeping/offline clients.

### Parent release interfaces and deferred work

Call `await optionalServiceEnabled(service)` from `lib/ops/runtime` at the last safe point before optional work. A false result means **paused**, not successfully delivered. Do not mark queued work sent/failed or discard it because of this result. Core transactional messages stay ungated. The parent wallet worker calls `walletUpdatesEnabled()` from `lib/wallet/updates-enabled.ts` before claiming jobs so a pause preserves its queue. When merging the two PRs, **keep this PR’s implementation of that helper**, which delegates to `optionalServiceEnabled("walletUpdates")`; the parent’s standalone helper defaults to enabled. The parent release owns durable delivery and wallet retry/reconciliation behavior; this PR does not install a second queue or claim a paused wallet update was durably queued. Existing wallet sync calls return without external work while paused. Wallet records and current point balances remain intact, but an event-specific check-in update needs parent reconciliation/retry after re-enabling. Pass issuance and revocation are deliberately not paused.

Queue metrics use only this documented parent contract:

```text
deliveryJob(createdAt, sentAt, attempts, failedAt, cancelledAt, kind, ...)
pending = sentAt IS NULL AND failedAt IS NULL AND cancelledAt IS NULL
failed = failedAt IS NOT NULL
oldest = maximum age of pending createdAt; 0 only when no pending jobs
```

Cancelled jobs are excluded from the pending count, oldest pending age and attempts on pending jobs.

No recipients, payloads or per-user details are queried. An absent table is “not configured,” not an error count of zero. Counts cover all kinds; no unreliable guess about “critical” job kind names is made.

## Read-only adapters

`OPS_METRICS_DATABASE_URL` must be explicitly configured; it never falls back to the privileged application DSN. Use a read-only role with SELECT on the tables in `lib/ops/collect.ts`. The pool is capped at one connection per process, with a two-second statement timeout, a connection deadline and read-only transactions. It uses fixed aggregate SQL, not arbitrary queries. Query failures are isolated by capability.

Native AWS adapters require separate `OPS_AWS_*` credentials and opt-in flags. They never reuse the application's sending/storage credentials. Grant `ses:GetSendQuota` and `ses:GetSendStatistics` for SES. Grant only bucket-level `s3:ListBucket` on the intended bucket for the S3 access check; do not grant object access or mutation. Set the actual AWS region. The checks have three-second abort deadlines, one SDK attempt and no sending/writing API calls. See [SES GetSendQuota](https://docs.aws.amazon.com/ses/latest/APIReference/API_GetSendQuota.html) and [S3 HeadBucket](https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadBucket.html).

Native provider collectors are opt-in and use the configuration in [operations-providers.md](operations-providers.md). For additional instrumentation or exact external invoices, connect an organization-managed read-only exporter using `OPS_TELEMETRY_URL` (HTTPS) and `OPS_TELEMETRY_TOKEN`. It must supply real provider observations for the intended deployment/account. Do not forward API credentials, customer identifiers or row-level data. No exporter infrastructure is installed by this PR. Requests refuse redirects and enforce a 3.5-second timeout and 64 KiB limit.

The versioned, strict JSON schema is `telemetrySchema` in `lib/ops/telemetry.ts`. `metricDefinitions` in `lib/ops/model.ts` is the complete ID/unit allowlist. Format:

```ts
{
  version: 1,
  metrics: Array<{
    id: MetricId; value: number; limit?: number;
    observedAt: string; periodStart: string; periodEnd: string; // ISO UTC instants
  }>;
  availability: Array<{ provider: Provider; available: boolean; observedAt: string }>;
}
```

Values must be finite/nonnegative; limits positive. Metric/provider IDs may appear once. Unknown fields, labels, links, identity fields, future observation times and inverted intervals are refused. `percent` units use 0–100; cost uses USD; latency uses milliseconds unless a metric explicitly says seconds. Send only the most recent measured interval. Native metrics take precedence; telemetry fills gaps. Native capability checks take precedence over telemetry so external data cannot hide a failed local check. Provider availability must be reported explicitly; a usage counter is not a health check. Stale adapter values stay visibly stale. The exporter must preserve provider timestamps and billing windows, rather than stamping old data with the fetch time.

## Verification and rollout

1. Run `npm run ops:test`. It creates and migrates two isolated local Postgres databases on ports 54439/54440, clears provider credentials from the child process, tests auth, audit rollback, concurrency, queue aggregates and outages, then stops its local cluster. It never loads local env files. Test roles and databases exist only under `.rehearsal/`.
2. Run the existing judging tests, TypeScript, lint and production build. Then `npm run ops:smoke` starts the built app on port 3001 with an unavailable primary DSN and a separate local control DB. It refuses an occupied port, verifies the isolated page/API, audited writes, paused API responses, public schedule and core check-in authentication, and stops only the server/cluster it started. No production/provider credentials are required.
3. In an isolated staging deployment, enroll one organizer and one admin; verify staff/nonstaff access and no analytics request on `/operations`. Configure the independent store with the least-privilege role and set the exact origin.
4. Connect read-only adapters individually. Confirm provider account/project, periods, timestamps, permission failures, missing tables, invalid/oversize telemetry and stale observations. Confirm incomplete costs remain labeled.
5. Exercise each pause through direct API calls, not only the UI. Verify scores, clocks, check-in, authentication, submission and the unauthenticated public schedule in every mode. Stop the primary database and make an audited control change using an existing admin session. Stop the control store and confirm optional work pauses while core routes remain un-gated.
6. Rehearse restoring normal mode and draining/reconciling parent-owned deferred work. Measure the added five-second control-cache reads under representative serverless concurrency. Monitor the independent store as a dependency.
7. Deployment remains a separate human-authorized action. Roll back by reverting the application commit. Keep the independent audit/control database intact; do not drop data as part of rollback. Remove deployment overrides only after the incident has been resolved.

## Verification on this branch

- 19 operations tests passed against isolated local PostgreSQL, including real Auth.js session decoding, organizer/admin boundaries, optimistic concurrency, immutable audit-role permissions, rollback on audit failure, independent control writes during a primary outage, control-store outage, strict telemetry/freshness checks, and the parent queue aggregate contract.
- All 102 existing judging regression tests passed, including score saves, clock authorization, live updates, scheduling and migration paths.
- TypeScript and production build passed. Repository lint has no errors; it reports two pre-existing warnings in `PassCard.tsx` and `useQRScanner.ts`.
- Production HTTP smoke passed with the primary database unavailable: private page/API accessible to the enrolled admin, audited essential-mode save, no Clarity script, five paused direct APIs returning 503, public schedule returning 200, and core check-in returning its ordinary unauthenticated 401.
- Dependency versions were unchanged; local verification reused an existing installation with matching dependencies/devDependencies. Provider accounts, real AWS reads, billing exporters, production rollout and visual browser acceptance were not exercised.
