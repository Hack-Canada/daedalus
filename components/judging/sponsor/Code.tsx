"use client";

import { useState } from "react";

import { post, SendError } from "@/lib/judging/client/send";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Field, selectClass } from "../bits";

/** A company and a code. Sponsors never need a portal account. */
export function Code({ sponsors }: { sponsors: { id: string; name: string }[] }) {
  const [sponsorId, setSponsorId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <h1 className="text-5xl text-textPrimary">Sponsor judging</h1>
      {sponsors.length ? (
        <form
          className="mt-8 flex flex-col gap-5"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            try {
              await post("/api/judging/sponsor-session", { sponsorId, code });
              window.location.reload();
            } catch (caught) {
              setError(caught instanceof SendError ? caught.message : "Something went wrong. Try again.");
              setBusy(false);
            }
          }}
        >
          <Field label="Company">
            {(props) => (
              <select {...props} required className={`${selectClass} h-14 text-lg`} value={sponsorId} onChange={(e) => setSponsorId(e.target.value)}>
                <option value="">Choose your company</option>
                {sponsors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Code from Hack Canada" error={error}>
            {(props) => (
              <Input
                {...props}
                required
                maxLength={40}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="h-14 text-xl"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" className="h-14 text-lg" loading={busy}>
            See entries
          </Button>
        </form>
      ) : (
        <p className="mt-4">No sponsor codes are active. Ask an organizer for one.</p>
      )}
    </main>
  );
}
