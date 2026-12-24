"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import bottle from "@/public/scenes/bottle.png";

import { buildPrompts } from "@/lib/profile-prompts";
import { cn } from "@/lib/utils";

type Props = {
  name: string;
  askMeAbout: string | null;
  skills: string[];
  hobbies: string[];
  shared: string[];
  isOwner: boolean;
  children?: React.ReactNode;
};

export function ProfileTopics({
  name,
  askMeAbout,
  skills,
  hobbies,
  shared,
  isOwner,
  children,
}: Props) {
  const prompts = buildPrompts({ askMeAbout, skills, hobbies, shared });
  const [index, setIndex] = useState(0);
  const prompt = prompts[index % prompts.length];
  const isActive = (topic: string) =>
    prompt.topic?.toLowerCase() === topic.toLowerCase();

  const pick = (topic: string) => {
    const next = prompts.findIndex(
      (p) => p.topic?.toLowerCase() === topic.toLowerCase(),
    );
    if (next >= 0) setIndex(next);
  };

  const group = (title: string, topics: string[], empty: string) => {
    if (topics.length === 0 && !isOwner) return null;
    return (
      <section>
        <h2 className="text-textPrimary text-lg font-bold">{title}</h2>
        {topics.length === 0 ? (
          <p className="mt-2">
            <Link
              href="/profile/edit"
              className="text-primary font-medium underline underline-offset-4"
            >
              {empty}
            </Link>
          </p>
        ) : (
          <ul className="mt-3 -ml-3 flex flex-wrap gap-1">
            {topics.map((topic) => (
              <li key={topic} className="max-w-full">
                <button
                  type="button"
                  aria-pressed={isActive(topic)}
                  onClick={() => pick(topic)}
                  className={cn(
                    "font-display focus-visible:outline-primary flex min-h-11 max-w-full flex-wrap items-center gap-x-2 rounded-xl px-3 py-1 text-left text-3xl leading-tight transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 md:text-4xl",
                    isActive(topic)
                      ? "bg-gold text-[#102b3d]"
                      : "text-textPrimary hover:bg-brandSoft",
                  )}
                >
                  <span className="wrap-anywhere">{topic}</span>
                  {shared.includes(topic) && (
                    <span
                      className={cn(
                        "font-sans text-sm font-medium",
                        !isActive(topic) && "text-primary",
                      )}
                    >
                      you too
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-14">
      <section
        className="lg:sticky lg:top-6 lg:order-2 lg:self-start"
        aria-labelledby="ask-heading"
      >
        <div className="shadow-float rotate-1 rounded-sm bg-linear-to-b from-[#ecd3a6] via-[#fdf3e2] via-12% to-[#f3dfba] px-7 pt-9 pb-6 text-[#4a2d18]">
          <h2 id="ask-heading" className="font-medium">
            {prompt.topic ? `Ask ${name} about ${prompt.topic}` : `Ask ${name}`}
          </h2>
          <div aria-live="polite" className="mt-3 min-h-32">
            <p
              key={index}
              className="animate-in fade-in slide-in-from-bottom-2 font-display text-3xl leading-[1.1] text-balance wrap-anywhere duration-300"
            >
              {prompt.text}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIndex((index + 1) % prompts.length)}
            className="group mt-4 flex min-h-11 w-full items-center justify-between gap-4 rounded-lg text-left font-bold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4a2d18]"
          >
            <span className="underline decoration-[#4a2d18]/40 underline-offset-4 group-hover:decoration-[#4a2d18]">
              Another question
            </span>
            <Image
              src={bottle}
              alt=""
              sizes="112px"
              className="-mr-3 h-auto w-28 transition-transform duration-300 ease-out group-hover:-rotate-12 group-active:rotate-12 motion-reduce:transition-none"
            />
          </button>
        </div>
      </section>

      <div className="space-y-10">
        {group("Builds with", skills, "Add the tools you use")}
        {group("Into", hobbies, "Add what you're into")}
        {children}
      </div>
    </div>
  );
}
