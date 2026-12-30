import type { DraftFields } from "../types";

export type Patch = Partial<Omit<DraftFields, "contact" | "answers">> & {
  contact?: Partial<DraftFields["contact"]>;
  answers?: DraftFields["answers"];
};

/** Lays unsaved edits over the latest shared draft. Same merge as the server. */
export function mergeDraft(draft: DraftFields, patch: Patch): DraftFields {
  const answers = { ...draft.answers };
  for (const [trackId, given] of Object.entries(patch.answers ?? {}))
    answers[trackId] = { ...answers[trackId], ...given };
  return { ...draft, ...patch, contact: { ...draft.contact, ...patch.contact }, answers };
}

export const addPatch = (a: Patch, b: Patch): Patch => ({
  ...a,
  ...b,
  ...(a.contact || b.contact ? { contact: { ...a.contact, ...b.contact } } : {}),
  ...(a.answers || b.answers
    ? {
        answers: Object.fromEntries(
          [...Object.keys(a.answers ?? {}), ...Object.keys(b.answers ?? {})].map((t) => [
            t,
            { ...a.answers?.[t], ...b.answers?.[t] },
          ]),
        ),
      }
    : {}),
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Whether the shared draft has moved on from what was submitted. */
export function changedSince(draft: DraftFields, sent: DraftFields) {
  const keys = ["name", "summary", "writeUp", "demoUrl", "devpostUrl", "repoUrl", "videoUrl", "aiDisclosure"] as const;
  return (
    keys.some((k) => draft[k] !== sent[k]) ||
    ["name", "email", "phone"].some(
      (k) => draft.contact[k as "name"] !== sent.contact[k as "name"],
    ) ||
    !same([...draft.trackIds].sort(), [...sent.trackIds].sort()) ||
    draft.trackIds.some((t) =>
      Object.entries(draft.answers[t] ?? {}).some(([q, a]) => a !== (sent.answers[t]?.[q] ?? "")),
    )
  );
}
