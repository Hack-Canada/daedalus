import { NextResponse } from "next/server";
import { z } from "zod";

import { hasBearer, readPortalUsers } from "@/lib/discord";

const bodySchema = z.object({ userIds: z.array(z.string()).max(1000) });

/** The Discord bot asks this every minute, so Discord roles follow portal roles. */
export async function POST(req: Request) {
  const secret = process.env.PORTAL_API_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Not set up" }, { status: 503 });
  }
  if (!hasBearer(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Invalid userIds" }, { status: 400 });
  }

  const ids = [...new Set(body.data.userIds)];
  try {
    const found = await readPortalUsers(ids);
    const known = new Set(found.map((u) => u.id));
    return NextResponse.json({
      users: found.map(({ id, role }) => ({ id, role })),
      missing: ids.filter((id) => !known.has(id)),
    });
  } catch (error) {
    console.error("Discord role check failed:", error);
    return NextResponse.json({ error: "Database error" }, { status: 503 });
  }
}
