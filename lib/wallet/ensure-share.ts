import { getPassSchool } from "@/lib/db/queries/application";
import { getTeamName } from "@/lib/db/queries/team";
import {
  claimWalletPass,
  getWalletPass,
  markWalletIssued,
  releaseWalletClaim,
} from "@/lib/db/queries/wallet";

import { walletClient } from "./client";
import { designForRole, isWalletRole, profileQrValue } from "./pass";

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

  const existing = await getWalletPass(user.id);
  if (existing?.status === "issued" && existing.shareUrl) {
    await refreshIssuedPass(existing.serialNumber, user);
    return { ok: true, shareUrl: existing.shareUrl };
  }
  if (existing?.status === "revoked") {
    return {
      ok: false,
      status: 403,
      message: "This wallet pass is no longer valid.",
      error: "Revoked",
    };
  }

  const { row, claimed } = await claimWalletPass(
    user.id,
    designForRole(user.role),
  );
  if (row.status === "issued" && row.shareUrl) {
    await refreshIssuedPass(row.serialNumber, user);
    return { ok: true, shareUrl: row.shareUrl };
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
      design: designForRole(user.role),
      name: user.name || "Guest",
      email: user.email || "",
      qrValue: profileQrValue(user.id),
      school: await getPassSchool(user.id, user.role),
      // A failed team lookup must not block issuance; the next refresh adds it.
      team:
        user.role === "hacker" ? await getTeamName(user.id).catch(() => "") : "",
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

async function refreshIssuedPass(
  serialNumber: string | null,
  user: {
    id: string;
    name: string | null;
    email?: string | null;
    role: string;
  },
) {
  if (!serialNumber || !isWalletRole(user.role)) return;
  try {
    await walletClient().syncPass(serialNumber, {
      design: designForRole(user.role),
      name: user.name || "Guest",
      email: user.email || "",
      qrValue: profileQrValue(user.id),
      school: await getPassSchool(user.id, user.role),
      team: user.role === "hacker" ? await getTeamName(user.id) : "",
    });
  } catch (error) {
    console.error("Wallet pass refresh failed:", error);
  }
}
