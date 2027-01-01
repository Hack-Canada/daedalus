# Portal resilience rollout

The core branch includes the judging and application-write changes from #98 and #99. Neon configuration is in #100. The optional operations dashboard in #101 builds on #98.

## Before deployment

1. Check the target database for duplicate dinners. Resolve any rows with organizers before applying migration 0021. The migration preserves historical scans and stops on duplicates.

```sql
SELECT "eventName", "userId", count(*)
FROM "checkIn"
WHERE "eventName" IN ('friday-dinner','saturday-dinner')
GROUP BY 1,2 HAVING count(*) > 1;
```

2. Apply migrations with the repository migration runner before switching application traffic. With #100, set the pooled runtime URL and corresponding direct migration URL, then run `npm run db:check` and `npm run db:migrate`. The portal database represents one event edition. If historical editions share it in future, add an edition key before reusing dinner names.
3. Configure a high-entropy server-only `CRON_SECRET` in the deployment environment. Verify the deployment supports the minute schedule in `vercel.json`. An authorized scheduler calls `GET /api/internal/delivery` with the bearer secret. Without it the endpoint rejects requests. Immediate background attempts still run, but the sweep is required for delayed retries and reconciliation.
4. Ship the new scanner and points clients with the APIs. Reload any open devices. Shop and adjustment requests require a UUID in `Idempotency-Key`. Retry the same operation from the same signed-in device after a lost response. If the device reloaded, check the ledger first. A new scan or a new adjustment is a separate action. Only Friday and Saturday dinners have a one-scan rule. There are no snack options.
5. With #101, provision the independent control store and access grants described in its operations guide. Keep the dashboard implementation of `walletUpdatesEnabled` and the worker's check before claiming a job. Preserve the polling minimum along with normal jitter and outage backoff. Keep `configureLocalProxy` before constructing the pool when combining #100 with judging.

## Limits to calibrate

These are starting limits. Run a staging rehearsal before launch. Use synthetic accounts, disconnected delivery providers and the expected network mix. Measure pool waits, accepted submissions, response times, 429s, 503s and oldest pending jobs. Check that active scoring and visit operations continue while edits are busy. A worker limit bounds that process only. Shared counters also use database capacity.

| Path | Initial allowance |
| --- | --- |
| Registration | 20/min and 300/hour overall, 5/10 min per browser tab, 4/10 min per address, 180/min per network source |
| Password sign-in | 10/5 min per account and 600/min per network source |
| Verification | 15 minutes, five guesses, 120 seconds between sends |
| Core delivery | 240 attempts/min across workers, up to five tries per job |
| Project submission | 3/10 seconds per actor and 4/10 seconds per project, separate edit quota |
| Pass email | One/minute and six/hour per user |

The hosting proxy must set the trusted source address. Missing addresses share a fallback bucket. A browser ID only helps with accidental repeats. Fixed windows can allow a burst at a boundary. Keep worker limits aligned with the configured database pool.

## Delivery and recovery

Jobs keep references and resolve current state before sending. Each worker leases one due job at a time for two minutes. After an outage, check pending age, expired challenges and terminal failures. A provider may accept a message before a worker loses its response. Confirm provider history before manually requeuing an uncertain delivery. Never put secrets, email bodies, pass links or verification codes in logs.

```sql
SELECT kind, count(*) AS pending, min("createdAt") AS oldest
FROM "deliveryJob"
WHERE "sentAt" IS NULL AND "cancelledAt" IS NULL AND "failedAt" IS NULL
GROUP BY kind;

SELECT id, kind, attempts, "failedAt" FROM "deliveryJob"
WHERE "failedAt" IS NOT NULL ORDER BY "failedAt" DESC LIMIT 50;
```

Pending wallet issuance stays locked after a timeout or ambiguous provider outcome. Confirm whether the provider created a pass before repairing the local record. A definitive missing-pass response permits replacement. Hourly points reconciliation logs a discrepancy count and leaves balances untouched.

## Firewall

`infra/stage-firewall.sh` targets the Hack Canada hacker portal. Inspect existing rules and drafts first to avoid duplicates. Preview the eight log-only rules offline with `VERCEL_CLI=echo bash infra/stage-firewall.sh`. Staging requires firewall write access. Check plan and billing before publishing. Review normal shared-campus traffic and adjust ceilings before enabling enforcement. No rule is published by this script.
