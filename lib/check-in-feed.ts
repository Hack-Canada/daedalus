import { createHmac } from "node:crypto";

export interface RecentCheckIn {
  token: string;
  event: string;
  at: number;
}

/**
 * Stands in for a user id in the public feed of recent check-ins. Only the
 * server can make one, and only the signed-in owner is given theirs.
 */
export function checkInToken(userId: string) {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  return createHmac("sha256", secret!)
    .update(`check-in:${userId}`)
    .digest("base64url")
    .slice(0, 16);
}
