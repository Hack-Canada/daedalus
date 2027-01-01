import Link from "next/link";
import { LucideIcon } from "lucide-react";

import { isJudgingPath, isPrivateOperationsPath } from "@/lib/clarity";
import { cn } from "@/lib/utils";

interface SidebarNavLinkProps {
  name: string;
  href: string;
  icon: LucideIcon;
  setIsOpen?: (open: boolean) => void;
  isActive: boolean;
}

const SidebarNavLink = ({
  name,
  href,
  icon: Icon,
  isActive,
  setIsOpen,
}: SidebarNavLinkProps) => {
  const external = href.startsWith("http");

  // Judging loads as a fresh page, so portal analytics never run there.
  const Tag = isJudgingPath(href) || isPrivateOperationsPath(href) ? "a" : Link;

  return (
    <Tag
      href={href}
      target={external ? "_blank" : undefined}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "group flex h-[42px] shrink-0 items-center gap-2.5 rounded-xl px-3 font-data text-xs transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[#97cdff] focus-visible:outline-hidden",
        isActive
          ? "bg-brand font-bold text-white"
          : "text-textMuted hover:bg-wash hover:text-textPrimary",
      )}
      onClick={() => setIsOpen?.(false)}
    >
      <Icon
        strokeWidth={1.75}
        className={cn(
          "size-[18px] shrink-0",
          isActive ? "text-white" : "text-textMuted group-hover:text-textPrimary",
        )}
      />
      <span className="truncate">{name}</span>
    </Tag>
  );
};

export default SidebarNavLink;
