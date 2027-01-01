# Judging rehearsal log

## Shared room picks

The latest local rehearsal ran 300 demos across four rooms with six judges each. All 24 judges approved their room’s two picks. The shared finals schedule had eight seven-minute slots and four minutes to spare. All eight entries had Devpost links. The run recorded 600 submitted scores, 12 pair ballots and eight placements after the lead resolved ties.

The log below predates shared room picks. It records the previous rubric and five-finalist format. See [the judging guide](judging.md#policy-and-timing) for the current rules.

## Original rehearsal scope

Local PostgreSQL, synthetic identities, 300 teams, 866 hackers, 24 judges, 12 pairs, 381 track entries. All clock changes and releases below were local. Rehearsal sign-in replaces Google. Live OAuth, production migrations, real sponsor codes, real email and venue Wi-Fi remain untested.

## Walkthrough

- Laptop at 1366 × 768 and Chrome on an Android 15 emulator. A hacker checked in for Maple Desk and opened its submitted version. A help report appeared in the organizer inbox. The lead closed it with a resolution, found the team in the table and opened the pair clock on Android.
- Two judges opened the same project on different devices, confirmed their names, saw the running timer and saved independent scores. The laptop submitted 8/9/7/8 for 80.5 and the phone submitted 8/7/9/8 for 79.5. PostgreSQL held two submitted cards. The judge reopened the card, and finishing the session updated the phone queue to 1 of 25.
- The MY350 display showed all three pairs, current phase, next teams and waiting teams. A 30-second extension made on Android reached the judge on the laptop.
- Photon rated and shortlisted Maple Desk. Its booking appeared on both sides at 10:05 in Sponsor hall, Table 1, more than three minutes after the general booking ended. The team saw the change notice and could acknowledge completion.
- A separate submissions scene started with 299 submitted projects. Required fields showed inline errors. The new Route Loom draft and two sponsor answers survived reload. Submission returned a receipt and the 8:31 view retained the submitted version with only the demo-fix option.
- The results scene ran 300 demos through the command service. The database showed 600 submitted scores, five finalists and 12 ballots. The organizer saw all 12 and released the synthetic placements. The winning team saw its result both on its judging screen and the portal home. A 390 px iPhone-sized browser viewport also showed the final tally without page overflow. No iOS device was available.
- Three local rounds of 300 hacker, 24 judge, 12 timekeeper, one organizer and four display reads returned 1,023 successful snapshots. The 95th percentile was 23.4 ms on the first run and 25.0 ms on a repeat run. This measured server functions and PostgreSQL over 12 seconds, excluding browser, HTTP and production network latency.

## Findings and fixes

| ID | Finding | Fix |
| --- | --- | --- |
| S1 | A timekeeper started the first demo at 9:54, before its station opened at 10. | Validate the actual start against hours, breaks, travel and live assignments. |
| S2 | A sponsor table could include entries restricted to track reviewers. | Enforce the same track scope for viewing and operating a timer. |
| S3 | A failed IndexedDB write could advance the scorecard. | Keep the card open until a durable save or server acknowledgment. |
| S4 | Delays could move checked-in or imminent bookings without review. | Preserve protected bookings or hold them for resolution. |
| S5 | Publishing could override a pair's later opening. | Respect explicit availability. |
| S6 | Project detail was accessible to unassigned judges. | Limit access to assigned, previously judged or authorized deliberation projects. |
| S7 | A judge running the timer could lose the finish action on the last team. | Keep the live clock controls available. |
| S8 | Paper score entry could race a reconnecting judge. | Check submitted status under the scorecard lock. |
| S9 | A reason could replace a room pick. | Require all four room picks and a distinct fifth finalist. |
| S10 | Shared mode allowed two separate scorecards. | Offer only the implemented individual mode. |

S1 was reproduced through the Android UI. S2–S10 came from the first Sol review and code inspection. The initial production-isolation regression test also closed the same pool twice. Combining that test with the production-mode check restored the suite to 73 passing tests.

## Retest

- On the laptop and Android, the timekeeper could no longer start the 10 AM demo at 9:54. The 10 AM start worked. Automated checks also covered a reviewer whose previous timer had expired while their demo was still live.
- With a 10:30 published start, a 10:15 manual move failed and Fill schedule respected the 10:30 opening. Changing the event default to 11 AM left the published start intact. Republishing earlier still respected each pair’s explicit opening.
- Sponsor and track reviewer accounts on a shared table saw only their own projects. The tests checked both the projected finish time and delay, and rejected each attempt to operate the other track's clock.
- With browser storage blocked and the connection offline, the card stayed open. Reconnecting synchronized one submitted card at revision 2. A separate regression test interrupted a successful disk retry with a newer score that could not be stored. The judge could advance only after the newer score was safe.
- A judge covering the timekeeper on Android could finish the active demo. A clipped Finals link in the rehearsal header was corrected and rechecked at 360 and 390 CSS pixels.
- The production build returned 404 for rehearsal sign-in, rehearsal commands and the synthetic display. The judge route redirected an anonymous request and the portal schedule returned 200. The regression suite passed all 90 tests. TypeScript passed and lint reported the same two warnings as the base checkout, in PassCard and useQRScanner.

## Capacity

At six minutes per demo, each of the 12 pairs needs 150 minutes for 25 teams. Starting at 10 AM gives an uninterrupted finish at 12:30 PM. The rehearsal reserves recovery time until 1:15 PM. To meet a 12:15 PM target from 10 AM, plan for at least 14 pairs and enough stations, or move the start earlier. Breaks and delays require additional slack.
