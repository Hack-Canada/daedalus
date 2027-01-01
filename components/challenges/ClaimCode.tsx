"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

import { refreshPage } from "@/lib/beaver/refresh";
import { QR_LOGO_SRC } from "@/config/qr-code";
import type { ChallengeView } from "@/lib/db/queries/challenges";
import { usePoll } from "@/hooks/usePoll";
import { BeaverDialogContent, Dialog } from "@/components/beaver/BeaverDialog";
import { btn } from "@/components/beaver/styles";

type Challenge = Pick<ChallengeView, "id" | "name" | "points" | "task">;

/** The code a volunteer scans to give the points. Turns green once they have. */
export function ClaimCode({
  challenge,
  userId,
  onDone,
}: {
  challenge: Challenge;
  userId: string;
  onDone?: () => void;
}) {
  const [done, setDone] = useState(false);

  usePoll(
    async () => {
      const res = await fetch(
        `/api/challenges/status?challengeId=${challenge.id}`,
        { cache: "no-store" },
      ).catch(() => null);
      const body = res?.ok ? await res.json() : null;
      if (!body?.data?.done) return;
      setDone(true);
      onDone?.();
      refreshPage();
    },
    3000,
    !done,
  );

  if (done)
    return (
      <div
        role="status"
        className="flex flex-col items-center py-6 text-center"
      >
        <span className="bg-bv-ok text-bv-ok-ink grid size-[74px] place-items-center rounded-full">
          <Check className="size-9" strokeWidth={3} aria-hidden />
        </span>
        <p className="text-bv-text mt-5 text-2xl font-bold">
          +{challenge.points} points
        </p>
        <p className="text-bv-muted mt-1 text-sm">
          They&apos;re on your balance now.
        </p>
      </div>
    );

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div className="bg-bv-soft w-full max-w-[300px] rounded-2xl p-5 dark:bg-[#d7ecff]">
        <div className="rounded-lg bg-white p-3">
          <QRCodeSVG
            value={JSON.stringify({ userId, challengeId: challenge.id })}
            size={236}
            level="H"
            className="h-auto w-full"
            imageSettings={{
              src: QR_LOGO_SRC,
              height: 44,
              width: 44,
              excavate: true,
            }}
          />
        </div>
      </div>
      <p className="text-bv-muted text-sm">
        A volunteer scans this and you get{" "}
        <span className="text-bv-text font-semibold">
          {challenge.points} points
        </span>
        .
      </p>
    </div>
  );
}

export function ClaimDialog({
  challenge,
  userId,
  onClose,
}: {
  challenge: Challenge;
  userId: string;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <BeaverDialogContent
        title="Show this to a volunteer"
        description={challenge.name}
        className="sm:max-w-[420px]"
      >
        <ClaimCode challenge={challenge} userId={userId} />
        <button
          type="button"
          onClick={onClose}
          className={btn("ghost", "md", "w-full")}
        >
          Close
        </button>
      </BeaverDialogContent>
    </Dialog>
  );
}
