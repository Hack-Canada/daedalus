"use client";

import { useState } from "react";
import { signIn, signOut } from "next-auth/react";

import { Button } from "@/components/ui/button";

/**
 * Judges only get in with the invited Google account. Signing out first means
 * Google is never linked to whoever used this browser before.
 */
export function Enter({ email, rehearsal }: { email: string | null; rehearsal: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <main data-floor className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <h1 className="text-6xl leading-none text-balance text-textPrimary">Hack Canada judging</h1>
      <p className="mt-5 text-lg">Use the Google account your invite was sent to.</p>
      {email ? <p className="mt-1">You&apos;re signed in as {email}.</p> : null}
      <Button
        className="mt-8 h-16 text-xl font-bold"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          if (email) await signOut({ redirect: false });
          await signIn("google", { callbackUrl: "/judging" }, { prompt: "select_account" });
        }}
      >
        Continue with Google
      </Button>
      <ul className="mt-8 divide-y divide-border border-y border-border">
        <Other href="/judging/sponsor" label="I'm a sponsor with a code" />
        <Other href="/sign-in?callbackUrl=/judging" label="I'm a hacker, volunteer or organizer" />
        {rehearsal ? <Other href="/judging/rehearsal" label="Rehearsal accounts" /> : null}
      </ul>
    </main>
  );
}

function Other({ href, label }: { href: string; label: string }) {
  return (
    <li>
      <a href={href} className="flex min-h-14 items-center text-textPrimary underline-offset-4 hover:underline">
        {label}
      </a>
    </li>
  );
}
