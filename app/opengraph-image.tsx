import { eventDatesLabel, eventVenue, hackathonYear } from "@/config/site";
import { getPhaseState } from "@/lib/phase";
import { ogContentType, ogSize, renderPhaseOgImage } from "@/lib/og-phase";

export const alt = `Hack Canada ${hackathonYear}, ${eventDatesLabel} at the ${eventVenue}.`;
export const size = ogSize;
export const contentType = ogContentType;
export const dynamic = "force-dynamic";

export default async function OpengraphImage() {
  const { phase } = await getPhaseState();
  const image = await renderPhaseOgImage(phase);
  image.headers.set(
    "Cache-Control",
    "public, max-age=30, stale-while-revalidate=60",
  );
  return image;
}
