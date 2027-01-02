import { loadPage } from "@/lib/judging/page";
import type { FinalsView } from "@/lib/judging/snapshots/judge";
import { Finals } from "@/components/judging/judge/Finals";

export const metadata = { title: "Finals" };

export default async function Page() {
  return <Finals {...await loadPage<FinalsView>("finals")} />;
}
