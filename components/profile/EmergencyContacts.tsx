interface EmergencyContactsProps {
  contact: {
    name: string;
    phone: string;
    relation: string;
  };
}

function formatPhoneNumber(phone: string) {
  const match = phone.replace(/\D/g, "").match(/^(\d{3})(\d{3})(\d{4})$/);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : phone;
}

export function EmergencyContacts({ contact }: EmergencyContactsProps) {
  return (
    <section
      className="rounded-2xl border border-border bg-surface p-6"
      aria-labelledby="emergency-contact-heading"
    >
      <h2
        id="emergency-contact-heading"
        className="text-lg font-bold text-textPrimary"
      >
        Emergency contact
      </h2>
      <p className="mt-1 text-sm text-textMuted">Only organizers can see this.</p>
      <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-4">
        <div>
          <dt className="text-sm text-textMuted">Name</dt>
          <dd className="font-medium text-textPrimary">{contact.name}</dd>
        </div>
        <div>
          <dt className="text-sm text-textMuted">Relationship</dt>
          <dd className="font-medium text-textPrimary">{contact.relation}</dd>
        </div>
        <div>
          <dt className="text-sm text-textMuted">Phone</dt>
          <dd>
            <a
              href={`tel:${contact.phone}`}
              className="font-medium text-primary underline underline-offset-4"
            >
              {formatPhoneNumber(contact.phone)}
            </a>
          </dd>
        </div>
      </dl>
    </section>
  );
}
