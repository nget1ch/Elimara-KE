import { type ReactNode, useId } from "react";
import { RequestError } from "@/components/api/request-state";
import { Badge } from "@/components/ui/badge";
import { statusLabels } from "@/lib/api/leadership";

export function StatusBadge({ status }: { status: keyof typeof statusLabels }) {
  const done = status === "CLOSED" || status === "DONE" || status === "CANCELLED";
  return <Badge variant={done ? "outline" : "default"}>{statusLabels[status]}</Badge>;
}

export function TextField({
  label,
  value,
  onChange,
  maxLength,
  hint,
  rows = 3,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  hint?: string;
  rows?: number;
  required?: boolean;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      {hint && (
        <p className="text-xs text-muted-foreground" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      <textarea
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="w-full rounded-md border bg-background p-2 text-sm"
        id={id}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        rows={rows}
        value={value}
      />
      <p className="text-right text-xs text-muted-foreground">
        {value.length} / {maxLength}
      </p>
    </div>
  );
}

export function InputField({
  label,
  value,
  onChange,
  type = "text",
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "date";
  maxLength?: number;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <input
        className="h-9 w-full rounded-md border bg-background px-2 text-sm"
        id={id}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        type={type}
        value={value}
      />
    </div>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
  placeholder: string;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <select
        className="h-9 w-full rounded-md border bg-background px-2 text-sm"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A date or timestamp as `YYYY-MM-DD`, the format the API uses for dates. */
export const day = (value: string | null) => (value ? value.slice(0, 10) : "No date");

export function Timeline({
  label,
  items,
}: {
  label: string;
  items: ReadonlyArray<{ id: string; heading: string; body: string | null; at: string }>;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-label={label} className="space-y-2">
      <h4 className="text-sm font-semibold">{label}</h4>
      <ol className="space-y-2">
        {items.map((item) => (
          <li className="rounded-md border p-3 text-sm" key={item.id}>
            <p className="font-medium">
              {item.heading} <span className="text-xs text-muted-foreground">{day(item.at)}</span>
            </p>
            {item.body && <p className="mt-1 whitespace-pre-wrap">{item.body}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function MutationError({ error }: { error: Error | null }) {
  return error ? <RequestError error={error} /> : null;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3">
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
    </section>
  );
}
