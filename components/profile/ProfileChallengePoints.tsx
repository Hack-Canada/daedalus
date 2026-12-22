interface ProfileChallengePointsProps {
  points: number;
  completedCount: number;
}

export function ProfileChallengePoints({
  points,
  completedCount,
}: ProfileChallengePointsProps) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-card">
      <h2 className="text-base font-semibold text-textPrimary">
        Challenge points
      </h2>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-textPrimary">
        {points}
      </p>
      <p className="mt-1 text-sm text-textSecondary">
        {completedCount} {completedCount === 1 ? "challenge" : "challenges"}{" "}
        completed
      </p>
    </section>
  );
}
