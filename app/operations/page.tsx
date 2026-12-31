import type { Metadata } from "next";
import { headers } from "next/headers";

import { opsAccess } from "@/lib/ops/auth";
import { OperationsDashboard } from "@/components/operations/Dashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Operations | Hack Canada",
  robots: { index: false, follow: false },
};
export default async function OperationsPage() {
  const request = new Request("https://operations.invalid", {
    headers: await headers(),
  });
  const access = await opsAccess(request);
  if (!access.read)
    return (
      <main className="mx-auto max-w-xl px-6 py-24">
        <h1 className="text-textPrimary text-4xl">Private operations</h1>
        <p className="mt-4 leading-relaxed">
          Sign in with an enrolled organizer or administrator account. An
          administrator must configure the operations allowlist before this
          dashboard can be used.
        </p>
        <a
          className="text-primary mt-6 inline-block underline"
          href="/sign-in?callbackUrl=/operations"
        >
          Sign in
        </a>
      </main>
    );
  return <OperationsDashboard />;
}
