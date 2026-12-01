import { useId } from "react";
import { Badge } from "@/components/ui/badge";
import {
  type CalendarEvent,
  type CalendarStatus,
  calendarStatusLabels,
  categoryLabels,
} from "@/lib/api/calendar";
import { ApiClientError } from "@/lib/api/client";

/** Dates are compared as `YYYY-MM-DD` strings and shown without any timezone conversion. */
export function monthLabel(month: string): string {
  const [year, value] = month.split("-").map(Number);
  if (!year || !value) return month;
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, value - 1, 1)));
}

export function groupByMonth(events: readonly CalendarEvent[]) {
  const groups = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const month = event.startsOn.slice(0, 7);
    groups.set(month, [...(groups.get(month) ?? []), event]);
  }
  return [...groups.entries()].map(([month, items]) => ({
    month,
    label: monthLabel(month),
    events: items,
  }));
}

export function eventWhen(
  event: Pick<CalendarEvent, "startsOn" | "endsOn" | "startsAt" | "endsAt">,
) {
  const dates =
    event.endsOn === event.startsOn ? event.startsOn : `${event.startsOn} to ${event.endsOn}`;
  if (!event.startsAt) return dates;
  return `${dates}, ${event.startsAt}${event.endsAt ? `–${event.endsAt}` : ""}`;
}

export function CalendarStatusBadge({ status }: { status: CalendarStatus }) {
  return (
    <Badge
      variant={status === "CONFIRMED" ? "default" : status === "DRAFT" ? "secondary" : "outline"}
    >
      {calendarStatusLabels[status]}
    </Badge>
  );
}

export function CategoryText({ event }: { event: Pick<CalendarEvent, "category"> }) {
  return <span className="text-muted-foreground">{categoryLabels[event.category]}</span>;
}

/**
 * A calendar request error. 403, 404 and 409 get their own explanation; validation issues from
 * the server are listed. Nothing here assumes the action was allowed.
 */
export function CalendarError({ error }: { error: Error | null }) {
  if (!error) return null;
  const api = error instanceof ApiClientError ? error : null;
  const explanation =
    api?.status === 403
      ? "Your permissions in this calendar scope do not allow this."
      : api?.status === 404
        ? "This event is not available in this calendar scope. It may have been moved or the scope changed."
        : api?.status === 409
          ? "This event changed since it was shown. The latest status has been reloaded."
          : null;
  return (
    <div
      className="space-y-1 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
      role="alert"
    >
      {explanation && <p className="font-medium">{explanation}</p>}
      <p>{api ? api.message : "The request could not be completed. Try again."}</p>
      {api && api.issues.length > 0 && (
        <ul className="list-disc pl-5">
          {api.issues.map((issue) => (
            <li key={`${issue.path ?? ""}:${issue.message ?? ""}`}>{issue.message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const control =
  "h-9 w-full rounded-md border bg-background px-2 text-sm disabled:cursor-not-allowed disabled:opacity-60";

export function Field({
  label,
  value,
  onChange,
  type = "text",
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "date" | "time";
  maxLength?: number;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <input
        className={control}
        id={id}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        type={type}
        value={value}
      />
    </div>
  );
}

export function Choice({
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
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <select
        className={control}
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
