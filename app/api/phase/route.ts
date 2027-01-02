import { NextResponse } from "next/server";

import { getPublicPhaseState } from "@/lib/phase";

export const revalidate = 30;

export async function GET() {
  const { phase } = await getPublicPhaseState();
  return NextResponse.json(
    { phase },
    {
      headers: {
        "Cache-Control": "public, max-age=30, stale-while-revalidate=60",
        "Access-Control-Allow-Origin": "*",
      },
    },
  );
}
