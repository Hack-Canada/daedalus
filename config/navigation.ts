import {
  Activity,
  Gavel,
  Globe,
  CalendarDays,
  Compass,
  Home,
  ImageUp,
  ListChecks,
  NotebookPen,
  Plane,
  QrCode,
  ScanQrCode,
  ShoppingBag,
  Star,
  TrendingUp,
  User,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type NavItem = {
  name: string;
  href: string;
  icon: LucideIcon;
  requiresVolunteer?: boolean;
  requiresOrganizer?: boolean;
  requiresTravel?: boolean;
  requiresEvent?: boolean;
  requiresJudging?: boolean;
  /** Only shown for these application statuses. */
  forStatuses?: ApplicationStatus[];
  external?: boolean;
};

export type NavSection = {
  label?: string;
  items: NavItem[];
};

export const navSections: NavSection[] = [
  {
    items: [
      { name: "Home", href: "/", icon: Home },
      { name: "Profile", href: "/profile", icon: User },
      { name: "Application review", href: "/apply/review#application", icon: NotebookPen },
      {
        name: "Explore",
        href: "/applications",
        icon: Compass,
        forStatuses: ["not_applied", "rejected"],
      },
      { name: "Travel", href: "/travel", icon: Plane, requiresTravel: true },
      { name: "Team", href: "/apply/teams", icon: Users },
      { name: "Judging", href: "/judging", icon: Gavel, requiresJudging: true },
      { name: "Schedule", href: "/schedule", icon: CalendarDays },
      { name: "Pass", href: "/qr-code", icon: QrCode },
    ],
  },
  {
    label: "Beaver Games",
    items: [
      { name: "Challenges", href: "/challenges", icon: Star },
      { name: "Store", href: "/shops", icon: ShoppingBag },
      { name: "Prediction Market", href: "/bets", icon: TrendingUp },
    ],
  },
  {
    label: "Crew",
    items: [
      { name: "Scanner", href: "/scanner", icon: ScanQrCode, requiresVolunteer: true },
      {
        name: "Evidence Review",
        href: "/challenges/review",
        icon: ImageUp,
        requiresVolunteer: true,
        requiresEvent: true,
      },
      { name: "Operations", href: "/operations", icon: Activity, requiresOrganizer: true },
      { name: "Points Manager", href: "/points-manager", icon: ListChecks, requiresOrganizer: true },
    ],
  },
  {
    items: [{ name: "Landing Page", href: "https://hackcanada.org", icon: Globe, external: true }],
  },
];

export const navigation: NavItem[] = navSections.flatMap((s) => s.items);

/** The nav item for a path: the longest match wins, so /challenges/review isn't also /challenges. */
export function activeHref(pathname: string) {
  let best = "";
  let bestLength = 0;
  for (const item of navigation) {
    const path = item.href.split(/[?#]/)[0];
    const hit =
      path === "/"
        ? pathname === "/"
        : pathname === path || pathname.startsWith(`${path}/`);
    if (hit && path.length > bestLength) {
      best = item.href;
      bestLength = path.length;
    }
  }
  return best;
}

const beaverPaths = ["/challenges", "/shops", "/bets", "/scanner"];

/** Beaver Games screens draw their own header with the points balance in it. */
export const isBeaverPath = (pathname: string) =>
  beaverPaths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
