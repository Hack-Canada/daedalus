"use client";

import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export { Dialog, DialogTrigger };

/** Dialogs render outside the page, so they need the Beaver Games scope again. */
export function BeaverDialogContent({
  title,
  description,
  hideHeader,
  className,
  children,
  ...props
}: React.ComponentProps<typeof DialogContent> & {
  title: string;
  description?: string;
  hideHeader?: boolean;
}) {
  return (
    <DialogContent
      className={cn(
        "beaver border-bv-line gap-4 rounded-2xl p-6 shadow-[0_8px_32px_rgb(31_41_56/0.16)] sm:max-w-[454px] sm:rounded-2xl [&>*]:min-w-0",
        className,
      )}
      {...(description ? {} : { "aria-describedby": undefined })}
      {...props}
    >
      <div className={cn("space-y-1 pr-6", hideHeader && "sr-only")}>
        <DialogTitle className="text-xl leading-snug font-bold tracking-normal">
          {title}
        </DialogTitle>
        {description && (
          <DialogDescription className="text-bv-muted">
            {description}
          </DialogDescription>
        )}
      </div>
      {children}
    </DialogContent>
  );
}
