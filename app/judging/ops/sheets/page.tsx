import { loadPage } from "@/lib/judging/page";
import type { OpsView, SetupView } from "@/lib/judging/snapshots/ops";
import { formatTime } from "@/lib/judging/time";
import type { RubricRow } from "@/lib/judging/types";
import { PrintButton } from "@/components/judging/ops/PrintButton";

export const metadata = { title: "Paper score sheets" };

/** One numbered sheet a judge, for when a device or the network gives out. */
export default async function Page() {
  const [{ initial: ops }, { initial: setup }] = await Promise.all([loadPage<OpsView>("ops"), loadPage<SetupView>("setup")]);
  const scoring = setup.data.rules.find((r) => r.key === "scoring")!.value as { rubric: RubricRow[]; max: number };
  const sheets = ops.data.lanes
    .filter((l) => l.kind === "pair" && l.active)
    .flatMap((lane) => lane.people.filter((p) => p.kind === "judge").map((judge) => ({ lane, judge })));
  return (
    <main className="bg-white p-6 text-black print:p-0">
      <div className="mb-6 flex items-center gap-4 print:hidden">
        <PrintButton />
        <a href="/judging/ops/setup" className="underline underline-offset-4">
          Back to setup
        </a>
        <span>{sheets.length} sheets</span>
      </div>
      {sheets.map(({ lane, judge }, i) => (
        <section key={judge.id} className="mb-10 break-after-page text-[11px] print:mb-0">
          <header className="mb-2 flex items-end justify-between">
            <h1 className="text-3xl">
              {lane.room}, {lane.label}
            </h1>
            <p className="text-base">
              {judge.name}, sheet {i + 1}
            </p>
          </header>
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr>
                {["Time", "Team", ...scoring.rubric.map((r) => `${r.label} (${r.weight}%)`), "Strength", "Suggestion"].map((h, c) => (
                  <th key={h} className={`border border-black p-1 text-left align-bottom font-medium ${c === 0 ? "w-14" : c === 1 ? "w-32" : c < 2 + scoring.rubric.length ? "w-20" : ""}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lane.visits
                .filter((v) => v.status !== "no_show")
                .map((v) => (
                  <tr key={v.id} className="h-7">
                    <td className="border border-black p-1">{formatTime(v.startAt)}</td>
                    <td className="truncate border border-black p-1">
                      {v.number} {v.name}
                    </td>
                    {scoring.rubric.map((r) => (
                      <td key={r.key} className="border border-black" />
                    ))}
                    <td className="border border-black" />
                    <td className="border border-black" />
                  </tr>
                ))}
            </tbody>
          </table>
          <p className="mt-1">Whole numbers from 0 to {scoring.max}. Hand this to an organizer when you finish.</p>
        </section>
      ))}
    </main>
  );
}
