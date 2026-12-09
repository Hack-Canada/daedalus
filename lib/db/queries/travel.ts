import { and, eq } from "drizzle-orm";

import {
  decisionOf,
  originOf,
  type GasOrigin,
  type TravelDecision,
} from "@/lib/travel-reimbursement";
import { findPlace } from "@/lib/places";

import { db } from "..";
import { hackerApplications, users } from "../schema";

export type TravelSummary = {
  requestedAmount: number | null;
  /** Formatted like the admin portal; area is empty when the answer could not be matched. */
  from: { city: string; area: string } | null;
  decision: TravelDecision;
  approvedAmount: number | null;
  claimAmount: number | null;
  claimGas: number | null;
  claimOrigin: GasOrigin | null;
  claimSubmittedAt: Date | null;
};

export async function getTravelSummary(userId: string): Promise<TravelSummary | null> {
  const [row] = await db
    .select({
      needs: hackerApplications.needsTravelReimbursement,
      requestedAmount: hackerApplications.travelAmount,
      from: hackerApplications.travelFrom,
      country: hackerApplications.country,
      decision: hackerApplications.travelDecision,
      approvedAmount: hackerApplications.travelApprovedAmount,
      claimAmount: hackerApplications.travelClaimAmount,
      claimGas: hackerApplications.travelClaimGas,
      claimOrigin: hackerApplications.travelClaimOrigin,
      claimSubmittedAt: hackerApplications.travelClaimSubmittedAt,
    })
    .from(hackerApplications)
    .innerJoin(users, eq(users.id, hackerApplications.userId))
    .where(and(eq(hackerApplications.userId, userId), eq(users.applicationStatus, "accepted")))
    .limit(1);

  if (!row?.needs) return null;

  const place = findPlace(row.from, row.country);
  const typed = row.from?.trim();

  return {
    requestedAmount: row.requestedAmount,
    from: place ? { city: place.city, area: place.area } : typed ? { city: typed, area: "" } : null,
    decision: decisionOf(row.decision),
    approvedAmount: row.approvedAmount,
    claimAmount: row.claimAmount,
    claimGas: row.claimGas,
    claimOrigin: originOf(row.claimOrigin),
    claimSubmittedAt: row.claimSubmittedAt,
  };
}
