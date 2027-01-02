"use client";

import type { CSSProperties, PointerEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import businessBeaver from "@/public/beaver-business.png";
import ideaBeaver from "@/public/beaver-idea.png";
import laptopBeaver from "@/public/beaver-laptop.png";
import pencilBeaver from "@/public/beaver-pencil.png";
import { Link2, Pencil } from "lucide-react";
import { toast } from "sonner";

import { platformIcons } from "@/config/platforms";
import { displayRole } from "@/lib/role-label";
import type { ProfileIntegration } from "@/lib/validations/profile";
import { Cloud } from "@/components/apply/ApplyPicker";
import { UserAvatar } from "@/components/UserAvatar";

type Props = {
  name: string;
  role: string;
  image: string | null;
  bio: string | null;
  skills: string[];
  integrations: ProfileIntegration[];
  isOwner: boolean;
};

// [left %, top %, size px, delay s]
const STARS = [
  [6, 12, 3, 0],
  [22, 7, 2, 1.2],
  [41, 15, 2, 0.6],
  [57, 6, 3, 2.1],
  [68, 24, 2, 0.3],
  [79, 10, 2, 1.7],
  [93, 30, 3, 0.8],
] as const;

function beaverFor(role: string, skills: string[]) {
  if (role !== "hacker") return businessBeaver;
  const has = (pattern: RegExp) => skills.some((skill) => pattern.test(skill));
  if (has(/design|figma/i)) return pencilBeaver;
  if (has(/^AI|machine learning|data science|vision|NLP/i)) return ideaBeaver;
  return laptopBeaver;
}

function handle({ platform, url }: ProfileIntegration) {
  try {
    const { hostname, pathname } = new URL(url);
    if (platform === "portfolio") return hostname.replace(/^www\./, "");
    return pathname.split("/").filter(Boolean).pop() ?? platform;
  } catch {
    return platform;
  }
}

function onPointerMove(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== "mouse") return;
  const box = e.currentTarget.getBoundingClientRect();
  const { style } = e.currentTarget;
  style.setProperty(
    "--px",
    (((e.clientX - box.left) / box.width) * 2 - 1).toFixed(3),
  );
  style.setProperty(
    "--py",
    (((e.clientY - box.top) / box.height) * 2 - 1).toFixed(3),
  );
}

function onPointerLeave(e: PointerEvent<HTMLElement>) {
  e.currentTarget.style.setProperty("--px", "0");
  e.currentTarget.style.setProperty("--py", "0");
}

const parallax = (depth: number): CSSProperties => ({
  transform: `translate3d(calc(var(--px, 0) * ${-depth}px), calc(var(--py, 0) * ${-depth * 0.5}px), 0)`,
});
const layer =
  "pointer-events-none absolute inset-0 transition-transform duration-700 ease-out motion-reduce:transform-none! motion-reduce:transition-none";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#043251] dark:focus-visible:outline-white";
const pill = `inline-flex min-h-11 max-w-full items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors ${focus}`;
const softPill = `${pill} bg-white/75 text-[#043251] hover:bg-white dark:bg-white/12 dark:text-white dark:hover:bg-white/25`;

export function ProfileHero({
  name,
  role,
  image,
  bio,
  skills,
  integrations,
  isOwner,
}: Props) {
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Profile link copied");
    } catch {
      toast.error("Could not copy. Copy the link from your address bar.");
    }
  }

  return (
    <section
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className="shadow-card relative overflow-hidden rounded-3xl bg-linear-to-b from-[#c4defb] via-[#b3d5f8] to-[#9cc8f3] text-[#043251] dark:from-[#071a2e] dark:via-[#0d2c4a] dark:to-[#17476f] dark:text-white"
    >
      <div className={layer} style={parallax(8)} aria-hidden>
        <div className="hidden dark:block">
          {STARS.map(([left, top, size, delay]) => (
            <span
              key={left}
              className="motion-safe:animate-twinkle absolute rounded-full bg-white"
              style={{
                left: `${left}%`,
                top: `${top}%`,
                width: size,
                height: size,
                animationDelay: `${delay}s`,
              }}
            />
          ))}
        </div>
        <Cloud className="motion-safe:animate-drift absolute top-8 right-[32%] w-28 max-md:hidden text-white/80 dark:text-white/10" />
        <Cloud className="motion-safe:animate-drift absolute top-24 right-[4%] w-20 text-white/60 [animation-delay:-9s] dark:text-white/8" />
      </div>

      <svg
        viewBox="0 0 800 160"
        preserveAspectRatio="none"
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-36 w-full"
      >
        <path
          d="M0 34 C130 20 250 48 400 34 S660 20 800 36 V160 H0Z"
          className="fill-[#4a9eef] dark:fill-[#12588f]"
        />
        <path
          d="M0 74 C150 56 290 92 450 72 S690 58 800 74 V160 H0Z"
          className="fill-white/85 dark:fill-white/35"
        />
        <path
          d="M0 84 C150 66 290 102 450 82 S690 68 800 84 V160 H0Z"
          className="fill-[#e8c48f] dark:fill-[#6f5b45]"
        />
        <path
          d="M0 128 C200 112 380 144 560 124 S740 112 800 122 V160 H0Z"
          className="fill-[#d9ae73] dark:fill-[#5b4936]"
        />
      </svg>

      <div className={layer} style={parallax(18)} aria-hidden>
        <Image
          src={beaverFor(role, skills)}
          alt=""
          priority
          sizes="(min-width: 768px) 288px, 160px"
          className="absolute right-4 bottom-5 h-36 w-auto object-contain md:right-10 md:bottom-8 md:h-60"
        />
      </div>

      <div className="relative px-6 pt-7 pb-48 md:max-w-[64%] md:px-10 md:pt-10 md:pb-44">
        <div className="flex items-center gap-3">
          {image && (
            <UserAvatar
              src={image}
              size={44}
              className="size-11 rounded-full object-cover ring-2 ring-white/70"
            />
          )}
          <p className="font-medium">{displayRole(role)} at Hack Canada 2027</p>
        </div>
        <h1 className="font-display mt-3 text-6xl leading-[0.92] text-balance wrap-anywhere md:text-8xl">
          {name}
        </h1>
        {bio && (
          <p className="mt-5 max-w-[58ch] text-base leading-relaxed wrap-anywhere whitespace-pre-wrap">
            {bio}
          </p>
        )}

        {integrations.length > 0 && (
          <ul
            className="mt-6 flex flex-wrap gap-2"
            aria-label={`${name}'s links`}
          >
            {integrations.map((integration) => {
              const Icon = platformIcons[integration.platform];
              return (
                <li
                  key={integration.platform + integration.url}
                  className="max-w-full"
                >
                  <a
                    href={integration.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${integration.platform}: ${handle(integration)}, opens in a new tab`}
                    className={softPill}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="truncate">{handle(integration)}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}

        {isOwner && (
          <div className="mt-6 flex flex-wrap gap-2">
            <Link
              href="/profile/edit"
              className={`${pill} bg-[#7b4a2b] text-[#fff7ea] hover:bg-[#673c21]`}
            >
              <Pencil className="size-4" aria-hidden />
              Update profile
            </Link>
            <button type="button" onClick={copyLink} className={softPill}>
              <Link2 className="size-4" aria-hidden />
              Copy link
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
