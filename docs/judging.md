# Judging

Everything lives under `/judging`. Each person signs in and lands on their own screen.

| Who | Where | How they sign in |
| --- | --- | --- |
| Hackers | `/judging/team`, `/judging/submit`, and the top of `/` | Portal account |
| Judges | `/judging/judge` | The Google account an organizer invited |
| Track reviewers | `/judging/review` | The Google account an organizer invited |
| Timekeepers | `/judging/volunteer` | Portal account an organizer added |
| Organizers | `/judging/ops` | Portal account an organizer added |
| Sponsors | `/judging/sponsor` | Company and code |
| Room screens | `/judging/display` | None |

## Rehearse on one machine

Use Node 26. The first run downloads a local PostgreSQL binary from npm. The rehearsal uses synthetic accounts and a database inside the checkout. Keep it on a trusted network because anyone who can reach the rehearsal page can switch roles.

See the [300-team rehearsal log](judging-rehearsal.md) for capacity, walkthroughs and known testing limits.

```bash
npm ci --ignore-scripts
npm run judging -- scene live   # 300 made-up teams, 8 minutes before the first demo
npm run judging -- dev          # http://localhost:3001/judging/rehearsal
```

Pick anyone on `/judging/rehearsal`. That page also moves the clock. To be two people at once,
use two browser profiles, or `localhost` and `127.0.0.1`.

```bash
npm run judging                 # every command
npm run judging -- scene setup  # before pairing and publishing
npm run judging -- scene picks  # all 300 demos played, about a minute
npm run judging -- scene results # replay through all 12 final ballots
npm run judging -- stop         # stop the local database
npm run judging:test            # regression tests, on their own throwaway databases
```

**On a phone:** join the same Wi-Fi and open `http://<this machine's IP>:3001/judging/rehearsal`.
If macOS blocks it, allow `node` in System Settings, Network, Firewall, Options.

The database is Postgres in `.rehearsal/`, on port 54329 with a proxy on 54330. Seeding refuses
any database that isn't on this machine and marked as a rehearsal. A production build has no rehearsal
page or clock, and ignores rehearsal events.

## Before the event

Use `npm run judging:test -- migrations` to rehearse the upgrade locally from the baseline, wallet rewards, and application limits. This also tests reruns and verifies that a missing scheduling constraint blocks deployment.

1. Run `bun run db:migrate` before deploying. Keep wallet rewards at `0014`. Both branches share schema reconciliation and application limits (`0015`–`0016`), followed by judging (`0017`–`0020`). `0018` installs `btree_gist`. Stop if schema verification fails.
2. Optional: set `JUDGING_GITHUB_TOKEN`, a read-only token, so repository checks don't hit GitHub's anonymous limit. Without it, some repositories are listed for an organizer to check by hand.
3. A portal admin opens `/judging` and names the event. They become the first judging lead.
4. In Setup, add rooms, pairs, walking times, sponsors, codes, judges and volunteers.
5. In Setup, Rules and times, change what's wrong and approve each rule. Publishing, releasing and closing no-shows wait for the rule they depend on. Rules start as suggestions, not decisions.
6. Optional: turn on [live updates](#live-updates). Without them, pages poll.
7. After submissions close, publish from Setup. Print the paper score sheets from there too.

## Policy and timing

Each general judge rates the project once from 0 to 10. Track rubrics are separate. Migration `0019` proposes the new scorecard only for events using the previous default with no general scorecards. Approve it in Setup. Custom rubrics and events with existing general scores keep their rules. Judges can draft notes on booked teams and file scores once they sit on the panel. Only feedback marked for teams can be released. Add a Devpost project URL at submission to show it in both schedules.

Plan for at least two presented projects in every participating room. A room with fewer than two cannot submit its picks. Collect Devpost links before the submission cutoff. The generated schedule flags missing links before release.

Each room shares **two** picks. Every assigned judge on an active pair in that room must press Submit on the same selection. Submit opens after the room finishes its demos. Changing either pick or starting a late demo clears that room’s approvals. The last approval locks the room and takes judges to Finals. A lead generates the shared schedule from all approved rooms in Results, then releases it. The schedule divides the configured finals window into equal whole-minute slots in room and selection order. Spare minutes at the end allow for overruns. Reopening before release clears all rooms’ approvals.

In finals each pair ranks up to three teams for 3, 2 and 1 points. A lead resolves ties and records the reason.

After publishing, editing the default start does not change the announced time. Republish before the first demo to change that time. After judging begins, adjust the affected lanes from the live board.

Keep the portal home or team itinerary open for in-app reminders at ten and three minutes. The rehearsal sends no email or SMS.

## How it works

- `lib/judging/scheduler` is plain functions over times. It decides every slot. No model is involved.
- When a lane runs late, its queue moves later. A slip under 2 minutes is absorbed in place only
  when the full walk, breaks and station hours still fit. A slip of 2 minutes or more puts a demo on hold for an organizer if its team is already here or it starts within the
  protected time in Demo timing.
- `lib/judging/commands` holds every write. Each one is checked, audited, and safe to send twice.
- `lib/judging/snapshots` holds every read, one per role.
- `lib/judging/live` tells pages when to read again. See below.
- Scores are kept in the browser (IndexedDB) until the server confirms them.
- Postgres constraints, in `0018`, stop double bookings even if the code is wrong.

## Live updates

Each command names the topics it changed, such as one project, room or station, and bumps their
versions in its own transaction. After it commits, the server tells the devices listening to those
topics over AWS AppSync Events (WebSockets). HTTP stays the source of truth. A schedule change also
sends each affected team its current demo times, notices and status on `project:<id>`. The Today
screens apply that patch when the version is exactly one ahead. Any other screen, a gap, a reconnect
or a wake asks the portal for its page, with the usual access checks.

- A poll that finds the same versions stops after four small queries, and the page isn't rebuilt.
- While connected, active pages (judges, timekeepers, a team near its demo) still check every
  10 seconds and other pages every minute. Without a connection they poll every 1.5 to 10 seconds.
- A targeted ping refetches within about a second. A change for everyone is spread out so phones
  don't all fetch at once.
- A new command needs `ctx.touch(...)` for whatever it changes. `tests/judging/live.test.ts` runs every
  command and fails if a page changed without being told, or if a schedule patch does not rebuild Today.
- `npm run judging -- dev` runs a stand-in for AppSync on this machine. A phone on the Wi-Fi can't
  reach it, so it polls.

### Turn it on

1. Make a secret with `openssl rand -hex 32`.
2. In the AWS console, open CloudFormation in the region closest to the database. Create a stack from
   `infra/judging-live.yaml`, paste the secret, and allow it to create an IAM role.
3. Copy the two stack outputs. Set `JUDGING_LIVE_URL`, `JUDGING_LIVE_SOCKET` and
   `JUDGING_LIVE_SECRET` in `.env.local`, then run `npm run judging:live-check`. It connects, sends
   20 messages, and confirms that forged passes and other people's channels are refused.
4. Set the same three values in the portal's hosting environment and redeploy.

To turn it off, remove the three values and redeploy. Pages go back to polling.

To change the secret, update the stack and the portal together. Devices poll until both match.

A pass lasts 15 minutes, but a connection that is already open stays open. Someone who loses access can
still keep that connection. Today they could still see that team's demo times and notices until it
closes. Their normal page refetches and switches channels. Other reads stay checked.
