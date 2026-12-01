import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import {
  DashboardDataTable,
  DashboardSearchField,
} from "@/components/dashboard/dashboard-primitives";
import { PageHeader } from "@/components/layout/page-header";
import { PlatformQueryError } from "@/components/superadmin/platform-query-error";
import { usePlatformAccess } from "@/components/superadmin/superadmin-access-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, LoadingState } from "@/components/ui/data-states";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { platformAuditScopes, platformRoleLabels } from "@/config/platform-roles";
import { apiRequest } from "@/lib/api/client";
import type { PlatformAuditEvent, PlatformPage } from "@/lib/api/platform-types";

const pageSize = 25;
const filterClassName =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const safeMetadataKeys = new Set([
  "schoolId",
  "planId",
  "subscriptionId",
  "replacedSubscriptionId",
  "status",
  "from",
  "to",
  "changedFields",
  "paymentId",
]);

/** Readable names for the platform event types the server may return; unknown types show as-is. */
export const auditEventLabels: Record<string, string> = {
  PLATFORM_SCHOOL_CREATED: "School created",
  PLATFORM_SCHOOL_UPDATED: "School details updated",
  PLATFORM_SCHOOL_STATUS_CHANGED: "School status changed",
  PLATFORM_PLAN_CREATED: "Plan created",
  PLATFORM_PLAN_UPDATED: "Plan updated",
  PLATFORM_SUBSCRIPTION_ASSIGNED: "Plan assigned to school",
  PLATFORM_SUBSCRIPTION_ENDED: "Plan assignment ended",
  PLATFORM_SUBSCRIPTION_RENEWED: "Subscription term renewed",
  PLATFORM_SUBSCRIPTION_EXPIRED: "Subscription expired",
  PLATFORM_SUBSCRIPTION_POLICY_UPDATED: "Subscription policy updated",
  PLATFORM_PAYMENT_RECORDED: "Payment recorded",
  PLATFORM_PAYMENT_VOIDED: "Payment voided",
  PLATFORM_SUPPORT_CONTACTS_UPDATED: "Support contacts updated",
  PLATFORM_ACCOUNT_PROFILE_UPDATED: "Account settings updated",
  PLATFORM_MFA_ENROLLMENT_STARTED: "MFA enrolment started",
  PLATFORM_MFA_ENROLLMENT_COMPLETED: "MFA enrolment completed",
  PLATFORM_MFA_VERIFIED: "MFA verified",
  PLATFORM_MFA_REJECTED: "MFA verification rejected",
};

export function auditEventLabel(eventType: string) {
  return auditEventLabels[eventType] ?? eventType;
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
}

function metadataKeys(event: PlatformAuditEvent) {
  return Object.keys(event.metadata).sort();
}

function safeMetadataEntries(event: PlatformAuditEvent): Array<[string, string]> {
  return Object.entries(event.metadata)
    .filter(([key]) => safeMetadataKeys.has(key))
    .flatMap(([key, value]) => {
      if (key === "changedFields") {
        return Array.isArray(value) && value.every((field) => typeof field === "string")
          ? [[key, value.join(", ")] as [string, string]]
          : [];
      }
      return typeof value === "string" ? [[key, value] as [string, string]] : [];
    })
    .sort(([left], [right]) => left.localeCompare(right));
}

function metadataLabel(key: string) {
  const labels: Record<string, string> = {
    changedFields: "Changed fields",
    from: "Previous status",
    planId: "Plan ID",
    replacedSubscriptionId: "Replaced assignment ID",
    schoolId: "School ID",
    status: "Status",
    subscriptionId: "Assignment ID",
    to: "New status",
  };
  return labels[key] ?? key;
}

export function PlatformAuditPage() {
  const { role } = usePlatformAccess();
  const auditScope = platformAuditScopes[role];
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState("");
  const [eventType, setEventType] = useState("");
  const [outcome, setOutcome] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<PlatformAuditEvent | null>(null);
  const trimmedSearch = search.trim();
  const invalidDateRange = Boolean(startDate && endDate && startDate > endDate);
  // TD-5: search and filters run on the server, across every event in the role's scope.
  const query = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
  if (trimmedSearch) query.set("search", trimmedSearch);
  if (eventType) query.set("eventType", eventType);
  if (outcome) query.set("outcome", outcome);
  if (startDate) query.set("from", startDate);
  if (endDate) query.set("to", endDate);
  const events = useQuery({
    queryKey: ["platform-audit-events", query.toString()],
    queryFn: ({ signal }) =>
      apiRequest<PlatformPage<PlatformAuditEvent>>(`/platform/audit-events?${query.toString()}`, {
        signal,
      }),
    enabled: !invalidDateRange,
    retry: false,
  });
  const total = events.data?.meta.total ?? 0;
  const pageEvents = events.data?.data ?? [];
  const filteredEvents = pageEvents;
  const filtersActive = Boolean(trimmedSearch || eventType || outcome || startDate || endDate);
  const start = total === 0 ? 0 : Math.min(offset + 1, total);
  const end = Math.min(offset + pageEvents.length, total);
  const eventTypes = Object.keys(auditEventLabels).sort((left, right) =>
    auditEventLabel(left).localeCompare(auditEventLabel(right)),
  );
  const outcomes = ["SUCCESS", "FAILURE"];

  function updateFilter(apply: () => void) {
    apply();
    setOffset(0);
  }

  function clearFilters() {
    updateFilter(() => {
      setSearch("");
      setEventType("");
      setOutcome("");
      setStartDate("");
      setEndDate("");
    });
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        actions={
          <Button
            disabled={events.isFetching}
            onClick={() => void events.refetch()}
            size="sm"
            variant="outline"
          >
            {events.isFetching ? "Refreshing..." : "Refresh"}
          </Button>
        }
        description="Paginated platform events. This view does not include school-scoped audit events or tenant student and financial records."
        eyebrow={<Badge variant="secondary">Platform-only audit</Badge>}
        title="Audit events"
      />

      {auditScope && (
        <p
          aria-label="Audit scope for your role"
          className="rounded-lg border border-dashed p-4 text-xs leading-5 text-muted-foreground"
          role="note"
        >
          As a <span className="font-medium text-foreground">{platformRoleLabels[role]}</span>, you
          see {auditScope}. The server applies this scope before pagination and totals, so counts
          reflect only the events available to your role.
        </p>
      )}

      <Card className="shadow-none">
        <CardContent className="space-y-4 p-4 sm:p-5">
          {
            <section aria-label="Audit event filters" className="space-y-3">
              <p className="text-xs leading-5 text-muted-foreground">
                Search and filters run on the server across every event your role can see. Search
                matches the event type or request ID. Dates are whole UTC days.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <DashboardSearchField
                  label="Search audit events"
                  onChange={(value) => updateFilter(() => setSearch(value))}
                  placeholder="Event type or request ID..."
                  value={search}
                />
                <label className="space-y-1.5 text-sm">
                  <span className="text-xs font-medium text-muted-foreground">Event type</span>
                  <select
                    className={filterClassName}
                    onChange={(event) => updateFilter(() => setEventType(event.target.value))}
                    value={eventType}
                  >
                    <option value="">All event types</option>
                    {eventTypes.map((type) => (
                      <option key={type} value={type}>
                        {auditEventLabel(type)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1.5 text-sm">
                  <span className="text-xs font-medium text-muted-foreground">Outcome</span>
                  <select
                    className={filterClassName}
                    onChange={(event) => updateFilter(() => setOutcome(event.target.value))}
                    value={outcome}
                  >
                    <option value="">All outcomes</option>
                    {outcomes.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1.5 text-sm">
                  <span className="text-xs font-medium text-muted-foreground">From (UTC)</span>
                  <input
                    aria-label="Audit events from date"
                    className={filterClassName}
                    onChange={(event) => updateFilter(() => setStartDate(event.target.value))}
                    type="date"
                    value={startDate}
                  />
                </label>
                <label className="space-y-1.5 text-sm">
                  <span className="text-xs font-medium text-muted-foreground">To (UTC)</span>
                  <input
                    aria-label="Audit events to date"
                    className={filterClassName}
                    onChange={(event) => updateFilter(() => setEndDate(event.target.value))}
                    type="date"
                    value={endDate}
                  />
                </label>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                {invalidDateRange ? (
                  <p className="text-sm text-destructive" role="alert">
                    The end date must be on or after the start date.
                  </p>
                ) : (
                  <p aria-live="polite" className="text-xs text-muted-foreground" role="status">
                    {events.isPending
                      ? "Searching..."
                      : `${total} ${filtersActive ? "matching " : ""}${total === 1 ? "event" : "events"}`}
                  </p>
                )}
                {filtersActive && (
                  <Button onClick={clearFilters} size="sm" variant="outline">
                    Clear filters
                  </Button>
                )}
              </div>
            </section>
          }

          {invalidDateRange ? null : events.isPending ? (
            <LoadingState className="min-h-48" message="Loading platform audit events..." />
          ) : events.isError ? (
            <PlatformQueryError
              error={events.error}
              onRetry={() => void events.refetch()}
              resource="platform audit events"
            />
          ) : pageEvents.length === 0 && !filtersActive ? (
            <EmptyState
              className="min-h-48 justify-center"
              description="The platform audit endpoint returned no events."
              title="No audit events"
            />
          ) : filteredEvents.length === 0 ? (
            <EmptyState
              action={
                filtersActive ? (
                  <Button className="mt-4" onClick={clearFilters} size="sm" variant="outline">
                    Clear filters
                  </Button>
                ) : undefined
              }
              className="min-h-48 justify-center"
              description="No events in your scope match this search and these filters."
              title="No matching audit events"
            />
          ) : (
            <DashboardDataTable
              caption="Platform audit events"
              headers={[
                "Action",
                "Outcome",
                "Occurred",
                "Actor",
                "Target / context",
                "Metadata fields",
                "Details",
              ]}
            >
              {filteredEvents.map((event) => {
                const targetMetadata = safeMetadataEntries(event).filter(([key]) =>
                  ["schoolId", "planId", "subscriptionId"].includes(key),
                );
                return (
                  <tr className="border-t align-top" key={event.id}>
                    <th className="min-w-48 px-4 py-3 text-left font-medium" scope="row">
                      {auditEventLabel(event.eventType)}
                      {auditEventLabel(event.eventType) !== event.eventType && (
                        <span className="mt-0.5 block break-all font-mono text-[11px] font-normal text-muted-foreground">
                          {event.eventType}
                        </span>
                      )}
                    </th>
                    <td className="px-4 py-3">
                      <Badge variant={event.outcome === "SUCCESS" ? "secondary" : "outline"}>
                        {event.outcome}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      <time dateTime={event.occurredAt}>{formatTimestamp(event.occurredAt)}</time>
                    </td>
                    <td className="max-w-48 break-all px-4 py-3 text-xs text-muted-foreground">
                      {event.actorUserId ?? "Not recorded"}
                    </td>
                    <td className="max-w-56 px-4 py-3 text-xs">
                      <div className="flex flex-col items-start gap-1">
                        {targetMetadata.length === 0 ? (
                          <span className="text-muted-foreground">Platform event</span>
                        ) : (
                          targetMetadata.map(([key, value]) =>
                            key === "schoolId" ? (
                              <Link
                                className="break-all underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                key={key}
                                to={`/superadmin/schools/${encodeURIComponent(value)}`}
                              >
                                School · {value}
                              </Link>
                            ) : (
                              <span className="break-all text-muted-foreground" key={key}>
                                {metadataLabel(key)} · {value}
                              </span>
                            ),
                          )
                        )}
                      </div>
                    </td>
                    <td className="max-w-sm px-4 py-3 text-xs leading-5 text-muted-foreground">
                      {metadataKeys(event).length > 0
                        ? metadataKeys(event).join(", ")
                        : "No metadata"}
                    </td>
                    <td className="px-4 py-3">
                      <Button onClick={() => setSelectedEvent(event)} size="sm" variant="outline">
                        View details
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </DashboardDataTable>
          )}

          {!events.isPending && !events.isError && (
            <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p aria-live="polite" className="text-xs text-muted-foreground">
                {total === 0
                  ? "0 events"
                  : `Events ${start}–${end} of ${total} · ${pageEvents.length} on this page`}
              </p>
              <div className="flex gap-2">
                <Button
                  disabled={offset === 0 || events.isFetching}
                  onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
                  size="sm"
                  variant="outline"
                >
                  Previous
                </Button>
                <Button
                  disabled={offset + pageSize >= total || events.isFetching}
                  onClick={() => setOffset((current) => current + pageSize)}
                  size="sm"
                  variant="outline"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        onOpenChange={(open) => {
          if (!open) setSelectedEvent(null);
        }}
        open={selectedEvent !== null}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          {selectedEvent && (
            <>
              <DialogHeader>
                <DialogTitle>Audit event details</DialogTitle>
                <DialogDescription>
                  Platform event fields returned by the protected audit endpoint. Only documented
                  identifiers, status transitions, and changed-field names are displayed from
                  metadata; other metadata values are omitted.
                </DialogDescription>
              </DialogHeader>
              <dl className="grid gap-3 text-sm sm:grid-cols-[minmax(8rem,auto)_1fr]">
                <dt className="font-medium">Action</dt>
                <dd>{auditEventLabel(selectedEvent.eventType)}</dd>
                <dt className="font-medium">Event type</dt>
                <dd className="break-all">{selectedEvent.eventType}</dd>
                <dt className="font-medium">Outcome</dt>
                <dd>{selectedEvent.outcome}</dd>
                <dt className="font-medium">Occurred</dt>
                <dd>
                  <time dateTime={selectedEvent.occurredAt}>
                    {formatTimestamp(selectedEvent.occurredAt)}
                  </time>
                </dd>
                <dt className="font-medium">Event ID</dt>
                <dd className="break-all">{selectedEvent.id}</dd>
                <dt className="font-medium">Actor user ID</dt>
                <dd className="break-all">{selectedEvent.actorUserId ?? "Not recorded"}</dd>
                <dt className="font-medium">Request ID</dt>
                <dd className="break-all">{selectedEvent.requestId ?? "Not recorded"}</dd>
                <dt className="font-medium">Metadata fields</dt>
                <dd className="break-all">
                  {metadataKeys(selectedEvent).length > 0
                    ? metadataKeys(selectedEvent).join(", ")
                    : "No metadata fields"}
                </dd>
              </dl>
              <section aria-label="Safe audit metadata" className="space-y-2">
                <h3 className="text-sm font-semibold">Safe metadata</h3>
                {safeMetadataEntries(selectedEvent).length > 0 ? (
                  <dl className="divide-y rounded-md border text-sm">
                    {safeMetadataEntries(selectedEvent).map(([key, value]) => (
                      <div
                        className="grid gap-1 px-3 py-2 sm:grid-cols-[minmax(8rem,auto)_1fr] sm:gap-4"
                        key={key}
                      >
                        <dt className="text-muted-foreground">{metadataLabel(key)}</dt>
                        <dd className="break-all">{value || "Not recorded"}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="rounded-md border p-3 text-sm text-muted-foreground">
                    No documented-safe metadata values are available for this event.
                  </p>
                )}
              </section>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
