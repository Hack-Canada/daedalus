import { cn } from "@/lib/utils";

type Props = {
  /** Mono breadcrumb over the title, like "MISSIONS / ACTIVE". */
  crumb?: string;
  title: string;
  lede?: string;
  points?: number;
  /** Buttons and pills on the right of the header. */
  actions?: React.ReactNode;
  /** Sits under the header edge to edge, such as a success notice. */
  notice?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
};

export function PointsTile({ points }: { points: number }) {
  return (
    <div className="bg-bv-soft rounded-xl px-4 py-2 text-center max-lg:hidden">
      <p className="font-data text-bv-deep text-[10px] font-medium">
        Your points
      </p>
      <p className="text-bv-text text-2xl leading-tight font-bold tabular-nums">
        {points.toLocaleString("en-CA")}
      </p>
    </div>
  );
}

/** Page frame for every Beaver Games screen: header strip, then content. */
export function BeaverPage({
  crumb,
  title,
  lede,
  points,
  actions,
  notice,
  children,
  className,
}: Props) {
  return (
    <div className="beaver bg-bv-page min-h-[calc(100dvh-4rem)] lg:min-h-dvh">
      <header className="border-bv-line border-b">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-x-8 gap-y-4 px-4 py-5 sm:px-6 lg:px-8">
          <div className="min-w-0">
            {crumb && (
              <p className="font-data text-bv-link text-[11px] font-medium">
                {crumb}
              </p>
            )}
            <h1 className="text-bv-blue mt-1 text-[28px] leading-tight font-bold text-balance sm:text-[32px]">
              {title}
            </h1>
            {lede && (
              <p className="text-bv-muted mt-1 max-w-[70ch] text-sm">{lede}</p>
            )}
          </div>
          {(points != null || actions) && (
            <div className="flex flex-wrap items-center gap-3">
              {points != null && <PointsTile points={points} />}
              {actions}
            </div>
          )}
        </div>
      </header>
      {notice}
      <div
        className={cn(
          "mx-auto flex w-full max-w-[1280px] flex-col gap-5 px-4 pt-5 pb-16 sm:px-6 lg:px-8",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** Empty lists say what goes here and what to do next. */
export function EmptyNote({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="border-bv-line flex flex-col items-center rounded-[14px] border-2 border-dashed px-6 py-12 text-center">
      <p className="text-bv-text text-lg font-semibold">{title}</p>
      <p className="text-bv-muted mt-1 max-w-[52ch] text-sm">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
