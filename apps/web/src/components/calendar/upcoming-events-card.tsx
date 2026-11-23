import { useState } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { deviceToday } from "@/components/dashboard/use-academic-period-selection";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { calendarPermissions, schoolScope, useCalendarEvents } from "@/lib/api/calendar";
import { CalendarError, CalendarStatusBadge, eventWhen } from "./calendar-shared";

const shown = 5;

/**
 * Read-only upcoming whole-school events for the Headteacher and Deputy dashboards. It needs a
 * school-wide `calendar.read` and reads the school scope only (never a branch). It has no
 * actions: drafting, confirming and cancelling happen on the shared calendar page.
 */
export function UpcomingEventsCard() {
  const { school } = useAuth();
  const canRead = Boolean(school?.permissions.includes(calendarPermissions.read));
  const [today] = useState(() => deviceToday());
  const events = useCalendarEvents(schoolScope, { from: today, limit: 20 }, canRead);
  if (!canRead) return null;
  const upcoming = (events.data?.data ?? []).filter((event) => event.status !== "CANCELLED");

  return (
    <Card data-testid="upcoming-events-card">
      <CardHeader>
        <CardTitle className="text-base">Upcoming school events</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {events.isError ? (
          <div className="space-y-2">
            <CalendarError error={events.error} />
            <Button onClick={() => void events.refetch()} size="sm" type="button" variant="outline">
              Retry events
            </Button>
          </div>
        ) : events.isPending ? (
          <p className="text-sm text-muted-foreground" role="status">
            Loading events...
          </p>
        ) : upcoming.length === 0 ? (
          <p className="text-sm text-muted-foreground">No upcoming whole-school events.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {upcoming.slice(0, shown).map((event) => (
              <li className="flex flex-wrap items-center gap-2" key={event.id}>
                <span className="font-medium">{event.title}</span>
                <span className="text-muted-foreground">{eventWhen(event)}</span>
                <CalendarStatusBadge status={event.status} />
              </li>
            ))}
          </ul>
        )}
        <Link
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          to="/calendar"
        >
          Open the school calendar
        </Link>
      </CardContent>
    </Card>
  );
}
