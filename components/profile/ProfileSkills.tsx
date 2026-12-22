interface ProfileSkillsProps {
  skills: string[];
}

export function ProfileSkills({ skills }: ProfileSkillsProps) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-card">
      <h2 className="text-base font-semibold text-textPrimary">Skills</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {skills.map((skill) => (
          <span
            key={skill}
            className="rounded-full border border-border bg-backgroundMuted px-3 py-1 text-sm font-medium text-textPrimary"
          >
            {skill}
          </span>
        ))}
      </div>
    </section>
  );
}
