import { loadPage } from "@/lib/judging/page";
import type { VolunteerView } from "@/lib/judging/snapshots/judge";
import { Volunteer } from "@/components/judging/volunteer/Volunteer";

export const metadata = { title: "Run a room" };

export default async function Page({ searchParams }: { searchParams: Promise<{ station?: string }> }) {
  const { station } = await searchParams;
  const page = await loadPage<VolunteerView>("volunteer", station ? { station } : {});
  return <Volunteer key={station ?? ""} {...page} station={station ?? null} />;
}
