"use client";

import { useState } from "react";
import { Gift } from "lucide-react";

import { cn } from "@/lib/utils";

/** A product cutout, or a gift icon when there's no photo or it won't load. */
export function ItemPhoto({
  src,
  alt,
  className,
}: {
  src: string | null;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed)
    return (
      <Gift
        className={cn("size-16 text-[#5d7389]", className)}
        strokeWidth={1.5}
        aria-label={alt || undefined}
        aria-hidden={!alt}
      />
    );
  return (
    // Item photos can be any URL Admin saved, which next/image would refuse
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      draggable={false}
      onError={() => setFailed(true)}
      className={cn("size-full object-contain", className)}
    />
  );
}
