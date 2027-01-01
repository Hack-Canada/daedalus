// Checks a deployed live-update API end to end with made-up channels. Reads the
// three JUDGING_LIVE_ values from the environment or .env.local.
import { randomUUID } from "node:crypto";

import { LiveSocket } from "@/lib/judging/client/live";
import { announce } from "@/lib/judging/live/announce";
import { channelFor, liveConfig, livePass, signPass, type LivePass } from "@/lib/judging/live/pass";

const live = liveConfig();
if (!live) {
  console.error("Set JUDGING_LIVE_URL, JUDGING_LIVE_SOCKET and JUDGING_LIVE_SECRET first.");
  process.exit(1);
}
const eventId = `check-${randomUUID()}`;
let ok = true;
const report = (good: boolean, text: string) => {
  ok &&= good;
  console.log(`${good ? "ok  " : "FAIL"} ${text}`);
};

/** Whether this pass gets a working connection. */
function listen(pass: LivePass, changed: () => void = () => {}) {
  return new Promise<{ up: boolean; close: () => void }>((resolve) => {
    const socket = new LiveSocket({ changed, state: (up) => up && done(true) });
    const timer = setTimeout(() => done(false), 6000);
    const done = (up: boolean) => {
      clearTimeout(timer);
      if (!up) socket.close();
      resolve({ up, close: () => socket.close() });
    };
    socket.update(pass);
  });
}

const good = livePass(eventId, ["event", "ops"], null)!;
const other = channelFor(eventId, "crew");
const withToken = (token: string, channels = good.channels) => ({ ...good, token, channels });

let hear = () => {};
const [listener, forged, expired, elsewhere, wildcard] = await Promise.all([
  listen(good, () => hear()),
  listen(withToken(signPass("not-the-secret", { channels: good.channels }))),
  listen(withToken(signPass(live.secret, { channels: good.channels }, -5))),
  listen(withToken(good.token, [other])),
  listen(withToken(good.token, ["judging/*"])),
]);
report(listener.up, "a signed pass connects and subscribes");
report(!forged.up, "a forged pass is refused");
report(!expired.up, "an expired pass is refused");
report(!elsewhere.up, "a channel that isn't on the pass is refused");
report(!wildcard.up, "a wildcard is refused");

const publish = await fetch(live.url, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: good.token },
  body: JSON.stringify({ channel: good.channels[0], events: ['{"spread":0}'] }),
});
report(!publish.ok, "a listener's pass can't publish");

if (listener.up) {
  const times: number[] = [];
  for (let i = 0; i < 20; i++) {
    const sent = performance.now();
    const heard = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), 3000);
      hear = () => {
        clearTimeout(timer);
        resolve(true);
      };
      void announce(eventId, ["ops"]);
    });
    if (heard) times.push(performance.now() - sent);
  }
  times.sort((a, b) => a - b);
  report(times.length === 20, `${times.length} of 20 messages arrived`);
  if (times.length)
    console.log(`     median ${times[times.length >> 1].toFixed(0)} ms, slowest ${times.at(-1)!.toFixed(0)} ms`);
}
listener.close();
process.exit(ok ? 0 : 1);
