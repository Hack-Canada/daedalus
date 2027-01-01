import { walletUpdatesEnabled } from "@/lib/wallet/updates-enabled";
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

import { MissingWalletPass, walletClient } from "./client";
import { hackerDesignForEmail } from "./hacker-design";
import { designForRole, isWalletRole, profileQrValue, type WalletDesign } from "./pass";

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
  let { row, claimed } = await claimWalletPass(user.id, design);
  if (row?.status === "issued" && row.shareUrl) {
    const result = await refreshIssuedPass(row.serialNumber, user, design);
    if (result !== "missing" || !row.serialNumber) {
      return { ok: true, shareUrl: row.shareUrl };
    }
    ({ row, claimed } = await claimWalletPass(user.id, design, row.serialNumber));
    if (row?.status === "issued" && row.shareUrl) {
      return { ok: true, shareUrl: row.shareUrl };
    }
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
      message: "Wallet pass issuance is already in progress. Try again shortly.",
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
        user.role === "hacker" ? await getTeamName(user.id).catch(() => "") : "",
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
      (error instanceof Error && error.message.includes("Incomplete issuance"));
    if (!unknown) await releaseWalletClaim(user.id);
    console.error("Wallet issuance failed:", error);
    return {
      ok: false,
      status: 502,
      message: unknown
        ? "Wallet issuance could not be confirmed. Try again in a few minutes."
        : "Could not create a wallet pass right now.",
      error: error instanceof Error ? error.message : "Issuance failed",
    };
  }
}

/** Pushes current points to issued hacker passes. Call after the change commits. */
export async function syncWalletPoints(userIds: string[]) {
  if (!(await walletUpdatesEnabled())) return;
  const ids = [...new Set(userIds)];
  // Each update carries about 1 MB of artwork, so large payouts go in batches.
  for (let i = 0; i < ids.length; i += 10) {
    await Promise.all(
      ids.slice(i, i + 10).map(async (id) => {
        try {
          const pass = await getWalletPass(id);
          if (pass?.status !== "issued") return;
          const user = await getUserById(id);
          if (user?.role === "hacker") {
            await refreshIssuedPass(pass.serialNumber, user);
          }
        } catch (error) {
          console.error("Wallet points update failed:", error);
        }
      }),
    );
  }
}

async function refreshIssuedPass(
  serialNumber: string | null,
  user: {
    id: string;
    name: string | null;
    email?: string | null;
    role: string;
  },
  knownDesign?: WalletDesign,
) {
  if (!serialNumber || !isWalletRole(user.role) || !(await walletUpdatesEnabled())) return;
  try {
    const hacker = user.role === "hacker";
    const design = knownDesign ?? await designForUser(user);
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
    do {
      points = hacker ? await getUserPoints(user.id) : undefined;
      await walletClient().syncPass(serialNumber, { ...attendee, points });
    } while (hacker && (await getUserPoints(user.id)) !== points);
    if (hacker) await setWalletDesign(user.id, design);
  } catch (error) {
    if (error instanceof MissingWalletPass) return "missing";
    console.error("Wallet pass refresh failed:", error);
  }
}
