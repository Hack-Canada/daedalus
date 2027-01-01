import { walletUpdatesEnabled } from "@/lib/wallet/updates-enabled";
import { getWalletPass, markWalletRevoked } from "@/lib/db/queries/wallet";
import { walletClient } from "@/lib/wallet/client";

export async function syncWalletCheckIn(userId: string) {
  if (!(await walletUpdatesEnabled())) return;
  try {
    const pass = await getWalletPass(userId);
    if (pass?.status !== "issued" || !pass.serialNumber) return;
    await walletClient().setCheckInStatus(pass.serialNumber, "Checked in");
  } catch (error) {
    console.error("Wallet check-in status update failed:", error);
  }
}

export async function revokeUserWalletPass(userId: string) {
  try {
    const pass = await getWalletPass(userId);
    if (!pass || pass.status === "revoked") return;
    if (pass.serialNumber) {
      await walletClient().revoke(pass.serialNumber);
    }
    await markWalletRevoked(userId);
  } catch (error) {
    console.error("Wallet revoke failed:", error);
    try {
      await markWalletRevoked(userId);
    } catch (markError) {
      console.error("Wallet revoke mark failed:", markError);
    }
  }
}
