import Image from "next/image";
import Link from "next/link";

import { eventDatesLabel } from "@/config/site";
import boat from "@/public/scenes/boat.webp";
import bottle from "@/public/scenes/bottle.png";
import { Cloud } from "@/components/apply/ApplyPicker";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#043251]";

function Dunes({ back, front }: { back: string; front: string }) {
  return (
    <svg
      viewBox="0 0 800 120"
      preserveAspectRatio="none"
      aria-hidden
      className="absolute inset-x-0 bottom-0 h-20 w-full md:h-24"
    >
      <path d="M0 70 C160 40 300 90 470 62 S700 30 800 52 V120 H0Z" fill={back} />
      <path d="M0 96 C200 76 380 110 560 88 S740 74 800 84 V120 H0Z" fill={front} />
    </svg>
  );
}

const frame =
  "overflow-hidden rounded-3xl shadow-card ring-1 ring-black/5 dark:ring-white/10";

export function RejectedContent() {
  return (
    <section className={frame}>
      <div className="relative overflow-hidden bg-linear-to-b from-[#0e2233] via-[#16344c] to-[#3d6d8f] text-[#f6f1e8]">
        <span className="absolute top-8 right-[16%] size-1 rounded-full bg-white/80" />
        <span className="absolute top-14 right-[34%] size-0.5 rounded-full bg-white/70" />
        <span className="absolute top-6 right-[48%] size-0.5 rounded-full bg-white/50" />

        <div className="relative max-w-md px-6 pt-7 md:px-10 md:pt-10">
          <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-bold ring-1 ring-white/25">
            Not accepted
          </span>
          <h2 className="mt-4 font-display text-5xl leading-[0.92] md:text-6xl">
            Not this year
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-[#f6f1e8]/80">
            We couldn&apos;t offer you a spot for {eventDatesLabel}. Applications
            open again next year.
          </p>
          <p className="mt-3 text-[15px] leading-relaxed text-[#f6f1e8]/80">
            You can still volunteer and be part of the weekend.
          </p>
          <Link
            href="/applications"
            className={`mt-5 inline-flex rounded-full bg-white/15 px-5 py-2.5 text-sm font-bold ring-1 ring-white/25 transition-colors hover:bg-white/25 ${focus}`}
          >
            Explore more
          </Link>
        </div>

        <div className="relative mt-8 h-32 md:h-36">
          <div className="absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-[#e7a15a] to-transparent" />
          <div className="absolute inset-0 top-px bg-linear-to-b from-[#123044] to-[#071820]" />
          <Image
            src={boat}
            alt=""
            sizes="(min-width: 768px) 256px, 192px"
            className="absolute right-6 bottom-1 w-48 motion-safe:animate-bob md:right-16 md:w-64"
          />
        </div>
      </div>
    </section>
  );
}

export function WaitlistedContent() {
  return (
    <section className={frame}>
      <div className="relative overflow-hidden bg-linear-to-b from-[#d5e3f0] via-[#c5d6e6] to-[#9bb8d0] text-[#043251]">
        <Cloud className="absolute top-6 right-[32%] w-28 text-white/80 motion-safe:animate-drift" />
        <Cloud className="absolute top-16 right-[6%] w-20 text-white/60 motion-safe:animate-drift [animation-delay:-9s]" />
        <Dunes back="#e8c48f" front="#d9ae73" />
        <Image
          src={bottle}
          alt=""
          sizes="(min-width: 768px) 144px, 104px"
          className="absolute right-8 bottom-7 w-24 -rotate-12 md:right-24 md:bottom-8 md:w-32"
        />

        <div className="relative max-w-md px-6 pt-7 pb-32 md:px-10 md:pt-10 md:pb-20">
          <span className="inline-flex rounded-full bg-white/70 px-3 py-1 text-xs font-bold">
            Waitlist
          </span>
          <h2 className="mt-4 font-display text-5xl leading-[0.92] md:text-6xl">
            A spot
            <br />
            may open
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-[#043251]/80">
            You&apos;re on the waitlist for {eventDatesLabel}. If a place opens,
            we&apos;ll email you.
          </p>
          <Link
            href="/apply/review#application"
            className={`mt-6 inline-flex rounded-full bg-white/70 px-5 py-2.5 text-sm font-bold transition-colors hover:bg-white ${focus}`}
          >
            View application
          </Link>
        </div>
      </div>
    </section>
  );
}
