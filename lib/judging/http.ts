import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

import { JudgingError } from "./errors";

const PRIVATE = { "Cache-Control": "private, no-store" };

export function errorResponse(error: unknown) {
  if (error instanceof JudgingError)
    return NextResponse.json(
      { message: error.message, ...error.extra },
      { status: error.status, headers: PRIVATE },
    );
  // The message only: query errors can carry submitted text.
  console.error("[judging]", error instanceof Error ? error.message : error);
  return NextResponse.json(
    { message: "Something went wrong. Try again." },
    { status: 500, headers: PRIVATE },
  );
}

/** Browsers send Origin on every POST. Anything from elsewhere is refused. */
export function requireSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let same = false;
  try {
    same = !!origin && !!host && new URL(origin).host === host;
  } catch {
    // Not a URL, so not us.
  }
  if (!same || !req.headers.get("content-type")?.startsWith("application/json"))
    throw new JudgingError("That request came from another site.", 403);
}

export async function readJson(req: Request, limit = 100_000) {
  const text = await req.text();
  if (text.length > limit) throw new JudgingError("That's too long to save.", 413);
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    // Fall through to the refusal below.
  }
  throw new JudgingError("That request couldn't be read.");
}

/**
 * Sends a snapshot with the server clock in a header, and 304 when nothing
 * changed. Call it only after the caller was authorized for this data: the tag
 * covers the audience, so one person's tag never matches another's.
 */
export function snapshotResponse(
  req: Request,
  audience: string,
  now: Date,
  data: unknown,
) {
  const body = JSON.stringify(data);
  const etag = `"${createHash("sha256").update(`${audience}\n${body}`).digest("base64url").slice(0, 32)}"`;
  const headers = { ...PRIVATE, ETag: etag, "X-Server-Now": String(now.getTime()) };
  if (req.headers.get("if-none-match") === etag)
    return new Response(null, { status: 304, headers });
  return new Response(body, {
    headers: { ...headers, "Content-Type": "application/json" },
  });
}
