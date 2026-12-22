interface ProfileHobbiesProps {
  hobbies: string;
}

export function ProfileHobbies({ hobbies }: ProfileHobbiesProps) {
  const hobbiesList = hobbies
    .split(",")
    .map((hobby) => hobby.trim())
    .filter(Boolean);

  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-card">
      <h2 className="text-base font-semibold text-textPrimary">Interests</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {hobbiesList.map((hobby) => (
          <span
            key={hobby}
            className="rounded-full border border-border bg-backgroundMuted px-3 py-1 text-sm font-medium text-textPrimary"
          >
            {hobby}
          </span>
        ))}
      </div>
    </section>
  );
}
