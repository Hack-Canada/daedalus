"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import type { SavedCard } from "../commands/scoring";
import {
  latestEdit,
  openStore,
  Outbox,
  rowKey,
  type CardFields,
  type CardState,
} from "./outbox";
import { newOpId, sendCommand } from "./send";

const BLANK: CardFields = { scores: {}, strength: "", suggestion: "", privateNote: "" };

/** One judge's scorecards: the server's copy with this device's edits on top. */
export function useScorecards(eventId: string, userId: string, server: SavedCard[]) {
  const owner = `${eventId}|${userId}`;
  const [box, setBox] = useState<Outbox | null>(null);
  const [saved, setSaved] = useState<Record<string, SavedCard>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let stopped = false;
    let opened: Outbox | null = null;
    void openStore().then(async (store) => {
      if (stopped) return;
      opened = new Outbox({
        store,
        owner,
        newId: newOpId,
        send: (input, opId) => sendCommand("score.save", input, { opId, as: userId, tries: 1 }),
        onSaved: (card) =>
          setSaved((all) => ({ ...all, [rowKey(owner, card.projectId, card.rubric)]: card })),
      });
      await opened.load().catch(() => {
        toast.error("Couldn't read scores kept on this device. Reload to try again.");
      });
      if (stopped) return;
      setBox(opened);
      void opened.pump(true);
    });
    const pump = () => void opened?.pump(true);
    const every = setInterval(pump, 4000);
    window.addEventListener("online", pump);
    window.addEventListener("focus", pump);
    return () => {
      stopped = true;
      clearInterval(every);
      window.removeEventListener("online", pump);
      window.removeEventListener("focus", pump);
    };
  }, [owner, userId]);

  useSyncExternalStore(
    useCallback((run) => box?.subscribe(run) ?? (() => {}), [box]),
    () => box?.version ?? 0,
    () => 0,
  );

  const atRisk = !!box?.unstored.size;
  useEffect(() => {
    if (!atRisk) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [atRisk]);

  /** The newest card the server has confirmed, from polling or from a save. */
  const confirmed = (projectId: string, rubric: string) => {
    const polled = server.find((c) => c.projectId === projectId && c.rubric === rubric);
    const mine = saved[rowKey(owner, projectId, rubric)];
    return !polled || (mine && mine.revision > polled.revision) ? mine : polled;
  };

  return {
    ready: !!box,
    projectIds(rubric: string) {
      const rows = [...server, ...Object.values(saved), ...(box?.rows.values() ?? [])];
      return [...new Set(rows.filter((r) => r.rubric === rubric).map((r) => r.projectId))];
    },
    read(projectId: string, rubric: string) {
      const card = confirmed(projectId, rubric);
      const row = box?.rows.get(rowKey(owner, projectId, rubric));
      const edit = row && latestEdit(row);
      const submitted = card?.status === "submitted" || !!edit?.submit;
      let state: CardState | null = null;
      if (row?.conflict) state = "conflict";
      else if (row?.refused) state = "refused";
      else if (row) state = box!.blocked ? "device" : "saving";
      else if (card) state = card.status === "submitted" ? "submitted" : "saved";
      return {
        fields: (edit ?? card ?? BLANK) as CardFields,
        submitted,
        state,
        /** False while the newest edit is only in this page's memory. */
        stored: !box?.unstored.has(rowKey(owner, projectId, rubric)),
        conflict: row?.conflict ?? null,
        refused: row?.refused ?? null,
        signedOut: box?.blocked === "signedOut",
      };
    },
    async edit(projectId: string, rubric: string, fields: CardFields, submit = false) {
      if (!box) return;
      const { scores, strength, suggestion, privateNote } = fields;
      // Stored on this device first. If that fails, the card says so.
      const done = box.edit(projectId, rubric, confirmed(projectId, rubric)?.revision ?? 0, {
        scores,
        strength,
        suggestion,
        privateNote,
        submit,
      });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void box.pump(true), submit ? 0 : 600);
      await done;
    },
    /** Whether the judge can safely leave this card. */
    secure: async (projectId: string, rubric: string) =>
      (await box?.secure(projectId, rubric)) ?? false,
    async resolve(projectId: string, rubric: string, keep: "mine" | "theirs") {
      await box?.resolve(rowKey(owner, projectId, rubric), keep);
      void box?.pump(true);
    },
    discard: (projectId: string, rubric: string) =>
      void box?.discard(rowKey(owner, projectId, rubric)),
  };
}

export type Scorecards = ReturnType<typeof useScorecards>;
