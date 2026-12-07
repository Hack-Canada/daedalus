import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { ApplyMark } from "@/components/apply/ApplyMark";

export function TeamPage({
  title,
  lede,
  meta,
  backHref,
  children,
}: {
  title: string;
  lede?: string;
  meta?: React.ReactNode;
  backHref?: string;
  children?: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-6 pt-20 pb-24">
      <ApplyMark />
      {backHref && (
        <Link
          href={backHref}
          className="group inline-flex w-fit items-center gap-1.5 rounded-full py-1 pr-3 text-sm text-textMuted transition-colors hover:text-textPrimary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          <ArrowLeft
            className="size-4 transition-transform duration-200 group-hover:-translate-x-0.5"
            aria-hidden
          />
          Back
        </Link>
      )}
      <header className="animate-in fade-in slide-in-from-bottom-1 mt-6 duration-500 motion-reduce:animate-none">
        <h1 className="font-display text-3xl leading-[1.1] break-words text-textPrimary md:text-4xl">
          {title}
        </h1>
        {lede && <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-textSecondary">{lede}</p>}
        {meta && <div className="mt-4">{meta}</div>}
      </header>
      {children && (
        <div className="animate-in fill-mode-both fade-in slide-in-from-bottom-2 mt-10 delay-75 duration-500 motion-reduce:animate-none">
          {children}
        </div>
      )}
    </main>
  );
}
