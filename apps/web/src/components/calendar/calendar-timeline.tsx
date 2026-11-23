import type { ReactNode } from "react";
import { useTermAssessments } from "@/components/dashboard/deputy-academic-supervision";
import type { AcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { type CalendarScope, calendarPermissions, useCalendarEvents } from "@/lib/api/calendar";
import { CalendarError, CalendarStatusBadge, Choice, eventWhen } from "./calendar-shared";

function Lane({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2" data-testid={testId}>
      <h4 className="text-sm font-semibold">{title}</h4>
      {children}
    </section>
  );
}

const muted = (text: string) => <p className="text-sm text-muted-foreground">{text}</p>;

function Failure({
  error,
  onRetry,
  label,
}: {
  error: Error | null;
  onRetry: () => void;
  label: string;
}) {
  return (
    <div className="space-y-2">
      <CalendarError error={error} />
      <Button onClick={onRetry} size="sm" type="button" variant="outline">
        {label}
      </Button>
    </div>
  );
}

/**
 * A read-only overview of one term: its dates, its assessment dates and calendar events in the
 * chosen scope. Each lane has its own permission, loading and error state, so one lane failing or
 * being unavailable never hides another. Nothing here changes terms, assessments or the timetable.
 */
export function CalendarTimeline({
  academicPeriod,
  schoolPermissions,
  scope,
  scopePermissions,
}: {
  academicPeriod: AcademicPeriodSelection;
  schoolPermissions: readonly string[];
  scope: CalendarScope | null;
  scopePermissions: readonly string[];
}) {
  const canReadTerms = schoolPermissions.includes("academics.configuration.read");
  const canReadAssessments = canReadTerms && schoolPermissions.includes("assessments.read");
  const canReadEvents = Boolean(scope) && scopePermissions.includes(calendarPermissions.read);
  const term = academicPeriod.selectedTerm;
  const range =
    term?.startsOn && term.endsOn ? { from: term.startsOn, to: term.endsOn } : undefined;

  const assessments = useTermAssessments(academicPeriod, canReadAssessments);
  const events = useCalendarEvents(
    scope ?? { kind: "school" },
    { ...range, limit: 100 },
    canReadEvents && Boolean(range),
  );

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-5 p-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold">Term overview</h3>
          <p className="text-sm text-muted-foreground">
            Term dates, assessment dates and calendar events for one term. Read-only.
          </p>
        </div>

        <Lane testId="lane-terms" title="Term dates">
          {!canReadTerms ? (
            muted("Term dates need academics.configuration.read.")
          ) : academicPeriod.yearsQuery.isError ? (
            <Failure
              error={academicPeriod.yearsQuery.error}
              label="Retry academic years"
              onRetry={academicPeriod.retryYears}
            />
          ) : academicPeriod.termsQuery.isError ? (
            <Failure
              error={academicPeriod.termsQuery.error}
              label="Retry terms"
              onRetry={academicPeriod.retryTerms}
            />
          ) : academicPeriod.yearsQuery.isPending ||
            (academicPeriod.selectedYearId && academicPeriod.termsQuery.isPending) ? (
            <p className="text-sm text-muted-foreground" role="status">
              Loading terms...
            </p>
          ) : academicPeriod.terms.length === 0 ? (
            muted("No active terms are set up for the selected academic year.")
          ) : (
            <div className="space-y-2">
              <div className="grid gap-3 sm:grid-cols-2">
                <Choice
                  label="Academic year"
                  onChange={academicPeriod.selectYear}
                  options={academicPeriod.years.map((year) => ({
                    value: year.id,
                    label: year.name,
                  }))}
                  value={academicPeriod.selectedYearId}
                />
                <Choice
                  label="Term"
                  onChange={academicPeriod.selectTerm}
                  options={academicPeriod.terms.map((option) => ({
                    value: option.id,
                    label: option.name,
                  }))}
                  value={academicPeriod.selectedTermId}
                />
              </div>
              <ul className="space-y-1 text-sm">
                {academicPeriod.terms.map((option) => (
                  <li key={option.id}>
                    <span className="font-medium">{option.name}</span>:{" "}
                    {option.startsOn && option.endsOn
                      ? `${option.startsOn} to ${option.endsOn}`
                      : "Dates unavailable"}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Lane>

        <Lane testId="lane-assessments" title="Assessment dates">
          {!canReadAssessments ? (
            muted("Assessment dates need assessments.read and academics.configuration.read.")
          ) : !term ? (
            muted("Choose a term to see its assessment dates.")
          ) : assessments.isError ? (
            <Failure
              error={assessments.error}
              label="Retry assessments"
              onRetry={() => void assessments.refetch()}
            />
          ) : assessments.isPending ? (
            <p className="text-sm text-muted-foreground" role="status">
              Loading assessments...
            </p>
          ) : assessments.data.items.length === 0 ? (
            muted("No assessments are scheduled in this term.")
          ) : (
            <ul className="space-y-1 text-sm">
              {assessments.data.items.map((item) => (
                <li key={item.id}>
                  <span className="font-medium">{item.name}</span> ({item.subjectName}):{" "}
                  {item.startsOn
                    ? item.endsOn && item.endsOn !== item.startsOn
                      ? `${item.startsOn} to ${item.endsOn}`
                      : item.startsOn
                    : "Dates unavailable"}
                </li>
              ))}
              {assessments.data.partial && (
                <li className="text-muted-foreground">
                  Showing {assessments.data.items.length} of {assessments.data.total} assessments.
                </li>
              )}
            </ul>
          )}
        </Lane>

        <Lane testId="lane-events" title="Calendar events">
          {!canReadEvents ? (
            muted("Calendar events need calendar.read in the selected scope.")
          ) : !range ? (
            muted("Choose a term with dates to see its calendar events.")
          ) : events.isError ? (
            <Failure
              error={events.error}
              label="Retry calendar events"
              onRetry={() => void events.refetch()}
            />
          ) : events.isPending ? (
            <p className="text-sm text-muted-foreground" role="status">
              Loading calendar events...
            </p>
          ) : events.data.data.length === 0 ? (
            muted("No calendar events in this term.")
          ) : (
            <ul className="space-y-1 text-sm">
              {events.data.data.map((event) => (
                <li className="flex flex-wrap items-center gap-2" key={event.id}>
                  <span className="font-medium">{event.title}</span>
                  <span className="text-muted-foreground">{eventWhen(event)}</span>
                  <CalendarStatusBadge status={event.status} />
                </li>
              ))}
            </ul>
          )}
        </Lane>
      </CardContent>
    </Card>
  );
}
