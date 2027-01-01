import { auth } from "@/auth";

import { rehearsalEnabled } from "@/lib/judging/guard";
import { Enter } from "@/components/judging/Enter";

export const metadata = { title: "Sign in to judge" };

export default async function Page() {
  const session = await auth();
  return <Enter email={session?.user?.email ?? null} rehearsal={rehearsalEnabled()} />;
}
