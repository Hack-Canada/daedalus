import { createHash, createHmac } from "node:crypto";

import type { Topic } from "./topics";

/** Everything a device needs to listen for its own screen's changes. */
export type LivePass = {
  socket: string;
  host: string;
  token: string;
  channels: string[];
  /** Server time when this screen next changes by itself. */
  nextAt: number | null;
  /** Version of this screen's `project:` topic, or null. */
  version: number | null;
};

const PASS_SECONDS = 15 * 60;

/** Null until AppSync is set up, or if its address is mistyped. Screens then poll. */
export function liveConfig() {
  const { JUDGING_LIVE_URL: url, JUDGING_LIVE_SOCKET: socket, JUDGING_LIVE_SECRET: secret } = process.env;
  return url && URL.canParse(url) && socket && secret ? { url, socket, secret, host: new URL(url).host } : null;
}

/** Ids can hold characters a channel name can't. */
export const channelFor = (eventId: string, topic: Topic) =>
  `judging/${createHash("sha256").update(`${eventId}|${topic}`).digest("hex").slice(0, 32)}`;

/** Checked by the authorizer in infra/judging-live.yaml. */
export function signPass(secret: string, claims: { channels: string[] } | { publish: true }, seconds = PASS_SECONDS) {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  const body = Buffer.from(JSON.stringify({ ...claims, exp })).toString("base64url");
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

export function livePass(
  eventId: string,
  topics: Topic[],
  nextAt: number | null,
  version: number | null = null,
): LivePass | null {
  const live = liveConfig();
  if (!live) return null;
  const channels = topics.map((t) => channelFor(eventId, t));
  return {
    socket: live.socket,
    host: live.host,
    token: signPass(live.secret, { channels }),
    channels,
    nextAt,
    version,
  };
}
