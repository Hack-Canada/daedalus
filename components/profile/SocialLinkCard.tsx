import type { ReactNode } from "react";
import {
  Flame,
  Github,
  Instagram,
  LinkedinIcon,
  Radio,
  Youtube,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Platform } from "@/lib/validations/profile";

const platformIcons: Record<Platform, ReactNode> = {
  github: <Github className="size-5" />,
  linkedin: <LinkedinIcon className="size-5" />,
  instagram: <Instagram className="size-5" />,
  youtube: <Youtube className="size-5" />,
  twitch: <Radio className="size-5" />,
  portfolio: <Flame className="size-5" />,
};

interface Integration {
  platform: Platform;
  url: string;
}

interface SocialLinkCardProps {
  integrations: Integration[];
}

export function SocialLinkCard({ integrations }: SocialLinkCardProps) {
  return (
    <section
      className="rounded-xl border border-border bg-surface p-5 shadow-card"
      aria-label="Social links"
    >
      <h2 className="text-base font-semibold text-textPrimary">Links</h2>
      <div
        className={cn("mt-3 grid gap-2", {
          "grid-cols-1": integrations.length === 1,
          "grid-cols-1 sm:grid-cols-2": integrations.length > 1,
        })}
      >
        {integrations.map((integration) => (
          <a
            key={integration.platform}
            href={integration.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-lg border border-border bg-backgroundMuted px-4 py-3 text-textPrimary hover:border-primary/40"
            aria-label={`Open ${integration.platform}`}
          >
            {platformIcons[integration.platform]}
            <span className="text-sm font-medium capitalize">
              {integration.platform}
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
