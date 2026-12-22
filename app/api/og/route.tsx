import { NextRequest } from "next/server";

import { getPhaseState } from "@/lib/phase";
import { renderPhaseOgImage, resolveOgPhase } from "@/lib/og-phase";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const requested = req.nextUrl.searchParams.get("phase");
  const { phase } = await getPhaseState();
  const image = await renderPhaseOgImage(resolveOgPhase(requested, phase));
  image.headers.set(
    "Cache-Control",
    "public, max-age=30, stale-while-revalidate=60",
  );
  return image;
}
