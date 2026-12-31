import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

import { boundedRequest } from "@/lib/bounded-request";

import { JudgingError } from "./errors";
import type { LivePass } from "./live/pass";

const PRIVATE = { "Cache-Control": "private, no-store" };

export function errorResponse(error: unknown) {
  if (error instanceof JudgingError)
    return NextResponse.json(
      { message: error.message, ...error.extra },
      {
        status: error.status,
        headers: [429, 503].includes(error.status)
          ? { ...PRIVATE, "Retry-After": "3" }
          : PRIVATE,
      },
    );
  console.error(
    "[judging] request failed",
    error instanceof Error ? error.name : "unknown",
  );
  return NextResponse.json(
    { message: "Something went wrong. Try again." },
    { status: 503, headers: { ...PRIVATE, "Retry-After": "3" } },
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
  const bodyRequest = await boundedRequest(req, limit, false);
  if (bodyRequest instanceof NextResponse)
    throw new JudgingError("Unable to read that request.", bodyRequest.status);
  const text = await bodyRequest.text();
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    // Fall through to the refusal below.
  }
  throw new JudgingError("That request couldn't be read.");
}

const hash = (text: string) =>
  createHash("sha256").update(text).digest("base64url").slice(0, 22);

/**
 * Sends a snapshot with the server clock in a header, and 304 when nothing
 * changed. A tag has two halves. The stamp covers what the answer depends on,
 * and matching it skips the build. The other covers the answer itself, so a
 * rebuild that comes out the same still isn't sent again. Both cover who is
 * asking, so one person's tag never matches another's.
 */
export async function snapshotResponse(
  req: Request,
  { audience, now, stamp, pass, pollMin = 0, build }: {
    audience: string;
    now: Date;
    stamp: string | null;
    pass: LivePass | null;
    pollMin?: number;
    build: () => Promise<unknown>;
  },
) {
  const headers: Record<string, string> = { ...PRIVATE, "X-Server-Now": String(now.getTime()), "X-Judging-Poll-Min": String(pollMin) };
  if (pass) headers["X-Judging-Live"] = JSON.stringify(pass);
  const seen = /^(?:W\/)?"([\w-]*)\.([\w-]+)"$/.exec(
    req.headers.get("if-none-match") ?? "",
  );
  const same = (body: string) =>
    new Response(null, {
      status: 304,
      headers: { ...headers, ETag: `"${stamp ?? ""}.${body}"` },
    });
  if (stamp && seen?.[1] === stamp) return same(seen[2]);
  const text = JSON.stringify(await build());
  const body = hash(`${audience}\n${text}`);
  if (seen?.[2] === body) return same(body);
  return new Response(text, {
    headers: {
      ...headers,
      ETag: `"${stamp ?? ""}.${body}"`,
      "Content-Type": "application/json",
    },
  });
}
