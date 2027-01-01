import { loadPage } from "@/lib/judging/page";
import type { ResultsView } from "@/lib/judging/snapshots/ops";
import { Results } from "@/components/judging/ops/Results";

export const metadata = { title: "Results" };

export default async function Page() {
  return <Results {...await loadPage<ResultsView>("results")} />;
}
