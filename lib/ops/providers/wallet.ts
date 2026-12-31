import { z } from "zod";

import {
  emptyResult,
  get,
  outcome,
  type Env,
  type ProviderResult,
} from "./common";

const usageSchema = z.object({
  count: z.number().finite().int().nonnegative(),
  limit: z.number().finite().int().positive(),
  remaining: z.number().finite().int(),
  resetDate: z.string(),
  plan: z.string(),
});
export async function collectWallet(
  env: Env = process.env,
  now = new Date(),
  fetcher: typeof fetch = fetch,
): Promise<ProviderResult> {
  if (!env.OPS_WALLET_TOKEN)
    return {
      ...emptyResult(),
      integrations: [
        outcome(
          "wallet.usage",
          "wallet",
          "unconfigured",
          "Set an explicit WalletWallet monitoring token for monthly usage and quota. Its API does not return billed cost.",
          now,
        ),
      ],
    };
  try {
    const data = usageSchema.parse(
      JSON.parse(
        await get(
          "https://api.walletwallet.dev/api/auth/usage",
          env.OPS_WALLET_TOKEN,
          fetcher,
        ),
      ),
    );
    const end = new Date(data.resetDate);
    if (!Number.isFinite(end.getTime()) || end <= now)
      throw new Error("Invalid wallet reset");

    return {
      ...emptyResult(),
      metrics: [
        {
          id: "wallet.monthly",
          value: data.count,
          limit: data.limit,
          source: "wallet",
          scope: "account",
          periodStart: now.toISOString(),
          periodEnd: now.toISOString(),
          observedAt: now.toISOString(),
          maxAgeSeconds: 1800,
        },
      ],
      integrations: [
        outcome(
          "wallet.usage",
          "wallet",
          "ready",
          "WalletWallet account monthly usage and quota. API exposes no invoice amount; no billed cost is inferred from the plan.",
          now,
        ),
      ],
    };
  } catch {
    return {
      ...emptyResult(),
      integrations: [
        outcome(
          "wallet.usage",
          "wallet",
          "unavailable",
          "WalletWallet usage could not be read. Check the monitoring token and quota response.",
          now,
        ),
      ],
    };
  }
}
