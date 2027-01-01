import { and, eq } from "drizzle-orm";

import { lockBalance, movePoints } from "@/lib/betting/ledger";
import { db } from "@/lib/db";
import { users, walletPasses, type WalletPass } from "@/lib/db/schema";
import type { WalletDesign } from "@/lib/wallet/pass";
import { walletRewardDelta, type WalletEvent } from "@/lib/wallet/webhook";

async function updateReward(
  tx: Parameters<typeof movePoints>[0],
  pass: WalletPass,
  delta: number,
) {
  if (!delta) return;
  if (delta > 0) await lockBalance(tx, pass.userId);
  await movePoints(tx, pass.userId, delta, pass.id, { type: "wallet_install" });
  await tx.update(walletPasses).set({ installRewarded: delta > 0 })
    .where(eq(walletPasses.id, pass.id));
}

export async function applyWalletEvent(event: WalletEvent) {
  return db.transaction(async (tx) => {
    // Serialize deliveries per profile, including no-op events that advance the timestamp.
    const [row] = await tx.select({ pass: walletPasses, role: users.role })
      .from(walletPasses)
      .innerJoin(users, eq(users.id, walletPasses.userId))
      .where(and(
        eq(walletPasses.serialNumber, event.data.serialNumber),
        eq(walletPasses.status, "issued"),
      ))
      .for("update", { of: walletPasses });
    if (!row) return;
    const { pass, role } = row;
    const delta = walletRewardDelta(event, pass);
    if (delta === null || (delta > 0 && role !== "hacker")) return;
    const revoked = event.type === "pass.revoked";
    await tx.update(walletPasses)
      .set({ installEventAt: event.timestamp, ...(revoked && { status: "revoked" }) })
      .where(eq(walletPasses.id, pass.id));
    await updateReward(tx, pass, delta);
    if (delta && !revoked) return pass.userId;
  });
}

export async function getWalletPass(userId: string) {
  const [row] = await db
    .select()
    .from(walletPasses)
    .where(eq(walletPasses.userId, userId))
    .limit(1);
  return row ?? null;
}

export async function claimWalletPass(userId: string, design: WalletDesign) {
  const existing = await getWalletPass(userId);
  if (existing?.status === "missing" && existing.serialNumber) {
    const serial = existing.serialNumber;
    const replacement = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(walletPasses)
        .set({
          design,
          status: "pending",
          serialNumber: null,
          shareUrl: null,
          installEventAt: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(walletPasses.userId, userId),
            eq(walletPasses.status, "missing"),
            eq(walletPasses.serialNumber, serial),
          ),
        )
        .returning();
      if (row?.installRewarded) await updateReward(tx, row, -5);
      return row;
    });
    if (replacement) return { row: replacement, claimed: true };
    return { row: (await getWalletPass(userId))!, claimed: false };
  }

  if (!existing) {
    const [created] = await db
      .insert(walletPasses)
      .values({ userId, design, status: "pending" })
      .onConflictDoNothing()
      .returning();
    if (created) return { row: created, claimed: true };
    return { row: (await getWalletPass(userId))!, claimed: false };
  }

  // A stale pending claim could represent a completed remote issuance.
  // Only release after a definite refusal or manual provider reconciliation.

  return { row: existing, claimed: false };
}

export async function markWalletIssued(
  userId: string,
  serialNumber: string,
  shareUrl: string,
) {
  const [row] = await db
    .update(walletPasses)
    .set({
      serialNumber,
      shareUrl,
      status: "issued",
      updatedAt: new Date(),
    })
    .where(and(eq(walletPasses.userId, userId), eq(walletPasses.status, "pending")))
    .returning();
  if (!row) throw new Error("Pass claim changed");
  return row;
}

export async function releaseWalletClaim(userId: string) {
  await db
    .delete(walletPasses)
    .where(
      and(eq(walletPasses.userId, userId), eq(walletPasses.status, "pending")),
    );
}

export async function setWalletDesign(userId: string, design: WalletDesign) {
  await db
    .update(walletPasses)
    .set({ design, updatedAt: new Date() })
    .where(eq(walletPasses.userId, userId));
}

export async function markWalletRevoked(userId: string) {
  await db.transaction(async (tx) => {
    const [pass] = await tx.update(walletPasses)
      .set({ status: "revoked", updatedAt: new Date() })
      .where(eq(walletPasses.userId, userId))
      .returning();
    if (pass?.installRewarded) await updateReward(tx, pass, -5);
  });
}
