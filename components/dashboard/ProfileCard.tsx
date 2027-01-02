import Link from "next/link";
import { ArrowRightIcon, UserCircleIcon } from "@heroicons/react/24/outline";

import {
  PROFILE_COMPLETE_POINTS,
  PROFILE_VISIT_POINTS,
  type ProfileProgress,
} from "@/lib/profile-reward";
import { cn } from "@/lib/utils";

import { buttonVariants } from "../ui/button";
import { DashCard } from "./DashCard";

interface ProfileCardProps {
  isLocked: boolean;
  userId: string;
  /** Only hackers earn points, so this is null for everyone else. */
  progress: ProfileProgress | null;
}

const ProfileCard = ({ isLocked, userId, progress }: ProfileCardProps) => {
  const earning = progress && !progress.rewarded;
  const complete = progress && progress.done === progress.total;

  return (
    <DashCard
      title={
        earning
          ? `Finish your profile, get ${PROFILE_COMPLETE_POINTS} points`
          : "Your profile"
      }
      icon={<UserCircleIcon className="size-5" />}
      tone="mint"
      locked={isLocked && "Participants only"}
      description={
        !progress
          ? "Add your skills, links and what you're into so other hackers know who they're talking to."
          : !earning
            ? `Scan another hacker's pass to get ${PROFILE_VISIT_POINTS} point. Each person counts once.`
            : complete
              ? "Everything is filled in. Save it once more to collect your points."
              : `Still to add: ${progress.missing}.`
      }
      action={
        <Link
          href={
            isLocked ? "#" : earning ? "/profile/edit" : `/profile/${userId}`
          }
          aria-disabled={isLocked}
          className={buttonVariants({
            variant: earning ? "default" : "outline",
          })}
        >
          {!earning
            ? "View profile"
            : complete
              ? "Collect points"
              : "Finish profile"}
          <ArrowRightIcon className="size-4" />
        </Link>
      }
    >
      {earning && (
        <div>
          <div className="flex gap-1.5" aria-hidden>
            {Array.from({ length: progress.total }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-2 flex-1 rounded-full",
                  i < progress.done ? "bg-gold" : "bg-wash",
                )}
              />
            ))}
          </div>
          <p className="mt-2 text-sm font-medium text-textPrimary">
            {progress.done} of {progress.total} done
          </p>
        </div>
      )}
      {progress && (earning || progress.met > 0) && (
        <p className="text-sm text-textSecondary">
          {progress.met > 0
            ? `You've met ${progress.met} ${progress.met === 1 ? "hacker" : "hackers"} so far.`
            : `You also get ${PROFILE_VISIT_POINTS} point for each hacker's pass you scan.`}
        </p>
      )}
    </DashCard>
  );
};

export default ProfileCard;
