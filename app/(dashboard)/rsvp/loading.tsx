import { Skeleton } from "@/components/ui/skeleton";
import PageWrapper from "@/components/PageWrapper";

export default function Loading() {
  return (
    <PageWrapper>
      <div className="flex max-w-3xl flex-col gap-6 md:gap-8">
        <div className="space-y-1.5">
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-4 w-[32rem] max-w-full" />
        </div>

        <div className="space-y-8 rounded-2xl border border-border bg-surface p-6 shadow-card md:p-8">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>

          <Skeleton className="h-11 w-40" />
        </div>
      </div>
    </PageWrapper>
  );
}
