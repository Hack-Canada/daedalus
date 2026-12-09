"use client";

import { useState, type FormEvent } from "react";

import { cad, GAS_CAP, type GasOrigin } from "@/lib/travel-reimbursement";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

const ORIGINS: { value: GasOrigin; label: string }[] = [
  { value: "canada", label: "Canada" },
  { value: "us", label: "United States" },
  { value: "other", label: "Somewhere else" },
];

const ATTESTATIONS = [
  "I paid for this travel myself.",
  "I was present at the venue on the final day and submitted a project.",
  "I have itemized receipts for every expense and will keep them until I am paid.",
  "This claim includes only my own eligible travel expenses.",
];

type Props = {
  approvedAmount: number;
  initial: { spent: number; gas: number; origin: GasOrigin } | null;
};

export function TravelClaimForm({ approvedAmount, initial }: Props) {
  const [spent, setSpent] = useState(initial ? String(initial.spent) : "");
  const [gas, setGas] = useState(initial ? String(initial.gas) : "");
  const [origin, setOrigin] = useState<GasOrigin>(initial?.origin ?? "canada");
  const [checked, setChecked] = useState<boolean[]>(() => ATTESTATIONS.map(() => !!initial));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(!!initial);
  const [pending, setPending] = useState(false);

  const gasCap = GAS_CAP[origin];

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    if (checked.some((item) => !item)) {
      setError("Confirm each requirement before submitting.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/travel/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spent: Number(spent),
          gas: Number(gas || 0),
          origin,
        }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not save the claim.");
        return;
      }
      setSaved(true);
    } catch {
      setError("Could not save the claim.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-5 rounded-3xl border border-border bg-surface p-6 shadow-card md:p-8"
    >
      <div>
        <h2 className="font-display text-3xl leading-none text-textPrimary">Submit your claim</h2>
        <p className="mt-2 text-sm leading-relaxed text-textSecondary">
          Enter whole Canadian dollars, up to {cad(approvedAmount)}. You can edit the claim until it is reviewed.
        </p>
      </div>

      <label className="block space-y-1.5 text-sm font-medium text-textPrimary">
        Where the trip started
        <select
          value={origin}
          onChange={(event) => setOrigin(event.target.value as GasOrigin)}
          className="flex h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm font-normal text-textPrimary"
        >
          {ORIGINS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1.5 text-sm font-medium text-textPrimary">
        Travel cost, excluding gas
        <Input
          inputMode="numeric"
          value={spent}
          onChange={(event) => setSpent(event.target.value)}
          placeholder="0"
        />
      </label>

      <label className="block space-y-1.5 text-sm font-medium text-textPrimary">
        Gas
        <Input
          inputMode="numeric"
          value={gas}
          onChange={(event) => setGas(event.target.value)}
          placeholder="0"
        />
        <span className="block font-normal text-textMuted">
          {gasCap === 0
            ? "No gas allowance when the trip starts outside Canada and the United States."
            : `Up to ${cad(gasCap)} from ${origin === "canada" ? "Canada" : "the United States"}, inside the approved total.`}
        </span>
      </label>

      <div className="space-y-3">
        {ATTESTATIONS.map((label, index) => (
          <label key={label} className="flex items-start gap-3 text-sm leading-relaxed text-textSecondary">
            <Checkbox
              checked={checked[index]}
              onCheckedChange={(value) =>
                setChecked((current) => current.map((item, i) => (i === index ? value === true : item)))
              }
              className="mt-0.5"
            />
            <span>{label}</span>
          </label>
        ))}
      </div>

      {error && <p className="text-sm text-error">{error}</p>}
      {saved && !error && <p className="text-sm text-success">Claim saved.</p>}

      <Button type="submit" disabled={pending}>
        {pending ? "Saving..." : initial ? "Update claim" : "Submit claim"}
      </Button>
    </form>
  );
}
