import { type HackathonPhase } from "@/config/phases";
import { cn } from "@/lib/utils";

interface ApplicationCardStatusProps {
  status: "open" | "closed" | "coming soon";
  deadline?: string;
  phase: HackathonPhase;
}

export const ApplicationCardStatus = ({
  status,
  deadline,
  phase,
}: ApplicationCardStatusProps) => {
  const getClosedMessage = () => {
    if (phase === "post-event") {
      return "Hackathon concluded";
    }
    return "Applications closed";
  };

  return (
    <div className="relative z-10 flex gap-2 max-sm:flex-col sm:justify-between">
      <div className="flex items-center gap-2">
        <div
          className={cn(
            "h-2 w-2 rounded-full",
            status === "open" && "bg-[#176b3a] dark:bg-[#7ddea8]",
            status === "closed" && "bg-[#b42318] dark:bg-[#fda4af]",
            status === "coming soon" && "bg-goldInk dark:bg-gold",
          )}
        />
        <span
          className={cn(
            "text-xs font-semibold capitalize md:text-sm",
            status === "open" && "text-[#176b3a] dark:text-[#7ddea8]",
            status === "closed" && "text-[#b42318] dark:text-[#fda4af]",
            status === "coming soon" && "text-goldInk dark:text-gold",
          )}
        >
          {status}
        </span>
      </div>
      {status === "closed" ? (
        <span className="text-xs text-textSecondary sm:text-right md:text-sm">
          {getClosedMessage()}
        </span>
      ) : deadline ? (
        <span className="text-xs text-textSecondary sm:text-right md:text-sm">
          Deadline: {deadline}
        </span>
      ) : null}
    </div>
  );
};
