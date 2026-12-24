import { Skeleton } from "@/components/ui/skeleton";
import PageWrapper from "@/components/PageWrapper";

export default function Loading() {
  return (
    <PageWrapper>
      <Skeleton className="h-[460px] w-full rounded-3xl" />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-14">
        <Skeleton className="h-72 w-full lg:order-2" />
        <Skeleton className="h-56 w-full" />
      </div>
    </PageWrapper>
  );
}
