"use client";

import { DialogClose } from "@/components/ui/dialog";

import { BeaverDialogContent, Dialog, DialogTrigger } from "./BeaverDialog";
import { btn } from "./styles";

/** The "How it works" button and its numbered steps. */
export function HowItWorks({
  title,
  intro,
  steps,
  example,
}: {
  title: string;
  intro: string;
  steps: [title: string, body: string][];
  example?: string;
}) {
  return (
    <Dialog>
      <DialogTrigger className={btn("soft", "sm")}>How it works</DialogTrigger>
      <BeaverDialogContent title={title} description={intro}>
        <ol className="space-y-4">
          {steps.map(([heading, body], i) => (
            <li key={heading} className="flex gap-3">
              <span className="bg-bv-soft font-data text-bv-deep grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold">
                {i + 1}
              </span>
              <span>
                <span className="text-bv-text block text-[15px] font-medium">
                  {heading}
                </span>
                <span className="text-bv-muted mt-0.5 block text-sm">
                  {body}
                </span>
              </span>
            </li>
          ))}
        </ol>
        {example && (
          <div className="bg-bv-gray text-bv-text rounded-[10px] px-4 py-3 text-sm">
            <p className="text-bv-muted text-xs">Example</p>
            {example}
          </div>
        )}
        <DialogClose className={btn("primary", "md", "w-full")}>
          Got it
        </DialogClose>
      </BeaverDialogContent>
    </Dialog>
  );
}
