"use client";

import { LogOut } from "lucide-react";
import { useSession } from "next-auth/react";

import { displayRole } from "@/lib/role-label";
import { UserAvatar } from "@/components/UserAvatar";

import { LogoutButton } from "../auth/LoginButton";
import { ThemeToggle } from "../ThemeToggle";

type SidebarUserProps = {
  dark?: boolean;
};

const SidebarUser = ({}: SidebarUserProps) => {
  const { data } = useSession();

  if (!data) {
    return null;
  }

  return (
    <div className="border-t border-border pt-4">
      <div className="flex items-center gap-2.5">
        <UserAvatar
          src={data.user.image}
          size={36}
          className="size-9 shrink-0 rounded-full object-cover ring-2 ring-gold"
        />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate font-fun text-sm font-medium text-textPrimary">
            {data.user.name}
          </div>
          <div className="text-[10px] text-textMuted">
            {displayRole(data.user.role)}
          </div>
        </div>
        <ThemeToggle />
        <LogoutButton
          title="Log out"
          label=""
          icon={<LogOut className="size-4" />}
          className="grid size-8 shrink-0 place-items-center rounded-md p-0 text-textMuted transition-colors hover:bg-wash hover:text-textPrimary [&>span]:mr-0"
        />
      </div>
    </div>
  );
};

export default SidebarUser;
