"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import confetti from "canvas-confetti";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSession } from "next-auth/react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";

import { type ApiResponse } from "@/types/api";
import type { ProfilePrefill } from "@/lib/profile-prefill";
import { missingSteps, PROFILE_COMPLETE_POINTS } from "@/lib/profile-reward";
import { ProfileFormData, profileSchema } from "@/lib/validations/profile";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { HobbiesSelect } from "@/components/ui/hobbies-select";
import { Input } from "@/components/ui/input";
import { SkillsSelect } from "@/components/ui/skills-select";
import { Textarea } from "@/components/ui/textarea";

import { ProfileIntegrations } from "./ProfileIntegrations";

interface ProfileFormProps {
  initialData?: Partial<ProfileFormData>;
  prefill: ProfilePrefill;
  /** True while this hacker can still earn the completion points. */
  canEarn: boolean;
}

export function ProfileForm({ initialData, prefill, canEarn }: ProfileFormProps) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const { data: session } = useSession();

  const defaultValues = {
    // A first profile starts from the application. A saved one never changes by itself.
    bio: initialData ? initialData.bio || "" : prefill.bio,
    hobbies: initialData?.hobbies || "",
    skills: initialData?.skills || [],
    askMeAbout: initialData?.askMeAbout || "",
    integrations: initialData?.integrations || prefill.integrations,
  };

  const form = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues,
  });

  // Reset form when initialData changes
  useEffect(() => {
    if (initialData) {
      form.reset({
        bio: initialData.bio || "",
        hobbies: initialData.hobbies || "",
        skills: initialData.skills || [],
        askMeAbout: initialData.askMeAbout || "",
        integrations: initialData.integrations || [],
      });
    }
  }, [initialData, form]);

  const integrationFields = useFieldArray({
    control: form.control,
    name: "integrations",
  });
  const draft = form.watch();
  const bio = draft.bio;
  const links = draft.integrations ?? [];
  const missing = missingSteps(draft);
  const missingBio = Boolean(prefill.bio && !bio?.trim());
  const missingLinks = prefill.integrations
    .filter((link) => !links.some((l) => l.platform === link.platform))
    .slice(0, Math.max(0, 5 - links.length));

  const fillFromApplication = () => {
    if (missingBio) form.setValue("bio", prefill.bio, { shouldDirty: true });
    if (missingLinks.length > 0) integrationFields.append(missingLinks);
    toast.success("Added from your application. Save to publish it.");
  };

  const onSubmit = async (data: ProfileFormData) => {
    // An unchanged save is still useful when it collects the points.
    const collecting = canEarn && !missing;
    if (
      initialData &&
      !collecting &&
      JSON.stringify(form.getValues()) === JSON.stringify(defaultValues)
    ) {
      toast.error("No changes to save");
      return;
    }

    startTransition(async () => {
      try {
        const res = await fetch("/api/profile", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(data),
        });

        const result = (await res.json()) as ApiResponse<{
          pointsAwarded: number;
        }>;

        if (!result.success) {
          if (res.status === 422 && result.error) {
            // Handle validation errors from server
            form.setError("root", { message: result.error });
            return;
          }

          if (res.status === 429) {
            toast.error(result.error || "Wait a minute, then save again.");
            return;
          }

          throw new Error(result.error || "Failed to update profile");
        }

        toast.success(result.message);
        if (result.data?.pointsAwarded) {
          void confetti({
            particleCount: 120,
            spread: 80,
            origin: { y: 0.7 },
            disableForReducedMotion: true,
          });
        }
        router.replace(`/profile/${session?.user.id}`);
        router.refresh();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Something went wrong",
        );
      }
    });
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-8 rounded-xl border border-border bg-surface p-5 shadow-card sm:p-6"
      >
        {missingBio || missingLinks.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-brandSoft p-4 text-sm text-textPrimary">
            <p>Fill the gaps with the school and links from your application.</p>
            <Button
              type="button"
              variant="outline"
              onClick={fillFromApplication}
              disabled={isPending}
            >
              Fill from application
            </Button>
          </div>
        ) : !initialData && (prefill.bio || prefill.integrations.length > 0) ? (
          <p className="rounded-lg bg-brandSoft p-4 text-sm text-textPrimary">
            We started this with details from your application. Edit or remove
            anything. Nothing is public until you save.
          </p>
        ) : null}

        <FormItem>
          <FormLabel>Display name (unchangeable)</FormLabel>
          <Input value={session?.user?.name?.split(" ")[0] || ""} disabled />
        </FormItem>

        {/* Bio Section */}
        <FormField
          control={form.control}
          name="bio"
          render={({ field }) => (
            <FormItem className="relative">
              <FormLabel>Bio</FormLabel>
              <FormControl>
                <Textarea
                  {...field}
                  placeholder="Tell others about yourself..."
                  className="min-h-[150px] resize-y"
                  value={field.value || ""}
                  disabled={isPending}
                />
              </FormControl>
              <FormDescription>
                A brief introduction about yourself. Max 500 characters.
              </FormDescription>
              <FormMessage />
              <p
                className={`text-sm ${field.value?.length && field.value.length > 500 ? "text-destructive" : "text-textSecondary"}`}
              >
                {field.value?.length || 0}/500
              </p>
            </FormItem>
          )}
        />

        {/* Hobbies Section */}
        <FormField
          control={form.control}
          name="hobbies"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Hobbies & Interests</FormLabel>
              <FormControl>
                <HobbiesSelect
                  value={field.value}
                  onChange={field.onChange}
                  disabled={isPending}
                />
              </FormControl>
              <FormDescription>
                There are lots of options, including niche ones like collecting,
                Pokemon and anime. Search the list, pick up to 5, or type your
                own.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Skills Section */}
        <FormField
          control={form.control}
          name="skills"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Skills & Tech Stack</FormLabel>
              <FormControl>
                <SkillsSelect
                  value={field.value}
                  onChange={field.onChange}
                  disabled={isPending}
                />
              </FormControl>
              <FormDescription>
                Select up to 8 technologies you work with. Helps others find
                collaborators!
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Ask Me About Section */}
        <FormField
          control={form.control}
          name="askMeAbout"
          render={({ field }) => (
            <FormItem className="relative">
              <FormLabel>Ask Me About...</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  placeholder="e.g., Building AI apps, competitive programming, my startup idea..."
                  value={field.value || ""}
                  disabled={isPending}
                />
              </FormControl>
              <FormDescription>
                A fun conversation starter! What do you love talking about? Max
                100 characters.
              </FormDescription>
              <FormMessage />
              <p
                className={`text-sm ${field.value?.length && field.value.length > 100 ? "text-destructive" : "text-textSecondary"}`}
              >
                {field.value?.length || 0}/100
              </p>
            </FormItem>
          )}
        />

        {/* Social Integrations Section */}
        <ProfileIntegrations
          control={form.control}
          fieldArray={integrationFields}
          isPending={isPending}
        />

        {canEarn && (
          <p aria-live="polite" className="text-sm font-medium text-textPrimary">
            {missing
              ? `Add ${missing} to get ${PROFILE_COMPLETE_POINTS} points.`
              : `All filled in. Save to get your ${PROFILE_COMPLETE_POINTS} points.`}
          </p>
        )}

        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? "Saving..." : "Save profile"}
        </Button>
      </form>
    </Form>
  );
}
