"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSession } from "next-auth/react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";

import { type ApiResponse } from "@/types/api";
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
}

export function ProfileForm({ initialData }: ProfileFormProps) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const { data: session } = useSession();

  const defaultValues = {
    bio: initialData?.bio || "",
    hobbies: initialData?.hobbies || "",
    skills: initialData?.skills || [],
    askMeAbout: initialData?.askMeAbout || "",
    integrations: initialData?.integrations || [],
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

  const onSubmit = async (data: ProfileFormData) => {
    console.log(form.getValues());
    console.log(defaultValues);

    if (JSON.stringify(form.getValues()) === JSON.stringify(defaultValues)) {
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

        const result = (await res.json()) as ApiResponse;

        if (!result.success) {
          if (res.status === 422 && result.error) {
            // Handle validation errors from server
            form.setError("root", { message: result.error });
            return;
          }

          // If rate limited, disable form temporarily
          if (res.status === 429) {
            form.reset(form.getValues());
            setTimeout(() => form.clearErrors(), 60000); // 1 minute
            return;
          }

          throw new Error(result.error || "Failed to update profile");
        }

        toast.success(result.message);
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
                Select up to 5 hobbies/interests, or type your own.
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
          fieldArray={useFieldArray({
            control: form.control,
            name: "integrations",
          })}
          isPending={isPending}
        />

        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? "Saving..." : "Save Changes"}
        </Button>
      </form>
    </Form>
  );
}
