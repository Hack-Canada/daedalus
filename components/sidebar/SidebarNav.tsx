"use client";

import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";

import { activeHref, navSections, type NavItem } from "@/config/navigation";
import { useHackathonPhase } from "@/hooks/useHackathonPhase";
import { isOrganizer, isVolunteer } from "@/lib/utils";

import SidebarNavLink from "./SidebarNavLink";

type SidebarNavProps = {
  setIsOpen?: (open: boolean) => void;
  showTravel?: boolean;
  showJudging?: boolean;
  dark?: boolean;
};

const SidebarNav = ({ setIsOpen, showTravel = false, showJudging = false }: SidebarNavProps) => {
  const { data, status: sessionStatus } = useSession();
  const { isEventActive } = useHackathonPhase();
  const active = activeHref(usePathname());
  const role = data?.user?.role;
  const status = data?.user?.status;

  const allowed = (item: NavItem) => {
    if (sessionStatus === "unauthenticated")
      return item.href === "/schedule" || !!item.external;
    if (item.forStatuses) return !!status && item.forStatuses.includes(status);
    if (
      item.href.startsWith("/apply/review") &&
      (status === "not_applied" || status === "accepted")
    )
      return false;
    if (item.requiresEvent && !isEventActive) return false;
    if (item.requiresOrganizer) return !!role && isOrganizer(role);
    if (item.requiresVolunteer) return !!role && isVolunteer(role);
    if (item.requiresTravel) return showTravel;
    if (item.requiresJudging) return showJudging;
    if (item.href === "/profile" || item.href === "/qr-code") {
      return !!role && role !== "unassigned";
    }
    return true;
  };

  return (
    <nav className="flex flex-col gap-5">
      {navSections.map((section, i) => {
        if (section.label === "Beaver Games" && !isEventActive) return null;
        const items = section.items.filter(allowed);
        if (!items.length) return null;
        return (
          <div key={section.label ?? i} className="flex flex-col gap-0.5">
            {section.label && (
              <span className="mb-1 px-3 text-[10px] font-medium text-textMuted">
                {section.label}
              </span>
            )}
            {items.map((item) => (
              <SidebarNavLink
                key={item.href}
                name={item.name}
                icon={item.icon}
                isActive={item.href === active}
                href={
                  item.href === "/profile" && data?.user?.id
                    ? `/profile/${data.user.id}`
                    : item.href
                }
                setIsOpen={setIsOpen}
              />
            ))}
          </div>
        );
      })}
    </nav>
  );
};

export default SidebarNav;
