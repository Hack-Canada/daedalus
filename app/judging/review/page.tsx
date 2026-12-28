import { loadPage } from "@/lib/judging/page";
import type { SponsorView } from "@/lib/judging/snapshots/sponsor";
import { Sponsor } from "@/components/judging/sponsor/Sponsor";

export const metadata = { title: "Track review" };

export default async function Page() {
  return <Sponsor {...await loadPage<SponsorView>("sponsor", { as: "reviewer" })} />;
}
