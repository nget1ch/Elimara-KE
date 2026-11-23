import { useState } from "react";
import { useAuth } from "@/app/auth-provider";
import {
  CalendarError,
  CalendarStatusBadge,
  Choice,
  eventWhen,
  Field,
  groupByMonth,
} from "@/components/calendar/calendar-shared";
import { CalendarTimeline } from "@/components/calendar/calendar-timeline";
import { EventDetailsSheet } from "@/components/calendar/event-details";
import { EventForm } from "@/components/calendar/event-form";
import {
  deviceToday,
  useAcademicPeriodSelection,
} from "@/components/dashboard/use-academic-period-selection";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { UnauthorizedState } from "@/components/ui/data-states";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  availableCalendarScopes,
  type CalendarCategory,
  type CalendarStatus,
  calendarCategories,
  calendarControls,
  calendarStatuses,
  calendarStatusLabels,
  categoryLabels,
  scopeKey,
  useCalendarBranches,
  useCalendarEvents,
} from "@/lib/api/calendar";

const pageSize = 100;

/**
 * The shared school calendar (TD-9 Stage 4d), used by the Headteacher, the Deputy and any other
 * holder of `calendar.read`. Scopes are exact: the whole-school calendar needs a school-wide
 * `calendar.read`; each branch calendar needs a grant on that branch, as reported by branch
 * discovery. Controls follow the selected scope's permissions only, and the server authorizes
 * every request again. There is no delete action and no history view.
 */
export function CalendarPage() {
  const { school } = useAuth();
  const schoolPermissions = school?.permissions ?? [];
  const [today] = useState(() => deviceToday());
  const branches = useCalendarBranches();
  const scopes = availableCalendarScopes(schoolPermissions, branches.data ?? []);
  const [chosenScope, setChosenScope] = useState<string | null>(null);
  const active = scopes.find((option) => scopeKey(option.scope) === chosenScope) ?? scopes[0];

  const [from, setFrom] = useState(today);
  const [to, setTo] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const academicPeriod = useAcademicPeriodSelection(
    schoolPermissions.includes("academics.configuration.read"),
  );

  const rangeProblem =
    from && to && from > to ? "The start of the range must be on or before its end." : null;
  const events = useCalendarEvents(
    active?.scope ?? { kind: "school" },
    {
      from: from || undefined,
      to: to || undefined,
      category: (category || undefined) as CalendarCategory | undefined,
      status: (status || undefined) as CalendarStatus | undefined,
      limit: pageSize,
      offset,
    },
    Boolean(active) && !rangeProblem,
  );

  if (!active) {
    if (branches.isPending) {
      return (
        <p className="p-6 text-center text-sm text-muted-foreground" role="status">
          Loading calendar access...
        </p>
      );
    }
    if (branches.isError) {
      return (
        <div className="space-y-3">
          <CalendarError error={branches.error} />
          <Button onClick={() => void branches.refetch()} type="button" variant="outline">
            Retry
          </Button>
        </div>
      );
    }
    return (
      <UnauthorizedState
        description="The server-returned permissions include calendar.read neither school-wide nor on any branch."
        title="School calendar unavailable"
      />
    );
  }

  const controls = calendarControls(null, active.permissions);
  const rows = events.data?.data ?? [];
  const total = events.data?.meta.total ?? 0;
  const selected = rows.find((event) => event.id === selectedId) ?? null;
  const resetPaging =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setOffset(0);
    };

  return (
    <div className="space-y-6">
      <PageHeader
        actions={
          controls.canCreate && (
            <Button onClick={() => setCreating(true)} type="button">
              New draft event
            </Button>
          )
        }
        description="School events and their preparation checklists. Drafts are prepared with calendar.manage; only calendar.confirm confirms or cancels them."
        eyebrow={<p className="text-sm font-medium text-primary">Calendar</p>}
        title="School calendar"
      />

      <Card className="shadow-none">
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          {scopes.length > 1 ? (
            <Choice
              label="Calendar"
              onChange={(value) => {
                setChosenScope(value);
                setOffset(0);
                setSelectedId(null);
              }}
              options={scopes.map((option) => ({
                value: scopeKey(option.scope),
                label: option.label,
              }))}
              value={scopeKey(active.scope)}
            />
          ) : (
            <div className="space-y-1 text-sm">
              <p className="font-medium">Calendar</p>
              <p className="text-muted-foreground" data-testid="single-scope">
                {active.label}
              </p>
            </div>
          )}
          <Field label="From" onChange={resetPaging(setFrom)} type="date" value={from} />
          <Field label="To" onChange={resetPaging(setTo)} type="date" value={to} />
          <Choice
            label="Category"
            onChange={resetPaging(setCategory)}
            options={calendarCategories.map((value) => ({ value, label: categoryLabels[value] }))}
            placeholder="All categories"
            value={category}
          />
          <Choice
            label="Status"
            onChange={resetPaging(setStatus)}
            options={calendarStatuses.map((value) => ({
              value,
              label: calendarStatusLabels[value],
            }))}
            placeholder="All statuses"
            value={status}
          />
        </CardContent>
      </Card>
      {branches.isError && (
        <div className="space-y-2" data-testid="branch-discovery-error">
          <p className="text-sm text-muted-foreground">
            Branch calendars could not be loaded. The calendars below are still available.
          </p>
          <Button onClick={() => void branches.refetch()} size="sm" type="button" variant="outline">
            Retry branch calendars
          </Button>
        </div>
      )}

      <section aria-label="Events" className="space-y-4">
        {rangeProblem ? (
          <p className="text-sm text-destructive" role="alert">
            {rangeProblem}
          </p>
        ) : events.isError ? (
          <div className="space-y-2">
            <CalendarError error={events.error} />
            <Button onClick={() => void events.refetch()} type="button" variant="outline">
              Retry events
            </Button>
          </div>
        ) : events.isPending ? (
          <p className="text-sm text-muted-foreground" role="status">
            Loading events...
          </p>
        ) : rows.length === 0 ? (
          <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">
            No events match these filters.
          </p>
        ) : (
          groupByMonth(rows).map((group) => (
            <section aria-label={group.label} className="space-y-2" key={group.month}>
              <h3 className="text-base font-semibold">{group.label}</h3>
              <ul className="divide-y rounded-md border">
                {group.events.map((event) => (
                  <li className="flex flex-wrap items-center gap-3 p-3 text-sm" key={event.id}>
                    <span className="font-medium">{event.title}</span>
                    <span className="text-muted-foreground">
                      {categoryLabels[event.category]} · {eventWhen(event)}
                    </span>
                    <CalendarStatusBadge status={event.status} />
                    <Button
                      aria-label={`Open ${event.title}`}
                      className="ml-auto"
                      onClick={() => setSelectedId(event.id)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Details
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        {total > pageSize && (
          <div className="flex items-center gap-2 text-sm">
            <Button
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - pageSize))}
              size="sm"
              type="button"
              variant="outline"
            >
              Previous
            </Button>
            <span>
              {offset + 1}–{Math.min(offset + pageSize, total)} of {total}
            </span>
            <Button
              disabled={offset + pageSize >= total}
              onClick={() => setOffset(offset + pageSize)}
              size="sm"
              type="button"
              variant="outline"
            >
              Next
            </Button>
          </div>
        )}
      </section>

      <CalendarTimeline
        academicPeriod={academicPeriod}
        schoolPermissions={schoolPermissions}
        scope={active.scope}
        scopePermissions={active.permissions}
      />

      <EventDetailsSheet
        event={selected}
        key={`${scopeKey(active.scope)}:${selectedId ?? ""}`}
        missing={Boolean(selectedId) && !selected && !events.isFetching}
        onClose={() => setSelectedId(null)}
        permissions={active.permissions}
        scope={active.scope}
        today={today}
      />

      <Sheet onOpenChange={setCreating} open={creating}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl" side="right">
          <div className="space-y-4">
            <div className="space-y-1 pr-8">
              <SheetTitle>New draft event</SheetTitle>
              <SheetDescription>{active.label}</SheetDescription>
            </div>
            <EventForm
              event={null}
              onDiscard={() => setCreating(false)}
              onSaved={(event) => {
                setCreating(false);
                setSelectedId(event.id);
              }}
              permissions={active.permissions}
              scope={active.scope}
              today={today}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
