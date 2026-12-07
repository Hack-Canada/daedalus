import { NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";

import { getUserPoints } from "@/lib/db/queries/points";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user?.id) return NextResponse.json({ points: null }, { status: 401 });
  return NextResponse.json(
    { points: await getUserPoints(user.id) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
