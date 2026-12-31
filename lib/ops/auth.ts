import { getToken } from "next-auth/jwt";

import { accessFor } from "./model";

export async function opsAccess(req: Request) {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) return { read: false, write: false, actorId: null };
  try {
    // Decode the existing encrypted Auth.js session without its DB-backed jwt callback.
    const token = await getToken({
      req,
      secret,
      cookieName: "authjs.session-token",
      salt: "authjs.session-token",
    });
    return { ...accessFor(token), actorId: token?.sub ?? null };
  } catch {
    return { read: false, write: false, actorId: null };
  }
}
export const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};
export function sameOrigin(req: Request) {
  // Compare to a fixed configured public origin; do not trust forwarded host headers.
  try {
    const expected = new URL(process.env.OPS_ORIGIN ?? "").origin;
    return (
      req.headers.get("origin") === expected &&
      req.headers.get("sec-fetch-site") !== "cross-site"
    );
  } catch {
    return false;
  }
}
