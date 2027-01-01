"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";

import {
  clarityEvent,
  clarityIdentify,
  claritySet,
  isJudgingPath,
  isPrivateOperationsPath,
  pageEventsForPath,
} from "@/lib/clarity";

export function ClarityTracker() {
  const { data, status } = useSession();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "loading" || isJudgingPath(pathname) || isPrivateOperationsPath(pathname)) return;

    const user = data?.user;
    if (user?.id) {
      clarityIdentify(user.id);
      if (user.role) claritySet("role", user.role);
      if (user.status) claritySet("status", user.status);
    }

    claritySet("page", pathname);
    for (const event of pageEventsForPath(pathname)) {
      clarityEvent(event);
    }
  }, [data, pathname, status]);

  return null;
}
