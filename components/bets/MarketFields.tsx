import { cn } from "@/lib/utils";
import { field, fieldLabel } from "@/components/beaver/styles";

/** The inputs that make up a market. Read them back with readMarketFields(). */
export function MarketFields({
  question,
  description,
  withClose,
}: {
  question?: string;
  description?: string | null;
  /** Adds the closing time, which only organizers set. */
  withClose?: boolean;
}) {
  return (
    <>
      <label className="block space-y-1.5">
        <span className={fieldLabel}>Question</span>
        <input
          name="question"
          defaultValue={question}
          placeholder="Will the closing demo run over time?"
          minLength={8}
          maxLength={140}
          required
          className={field}
        />
      </label>
      <label className="block space-y-1.5">
        <span className={fieldLabel}>How it gets decided (optional)</span>
        <textarea
          name="description"
          defaultValue={description ?? undefined}
          maxLength={500}
          rows={3}
          className={cn(field, "h-auto py-3")}
        />
      </label>
      {withClose && (
        <label className="block space-y-1.5">
          <span className={fieldLabel}>Betting closes (optional)</span>
          <input name="closesAt" type="datetime-local" className={field} />
        </label>
      )}
    </>
  );
}

export function readMarketFields(form: HTMLFormElement) {
  const data = new FormData(form);
  const closesAt = String(data.get("closesAt") || "");
  return {
    question: String(data.get("question")),
    description: String(data.get("description")),
    closesAt: closesAt ? new Date(closesAt).toISOString() : undefined,
  };
}
