import { after } from "next/server";
import { and, eq } from "drizzle-orm";

import { allow } from "@/lib/admission";
import { db } from "@/lib/db";
import { getPassSchool } from "@/lib/db/queries/application";
import { getUserPoints } from "@/lib/db/queries/points";
import { getTeamName } from "@/lib/db/queries/team";
import { getUserById } from "@/lib/db/queries/user";
import {
  claimWalletPass,
  getWalletPass,
  markWalletIssued,
  releaseWalletClaim,
  setWalletDesign,
} from "@/lib/db/queries/wallet";
import { checkIns, walletPasses } from "@/lib/db/schema";
import { enqueue } from "@/lib/emails/enqueue";
import { deliverJob, type Job } from "@/lib/emails/queue";

import { MissingWalletPass, walletClient } from "./client";
import { hackerDesignForEmail } from "./hacker-design";
import { designForRole, isWalletRole, profileQrValue } from "./pass";
import { walletUpdatesEnabled } from "./updates-enabled";

async function designForUser(user: { role: string; email?: string | null }) {
  if (user.role === "hacker") return hackerDesignForEmail(user.email);
  return designForRole(user.role as Parameters<typeof designForRole>[0]);
}

export async function ensureWalletShareUrl(user: {
  id: string;
  name: string | null;
  email?: string | null;
  role: string;
}): Promise<
  | { ok: true; shareUrl: string }
  | { ok: false; status: number; message: string; error: string }
> {
  if (!isWalletRole(user.role)) {
    return {
      ok: false,
      status: 403,
      message:
        "Wallet passes are available for hackers, judges, sponsors, and organizers.",
      error: "Forbidden",
    };
  }

  const design = await designForUser(user);
  const { row, claimed } = await claimWalletPass(user.id, design);
  if (row?.status === "issued" && row.shareUrl) {
    after(async () => {
      if (await allow("wallet-refresh", user.id, 1, 60))
        await syncWalletPoints([user.id]);
    });
    return { ok: true, shareUrl: row.shareUrl };
  }
  if (row?.status === "revoked") {
    return {
      ok: false,
      status: 403,
      message: "This wallet pass is no longer valid.",
      error: "Revoked",
    };
  }

  if (!claimed) {
    return {
      ok: false,
      status: 409,
      message:
        "Wallet pass issuance is already in progress. Try again shortly.",
      error: "Pending",
    };
  }

  try {
    const issued = await walletClient().issue({
      design,
      name: user.name || "Guest",
      email: user.email || "",
      qrValue: profileQrValue(user.id),
      school: await getPassSchool(user.id, user.role),
      // A failed team lookup must not block issuance; the next refresh adds it.
      team:
        user.role === "hacker"
          ? await getTeamName(user.id).catch(() => "")
          : "",
      points:
        user.role === "hacker"
          ? await getUserPoints(user.id).catch(() => undefined)
          : undefined,
    });
    await markWalletIssued(user.id, issued.serialNumber, issued.shareUrl);
    return { ok: true, shareUrl: issued.shareUrl };
  } catch (error) {
    const status = (error as { status?: number }).status;
    const unknown =
      !status ||
      status >= 500 ||
      status === 408 ||
      (error instanceof Error && error.message.includes("Incomplete issuance"));
    if (!unknown) await releaseWalletClaim(user.id);
    console.error("Wallet issuance failed:", error);
    return {
      ok: false,
      status: 502,
      message: unknown
        ? "Wallet issuance could not be confirmed. Ask an organizer to check the pass."
        : "Could not create a wallet pass right now.",
      error: "Issuance failed",
    };
  }
}

// Keep a durable work item even if the service is paused. A retry reads
// the latest state, never a cached point balance or pass body.
export async function syncWalletPoints(userIds: string[]) {
  const ids = [...new Set(userIds)];
  const jobs: string[] = [];
  for (let i = 0; i < ids.length; i += 5) {
    jobs.push(
      ...(await Promise.all(
        ids
          .slice(i, i + 5)
          .map((id) => enqueue(db, "wallet", id, crypto.randomUUID())),
      )),
    );
  }
  // Bound immediate work for a large settlement. The sweep handles the rest.
  await Promise.all(jobs.slice(0, 4).map((job) => deliverWallet(job)));
}

export async function deliverWallet(id?: string) {
  if (!(await walletUpdatesEnabled())) return false;
  return deliverJob(sendWallet, id, true);
}

async function sendWallet(job: Job) {
  const pass = await getWalletPass(job.userId);
  if (pass?.status !== "issued" || !pass.serialNumber) return;
  const user = await getUserById(job.userId);
  if (
    !user ||
    user.cancelledAt ||
    user.applicationStatus === "cancelled" ||
    !isWalletRole(user.role)
  )
    return;
  const deadline = AbortSignal.timeout(12_000);
  if (job.kind === "checkIn") {
    const [arrival] = await db
      .select({ id: checkIns.id })
      .from(checkIns)
      .where(
        and(
          eq(checkIns.userId, user.id),
          eq(checkIns.eventName, "hackathon-check-in"),
        ),
      )
      .limit(1);
    if (!arrival) return;
    await walletClient(undefined, fetch, deadline).setCheckInStatus(
      pass.serialNumber,
      "Checked in",
    );
  } else {
    try {
      await refreshIssuedPass(pass.serialNumber, user, deadline);
    } catch (error) {
      if (!(error instanceof MissingWalletPass)) throw error;
      // Only an explicit provider "Pass not found" permits a new claim.
      await db
        .update(walletPasses)
        .set({ status: "missing", shareUrl: null })
        .where(
          and(
            eq(walletPasses.id, pass.id),
            eq(walletPasses.status, "issued"),
            eq(walletPasses.serialNumber, pass.serialNumber),
          ),
        );
      return;
    }
  }
  return { success: true };
}

async function refreshIssuedPass(
  serialNumber: string | null,
  user: {
    id: string;
    name: string | null;
    email?: string | null;
    role: string;
  },
  deadline: AbortSignal,
) {
  if (!serialNumber || !isWalletRole(user.role)) return;
  const hacker = user.role === "hacker";
  const design = await designForUser(user);
  const attendee = {
    design,
    name: user.name || "Guest",
    email: user.email || "",
    qrValue: profileQrValue(user.id),
    school: await getPassSchool(user.id, user.role),
    team: hacker ? await getTeamName(user.id) : "",
  };
  let points: number | undefined;
  // Re-check after sending so overlapping updates can't leave an old balance.
  let remaining = 2;
  do {
    points = hacker ? await getUserPoints(user.id) : undefined;
    await walletClient(undefined, fetch, deadline).syncPass(serialNumber, {
      ...attendee,
      points,
    });
  } while (
    --remaining > 0 &&
    hacker &&
    (await getUserPoints(user.id)) !== points
  );
  if (hacker) await setWalletDesign(user.id, design);
}
