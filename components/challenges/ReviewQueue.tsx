"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { formatBytes } from "@/config/evidence";
import { messageOf, postJson } from "@/lib/beaver/api";
import { refreshPage } from "@/lib/beaver/refresh";
import type { QueuedEvidence } from "@/lib/db/queries/challenges";
import { cn, formatDate } from "@/lib/utils";
import { usePoll } from "@/hooks/usePoll";
import { EmptyNote } from "@/components/beaver/BeaverPage";
import { btn, card, chip, field, fieldLabel } from "@/components/beaver/styles";
import { UserAvatar } from "@/components/UserAvatar";

export function ReviewQueue({
  queue,
  userId,
}: {
  queue: QueuedEvidence[];
  userId: string;
}) {
  usePoll(() => refreshPage(), 30_000, true);

  if (!queue.length)
    return (
      <EmptyNote title="All caught up">
        New evidence shows up here on its own when a hacker submits it.
      </EmptyNote>
    );
  return (
    <>
      <p className="text-bv-muted text-[15px]">
        {queue.length} waiting, oldest first
      </p>
      <ul className="space-y-4">
        {queue.map((item) => (
          <ReviewCard key={item.id} item={item} mine={item.userId === userId} />
        ))}
      </ul>
    </>
  );
}

function ReviewCard({ item, mine }: { item: QueuedEvidence; mine: boolean }) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function decide(decision: "approve" | "send_back") {
    setBusy(true);
    try {
      await postJson("/api/challenges/evidence/review", {
        id: item.id,
        decision,
        ...(decision === "send_back" ? { note } : {}),
      });
      toast.success(
        decision === "approve"
          ? `Approved. ${item.hacker} can claim ${item.points} points.`
          : `Sent back to ${item.hacker}`,
      );
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setBusy(false);
      refreshPage();
    }
  }

  return (
    <li
      className={cn(
        card,
        "grid gap-5 rounded-2xl p-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]",
      )}
    >
      <div
        className={cn("grid gap-2", item.files.length > 1 && "sm:grid-cols-2")}
      >
        {item.files.map((file, i) => (
          <Media
            key={file.key}
            src={`/api/challenges/evidence/${item.id}/files/${i}`}
            file={file}
          />
        ))}
      </div>
      <div className="flex flex-col">
        <div className="flex items-center gap-3">
          <UserAvatar
            src={item.image}
            size={40}
            className="size-10 rounded-full object-cover"
          />
          <div className="min-w-0">
            <p className="text-bv-text truncate font-semibold">{item.hacker}</p>
            <p className="font-data text-bv-muted text-[11px]">
              {formatDate(item.submittedAt)}
            </p>
          </div>
          <span className={chip("blue", "ml-auto font-bold")}>
            {item.points} pts
          </span>
        </div>
        <h2 className="text-bv-text mt-4 text-xl font-semibold">
          {item.challenge}
        </h2>
        <p className="text-bv-muted mt-1 text-sm whitespace-pre-line">
          {item.instructions}
        </p>

        <div className="mt-auto pt-5">
          {mine ? (
            <p className="text-bv-muted text-sm">
              This is yours. Another volunteer has to review it.
            </p>
          ) : note === null ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setNote("")}
                className={btn("ghost")}
              >
                Send back
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => decide("approve")}
                className={btn("primary")}
              >
                Approve
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                decide("send_back");
              }}
              className="space-y-2.5"
            >
              <label className="block space-y-1.5">
                <span className={fieldLabel}>What should they fix?</span>
                <input
                  autoFocus
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  minLength={3}
                  maxLength={300}
                  required
                  placeholder="We can't see you in the photo"
                  className={field}
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setNote(null)}
                  className={btn("ghost")}
                >
                  Cancel
                </button>
                <button
                  disabled={busy || note.trim().length < 3}
                  className={btn("ink")}
                >
                  Send back
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </li>
  );
}

function Media({
  src,
  file,
}: {
  src: string;
  file: QueuedEvidence["files"][number];
}) {
  const [failed, setFailed] = useState(false);
  const frame = "aspect-video w-full rounded-xl bg-bv-gray object-contain";
  return (
    <figure className="min-w-0">
      {failed ? (
        // Most browsers besides Safari can't draw HEIC photos
        <div
          className={cn(
            frame,
            "text-bv-muted grid place-items-center p-4 text-center text-sm",
          )}
        >
          This browser can&apos;t show this file. Open it below.
        </div>
      ) : file.type.startsWith("video") ? (
        <video
          src={src}
          controls
          preload="metadata"
          onError={() => setFailed(true)}
          className={frame}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`Evidence: ${file.name}`}
          onError={() => setFailed(true)}
          className={frame}
        />
      )}
      <figcaption className="font-data text-bv-muted mt-1.5 flex items-center gap-2 text-[11px]">
        <span className="truncate">{file.name}</span>
        <span className="shrink-0">{formatBytes(file.size)}</span>
        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${file.name}`}
          className="text-bv-link ml-auto"
        >
          <ExternalLink className="size-4" aria-hidden />
        </a>
      </figcaption>
    </figure>
  );
}
