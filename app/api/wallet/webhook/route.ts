import { after } from "next/server";

import { LedgerError } from "@/lib/betting/ledger";
import { applyWalletEvent } from "@/lib/db/queries/wallet";
import { syncWalletPoints } from "@/lib/wallet/ensure-share";
import { validWalletSignature, walletEvent } from "@/lib/wallet/webhook";

export async function POST(request: Request) {
  const secret = process.env.WALLETWALLET_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 503 });
  const body = Buffer.from(await request.arrayBuffer());
  if (!validWalletSignature(request.headers, body, secret)) {
    return new Response(null, { status: 401 });
  }

  let payload;
  try {
    payload = JSON.parse(body.toString("utf8"));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!["pass.installed", "pass.removed", "pass.revoked"].includes(payload?.type)) {
    return new Response(null, { status: 204 });
  }
  const event = walletEvent.safeParse(payload);
  if (!event.success) return new Response(null, { status: 400 });

  try {
    const userId = await applyWalletEvent(event.data);
    if (userId) after(() => syncWalletPoints([userId]));
  } catch (error) {
    // Paused accounts cannot earn points. Other failures need a delivery retry.
    if (!(error instanceof LedgerError && error.status === 403)) throw error;
  }
  return new Response(null, { status: 204 });
}
