import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { evidenceReady } from "@/lib/challenges/evidence";
import { getEvidenceQueue } from "@/lib/db/queries/challenges";
import { requireDuringEvent } from "@/lib/phase";
import { isVolunteer } from "@/lib/utils";
import { BeaverPage, EmptyNote } from "@/components/beaver/BeaverPage";
import { ReviewQueue } from "@/components/challenges/ReviewQueue";

export const metadata: Metadata = { title: "Evidence review" };

export default async function EvidenceReviewPage() {
  const user = await getCurrentUser();
  if (!user?.id) redirect("/sign-in");
  await requireDuringEvent();
  if (!isVolunteer(user.role)) redirect("/challenges");

  const ready = await evidenceReady();
  const queue = ready ? await getEvidenceQueue() : [];

  return (
    <BeaverPage
      crumb="CREW / EVIDENCE"
      title="Evidence review"
      lede="Approve proof that shows the challenge was done, or send it back with a note."
    >
      {!ready ? (
        <EmptyNote title="Uploads aren't switched on yet">
          They need the Beaver Games database update and file storage on this
          server.
        </EmptyNote>
      ) : (
        <ReviewQueue queue={queue} userId={user.id} />
      )}
    </BeaverPage>
  );
}
