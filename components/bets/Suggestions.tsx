"use client";

import { useState } from "react";
import { ArrowBigUp, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { SUGGESTION_MAX } from "@/config/betting";
import { messageOf, postJson } from "@/lib/beaver/api";
import { refreshPage } from "@/lib/beaver/refresh";
import type { SuggestionView } from "@/lib/db/queries/suggestions";
import { cn, formatDate } from "@/lib/utils";
import {
  BeaverDialogContent,
  Dialog,
  DialogTrigger,
} from "@/components/beaver/BeaverDialog";
import { EmptyNote } from "@/components/beaver/BeaverPage";
import { btn, card, chip } from "@/components/beaver/styles";

import { MarketFields, readMarketFields } from "./MarketFields";

const API = "/api/bets/suggestions";

/** Sends one request at a time, shows its reply, then reloads the board. */
function useSend() {
  const [busy, setBusy] = useState(false);
  async function send(...request: Parameters<typeof postJson>) {
    setBusy(true);
    try {
      toast.success((await postJson(...request)).message);
      return true;
    } catch (error) {
      toast.error(messageOf(error));
      return false;
    } finally {
      setBusy(false);
      refreshPage();
    }
  }
  return { busy, send };
}

/** The board where hackers suggest markets and upvote them. Organizers decide here too. */
export function Suggestions({
  suggestions,
  canReview,
}: {
  suggestions: SuggestionView[];
  canReview: boolean;
}) {
  const [sort, setSort] = useState<"top" | "new">("top");
  // They arrive newest first, and sorting keeps that order for ties
  const shown =
    sort === "new"
      ? suggestions
      : [...suggestions].sort((a, b) => b.votes - a.votes);
  const full = suggestions.filter((s) => s.mine).length >= SUGGESTION_MAX;
  const suggest = full ? (
    <p className="text-bv-muted text-sm">
      You have {SUGGESTION_MAX} waiting. Delete one to suggest another.
    </p>
  ) : (
    <SuggestButton />
  );

  if (!suggestions.length)
    return (
      <EmptyNote title="No suggestions yet" action={suggest}>
        Ask a yes or no question about the event. The ones hackers upvote most
        are the easiest for organizers to pick.
      </EmptyNote>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Sort"
          className="bg-bv-gray flex rounded-full p-1"
        >
          {(["top", "new"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={sort === s}
              onClick={() => setSort(s)}
              className={cn(
                "font-data focus-visible:outline-bv-link h-8 rounded-full px-4 text-xs font-bold transition-colors focus-visible:outline-2",
                sort === s
                  ? "bg-bv-solid text-bv-on-solid"
                  : "text-bv-muted hover:text-bv-text",
              )}
            >
              {s === "top" ? "Most votes" : "Newest"}
            </button>
          ))}
        </div>
        {suggest}
      </div>
      <ul className="space-y-3">
        {shown.map((s) => (
          <SuggestionRow key={s.id} suggestion={s} canReview={canReview} />
        ))}
      </ul>
    </div>
  );
}

function SuggestionRow({
  suggestion: s,
  canReview,
}: {
  suggestion: SuggestionView;
  canReview: boolean;
}) {
  const { busy, send } = useSend();
  return (
    <li
      className={cn(
        card,
        "border-bv-soft flex flex-wrap items-center gap-4 p-4",
      )}
    >
      <div className="flex min-w-0 flex-1 basis-72 gap-4">
        <VoteButton suggestion={s} />
        <div className="min-w-0 self-center">
          <h3 className="text-bv-text text-[17px] leading-snug font-medium break-words">
            {s.question}
          </h3>
          {s.description && (
            <p className="text-bv-muted mt-1 max-w-[70ch] text-sm break-words whitespace-pre-line">
              {s.description}
            </p>
          )}
          <p className="font-data text-bv-muted mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
            {s.mine ? (
              <span className={chip("soft")}>Yours</span>
            ) : (
              <span className="break-words">From {s.hacker ?? "a hacker"}</span>
            )}
            <span>{formatDate(s.createdAt)}</span>
          </p>
        </div>
      </div>
      {canReview ? (
        <div className="flex flex-wrap gap-2 max-sm:w-full">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              send(`${API}/review`, { id: s.id, decision: "approve" })
            }
            className={btn("primary", "sm")}
          >
            Approve
          </button>
          <EditButton suggestion={s} disabled={busy} />
          <ConfirmButton
            label="Decline"
            disabled={busy}
            onConfirm={() =>
              send(`${API}/review`, { id: s.id, decision: "decline" })
            }
          />
        </div>
      ) : (
        s.mine && (
          <div className="flex flex-wrap gap-2 max-sm:w-full">
            <ConfirmButton
              label="Delete"
              disabled={busy}
              onConfirm={() => send(API, { id: s.id }, "DELETE")}
            />
          </div>
        )
      )}
    </li>
  );
}

function VoteButton({ suggestion: s }: { suggestion: SuggestionView }) {
  const [busy, setBusy] = useState(false);
  // What they just picked, shown until the board reloads with it
  const [picked, setPicked] = useState<boolean | null>(null);
  const voted = picked ?? s.voted;
  const votes = s.votes + Number(voted) - Number(s.voted);

  async function vote() {
    setBusy(true);
    setPicked(!voted);
    try {
      await postJson(`${API}/vote`, { id: s.id, voted: !voted });
    } catch (error) {
      setPicked(null);
      toast.error(messageOf(error));
    } finally {
      setBusy(false);
      refreshPage();
    }
  }

  return (
    <button
      type="button"
      aria-pressed={voted}
      aria-label={`Upvote “${s.question}”, ${votes} ${votes === 1 ? "vote" : "votes"}`}
      // Not disabled while sending, which would drop keyboard focus
      onClick={() => !busy && vote()}
      className={cn(
        "font-data focus-visible:outline-bv-link flex h-[60px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[10px] text-sm leading-none font-bold tabular-nums transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2",
        voted
          ? "bg-bv-blue hover:bg-bv-blue-press text-white"
          : "bg-bv-soft text-bv-deep hover:bg-bv-card hover:text-[#034785]",
      )}
    >
      <ArrowBigUp
        className={cn("size-6", voted && "fill-current")}
        aria-hidden
      />
      {votes}
    </button>
  );
}

/** Asks once more in place before doing something that can't be undone. */
function ConfirmButton({
  label,
  disabled,
  onConfirm,
}: {
  label: string;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setAsking(true)}
        className={btn("ghost", "sm")}
      >
        {label}
      </button>
    );
  return (
    <>
      <button
        type="button"
        autoFocus
        onClick={() => setAsking(false)}
        className={btn("ghost", "sm")}
      >
        Keep it
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onConfirm}
        className={btn("danger", "sm")}
      >
        Yes, {label.toLowerCase()}
      </button>
    </>
  );
}

function SuggestButton() {
  return (
    <FormDialog
      trigger="Suggest a market"
      triggerClass={btn("ink", "sm")}
      title="Suggest a market"
      description="Ask a yes or no question. Your name shows next to it, and an organizer decides if it opens for betting."
      submit="Post suggestion"
      onSubmit={(send, { question, description }) =>
        send(API, { question, description })
      }
    >
      <MarketFields />
    </FormDialog>
  );
}

function EditButton({
  suggestion: s,
  disabled,
}: {
  suggestion: SuggestionView;
  disabled: boolean;
}) {
  return (
    <FormDialog
      trigger="Edit"
      triggerClass={btn("ghost", "sm")}
      disabled={disabled}
      title="Edit before approving"
      description="Your version is what hackers will bet on."
      submit="Approve with edits"
      onSubmit={(send, fields) =>
        send(`${API}/review`, { id: s.id, decision: "approve", ...fields })
      }
    >
      <MarketFields
        question={s.question}
        description={s.description}
        withClose
      />
    </FormDialog>
  );
}

function FormDialog({
  trigger,
  triggerClass,
  disabled,
  title,
  description,
  submit,
  onSubmit,
  children,
}: {
  trigger: string;
  triggerClass: string;
  disabled?: boolean;
  title: string;
  description: string;
  submit: string;
  onSubmit: (
    send: ReturnType<typeof useSend>["send"],
    fields: ReturnType<typeof readMarketFields>,
  ) => Promise<boolean>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { busy, send } = useSend();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger disabled={disabled} className={triggerClass}>
        {trigger}
      </DialogTrigger>
      <BeaverDialogContent title={title} description={description}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onSubmit(send, readMarketFields(e.currentTarget)))
              setOpen(false);
          }}
          className="space-y-4"
        >
          {children}
          <button disabled={busy} className={btn("primary", "md", "w-full")}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {submit}
          </button>
        </form>
      </BeaverDialogContent>
    </Dialog>
  );
}
