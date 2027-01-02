import { statusIcons, statusStyles } from "@/config/status";
import { cn } from "@/lib/utils";

import { AcceptedContent } from "./status/AcceptedContent";
import { RejectedContent, WaitlistedContent } from "./status/DecisionCards";
import {
  CancelledContent,
  ComingSoonContent,
  NotAppliedContent,
  PendingContent,
} from "./status/StatusContent";

interface ApplicationStatusProps {
  status: ApplicationStatus | "coming_soon";
  role: UserRole;
  acceptedAt?: string | null;
  canEarnProfile?: boolean;
}

export const ApplicationStatus = ({ status, role, acceptedAt, canEarnProfile }: ApplicationStatusProps) => {
  if (status === "accepted") return <AcceptedContent role={role} acceptedAt={acceptedAt} canEarnProfile={canEarnProfile} />;
  if (status === "rejected") return <RejectedContent />;
  if (status === "waitlisted") return <WaitlistedContent />;

  const Icon = statusIcons[status];

  const renderContent = () => {
    switch (status) {
      case "coming_soon":
        return <ComingSoonContent />;
      case "not_applied":
        return <NotAppliedContent />;
      case "pending":
        return <PendingContent />;
      case "cancelled":
        return <CancelledContent />;
    }
  };

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-xl border border-border bg-surface shadow-lg backdrop-blur-sm",
        statusStyles[status],
      )}
    >
      <Icon className="absolute right-1 top-1 text-textMuted md:right-2 md:top-2 md:size-8" />
      <div className="relative flex flex-col p-6 md:p-8 xl:p-12">
        {renderContent()}
      </div>
    </div>
  );
};
