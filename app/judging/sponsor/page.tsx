import { and, asc, eq, exists, gt, isNull } from "drizzle-orm";

import { db } from "@/lib/db";
import { judgingSponsorCodes, judgingSponsors } from "@/lib/db/schema";
import { loadPage } from "@/lib/judging/page";
import { getJudging } from "@/lib/judging/session";
import type { SponsorView } from "@/lib/judging/snapshots/sponsor";
import { Code } from "@/components/judging/sponsor/Code";
import { Sponsor } from "@/components/judging/sponsor/Sponsor";

export const metadata = { title: "Sponsor entries" };

export default async function Page() {
  const judging = await getJudging();
  if (judging?.who.sponsor) return <Sponsor {...await loadPage<SponsorView>("sponsor")} />;
  // Company names are already on the prize list, so listing them gives nothing away.
  const sponsors = judging
    ? await db
        .select({ id: judgingSponsors.id, name: judgingSponsors.name })
        .from(judgingSponsors)
        .where(
          and(
            eq(judgingSponsors.eventId, judging.event.id),
            exists(
              db
                .select({ id: judgingSponsorCodes.id })
                .from(judgingSponsorCodes)
                .where(
                  and(
                    eq(judgingSponsorCodes.sponsorId, judgingSponsors.id),
                    isNull(judgingSponsorCodes.revokedAt),
                    gt(judgingSponsorCodes.expiresAt, new Date()),
                  ),
                ),
            ),
          ),
        )
        .orderBy(asc(judgingSponsors.name))
    : [];
  return <Code sponsors={sponsors} />;
}
