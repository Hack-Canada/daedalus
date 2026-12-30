"use client";

import { useEffect, useState } from "react";

import type { ProjectDetail } from "@/lib/judging/snapshots/shared";
import { formatTime } from "@/lib/judging/time";

import { ProjectLinks } from "./bits";

/** Kept for the page's life, so going back to a team is instant and offline. */
const seen = new Map<string, ProjectDetail>();

export function useProject(projectId: string | null, query = "") {
  const [, render] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!projectId) return;
    let stopped = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/judging/view/project?id=${encodeURIComponent(projectId)}${query}`, { cache: "no-store" });
        const body = await res.json();
        if (stopped) return;
        if (!res.ok) return setFailed(projectId);
        seen.set(projectId, body);
        setFailed(null);
        render((n) => n + 1);
      } catch {
        if (!stopped) setFailed(projectId);
      }
    };
    void load();
    // Late demo fixes appear without a reload.
    const id = setInterval(load, 30_000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [projectId, query]);
  const data = projectId ? (seen.get(projectId) ?? null) : null;
  return { data, failed: !data && failed === projectId };
}

export function ProjectPanel({ projectId, title = true, devpost }: {
  projectId: string;
  title?: boolean;
  /** Sits with the other links on a laptop. */
  devpost?: React.ReactNode;
}) {
  const { data, failed } = useProject(projectId);
  if (!data)
    return (
      <>
        {devpost ? <span className="max-lg:hidden">{devpost}</span> : null}
        <p className="py-6 text-textMuted" role="status">
          {failed ? "Couldn't load this project. Trying again soon." : "Loading project"}
        </p>
      </>
    );
  return (
    <article>
      {title ? (
        <h1 className="font-sans text-2xl leading-tight font-medium text-balance break-words text-textPrimary sm:text-3xl">
          {data.name}
        </h1>
      ) : null}
      {title && <p className="mt-2 max-w-prose text-lg">{data.summary}</p>}
      <div className="flex flex-wrap items-center gap-x-5">
        {devpost ? <span className="max-lg:hidden">{devpost}</span> : null}
        <ProjectLinks project={data} className={title ? "mt-2" : undefined} />
      </div>
      {data.fixes.length ? (
        <section className="mt-3 border-l-2 border-gold pl-3">
          <h2 className="font-medium text-textPrimary">Fixed after submitting</h2>
          <ul className="space-y-1">
            {data.fixes.map((f) => (
              <li key={f.id}>
                {f.note} ({formatTime(f.at)}){" "}
                {f.url ? (
                  <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">
                    See the change
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {data.answers.length ? (
        <dl className="mt-5 max-w-prose space-y-3">
          {data.answers.map((a) => (
            <div key={a.label}>
              <dt className="font-medium text-textPrimary">{a.label}</dt>
              <dd className="whitespace-pre-wrap">{a.answer || "No answer"}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {title ? <details className="group mt-4 max-w-prose lg:hidden">
        <summary className="flex min-h-11 items-center font-medium text-primary">Write-up</summary>
        <Body data={data} />
      </details> : null}
      <div className={title ? "mt-5 hidden max-w-prose lg:block" : "mt-3 max-w-prose break-words"}>
        <Body data={data} />
      </div>
    </article>
  );
}

function Body({ data }: { data: ProjectDetail }) {
  return (
    <>
      <p className="whitespace-pre-wrap">{data.writeUp}</p>
      <dl className="mt-5 space-y-3 border-t border-border pt-4 text-sm">
        <div>
          <dt className="text-textMuted">Team</dt>
          <dd>{data.members.join(", ")}</dd>
        </div>
        <div>
          <dt className="text-textMuted">AI tools</dt>
          <dd className="whitespace-pre-wrap">{data.aiDisclosure}</dd>
        </div>
      </dl>
    </>
  );
}
