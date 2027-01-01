import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";
import beaverFlag from "@/public/scenes/beaver-flag.webp";
import { FaDiscord } from "react-icons/fa6";

import {
  discordSettings,
  isDiscordRole,
  readPortalUsers,
  type DiscordRole,
} from "@/lib/discord";
import { Button } from "@/components/ui/button";
import { ApplyMark } from "@/components/apply/ApplyMark";
import { EmptyPage } from "@/components/EmptyPage";

export const metadata: Metadata = {
  title: "Connect Discord",
  robots: { index: false },
};

type PortalUser = Awaited<ReturnType<typeof readPortalUsers>>[number];

/** Why this account cannot connect with this role, and what to do about it. */
function mismatch(wanted: DiscordRole, { role, status, email }: PortalUser) {
  const account = `You're signed in as ${email}.`;
  if (isDiscordRole(role)) {
    return {
      title: `You're a ${role}, not a ${wanted}`,
      message: `${account} Connect as a ${role} instead, or ask an organizer if that's wrong.`,
      action: { href: `/discord/${role}`, label: `Connect as a ${role}` },
    };
  }
  if (role !== "unassigned") {
    return {
      title: `You're not a ${wanted}`,
      message: `${account} This page is for hackers, mentors, judges and sponsors. Organizers get their Discord role from another organizer.`,
    };
  }
  if (wanted === "hacker" && status === "accepted") {
    return {
      title: "RSVP first",
      message: `You become a hacker when you RSVP. Do that, then come back and connect Discord. ${account}`,
      action: { href: "/rsvp", label: "RSVP" },
    };
  }
  if (wanted === "hacker") {
    return {
      title: "You're not a hacker yet",
      message: `You become a hacker once you're accepted and you RSVP. ${account} If you applied with another email, sign in with that one.`,
    };
  }
  return {
    title: `You're not a ${wanted} yet`,
    message: `${account} Ask an organizer to make this account a ${wanted}, then reload this page.`,
  };
}

export default async function DiscordPage({
  params,
}: {
  params: Promise<{ role: string }>;
}) {
  const { role } = await params;
  if (!isDiscordRole(role)) notFound();

  const currentUser = await getCurrentUser();
  if (!currentUser?.id) redirect(`/sign-in?callbackUrl=/discord/${role}`);

  const stop = (page: React.ComponentProps<typeof EmptyPage>) => (
    <>
      <ApplyMark />
      <EmptyPage {...page} />
    </>
  );

  if (!discordSettings()) {
    return stop({
      title: "Discord isn't ready yet",
      message:
        "You can't connect Discord yet. Try again later, or ask an organizer in the server to verify you.",
    });
  }

  const found = await readPortalUsers([currentUser.id]).catch((error) => {
    console.error("Discord page role check failed:", error);
    return null;
  });
  if (!found) {
    return stop({
      title: "We couldn't check your role",
      message: "Reload this page in a minute.",
    });
  }
  const [user] = found;
  if (!user) redirect("/sign-in");
  if (user.role !== role) return stop(mismatch(role, user));

  return (
    <>
      <ApplyMark />
      <main className="flex min-h-svh flex-col items-center justify-center px-6 py-20 text-center">
        <div className="relative w-64 md:w-80">
          <Image src={beaverFlag} alt="" priority className="h-auto w-full" />
          <FaDiscord
            className="absolute top-[22%] left-[52%] size-[18%] rotate-[18deg] text-white"
            aria-hidden
          />
        </div>
        <h1 className="text-textPrimary mt-8 text-4xl text-balance md:text-5xl">
          Connect your Discord
        </h1>
        <p className="text-textSecondary mt-3 max-w-md">
          You&apos;re a {role}. Connect the account you use in the Hack Canada
          server to open the {role} channels.
        </p>
        <form action="/api/discord/connect" method="post" className="mt-8">
          <input type="hidden" name="role" value={role} />
          <Button size="lg">
            <FaDiscord className="size-5" aria-hidden />
            Connect with Discord
          </Button>
        </form>
        <p className="text-textMuted mt-6 max-w-sm text-sm">
          We only see your Discord profile, not your messages or email.
          Connecting a different account later moves your role to it.
        </p>
      </main>
    </>
  );
}
