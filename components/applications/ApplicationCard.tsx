import React from "react";
import Link from "next/link";
import { Check } from "lucide-react";

import { type Application } from "@/config/applications";
import { type HackathonPhase } from "@/config/phases";
import { cn } from "@/lib/utils";

import { ApplicationCardHeader } from "./ApplicationCardHeader";
import { ApplicationCardStatus } from "./ApplicationCardStatus";

interface ApplicationCardProps {
  application: Application;
  alreadyApplied: boolean;
  phase: HackathonPhase;
}

export const ApplicationCard = ({
  application,
  alreadyApplied = false,
  phase,
}: ApplicationCardProps) => {
  const {
    title,
    status,
    deadline,
    description,
    icon: Icon,
    disabled,
    href,
    ineligible = false,
  } = application;

  const isExternalLink = href.startsWith("http");
  const canOpen = !disabled && !alreadyApplied && !ineligible && !!href;

  return (
    <div
      className={cn(
        "relative block overflow-hidden rounded-xl border border-border bg-surface p-6 shadow-card",
        canOpen &&
          "group hover:border-primary/40 hover:-translate-y-0.5 hover:shadow-float",
        (disabled || ineligible) && "cursor-default",
        alreadyApplied && "cursor-default border-primary/50",
      )}
      aria-disabled={disabled || ineligible || undefined}
    >
      {canOpen && (
        <Link
          href={href}
          className="absolute inset-0 z-20 cursor-pointer"
          aria-label={`Apply for ${title}`}
          {...(isExternalLink && {
            target: "_blank",
            rel: "noopener noreferrer",
          })}
        />
      )}
      {alreadyApplied && (
        <div className="border-primary/30 bg-primary/15 text-primary pointer-events-none absolute top-4 right-4 z-20 rounded-full border px-2.5 py-1 text-xs font-semibold">
          Applied
        </div>
      )}
      {ineligible && (
        <div className="border-border bg-backgroundMuted text-textPrimary pointer-events-none absolute top-4 right-4 z-20 rounded-full border px-2.5 py-1 text-xs font-semibold">
          Not eligible
        </div>
      )}
      <div
        className={cn(
          "pointer-events-none relative z-10",
          (alreadyApplied || ineligible) && "pr-24",
        )}
      >
        <ApplicationCardHeader
          title={
            <div className="flex items-center gap-2">
              {title}
              {alreadyApplied && (
                <Check
                  className="text-primary size-4 md:size-5"
                  strokeWidth={3}
                />
              )}
            </div>
          }
          description={description}
          icon={Icon}
        />

        {ineligible ? (
          <p className="text-sm font-medium text-textPrimary">
            Because you are a hacker
          </p>
        ) : (
          <ApplicationCardStatus
            status={status}
            deadline={deadline}
            phase={phase}
          />
        )}
      </div>

      {alreadyApplied && (
        <div className="max-xs:w-full relative z-30 mt-4">
          <Link
            href="/apply/review"
            className="border-transparent bg-primary text-white hover:bg-primaryDark max-xs:w-full max-xs:justify-center pointer-events-auto inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium transition-all"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" />
              <path
                fillRule="evenodd"
                d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3zm-3 4a1 1 0 100 2h.01a1 1 0 100-2H7zm3 0a1 1 0 100 2h3a1 1 0 100-2h-3z"
                clipRule="evenodd"
              />
            </svg>
            Review your application
          </Link>
        </div>
      )}
    </div>
  );
};
