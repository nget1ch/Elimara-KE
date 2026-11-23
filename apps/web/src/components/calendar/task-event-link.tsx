import { useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { deviceToday } from "@/components/dashboard/use-academic-period-selection";
import { calendarPermissions, schoolScope, useCalendarEvents } from "@/lib/api/calendar";
import { Choice, eventWhen } from "./calendar-shared";

/**
 * Stage 1 task links to calendar events (TD-9 Stage 4d). A task exposes only the event's id, so
 * a title is shown only when the viewer can read that event in the whole-school calendar; any
 * other link shows "Linked to a calendar event". Only accessible, non-cancelled whole-school
 * events are offered for linking. The server checks every link again.
 */

export const inaccessibleLinkLabel = "Linked to a calendar event";

export function useCanReadSchoolCalendar() {
  const { school } = useAuth();
  return Boolean(school?.permissions.includes(calendarPermissions.read));
}

/** Upcoming, non-cancelled whole-school events the viewer may link a task to. */
function useLinkableEvents(enabled: boolean) {
  const [today] = useState(() => deviceToday());
  const query = useCalendarEvents(schoolScope, { from: today, limit: 100 }, enabled);
  return {
    query,
    events: (query.data?.data ?? []).filter((event) => event.status !== "CANCELLED"),
  };
}

export function TaskEventLinkSelect({
  value,
  onChange,
}: {
  /** The linked event id, or "" for no link. */
  value: string;
  onChange: (value: string) => void;
}) {
  const { query, events } = useLinkableEvents(true);
  const options = events.map((event) => ({
    value: event.id,
    label: `${event.title} (${eventWhen(event)})`,
  }));
  if (value && !options.some((option) => option.value === value)) {
    options.unshift({ value, label: "Current linked event" });
  }
  return (
    <div className="space-y-1">
      <Choice
        label="Calendar event (optional)"
        onChange={onChange}
        options={options}
        placeholder="No linked event"
        value={value}
      />
      {query.isError && (
        <p className="text-xs text-muted-foreground" role="status">
          Calendar events could not be loaded; the task can still be saved without a link.
        </p>
      )}
    </div>
  );
}

/** The linked event's title when the viewer can read it, otherwise the neutral label. */
export function TaskEventLinkLabel({ eventId }: { eventId: string }) {
  const canRead = useCanReadSchoolCalendar();
  const events = useCalendarEvents(schoolScope, { limit: 100 }, canRead);
  const event = canRead ? events.data?.data.find((row) => row.id === eventId) : undefined;
  return (
    <p className="text-sm" data-testid="task-event-link">
      {event ? `Linked event: ${event.title} (${eventWhen(event)})` : inaccessibleLinkLabel}
    </p>
  );
}
