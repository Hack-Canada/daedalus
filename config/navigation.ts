import {
  Activity,
  Dices,
  Gavel,
  Globe,
  CalendarDays,
  Compass,
  Coins,
  Home,
  ListChecks,
  NotebookPen,
  Plane,
  QrCode,
  ScanQrCode,
  ShoppingBag,
  Star,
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
      { name: "Bet Points", href: "/bets", icon: Dices },
      { name: "Points", href: "/points-history", icon: Coins },
      { name: "Store", href: "/shops", icon: ShoppingBag },
    ],
  },
  {
    label: "Crew",
    items: [
      { name: "Scanner", href: "/scanner", icon: ScanQrCode, requiresVolunteer: true },
      { name: "Operations", href: "/operations", icon: Activity, requiresOrganizer: true },
      { name: "Points Manager", href: "/points-manager", icon: ListChecks, requiresOrganizer: true },
    ],
  },
  {
    items: [{ name: "Landing Page", href: "https://hackcanada.org", icon: Globe, external: true }],
  },
];

export const navigation: NavItem[] = navSections.flatMap((s) => s.items);
