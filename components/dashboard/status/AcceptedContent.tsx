import Image from "next/image";
import Link from "next/link";

import { eventDatesLabel, eventVenue } from "@/config/site";
import beaverFlag from "@/public/scenes/beaver-flag.webp";
import { Cloud } from "@/components/apply/ApplyPicker";
import { PROFILE_COMPLETE_POINTS } from "@/lib/profile-reward";
import { rsvpKeepSpotSentence } from "@/lib/rsvp-window";

import CancelRSVP from "../CancelRSVP";

interface AcceptedContentProps {
  role: UserRole;
  acceptedAt?: string | null;
  canEarnProfile?: boolean;
}

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#043251]";

export const AcceptedContent = ({ role, acceptedAt, canEarnProfile }: AcceptedContentProps) => {
  const going = role === "hacker";
  const accepted = acceptedAt ? new Date(acceptedAt) : null;

  return (
    <section className="overflow-hidden rounded-3xl shadow-card ring-1 ring-black/5 dark:ring-white/10">
      <div className="relative overflow-hidden bg-linear-to-b from-[#c4defb] via-[#a9cff6] to-[#86b8ee] text-[#043251]">
        <Cloud className="absolute top-6 right-[30%] w-28 text-white/80 motion-safe:animate-drift" />
        <Cloud className="absolute top-16 right-[6%] w-20 text-white/60 motion-safe:animate-drift [animation-delay:-9s]" />

        <svg
          viewBox="0 0 800 120"
          preserveAspectRatio="none"
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-20 w-full md:h-24"
        >
          <path d="M0 70 C160 40 300 90 470 62 S700 30 800 52 V120 H0Z" fill="#e8c48f" />
          <path d="M0 96 C200 76 380 110 560 88 S740 74 800 84 V120 H0Z" fill="#d9ae73" />
        </svg>

        <Image
          src={beaverFlag}
          alt=""
          priority
          sizes="(min-width: 768px) 288px, 176px"
          className="absolute right-2 bottom-7 h-auto w-44 motion-safe:animate-beaver-peek md:right-8 md:bottom-9 md:w-72"
        />

        <div className="relative px-6 pt-7 pb-36 md:max-w-[58%] md:px-10 md:pt-10 md:pb-24">
          <span className="inline-flex rounded-full bg-white/70 px-3 py-1 text-xs font-bold">
            {going ? "RSVP confirmed" : "Accepted"}
          </span>
          <h2 className="mt-4 font-display text-5xl leading-[0.92] md:text-6xl">
            {going ? "See you in Toronto" : "Welcome to Hack Canada"}
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#043251]/80">
            {going
              ? `Your spot is confirmed for ${eventDatesLabel} at the ${eventVenue}.`
              : `You're accepted for ${eventDatesLabel} at the ${eventVenue}. ${rsvpKeepSpotSentence(accepted)}`}
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link
              href={going ? "/schedule" : "/rsvp"}
              className={`rounded-full bg-[#7b4a2b] px-5 py-2.5 text-sm font-bold text-[#fff7ea] shadow-[0_3px_0_#4f2d17] transition-colors hover:bg-[#673c21] ${focus}`}
            >
              {going ? "View schedule" : "RSVP now"}
            </Link>
            <Link
              href={going ? "/qr-code" : "/apply/review#application"}
              className={`rounded-full bg-white/70 px-5 py-2.5 text-sm font-bold transition-colors hover:bg-white ${focus}`}
            >
              {going ? "Show my pass" : "View application"}
            </Link>
            {going && (
              <Link
                href="/profile/edit"
                className={`rounded-full bg-white/70 px-5 py-2.5 text-sm font-bold transition-colors hover:bg-white ${focus}`}
              >
                {canEarnProfile
                  ? `Finish profile for ${PROFILE_COMPLETE_POINTS} points`
                  : "Update profile"}
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-border bg-surface px-6 py-4 md:px-10">
        <CancelRSVP />
      </div>
    </section>
  );
};
