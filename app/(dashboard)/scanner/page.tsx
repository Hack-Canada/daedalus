import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { getPhaseState } from "@/lib/phase";
import { isVolunteer } from "@/lib/utils";
import { BeaverPage } from "@/components/beaver/BeaverPage";
import { EventSelectionGrid } from "@/components/scanner/EventSelectionGrid";

export default async function ScannerPage() {
  const currentUser = await getCurrentUser();

  if (!currentUser?.id) {
    redirect("/sign-in");
  }

  if (!isVolunteer(currentUser.role)) {
    redirect("/qr-code");
  }

  const { phase } = await getPhaseState();

  return (
    <BeaverPage
      crumb="CREW / SCANNER"
      title="Scanner"
      lede="Pick what you're scanning for, then point the camera at a hacker's code."
    >
      <EventSelectionGrid duringEvent={phase === "during-event"} />
    </BeaverPage>
  );
}
