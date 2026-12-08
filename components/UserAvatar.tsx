"use client";

import { useState } from "react";
import Image from "next/image";

const FALLBACK = "/default-avatar.webp";

export function UserAvatar({
  src,
  alt = "",
  size = 36,
  className,
}: {
  src?: string | null;
  alt?: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = !failed && src ? src : FALLBACK;

  return (
    <Image
      src={url}
      alt={alt}
      width={size}
      height={size}
      unoptimized
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
