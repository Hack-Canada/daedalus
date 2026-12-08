import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

export default async function ProfileRedirect() {
  const user = await getCurrentUser();
  if (!user?.id) redirect("/sign-in");
  if (user.role === "unassigned") redirect("/");
  redirect(`/profile/${user.id}`);
}
