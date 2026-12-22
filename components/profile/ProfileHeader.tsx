import Link from "next/link";
import { Pencil } from "lucide-react";

import { displayRole } from "@/lib/role-label";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";

interface ProfileHeaderProps {
  name: string;
  role: string;
  image?: string | null;
  bio?: string | null;
  isOwner: boolean;
}

export function ProfileHeader({
  name,
  role,
  image,
  bio,
  isOwner,
}: ProfileHeaderProps) {
  return (
    <section className="rounded-xl border border-border bg-surface p-6 shadow-card md:p-8">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <UserAvatar
            src={image}
            alt={name + "'s Avatar"}
            size={48}
            className="aspect-square size-12 rounded-full"
          />
          <div className="min-w-0 space-y-2">
            <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
              {name}
            </h1>
            <p className="text-sm font-medium text-textSecondary">
              {displayRole(role)}
            </p>
          </div>
        </div>

        {isOwner && role !== "unassigned" && (
          <Button asChild variant="outline" size="sm" className="shrink-0 gap-2">
            <Link href="/profile/edit">
              <Pencil className="size-4" />
              Edit profile
            </Link>
          </Button>
        )}
      </div>

      {bio ? (
        <p className="mt-5 max-w-3xl whitespace-pre-wrap break-words text-[15px] leading-relaxed text-textSecondary">
          {bio}
        </p>
      ) : (
        <p className="mt-5 text-sm text-textSecondary">No bio added yet.</p>
      )}
    </section>
  );
}
