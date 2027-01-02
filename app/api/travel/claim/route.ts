import { NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";
import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { hackerApplications } from "@/lib/db/schema";
import { getPhaseState } from "@/lib/phase";
import { claimError, originOf } from "@/lib/travel-reimbursement";
import { getTravelSummary } from "@/lib/db/queries/travel";

function wholeDollars(value: unknown) {
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(amount) || amount < 0 || amount > 100000) return null;
  return amount;
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user?.id) {
    return NextResponse.json({ error: "You must be logged in." }, { status: 401 });
  }

  const { phase } = await getPhaseState();
  if (phase !== "post-event") {
    return NextResponse.json(
      { error: "The expense form opens after the hackathon." },
      { status: 400 },
    );
  }

  const travel = await getTravelSummary(user.id);
  if (!travel) {
    return NextResponse.json({ error: "You did not request travel reimbursement." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const spent = wholeDollars(body?.spent);
  const gas = wholeDollars(body?.gas);
  const origin = originOf(body?.origin);
  if (spent == null || gas == null || !origin) {
    return NextResponse.json({ error: "Enter whole dollar amounts." }, { status: 400 });
  }

  const error = claimError({
    decision: travel.decision,
    approvedAmount: travel.approvedAmount,
    spent,
    gas,
    origin,
  });
  if (error) return NextResponse.json({ error }, { status: 400 });

  await db
    .update(hackerApplications)
    .set({
      travelClaimAmount: spent,
      travelClaimGas: gas,
      travelClaimOrigin: origin,
      travelClaimSubmittedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(hackerApplications.userId, user.id));

  return NextResponse.json({ success: true });
}
