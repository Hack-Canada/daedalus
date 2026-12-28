"use client";

import { useState } from "react";

import { post, SendError } from "@/lib/judging/client/send";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Field } from "./bits";

export function CreateEvent({ existing }: { existing: string | null }) {
  const [form, setForm] = useState({ name: existing ?? "Hack Canada judging", day: "", finalsRoom: "MY380" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="text-4xl text-textPrimary">{existing ? `Lead ${existing}` : "Set up judging"}</h1>
      <form
        className="mt-6 flex flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await post("/api/judging/event", existing ? { ...form, day: "2027-01-10" } : form);
            window.location.assign("/judging/ops/setup");
          } catch (caught) {
            setError(caught instanceof SendError ? caught.message : "Something went wrong. Try again.");
            setBusy(false);
          }
        }}
      >
        {existing ? (
          <p>This event has no lead. You&apos;ll be able to approve rules and add staff.</p>
        ) : (
          <>
            <Field label="Event name">
              {(props) => <Input {...props} required className="h-12" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
            </Field>
            <Field label="Judging day" hint="You can change every time next">
              {(props) => <Input {...props} required type="date" className="h-12" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} />}
            </Field>
            <Field label="Finals room">
              {(props) => <Input {...props} required className="h-12" value={form.finalsRoom} onChange={(e) => setForm({ ...form, finalsRoom: e.target.value })} />}
            </Field>
          </>
        )}
        {error ? <p role="alert" className="text-error">{error}</p> : null}
        <Button type="submit" className="h-14 text-lg" loading={busy}>
          {existing ? "Become lead" : "Set up judging"}
        </Button>
      </form>
    </main>
  );
}
