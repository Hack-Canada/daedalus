import { CalendarClock } from "lucide-react";

import { statusConfig } from "@/config/status";
import { Confetti } from "@/components/ui/confetti";

import CancelRSVP from "../CancelRSVP";
import { StatusActions } from "./StatusActions";
import { StatusContent } from "./StatusContent";

interface AcceptedContentProps {
  role: UserRole;
}

export const AcceptedContent = ({ role }: AcceptedContentProps) => {
  const config = statusConfig.accepted;

  if (role === "hacker") {
    const { heading, description, primaryAction } = config.hacker;
    return (
      <StatusContent
        status="accepted"
        heading={heading}
        description={description}
        customLabel="Accepted"
        actions={
          <StatusActions primaryAction={primaryAction} className="mb-4" />
        }
      >
        <Confetti className="pointer-events-none absolute inset-0 w-full" />
        <hr className="my-4 border-border" />
        <CancelRSVP />
      </StatusContent>
    );
  }

  const { heading, description, primaryAction, secondaryAction } =
    config.default;
  return (
    <StatusContent
      status="accepted"
      heading={heading}
      description={description}
      customLabel="Accepted"
      actions={
        <StatusActions
          primaryAction={primaryAction}
          secondaryAction={secondaryAction}
        />
      }
    >
      <div className="mt-5 space-y-4">
        <div className="flex w-fit max-w-full items-center gap-3 rounded-xl bg-brandSoft px-4 py-3">
          <CalendarClock className="size-4 shrink-0 text-brand" aria-hidden />
          <p className="text-sm leading-snug text-textPrimary">
            <span className="font-medium">RSVP within 7 days</span>
            <span className="text-textSecondary"> to keep your spot.</span>
          </p>
        </div>
        <CancelRSVP />
      </div>
    </StatusContent>
  );
};
