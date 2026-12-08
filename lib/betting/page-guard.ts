import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { getUserPoints } from "@/lib/db/queries/points";
import { requireDuringEvent } from "@/lib/phase";

export async function loadBettor() {
  await requireDuringEvent();
  const user = await getCurrentUser();
  if (!user?.id) redirect("/sign-in");
  const points = await getUserPoints(user.id);
  return { user, userId: user.id, points, allowed: user.role !== "unassigned" };
}
