import { loadPage } from "@/lib/judging/page";
import type { TodayView } from "@/lib/judging/snapshots/team";
import { Team } from "@/components/judging/team/Team";

export const metadata = { title: "Your demos" };

export default async function Page() {
  return <Team {...await loadPage<TodayView>("today")} />;
}
