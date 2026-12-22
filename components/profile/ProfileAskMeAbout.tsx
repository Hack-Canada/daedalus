interface ProfileAskMeAboutProps {
  topic: string;
}

export function ProfileAskMeAbout({ topic }: ProfileAskMeAboutProps) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-card">
      <h2 className="text-base font-semibold text-textPrimary">Ask me about</h2>
      <p className="mt-2 text-[15px] text-textSecondary">{topic}</p>
    </section>
  );
}
