import { cn } from "@/lib/utils";

const base =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] font-data font-bold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bv-link disabled:cursor-not-allowed";

const variants = {
  primary:
    "bg-bv-blue text-white hover:bg-bv-blue-press disabled:bg-bv-gray disabled:text-bv-muted",
  ink: "bg-bv-solid text-bv-on-solid hover:opacity-85 disabled:opacity-40",
  soft: "bg-bv-soft text-bv-deep hover:bg-bv-card hover:text-[#034785] disabled:opacity-50",
  ghost:
    "bg-bv-gray text-bv-muted hover:text-bv-text disabled:opacity-50 border border-bv-line",
  danger: "bg-bv-red text-white hover:bg-[#c93a45] disabled:opacity-50",
};

const sizes = {
  sm: "h-9 px-3.5 text-xs",
  md: "h-11 px-[18px] text-[13px]",
  lg: "h-12 px-6 text-[15px]",
};

/** Figma's button set. Use on buttons and links alike. */
export function btn(
  variant: keyof typeof variants = "primary",
  size: keyof typeof sizes = "md",
  className?: string,
) {
  return cn(base, variants[variant], sizes[size], className);
}

const tones = {
  soft: "bg-bv-soft text-bv-deep",
  blue: "bg-bv-blue text-white",
  gray: "bg-bv-gray text-bv-muted",
  ok: "bg-bv-ok text-bv-ok-ink",
  warn: "bg-bv-warn text-bv-warn-ink",
  bad: "bg-bv-bad text-bv-bad-ink",
  info: "bg-bv-info text-bv-info-ink",
};
export type Tone = keyof typeof tones;

export function chip(tone: Tone = "soft", className?: string) {
  return cn(
    "inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-1 font-data text-[11px] leading-none font-medium whitespace-nowrap",
    tones[tone],
    className,
  );
}

export const card = "rounded-[14px] border border-bv-line bg-bv-surface";
/** Small blue mono heading above a section, as in "OPEN MARKETS". */
export const sectionLabel = "font-data text-[11px] font-bold text-bv-link";
export const fieldLabel = "font-data text-[11px] font-bold text-bv-muted";
export const field =
  "h-11 w-full rounded-[10px] border border-bv-line bg-bv-surface px-3.5 font-data text-[13px] text-bv-text placeholder:text-bv-muted focus-visible:border-bv-blue focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-bv-soft";
