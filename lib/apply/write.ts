import { NextResponse } from "next/server";
import { decode, getToken } from "next-auth/jwt";

import { ApiResponse } from "@/types/api";
import { boundedRequest } from "@/lib/bounded-request";

import {
  admitAccount,
  admitDatabase,
  admitLocal,
  retrySeconds,
  WriteAction,
} from "./write-limit";

export type WriteHandler = (
  user: NonNullable<Awaited<ReturnType<typeof admitAccount>>>,
  request: Request,
) => Promise<NextResponse<ApiResponse>>;

function failure(status: number, message: string, retry?: number) {
  return NextResponse.json(
    { success: false, message },
    { status, headers: retry ? { "Retry-After": String(retry) } : {} },
  );
}

// Share only an in-flight verification, never a cached authorization decision.
const verifying = new Map<string, Promise<string | undefined>>();
async function verifySession(req: Request) {
  const cookieName = "authjs.session-token";
  const token = await getToken({
    req: { headers: { cookie: req.headers.get("cookie") ?? "" } },
    cookieName,
    raw: true,
  });
  // Auth.js issues compact encrypted session cookies with five parts.
  if (!token || token.split(".", 6).length !== 5) return;
  const existing = verifying.get(token);
  if (existing) return existing;
  if (verifying.size >= 32) return false;
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Missing session configuration");
  const check = decode({ token, secret, salt: cookieName })
    .then(
      (jwt) => jwt?.sub,
      () => undefined,
    )
    .finally(() => verifying.delete(token));
  verifying.set(token, check);
  return check;
}

export function withApplicationWrite(
  action: WriteAction,
  handle: WriteHandler,
) {
  return async (req: Request) => {
    const upload = action === "resume" && req.method === "POST";
    const limit = upload ? 5 * 1024 * 1024 + 16 * 1024 : 32 * 1024;
    if (Number(req.headers.get("content-length")) > limit)
      return failure(413, "Request too large.");
    const busy = () =>
      failure(
        429,
        "Too many requests. Please try again shortly.",
        retrySeconds(action),
      );
    let release: (() => void) | undefined;
    let releaseDb: (() => void) | undefined;
    try {
      const id = await verifySession(req);
      if (id === false) return busy();
      if (!id) return failure(401, "You must be logged in.");
      release = admitLocal(action, id);
      if (!release) return busy();
      const request = await boundedRequest(req, limit, upload);
      if (request instanceof NextResponse) return request;
      releaseDb = admitDatabase();
      if (!releaseDb) return busy();
      const user = await admitAccount(action, id);
      if (!user) return busy();
      if (action !== "edit") {
        releaseDb();
        releaseDb = undefined;
      }
      return await handle(user, request);
    } catch (error) {
      console.error(
        "Application write unavailable",
        action,
        error instanceof Error ? error.name : "Unknown",
      );
      return failure(
        503,
        "Temporarily unavailable. Please try again shortly.",
        2,
      );
    } finally {
      releaseDb?.();
      release?.();
    }
  };
}
