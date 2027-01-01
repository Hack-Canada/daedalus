import Link from "next/link";
import { Check } from "lucide-react";

import type { ChallengeEvidence } from "@/lib/db/schema";
import { formatDate } from "@/lib/utils";
import { btn } from "@/components/beaver/styles";

/** Shown while volunteers have the evidence. */
export function EvidenceReceipt({
  evidence,
  task,
  points,
}: {
  evidence: ChallengeEvidence;
  task: number;
  points: number;
}) {
  const rows = [
    ["Status", "Waiting for review", "text-bv-warn-ink"],
    ["Reward", `+${points} pts once approved`, "text-bv-link"],
    ["Sent", formatDate(evidence.submittedAt), "text-bv-text"],
  ];
  return (
    <div className="flex flex-col items-center py-4 text-center">
      <span className="bg-bv-ok text-bv-ok-ink grid size-[74px] place-items-center rounded-full">
        <Check className="size-9" strokeWidth={3} aria-hidden />
      </span>
      <h2 className="text-bv-text mt-5 text-2xl font-bold">
        Evidence submitted
      </h2>
      <p className="text-bv-muted mt-2 max-w-[44ch] text-sm">
        A volunteer will look at Task {String(task).padStart(2, "0")} soon. Once
        it&apos;s approved, this page shows a code to claim your points.
      </p>
      <dl className="border-bv-line font-data mt-5 w-full space-y-2.5 rounded-xl border p-4 text-xs">
        {rows.map(([label, value, tone]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-bv-muted">{label}</dt>
            <dd className={`text-right font-bold ${tone}`}>{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4">
          <dt className="text-bv-muted">Files</dt>
          <dd className="min-w-0 space-y-1 text-right">
            {evidence.files.map((file, i) => (
              <a
                key={file.key}
                href={`/api/challenges/evidence/${evidence.id}/files/${i}`}
                target="_blank"
                rel="noreferrer"
                className="text-bv-link block truncate font-bold hover:underline"
              >
                {file.name}
              </a>
            ))}
          </dd>
        </div>
      </dl>
      <Link href="/challenges" className={btn("ink", "md", "mt-5")}>
        Back to challenges
      </Link>
    </div>
  );
}
