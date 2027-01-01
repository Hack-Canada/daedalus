import { loadPage } from "@/lib/judging/page";
import type { PicksView } from "@/lib/judging/snapshots/judge";
import { Picks } from "@/components/judging/judge/Picks";

export const metadata = { title: "Picks" };

export default async function Page() {
  return <Picks {...await loadPage<PicksView>("picks")} />;
}
