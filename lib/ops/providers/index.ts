import { collectCloudWatch, collectCosts, collectSesStats } from "./aws";
import { memo, type ProviderResult } from "./common";
import { collectNeon } from "./neon";
import { collectVercel } from "./vercel";
import { collectWallet } from "./wallet";

export async function collectProviders(): Promise<ProviderResult> {
  const results = await Promise.all([
    memo("vercel", 3600000, () => collectVercel()),
    memo("neon", 900000, () => collectNeon()),
    memo("cloudwatch", 300000, () => collectCloudWatch()),
    memo("aws-costs", 21600000, () => collectCosts()),
    memo("ses-stats", 900000, () => collectSesStats()),
    memo("wallet", 900000, () => collectWallet()),
  ]);
  return {
    metrics: results.flatMap((r) => r.metrics),
    usage: results.flatMap((r) => r.usage),
    integrations: results.flatMap((r) => r.integrations),
  };
}
