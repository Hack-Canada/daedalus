import React from "react";

import { statusConfig } from "@/config/status";
import { useHackathonPhase } from "@/hooks/useHackathonPhase";

import ApplicationStatusHeader from "../ApplicationStatusHeader";
import RestoreRSVP from "../RestoreRSVP";
import { StatusActions } from "./StatusActions";
import { StatusBadge } from "./StatusBadge";

type NonAcceptedStatus = Exclude<ApplicationStatus | "coming_soon", "accepted">;

interface StatusContentProps {
  status: NonAcceptedStatus | "accepted";
  heading?: string;
  description?: string;
  actions?: React.ReactNode;
  customLabel?: string;
  children?: React.ReactNode;
}

const isNonAcceptedStatus = (
  status: ApplicationStatus | "coming_soon",
): status is NonAcceptedStatus => status !== "accepted";

export const StatusContent = ({
  status,
  heading,
  description,
  actions,
  customLabel,
  children,
}: StatusContentProps) => {
  // For non-accepted statuses, we can safely access the config
  const config = isNonAcceptedStatus(status) ? statusConfig[status] : null;

  return (
    <>
      <StatusBadge status={status} customLabel={customLabel} />
      <ApplicationStatusHeader
        heading={heading || (config?.heading ?? "")}
        description={description || (config?.description ?? "")}
        status={status}
      />
      {actions}
      {children}
    </>
  );
};

// Not Applied Status
export const NotAppliedContent = () => {
  const { areApplicationsOpen } = useHackathonPhase();
  if (!areApplicationsOpen) {
    return (
      <StatusContent
        status="not_applied"
        heading="Volunteer with us"
        description="Hacker applications are closed. You can still volunteer and help run the weekend."
        actions={
          <StatusActions
            primaryAction={{
              href: "/applications",
              label: "Explore more",
              variant: "primary",
            }}
          />
        }
      />
    );
  }

  const config = statusConfig.not_applied;
  return (
    <StatusContent
      status="not_applied"
      heading={config.heading}
      description={config.description}
      actions={<StatusActions primaryAction={config.primaryAction} />}
    />
  );
};

// Coming Soon Status
export const ComingSoonContent = () => {
  const config = statusConfig.coming_soon;
  return (
    <StatusContent
      status="coming_soon"
      heading={config.heading}
      description={config.description}
      actions={<StatusActions primaryAction={config.primaryAction} />}
    />
  );
};

// Pending Status
export const PendingContent = () => {
  const config = statusConfig.pending;
  return (
    <StatusContent
      status="pending"
      heading={config.heading}
      description={config.description}
      actions={
        <StatusActions
          primaryAction={config.primaryAction}
          secondaryAction={config.secondaryAction}
        />
      }
    />
  );
};

// Cancelled Status
export const CancelledContent = () => {
  const config = statusConfig.cancelled;
  return (
    <StatusContent
      status="cancelled"
      heading={config.heading}
      description={config.description}
      actions={
        <StatusActions
          primaryAction={config.primaryAction}
          secondaryAction={config.secondaryAction}
        />
      }
    >
      <div className="mt-4 rounded-lg border border-success/20 bg-success/5 p-4">
        <RestoreRSVP />
      </div>
    </StatusContent>
  );
};
