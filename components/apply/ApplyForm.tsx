"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { FieldPath, useForm } from "react-hook-form";
import { toast } from "sonner";

import {
  ApplyTrack,
  MIN_TEAM_APPLY,
  TRACK_SECTIONS,
  TRACKS,
} from "@/config/apply";
import { MyRequestView, MyTeamView } from "@/lib/apply/team-types";
import {
  HackerApplicationDraftSchema,
  HackerApplicationSubmissionSchema,
  THackerApplicationSubmission,
} from "@/lib/validations/application";
import { useResumeUploading } from "@/hooks/useUploadResume";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { TeamStep } from "@/components/teams/TeamStep";

import { BasicQuestions } from "./BasicQuestions";
import { NormalQuestions } from "./NormalQuestions";
import { SocialsMlhTravel } from "./SocialsMlhTravel";

const actionButton = "min-h-12 px-6 text-base";

const SHARED_FIELDS: FieldPath<THackerApplicationSubmission>[] = [
  "firstName",
  "lastName",
  "age",
  "school.value",
  "school.customValue",
  "country",
  "levelOfStudy",
  "resumeUrl",
  "personalWebsite",
  "linkedin",
  "github",
  "mlhCheckbox1",
  "mlhCheckbox2",
  "mlhCheckbox3",
  "travelAmount",
  "travelFrom",
];

function focusFirstInvalid() {
  requestAnimationFrame(() => {
    document
      .querySelector<HTMLElement>("#apply-form [aria-invalid='true']")
      ?.focus();
  });
}

export function ApplyForm({
  track,
  defaultValues,
  userEmail,
  canSave,
  canSubmit,
  team,
  requests,
  teamOpen,
}: {
  track: ApplyTrack;
  defaultValues: THackerApplicationSubmission;
  userEmail: string;
  canSave: boolean;
  canSubmit: boolean;
  team: MyTeamView | null;
  requests: MyRequestView[];
  teamOpen: boolean;
}) {
  const router = useRouter();
  const resumeUploading = useResumeUploading();
  const title =
    TRACKS.find((item) => item.id === track)?.title ?? "Application";
  const sections = TRACK_SECTIONS[track];
  const hasSecondPage = track !== "quick";
  const [step, setStep] = useState(0);
  const onLastPage = !hasSecondPage || step === 1;
  const teamReady =
    track !== "team" || (team?.members.length ?? 0) >= MIN_TEAM_APPLY;
  const form = useForm<THackerApplicationSubmission>({
    resolver: zodResolver(HackerApplicationSubmissionSchema),
    defaultValues,
  });

  useEffect(() => {
    if (userEmail && form.getValues("email") !== userEmail) {
      form.setValue("email", userEmail, {
        shouldValidate: false,
        shouldDirty: false,
      });
    }
  }, [form, userEmail]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!form.formState.isDirty) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [form.formState.isDirty]);

  const showErrors = (issues: { path: PropertyKey[]; message: string }[]) => {
    issues.forEach((issue) => {
      const path = issue.path
        .map(String)
        .join(".") as FieldPath<THackerApplicationSubmission>;
      if (!path) return;
      form.setError(path, { message: issue.message });
    });
    focusFirstInvalid();
  };

  const persist = async (url: string, values: THackerApplicationSubmission) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...values,
        applicationType: track,
        email: userEmail,
      }),
    });
    const result = (await response.json().catch(() => null)) as null | {
      success: boolean;
      message: string;
    };
    if (!response.ok || !result?.success) {
      const retry = Number(response.headers.get("Retry-After"));
      if ((response.status === 429 || response.status === 503) && retry > 0) {
        throw new Error(`Please try again in ${retry} second${retry === 1 ? "" : "s"}.`);
      }
      throw new Error(result?.message || "Could not save your application. Please try again.");
    }
    return result.message;
  };

  // Button disabled state takes a render. Ignore repeated clicks and Enter
  // synchronously, including while validation is still running.
  const writing = useRef(false);
  const submitted = useRef(false);
  const [busy, setBusy] = useState(false);
  const runOnce = async (action: () => Promise<void>) => {
    if (writing.current || resumeUploading) return;
    writing.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      if (!submitted.current) {
        writing.current = false;
        setBusy(false);
      }
    }
  };

  const onSave = async () => {
    const values = form.getValues();
    const parsed = HackerApplicationDraftSchema.safeParse({
      ...values,
      applicationType: track,
      email: userEmail,
    });
    if (!parsed.success) {
      showErrors(parsed.error.issues);
      toast.error("Fix the highlighted fields before saving.");
      return;
    }

    try {
      const message = await persist("/api/application/save", parsed.data);
      toast.success(message);
      form.reset(parsed.data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save.");
    }
  };

  const onNext = async () => {
    const valid = await form.trigger(SHARED_FIELDS);
    if (!valid) {
      focusFirstInvalid();
      return;
    }
    if (canSave) {
      const parsed = HackerApplicationDraftSchema.safeParse({
        ...form.getValues(),
        applicationType: track,
        email: userEmail,
      });
      if (!parsed.success) {
        showErrors(parsed.error.issues);
        toast.error("Fix the highlighted fields before continuing.");
        return;
      }
      try {
        await persist("/api/application/save", parsed.data);
        form.reset(parsed.data);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to save.");
        return;
      }
    }
    setStep(1);
    window.scrollTo({ top: 0 });
  };

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await persist("/api/application/submit", values);
      submitted.current = true;
      router.push("/apply?submitted=1");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to submit.");
    }
  }, focusFirstInvalid);

  return (
    <Form {...form}>
      <form
        id="apply-form"
        className="space-y-12"
        onSubmit={(event) => {
          event.preventDefault();
          if (!onLastPage) void runOnce(onNext);
          else if (canSubmit && teamReady) void runOnce(onSubmit);
        }}
        noValidate
      >
        <div className="space-y-4">
          <Link
            href="/apply"
            className="inline-block text-[1.3rem] text-textMuted underline-offset-4 transition-colors hover:text-textPrimary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            Go back (all application types)
          </Link>
          <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
            {title}
          </h1>
          {hasSecondPage && (
            <div className="flex items-center gap-4">
              <div className="flex w-32 gap-1.5" aria-hidden>
                {[0, 1].map((index) => (
                  <span
                    key={index}
                    className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${
                      index <= step ? "bg-primary" : "bg-black/[0.05]"
                    }`}
                  />
                ))}
              </div>
              <p className="text-base text-textMuted">Step {step + 1} of 2</p>
            </div>
          )}
        </div>

        <div
          key={step}
          className="animate-page-in space-y-10 motion-reduce:animate-none"
        >
          {step === 0 && sections.includes("basic") && (
            <BasicQuestions control={form.control} watch={form.watch} />
          )}
          {step === 0 && sections.includes("socials") && (
            <SocialsMlhTravel
              control={form.control}
              watch={form.watch}
              setValue={form.setValue}
            />
          )}
          {step === 1 && sections.includes("normal") && (
            <NormalQuestions control={form.control} />
          )}
          {step === 1 && sections.includes("team") && (
            <TeamStep team={team} requests={requests} open={teamOpen} />
          )}
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          {hasSecondPage && step === 1 && (
            <Button
              type="button"
              variant="outline"
              className={actionButton}
              disabled={busy}
              onClick={() => {
                setStep(0);
                window.scrollTo({ top: 0 });
              }}
            >
              Back
            </Button>
          )}
          {canSave && (
            <Button
              type="button"
              variant="outline"
              className={actionButton}
              disabled={busy || resumeUploading}
              onClick={() => void runOnce(onSave)}
            >
              Save draft
            </Button>
          )}
          {hasSecondPage && step === 0 && (
            <Button
              type="button"
              className={actionButton}
              disabled={busy || resumeUploading}
              onClick={() => void runOnce(onNext)}
            >
              {resumeUploading ? "Uploading resume..." : "Next"}
            </Button>
          )}
          {onLastPage && canSubmit && (
            <Button
              type="submit"
              className={actionButton}
              disabled={
                busy || resumeUploading || !teamReady
              }
            >
              {resumeUploading
                ? "Uploading resume..."
                : form.formState.isSubmitting
                  ? "Submitting..."
                  : track === "team"
                    ? "Submit team application"
                    : "Submit application"}
            </Button>
          )}
        </div>
      </form>
    </Form>
  );
}
