import { useCallback, useRef, useState } from "react";

import { CONSENT_REQUIRED, type Event } from "@/config/qr-code";
import type { CheckInResponse } from "@/app/api/check-ins/route";

export interface QueuedCheckIn {
  id: number;
  userId: string;
  name?: string;
  message?: string;
  /**
   * held: under 18, waiting for the organizer to see a consent form.
   * offline: never reached the server, so it can be sent again.
   */
  status: "saving" | "done" | "held" | "refused" | "offline";
}

const ATTEMPTS = 3;

async function postCheckIn(body: object): Promise<CheckInResponse> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch("/api/check-ins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        // Finishes even if the organizer leaves the page straight after a scan.
        keepalive: true,
      });
      if (response.status >= 500) throw new Error("Server error");
      return await response.json();
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

/** Saves check-ins in the background so the camera never waits for one. */
export function useCheckInQueue(
  eventName: Event | "",
  onResult: (ok: boolean, response?: CheckInResponse) => void,
) {
  const [queue, setQueue] = useState<QueuedCheckIn[]>([]);
  const nextId = useRef(0);
  // People whose check-in is being saved or held. Scanning them again is a no-op.
  const busy = useRef(new Set<string>());

  const save = async (id: number, userId: string, consentConfirmed = false) => {
    const update = (change: Partial<QueuedCheckIn>) =>
      setQueue((items) =>
        items.map((item) => (item.id === id ? { ...item, ...change } : item)),
      );

    update({ status: "saving", message: undefined });
    try {
      const response = await postCheckIn({
        userId,
        eventName,
        consentConfirmed,
      });
      const held = response.error === CONSENT_REQUIRED;
      if (!held) busy.current.delete(userId);
      update({
        status: response.success ? "done" : held ? "held" : "refused",
        name: response.userName,
        message: response.success ? undefined : response.message,
      });
      onResult(response.success, response);
    } catch {
      busy.current.delete(userId);
      update({
        status: "offline",
        message: "Not saved. Check your connection.",
      });
      onResult(false);
    }
  };

  const add = (userId: string) => {
    if (busy.current.has(userId)) return;
    busy.current.add(userId);
    const id = nextId.current++;
    setQueue((items) => [
      { id, userId, status: "saving" },
      // A new attempt replaces that person's earlier failed one.
      ...items.filter(
        (item) => item.userId !== userId || item.status === "done",
      ),
    ]);
    void save(id, userId);
  };

  const resend = (item: QueuedCheckIn, consentConfirmed = false) => {
    busy.current.add(item.userId);
    void save(item.id, item.userId, consentConfirmed);
  };

  const remove = useCallback((item: QueuedCheckIn) => {
    busy.current.delete(item.userId);
    setQueue((items) => items.filter((other) => other.id !== item.id));
  }, []);

  return { queue, add, resend, remove };
}
