import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";

import { db } from "@/lib/db";

// Only the hosting proxy supplies the source. Keep raw addresses out of storage.
export function source(req: Request) {
  return req.headers.get("x-real-ip") ?? "shared";
}
export function busy(seconds = 5, status = 429) {
  return NextResponse.json(
    { success: false, message: "Please try again shortly." },
    { status, headers: { "Retry-After": String(seconds) } },
  );
}

// Fixed windows begin with the first request. PostgreSQL serializes competing
// claims on a key. A rejected request doesn't extend the window or rewrite it.
export async function allow(
  scope: string,
  subject: string,
  max: number,
  seconds: number,
  client: Pick<typeof db, "execute"> = db,
) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(subject),
  );
  const key =
    scope +
    ":" +
    Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  const r = await client.execute(sql`
 INSERT INTO "portalAllowance" AS q (key,hits,"expiresAt")
 VALUES (${key},1,now()+make_interval(secs=>${seconds}))
 ON CONFLICT(key) DO UPDATE SET
 hits=CASE WHEN q."expiresAt"<=now() THEN 1 ELSE q.hits+1 END,
 "expiresAt"=CASE WHEN q."expiresAt"<=now() THEN excluded."expiresAt" ELSE q."expiresAt" END
 WHERE q.hits<${max} OR q."expiresAt"<=now() RETURNING 1`);
  return r.rows.length === 1;
}
export async function publicAdmission(
  req: Request,
  route: string,
  email: string,
) {
  if (!(await allow(route + "-source", source(req), 180, 60))) return false;
  return allow(route + "-recipient", email.trim().toLowerCase(), 4, 600);
}
