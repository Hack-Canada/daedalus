import { loadPage } from "@/lib/judging/page";
import type { TeamView } from "@/lib/judging/snapshots/team";
import { Submit } from "@/components/judging/team/Submit";

export const metadata = { title: "Submission" };

export default async function Page() {
  return <Submit {...await loadPage<TeamView>("team")} />;
}
