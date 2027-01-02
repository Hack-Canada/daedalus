import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { inArray } from "drizzle-orm";

import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

export const DISCORD_ROLES = ["hacker", "mentor", "judge", "sponsor"] as const;
export type DiscordRole = (typeof DISCORD_ROLES)[number];

export const isDiscordRole = (role: unknown): role is DiscordRole =>
  DISCORD_ROLES.some((r) => r === role);

/** Where to send people to connect Discord, or null until the env vars are set. */
export function discordSettings() {
  const { DISCORD_BOT_URL, PORTAL_LINK_SECRET } = process.env;
  if (!DISCORD_BOT_URL || !PORTAL_LINK_SECRET) return null;
  return { botUrl: DISCORD_BOT_URL, linkSecret: PORTAL_LINK_SECRET };
}

/**
 * Reads roles straight from the database. Throws if it fails: getUserById turns
 * errors into "no such user", which would take the Discord role from everyone.
 */
export const readPortalUsers = (ids: string[]) =>
  db
    .select({
      id: users.id,
      role: users.role,
      status: users.applicationStatus,
      email: users.email,
    })
    .from(users)
    .where(inArray(users.id, ids));

/** The bot accepts this once, within five minutes. */
export function signDiscordToken(
  sub: string,
  role: DiscordRole,
  secret: string,
) {
  const body = Buffer.from(
    JSON.stringify({
      v: 1,
      sub,
      role,
      exp: Math.floor(Date.now() / 1000) + 300,
      jti: randomUUID(),
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(body)
    .digest("base64url");
  return `${body}.${signature}`;
}

/** Constant time, whatever the lengths. */
export function hasBearer(header: string | null, secret: string) {
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(header ?? ""), hash(`Bearer ${secret}`));
}
