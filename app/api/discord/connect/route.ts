import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/auth";

import {
  discordSettings,
  isDiscordRole,
  readPortalUsers,
  signDiscordToken,
} from "@/lib/discord";

const plain = (text: string, status: number) =>
  new NextResponse(text, { status });

function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  return (
    !!origin &&
    URL.canParse(origin) &&
    new URL(origin).host === req.headers.get("host")
  );
}

/** The "Connect with Discord" form posts here. Sends the browser to the Discord bot. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return plain("Forbidden", 403);

  const role = (await req.formData().catch(() => null))?.get("role");
  if (!isDiscordRole(role)) return plain("Unknown role", 400);

  // 303 makes the browser follow with GET.
  const goTo = (location: string) =>
    new NextResponse(null, { status: 303, headers: { Location: location } });

  const currentUser = await getCurrentUser();
  if (!currentUser?.id) return goTo(`/sign-in?callbackUrl=/discord/${role}`);

  const settings = discordSettings();
  if (!settings) return goTo(`/discord/${role}`);

  try {
    const [user] = await readPortalUsers([currentUser.id]);
    // The page explains the mismatch.
    if (user?.role !== role) return goTo(`/discord/${role}`);
  } catch (error) {
    console.error("Discord connect failed:", error);
    return plain("We couldn't check your role. Try again in a minute.", 503);
  }

  const url = new URL("/connect", settings.botUrl);
  url.searchParams.set(
    "t",
    signDiscordToken(currentUser.id, role, settings.linkSecret),
  );
  return goTo(url.href);
}
