"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { addPatch, changedSince, mergeDraft, type Patch } from "@/lib/judging/client/draft";
import { sendCommand, SendError } from "@/lib/judging/client/send";
import { useAct, useSnapshot, type Initial } from "@/lib/judging/client/snapshot";
import type { Viewer } from "@/lib/judging/page";
import type { TeamView } from "@/lib/judging/snapshots/team";
import { draftProblems, LIMITS } from "@/lib/judging/submission";
import { formatTime } from "@/lib/judging/time";
import type { DraftFields } from "@/lib/judging/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { Field, NoteDialog, ProjectLinks } from "../bits";
import { Frame } from "../Frame";

type WithProject = Extract<TeamView, { tracks: unknown }>;

export function Submit({ viewer, initial }: { viewer: Viewer; initial: Initial<TeamView> }) {
  const live = useSnapshot<TeamView>("/api/judging/view/team", initial, 6000);
  const { data } = live;
  return (
    <Frame
      viewer={viewer}
      live={live}
      links={[
        { href: "/judging/team", label: "Today" },
        { href: "/judging/submit", label: "Submission" },
      ]}
      className="mx-auto w-full max-w-2xl px-4 pt-6 pb-36"
    >
      {!("tracks" in data) ? (
        <Start data={data} refresh={live.refresh} />
      ) : data.open && data.project.status !== "withdrawn" ? (
        <Editor data={data} refresh={live.refresh} userId={viewer.userId!} />
      ) : (
        <Locked data={data} refresh={live.refresh} />
      )}
    </Frame>
  );
}

function Start({
  data,
  refresh,
}: {
  data: Extract<TeamView, { project: null }>;
  refresh: () => Promise<void>;
}) {
  const { act, busy } = useAct(refresh);
  if (!data.open || !data.canEnter)
    return (
      <>
        <h1 className="text-4xl text-textPrimary">No project</h1>
        <p className="mt-2">
          {data.open
            ? "Projects are open to hackers who RSVP'd. Find an organizer if that's you."
            : `Submissions ran until ${formatTime(data.times.submissionCutoffAt)}. Find an organizer for help.`}
        </p>
      </>
    );
  return (
    <>
      <h1 className="text-4xl text-textPrimary">Submit a project</h1>
      <p className="mt-1">Closes at {formatTime(data.times.submissionCutoffAt)}</p>
      {data.invites.length ? (
        <ul className="mt-6 divide-y divide-border border-y border-border">
          {data.invites.map((invite) => (
            <li key={invite.memberId} className="flex items-center justify-between gap-4 py-3">
              <span className="text-textPrimary">{invite.name}</span>
              <Button
                size="lg"
                loading={busy === invite.memberId}
                onClick={() => act("project.join", { memberId: invite.memberId }, { key: invite.memberId })}
              >
                Join
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-6 flex flex-col gap-3">
        {data.team ? (
          <Button
            className="h-14 text-lg"
            loading={busy === "team"}
            onClick={() => act("project.create", { withTeam: true }, { key: "team" })}
          >
            Start with {data.team}
          </Button>
        ) : null}
        <Button
          variant={data.team ? "outline" : "default"}
          className="h-14 text-lg"
          loading={busy === "solo"}
          onClick={() => act("project.create", { withTeam: false }, { key: "solo" })}
        >
          {data.team ? "Start on my own" : "Start a project"}
        </Button>
      </div>
    </>
  );
}

/** Edits are saved as they're typed, field by field, so teammates can share. */
function useDraft(server: DraftFields, serverRevision: number, refresh: () => Promise<void>, userId: string) {
  const [patch, setPatch] = useState<Patch>({});
  // Saved words the page hasn't read back yet, because its refresh failed or lost a race.
  const [unread, setUnread] = useState<{ patch: Patch; revision: number } | null>(null);
  if (unread && serverRevision >= unread.revision) setUnread(null);
  const [state, setState] = useState<"saved" | "saving" | "error">("saved");
  const [problem, setProblem] = useState("");
  const pending = useRef<Patch>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flight = useRef<Promise<boolean> | null>(null);

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    // One save at a time, then whatever was typed meanwhile.
    while (flight.current) await flight.current;
    if (!Object.keys(pending.current).length) return true;
    const sent = pending.current;
    pending.current = {};
    setState("saving");
    const save = async () => {
      try {
        const { draftRevision } = await sendCommand("project.save", { patch: sent }, { as: userId });
        await refresh();
        setUnread((u) => ({ patch: addPatch(u?.patch ?? {}, sent), revision: draftRevision }));
        // Only what was typed meanwhile is still unsaved.
        setPatch(pending.current);
        setState(Object.keys(pending.current).length ? "saving" : "saved");
        return true;
      } catch (caught) {
        // Keep the words. The next keystroke or the retry sends them again.
        pending.current = addPatch(sent, pending.current);
        setProblem(caught instanceof SendError ? caught.message : "Try again.");
        setState("error");
        return false;
      } finally {
        flight.current = null;
      }
    };
    flight.current = save();
    return flight.current;
  }, [refresh, userId]);

  const change = useCallback(
    (next: Patch) => {
      pending.current = addPatch(pending.current, next);
      setPatch((p) => addPatch(p, next));
      setState("saving");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush],
  );

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length || flight.current) event.preventDefault();
    };
    const leave = () => document.visibilityState === "hidden" && void flush();
    // Covers a dropped connection, with or without the browser noticing.
    const retry = setInterval(() => {
      if (Object.keys(pending.current).length && !flight.current) void flush();
    }, 5000);
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", leave);
    return () => {
      clearInterval(retry);
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", leave);
    };
  }, [flush]);

  return { draft: mergeDraft(server, addPatch(unread?.patch ?? {}, patch)), change, flush, state, problem };
}

function Editor({
  data,
  refresh,
  userId,
}: {
  data: WithProject;
  refresh: () => Promise<void>;
  userId: string;
}) {
  const { project, tracks } = data;
  const { draft, change, flush, state, problem } = useDraft(project.draft, project.draftRevision, refresh, userId);
  const { act, busy } = useAct(refresh);
  const [checked, setChecked] = useState(false);
  const [refused, setRefused] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const found = draftProblems(draft, tracks);
  const errors: Record<string, string> = checked ? { ...refused, ...found } : {};
  const sent = project.submission;
  const changed = !sent || changedSince(draft, sent.payload) || memberChange(project);

  const focusFirst = () =>
    requestAnimationFrame(() => {
      const field = form.current?.querySelector<HTMLElement>("[aria-invalid=true]");
      field?.focus();
      field?.scrollIntoView({ block: "center" });
    });

  async function startReview() {
    setChecked(true);
    setRefused({});
    if (Object.keys(found).length) return focusFirst();
    if (!(await flush())) return;
    setAgreed(false);
    setReview(true);
  }

  async function submit() {
    const result = await act(
      "project.submit",
      { draftRevision: project.draftRevision, confirmed: true },
      { done: "Project received" },
    );
    if (!result.ok && result.error.body.fields) {
      setRefused(result.error.body.fields);
      focusFirst();
    }
    if (result.ok || result.error.body.fields) setReview(false);
  }

  const input = (
    key: "name" | "summary" | "demoUrl" | "devpostUrl" | "repoUrl" | "videoUrl",
    label: string,
    extra: React.ComponentProps<typeof Input> = {},
  ) => (
    <Field label={label} error={errors[key]}>
      {(props) => (
        <Input
          {...props}
          {...extra}
          className="h-12"
          value={draft[key] ?? ""}
          onChange={(e) => {
            setRefused({});
            change({ [key]: e.target.value });
          }}
        />
      )}
    </Field>
  );
  const url = { type: "url", inputMode: "url" as const, placeholder: "https://", autoCapitalize: "none", spellCheck: false };

  return (
    <>
      <h1 className="text-4xl text-textPrimary">{draft.name || "Your project"}</h1>
      <p className="mt-1">
        {sent
          ? `Received at ${formatTime(sent.receivedAt)}${changed ? ". You've changed it since" : ""}`
          : `Closes at ${formatTime(data.times.submissionCutoffAt)}`}
      </p>

      <form
        ref={form}
        noValidate
        className="mt-8 flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          void startReview();
        }}
      >
        {input("name", "Project name", { maxLength: LIMITS.name })}
        {input("summary", "One-line summary", { maxLength: LIMITS.summary })}
        {input("demoUrl", "Working demo", url)}
        {input("devpostUrl", "Devpost project (optional)", { ...url, placeholder: "https://devpost.com/software/…" })}
        {input("repoUrl", "Public GitHub repository, with a README", { ...url, placeholder: "https://github.com/" })}
        {input("videoUrl", "Video (optional)", url)}
        <Field label="Write-up" error={errors.writeUp}>
          {(props) => (
            <Textarea
              {...props}
              rows={8}
              maxLength={LIMITS.writeUp}
              value={draft.writeUp}
              onChange={(e) => change({ writeUp: e.target.value })}
            />
          )}
        </Field>
        <Field label="AI tools you used" error={errors.aiDisclosure}>
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              maxLength={LIMITS.aiDisclosure}
              value={draft.aiDisclosure}
              onChange={(e) => change({ aiDisclosure: e.target.value })}
            />
          )}
        </Field>

        <fieldset className="flex flex-col gap-4 border-t border-border pt-6">
          <legend className="float-left text-lg font-medium text-textPrimary">Who we call on Sunday</legend>
          {(["name", "email", "phone"] as const).map((key) => (
            <Field key={key} label={{ name: "Name", email: "Email", phone: "Phone" }[key]} error={errors[`contact.${key}`]}>
              {(props) => (
                <Input
                  {...props}
                  className="h-12"
                  type={{ name: "text", email: "email", phone: "tel" }[key]}
                  autoComplete={{ name: "name", email: "email", phone: "tel" }[key]}
                  value={draft.contact[key]}
                  onChange={(e) => change({ contact: { [key]: e.target.value } })}
                />
              )}
            </Field>
          ))}
        </fieldset>

        <fieldset className="border-t border-border pt-6">
          <legend className="float-left text-lg font-medium text-textPrimary">Sponsor tracks</legend>
          {errors.trackIds ? <p className="clear-both text-sm text-error">{errors.trackIds}</p> : null}
          <ul className="clear-both divide-y divide-border">
            {tracks.map((track) => {
              const on = draft.trackIds.includes(track.id);
              return (
                <li key={track.id} className="py-4">
                  <label className="flex min-h-11 cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={on}
                      className="mt-1 size-5 accent-primary"
                      onChange={() =>
                        change({
                          trackIds: on
                            ? draft.trackIds.filter((t) => t !== track.id)
                            : [...draft.trackIds, track.id],
                        })
                      }
                    />
                    <span>
                      <span className="block font-medium text-textPrimary">{track.name}</span>
                      <span className="block text-sm text-textMuted">{track.prize}</span>
                    </span>
                  </label>
                  {on ? (
                    <div className="mt-3 flex flex-col gap-4 pl-8">
                      <p className="text-sm">{track.criteria}</p>
                      {track.questions.map((q) => (
                        <Field
                          key={q.id}
                          label={q.required ? q.label : `${q.label} (optional)`}
                          error={errors[`answers.${track.id}.${q.id}`]}
                        >
                          {(props) => (
                            <Textarea
                              {...props}
                              rows={3}
                              maxLength={LIMITS.answer}
                              value={draft.answers[track.id]?.[q.id] ?? ""}
                              onChange={(e) =>
                                change({ answers: { [track.id]: { [q.id]: e.target.value } } })
                              }
                            />
                          )}
                        </Field>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </fieldset>

        <People project={project} act={act} busy={busy} />
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden>
          Review and submit
        </button>
      </form>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-2xl items-center gap-4">
          <p role="status" className={state === "error" ? "flex-1 text-sm text-error" : "flex-1 text-sm text-textMuted"}>
            {state === "error"
              ? `Not saved. ${problem}`
              : checked && Object.keys(errors).length
                ? `${Object.keys(errors).length} left to fix`
                : state === "saving"
                  ? "Saving draft"
                  : sent && !changed
                    ? "Submitted"
                    : "Draft saved"}
          </p>
          <Button className="h-14 px-6 text-lg" disabled={!changed} onClick={startReview}>
            {sent ? "Submit changes" : "Review and submit"}
          </Button>
        </div>
      </div>

      <Dialog open={review} onOpenChange={setReview}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle className="pr-8 text-xl text-textPrimary">{draft.name}</DialogTitle>
          <dl className="space-y-4">
            <div>
              <dt className="text-sm text-textMuted">Team</dt>
              <dd className="text-textPrimary">
                {project.members.filter((m) => m.joined).map((m) => m.name).join(", ")}
              </dd>
              {project.members.some((m) => !m.joined) ? (
                <dd className="mt-1 text-sm text-goldInk">
                  Not joined yet, so not included:{" "}
                  {project.members.filter((m) => !m.joined).map((m) => m.email).join(", ")}
                </dd>
              ) : null}
            </div>
            <div>
              <dt className="text-sm text-textMuted">Sponsor tracks</dt>
              <dd className="text-textPrimary">
                {tracks.filter((t) => draft.trackIds.includes(t.id)).map((t) => t.name).join(", ") || "None"}
              </dd>
            </div>
          </dl>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-textPrimary">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="size-5 accent-primary"
            />
            Our team and tracks are right
          </label>
          <Button className="h-14 text-lg" disabled={!agreed} loading={busy === "project.submit"} onClick={submit}>
            Submit project
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

const memberChange = (project: WithProject["project"]) =>
  !!project.submission &&
  JSON.stringify(project.members.filter((m) => m.joined).map((m) => m.name).sort()) !==
    JSON.stringify([...project.submission.roster].sort());

function People({
  project,
  act,
  busy,
}: {
  project: WithProject["project"];
  act: ReturnType<typeof useAct>["act"];
  busy: string | null;
}) {
  const [email, setEmail] = useState("");
  const mine = project.members.find((m) => m.me);
  const invite = async () => {
    const sent = await act("project.invite", { email });
    if (sent.ok) setEmail("");
  };
  return (
    <section className="border-t border-border pt-6">
      <h2 className="text-lg font-medium text-textPrimary">Team</h2>
      <ul className="mt-2 divide-y divide-border">
        {project.members.map((m) => (
          <li key={m.id} className="flex min-h-14 items-center justify-between gap-4">
            <span className="min-w-0">
              <span className="block truncate text-textPrimary">{m.name}</span>
              {m.joined ? null : (
                <span className="block text-sm text-goldInk">They join from their own Submission page</span>
              )}
            </span>
            {project.members.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                className="h-11"
                loading={busy === m.id}
                onClick={() => {
                  if (window.confirm(m.me ? "Leave this project?" : `Remove ${m.name}?`))
                    void act("project.remove", { memberId: m.id }, { key: m.id });
                }}
              >
                {m.me ? "Leave" : "Remove"}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {project.members.length < 4 ? (
        <div className="mt-3 flex items-end gap-2">
          <Field label="Add a teammate" className="flex-1">
            {(props) => (
              <Input
                {...props}
                type="email"
                className="h-12"
                placeholder="Their portal email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  void invite();
                }}
              />
            )}
          </Field>
          <Button
            type="button"
            variant="outline"
            className="h-12"
            disabled={!email.includes("@")}
            loading={busy === "project.invite"}
            onClick={invite}
          >
            Add
          </Button>
        </div>
      ) : null}
      {mine ? (
        <label className="mt-6 flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={mine.promo}
            className="size-5 accent-primary"
            onChange={(e) => act("member.promo", { consent: e.target.checked })}
          />
          Hack Canada can feature me in posts. Judges never see this.
        </label>
      ) : null}
    </section>
  );
}

/** After the cutoff: the entry as judges see it, and any fixes beside it. */
function Locked({ data, refresh }: { data: WithProject; refresh: () => Promise<void> }) {
  const { project } = data;
  const { act } = useAct(refresh);
  const [fixing, setFixing] = useState(false);
  const [link, setLink] = useState("");
  const sent = project.submission;
  if (!sent)
    return (
      <>
        <h1 className="text-4xl text-textPrimary">Not submitted</h1>
        <p className="mt-2">
          Submissions closed at {formatTime(data.times.submissionCutoffAt)}. Your draft is still saved. Find
          an organizer for help.
        </p>
      </>
    );
  const { payload } = sent;
  return (
    <>
      <h1 className="text-4xl text-textPrimary">{payload.name}</h1>
      <p className="mt-1">
        Received at {formatTime(sent.receivedAt)} from {sent.submittedBy}
      </p>
      {project.status === "withdrawn" ? <p className="mt-2 font-medium text-error">Withdrawn from judging</p> : null}
      <ProjectLinks project={payload} className="mt-3" />
      <p className="mt-3 text-lg text-textPrimary">{payload.summary}</p>
      <p className="mt-4 whitespace-pre-wrap">{payload.writeUp}</p>
      <dl className="mt-6 space-y-4 border-t border-border pt-6">
        <div>
          <dt className="text-sm text-textMuted">Team</dt>
          <dd>{sent.roster.join(", ")}</dd>
        </div>
        <div>
          <dt className="text-sm text-textMuted">Sponsor tracks</dt>
          <dd>{payload.tracks.map((t) => t.name).join(", ") || "None"}</dd>
        </div>
        <div>
          <dt className="text-sm text-textMuted">AI tools</dt>
          <dd className="whitespace-pre-wrap">{payload.aiDisclosure}</dd>
        </div>
      </dl>
      <section className="mt-6 border-t border-border pt-6">
        <h2 className="text-lg font-medium text-textPrimary">Demo fixes</h2>
        <ul className="mt-2 divide-y divide-border">
          {project.fixes.map((fix) => (
            <li key={fix.id} className="py-3">
              <p>{fix.note}</p>
              <p className="text-sm text-textMuted">
                {fix.by} at {formatTime(fix.at)}
              </p>
            </li>
          ))}
        </ul>
        {project.status === "submitted" ? (
          <Button variant="outline" size="lg" className="mt-3" onClick={() => setFixing(true)}>
            Log a fix
          </Button>
        ) : null}
      </section>
      <NoteDialog
        open={fixing}
        onClose={() => setFixing(false)}
        title="Log a demo fix"
        description="Small bug fixes only. Judges see this beside your submission."
        label="What did you fix?"
        action="Log fix"
        onSubmit={async (note) => {
          const saved = await act("project.demoFix", { note, url: link.trim() }, { done: "Fix logged" });
          if (saved.ok) setLink("");
          return saved.ok;
        }}
      >
        <Field label="Link to the change (optional)">
          {(props) => (
            <Input {...props} type="url" className="h-12" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
          )}
        </Field>
      </NoteDialog>
    </>
  );
}
