import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type CalendarEvent,
  type CalendarEventFields,
  type CalendarScope,
  calendarCategories,
  calendarControls,
  categoryLabels,
  eventFieldsProblem,
  useCreateCalendarEvent,
  useUpdateCalendarEvent,
} from "@/lib/api/calendar";
import { CalendarError, Choice, Field } from "./calendar-shared";

const fieldsOf = (event: CalendarEvent | null, today: string): CalendarEventFields => ({
  category: event?.category ?? "ACADEMIC",
  title: event?.title ?? "",
  startsOn: event?.startsOn ?? today,
  endsOn: event?.endsOn ?? today,
  startsAt: event?.startsAt ?? null,
  endsAt: event?.endsAt ?? null,
  location: event?.location ?? null,
});

/** Only the fields that differ from the stored event, as the PATCH route expects. */
function changedFields(before: CalendarEventFields, after: CalendarEventFields) {
  const patch: Partial<CalendarEventFields> = {};
  for (const key of Object.keys(after) as Array<keyof CalendarEventFields>) {
    if (after[key] !== before[key]) Object.assign(patch, { [key]: after[key] });
  }
  return patch;
}

/**
 * Creates a draft event, or edits an existing one. New events are always drafts. A cancelled
 * event cannot be edited. A `calendar.manage` holder without `calendar.confirm` is warned that
 * saving a confirmed event returns it to draft. The server applies every rule again.
 */
export function EventForm({
  scope,
  event,
  permissions,
  today,
  onSaved,
  onDiscard,
}: {
  scope: CalendarScope;
  event: CalendarEvent | null;
  permissions: readonly string[];
  today: string;
  onSaved: (event: CalendarEvent) => void;
  onDiscard: () => void;
}) {
  const initial = fieldsOf(event, today);
  const [category, setCategory] = useState<string>(initial.category);
  const [title, setTitle] = useState(initial.title);
  const [startsOn, setStartsOn] = useState(initial.startsOn);
  const [endsOn, setEndsOn] = useState(initial.endsOn);
  const [startsAt, setStartsAt] = useState(initial.startsAt ?? "");
  const [endsAt, setEndsAt] = useState(initial.endsAt ?? "");
  const [location, setLocation] = useState(initial.location ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const create = useCreateCalendarEvent(scope);
  const update = useUpdateCalendarEvent(scope);
  const controls = calendarControls(event?.status ?? null, permissions);

  if (event && !controls.canEdit) {
    return (
      <p className="text-sm text-muted-foreground">
        {event.status === "CANCELLED"
          ? "Cancelled events are final and cannot be edited."
          : "Your permissions in this scope do not allow editing this event."}
      </p>
    );
  }
  if (!event && !controls.canCreate) {
    return (
      <p className="text-sm text-muted-foreground">
        Creating events needs calendar.manage in this scope.
      </p>
    );
  }

  const pending = create.isPending || update.isPending;
  const submit = () => {
    const fields: CalendarEventFields = {
      category: category as CalendarEventFields["category"],
      title: title.trim(),
      startsOn,
      endsOn,
      startsAt: startsAt || null,
      endsAt: endsAt || null,
      location: location.trim() || null,
    };
    const found = eventFieldsProblem(fields);
    setProblem(found);
    if (found) return;
    if (!event) {
      create.mutate(fields, { onSuccess: onSaved });
      return;
    }
    const patch = changedFields(initial, fields);
    if (Object.keys(patch).length === 0) {
      setProblem("Nothing has changed.");
      return;
    }
    update.mutate({ eventId: event.id, patch }, { onSuccess: onSaved });
  };

  return (
    <form
      aria-label={event ? "Edit event" : "New draft event"}
      className="space-y-3"
      onSubmit={(formEvent) => {
        formEvent.preventDefault();
        submit();
      }}
    >
      {!event && (
        <p className="text-sm text-muted-foreground">
          New events are saved as drafts. A holder of calendar.confirm confirms them.
        </p>
      )}
      {controls.editReturnsToDraft && (
        <p
          className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
          data-testid="returns-to-draft-warning"
        >
          This event is confirmed. Saving changes returns it to Draft, and it must be confirmed
          again by someone with calendar.confirm.
        </p>
      )}
      <Choice
        label="Category"
        onChange={setCategory}
        options={calendarCategories.map((value) => ({ value, label: categoryLabels[value] }))}
        value={category}
      />
      <Field label="Title" maxLength={120} onChange={setTitle} value={title} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Start date" onChange={setStartsOn} type="date" value={startsOn} />
        <Field label="End date" onChange={setEndsOn} type="date" value={endsOn} />
        <Field label="Start time (optional)" onChange={setStartsAt} type="time" value={startsAt} />
        <Field label="End time (optional)" onChange={setEndsAt} type="time" value={endsAt} />
      </div>
      <Field label="Location (optional)" maxLength={120} onChange={setLocation} value={location} />
      {problem && (
        <p className="text-sm text-destructive" role="alert">
          {problem}
        </p>
      )}
      <CalendarError error={create.error ?? update.error} />
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} type="submit">
          {event ? "Save changes" : "Save draft"}
        </Button>
        <Button onClick={onDiscard} type="button" variant="ghost">
          Discard
        </Button>
      </div>
    </form>
  );
}
