import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Info, Search } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { DashboardDataTable } from "@/components/dashboard/dashboard-primitives";
import { PageHeader } from "@/components/layout/page-header";
import { PlatformQueryError } from "@/components/superadmin/platform-query-error";
import { PlatformSchoolCreateSheet } from "@/components/superadmin/platform-school-create-sheet";
import { PlatformSchoolDetailsSheet } from "@/components/superadmin/platform-school-details-sheet";
import type { CreateSchoolRegistrationInput } from "@/components/superadmin/platform-school-registration-fields";
import { PlatformSchoolStatusDialog } from "@/components/superadmin/platform-school-status-dialog";
import { usePlatformAccess } from "@/components/superadmin/superadmin-access-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, LoadingState } from "@/components/ui/data-states";
import { hasPlatformCapability } from "@/config/platform-capabilities";
import { apiRequest } from "@/lib/api/client";
import type {
  PlatformPage,
  PlatformSchool,
  PlatformSchoolOperations,
  PlatformSchoolStatus,
  PlatformSubscription,
} from "@/lib/api/platform-types";
import {
  availableStatusActions,
  describeLatestSubscription,
  type SchoolStatusAction,
  schoolStatusLabels,
} from "@/lib/school-subscription-term";

const pageSize = 25;
const schoolStatuses: PlatformSchoolStatus[] = ["ACTIVE", "PAUSED", "SUSPENDED", "CLOSED"];

function statusVariant(status: PlatformSchoolStatus) {
  return status === "ACTIVE" ? "secondary" : "outline";
}

const countFormat = new Intl.NumberFormat("en-GB");

/** Shown only when the server returned no figures; never presented as zero. */
function UnavailableValue() {
  return (
    <span title="Not available from the platform API">
      <span aria-hidden="true">—</span>
      <span className="sr-only">Not available</span>
    </span>
  );
}

function SchoolCount({ value }: { value: number | undefined }) {
  return value === undefined ? (
    <UnavailableValue />
  ) : (
    <span className="tabular-nums text-foreground">{countFormat.format(value)}</span>
  );
}

function SchoolAdministrators({
  administrators,
}: {
  administrators: PlatformSchoolOperations["administrators"] | undefined;
}) {
  if (!administrators) return <UnavailableValue />;
  if (administrators.length === 0) return <span>None assigned</span>;
  return (
    <ul className="space-y-0.5">
      {administrators.map((administrator, index) => (
        <li
          className={administrator.name ? "text-foreground" : undefined}
          // Names are not unique and carry no identifier, so position is the stable key here.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above.
          key={index}
        >
          {administrator.name ?? "Name not recorded"}
        </li>
      ))}
    </ul>
  );
}

/** The school's most recent subscription record; the server returns the newest first. */
function SchoolSubscriptionCell({ schoolId }: { schoolId: string }) {
  const latest = useQuery({
    queryKey: ["platform-school-subscriptions", schoolId, "latest"],
    queryFn: ({ signal }) =>
      apiRequest<PlatformPage<PlatformSubscription>>(
        `/platform/schools/${encodeURIComponent(schoolId)}/subscriptions?limit=1&offset=0`,
        { signal },
      ),
    retry: false,
  });
  if (latest.isPending) {
    return <span className="text-xs text-muted-foreground">Loading...</span>;
  }
  if (latest.isError) {
    return (
      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        Could not load
        <Button
          className="h-7 px-2 text-xs"
          onClick={() => void latest.refetch()}
          size="sm"
          variant="ghost"
        >
          Retry subscription
        </Button>
      </span>
    );
  }
  const summary = describeLatestSubscription(latest.data.data[0]);
  return (
    <span className="block min-w-40">
      <span className={summary.active ? "block font-medium" : "block text-muted-foreground"}>
        {summary.label}
      </span>
      <span className="mt-0.5 block text-xs text-muted-foreground">{summary.detail}</span>
    </span>
  );
}

export function SuperadminSchoolsPage() {
  const { role } = usePlatformAccess();
  const canManageSchools = hasPlatformCapability(role, "manageSchools");
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<PlatformSchoolStatus | "all">("all");
  const [offset, setOffset] = useState(0);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState("");
  const [statusAction, setStatusAction] = useState<{
    school: PlatformSchool;
    action: SchoolStatusAction;
  } | null>(null);
  const search = searchTerm.trim();
  const query = new URLSearchParams({
    limit: String(pageSize),
    offset: String(offset),
  });
  if (search) query.set("search", search);
  if (statusFilter !== "all") query.set("status", statusFilter);

  const schools = useQuery({
    queryKey: ["platform-schools", search, statusFilter, offset],
    queryFn: ({ signal }) =>
      apiRequest<PlatformPage<PlatformSchool>>(`/platform/schools?${query.toString()}`, { signal }),
    retry: false,
  });
  const schoolDetails = useQuery({
    queryKey: ["platform-school-details", selectedSchoolId],
    queryFn: ({ signal }) =>
      apiRequest<{ data: PlatformSchool }>(
        `/platform/schools/${encodeURIComponent(selectedSchoolId ?? "")}`,
        { signal },
      ),
    enabled: selectedSchoolId !== null,
    retry: false,
  });
  const createSchool = useMutation({
    mutationFn: (input: CreateSchoolRegistrationInput) =>
      apiRequest<{ data: PlatformSchool }>("/platform/schools", {
        method: "POST",
        body: input,
      }),
    onSuccess: async () => {
      setSearchTerm("");
      setStatusFilter("all");
      setOffset(0);
      setActionNotice(
        "School registration draft created. The school remains suspended; no owner account or school access was granted.",
      );
      await queryClient.invalidateQueries({ queryKey: ["platform-schools"] });
      await queryClient.invalidateQueries({ queryKey: ["platform-summary"] });
    },
  });
  const updateSchool = useMutation({
    mutationFn: ({
      schoolId,
      input,
    }: {
      schoolId: string;
      input: { name: string; contactEmail: string | null; contactPhone: string | null };
    }) =>
      apiRequest<{ data: PlatformSchool }>(`/platform/schools/${encodeURIComponent(schoolId)}`, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: async () => {
      setActionNotice("School contact details saved.");
      await queryClient.invalidateQueries({ queryKey: ["platform-schools"] });
      await queryClient.invalidateQueries({ queryKey: ["platform-summary"] });
    },
  });
  const changeStatus = useMutation({
    mutationFn: ({
      schoolId,
      status,
      reason,
    }: {
      schoolId: string;
      status: Exclude<PlatformSchoolStatus, "CLOSED">;
      reason: string;
    }) =>
      apiRequest<{ data: PlatformSchool }>(
        `/platform/schools/${encodeURIComponent(schoolId)}/status`,
        { method: "PATCH", body: { status, reason } },
      ),
    onSuccess: async (response) => {
      setActionNotice(`School status updated to ${response.data.status}.`);
      await queryClient.invalidateQueries({ queryKey: ["platform-schools"] });
      await queryClient.invalidateQueries({ queryKey: ["platform-summary"] });
    },
  });
  const total = schools.data?.meta.total ?? 0;
  const selectedSchoolFromList =
    schools.data?.data.find((school) => school.id === selectedSchoolId) ?? null;
  const selectedSchool = schoolDetails.data?.data ?? selectedSchoolFromList;

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        actions={
          <>
            <Button
              disabled={schools.isFetching}
              onClick={() => void schools.refetch()}
              size="sm"
              variant="outline"
            >
              {schools.isFetching ? "Refreshing..." : "Refresh"}
            </Button>
            {canManageSchools && (
              <PlatformSchoolCreateSheet
                error={createSchool.error}
                isPending={createSchool.isPending}
                onCreate={async (input) => createSchool.mutateAsync(input).then(() => undefined)}
                triggerLabel="Onboard school"
              />
            )}
          </>
        }
        description={
          canManageSchools
            ? "Onboard schools through the primary school registration workflow, review registrations, and pause, suspend or activate schools. Closed schools stay visible, but closing and reopening are unavailable."
            : "Review school metadata and registration information. This control-plane view does not expose tenant student, staff, or financial records."
        }
        eyebrow={<Badge variant="secondary">Platform tenant metadata</Badge>}
        title="Schools"
      />
      {actionNotice && selectedSchoolId === null && (
        <p
          className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm"
          role="status"
        >
          {actionNotice}
        </p>
      )}

      <Card className="shadow-none">
        <CardContent className="space-y-5 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-[minmax(220px,1fr)_200px]">
            <label className="relative block">
              <span className="sr-only">Search schools</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onChange={(event) => {
                  setSearchTerm(event.target.value);
                  setOffset(0);
                }}
                placeholder="Search school name or contact"
                type="search"
                value={searchTerm}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">School status</span>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onChange={(event) => {
                  const selectedStatus =
                    schoolStatuses.find((status) => status === event.target.value) ?? "all";
                  setStatusFilter(selectedStatus);
                  setOffset(0);
                }}
                value={statusFilter}
              >
                <option value="all">All statuses</option>
                {schoolStatuses.map((status) => (
                  <option key={status} value={status}>
                    {status.charAt(0) + status.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {schools.isPending ? (
            <LoadingState className="min-h-48" message="Loading school records..." />
          ) : schools.isError ? (
            <PlatformQueryError
              error={schools.error}
              onRetry={() => void schools.refetch()}
              resource="the school list"
            />
          ) : schools.data.data.length === 0 ? (
            <EmptyState
              className="min-h-48 justify-center"
              description={
                search || statusFilter !== "all"
                  ? "No authorized platform school records match these filters."
                  : "No school records are available."
              }
              title={search || statusFilter !== "all" ? "No matching schools" : "No schools"}
            />
          ) : (
            <DashboardDataTable
              caption="Platform school records"
              headers={[
                "School",
                "Administrator",
                "Staff",
                "Students",
                "Status",
                "Subscription",
                "Actions",
              ]}
            >
              {schools.data.data.map((school) => {
                const actions = availableStatusActions(school.status);
                return (
                  <tr className="border-t align-top" key={school.id}>
                    <th className="max-w-72 px-4 py-3 text-left font-medium" scope="row">
                      <span className="flex min-w-0 items-start gap-2">
                        <Building2
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        />
                        <span className="min-w-0">
                          <Link
                            className="block truncate text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            to={`/superadmin/schools/${encodeURIComponent(school.id)}`}
                          >
                            {school.name}
                          </Link>
                          <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs font-normal text-muted-foreground">
                            {school.contactEmail && <span>{school.contactEmail}</span>}
                            {school.contactPhone && <span>{school.contactPhone}</span>}
                          </span>
                        </span>
                      </span>
                    </th>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      <SchoolAdministrators administrators={school.operations?.administrators} />
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      <SchoolCount value={school.operations?.activeStaff} />
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      <SchoolCount value={school.operations?.activeStudents} />
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(school.status)}>
                        {schoolStatusLabels[school.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <SchoolSubscriptionCell schoolId={school.id} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <Button asChild size="sm" variant="outline">
                          <Link to={`/superadmin/schools/${encodeURIComponent(school.id)}`}>
                            View details
                          </Link>
                        </Button>
                        {canManageSchools &&
                          actions.map((action) => (
                            <Button
                              aria-label={`${action.label} ${school.name}`}
                              key={action.label}
                              onClick={() => {
                                changeStatus.reset();
                                setActionNotice("");
                                setStatusAction({ school, action });
                              }}
                              size="sm"
                              variant={action.target === "ACTIVE" ? "secondary" : "outline"}
                            >
                              {action.label}
                            </Button>
                          ))}
                        {canManageSchools && (
                          <Button
                            aria-label={`Manage ${school.name}`}
                            onClick={() => {
                              setSelectedSchoolId(school.id);
                              setActionNotice("");
                            }}
                            size="sm"
                            variant="ghost"
                          >
                            Manage
                          </Button>
                        )}
                      </div>
                      {canManageSchools && actions.length === 0 && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Closed: no status actions.
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </DashboardDataTable>
          )}

          <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite" className="text-xs text-muted-foreground">
              {total === 0
                ? "0 schools"
                : `Showing ${offset + 1}–${Math.min(offset + pageSize, total)} of ${total} schools`}
            </p>
            <div className="flex gap-2">
              <Button
                disabled={offset === 0 || schools.isFetching}
                onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
                size="sm"
                variant="outline"
              >
                Previous
              </Button>
              <Button
                disabled={offset + pageSize >= total || schools.isFetching}
                onClick={() => setOffset((current) => current + pageSize)}
                size="sm"
                variant="outline"
              >
                Next
              </Button>
            </div>
          </div>
          <div className="flex gap-2 rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <p>
              Staff and students are active records in each school; administrators hold the
              school-wide School administrator role. Only counts and names are shown, and “—” means
              the server returned no figure. Paused and suspended schools both lose school access; a
              suspension cannot be changed to a pause.
            </p>
          </div>
        </CardContent>
      </Card>
      {statusAction && (
        <PlatformSchoolStatusDialog
          error={changeStatus.error}
          onClose={() => setStatusAction(null)}
          onConfirm={(reason) => {
            const { school, action } = statusAction;
            changeStatus.mutate(
              { schoolId: school.id, status: action.target, reason },
              {
                onSuccess: (response) => {
                  setStatusAction(null);
                  setActionNotice(
                    `${response.data.name} is now ${schoolStatusLabels[response.data.status]}.`,
                  );
                },
              },
            );
          }}
          pending={changeStatus.isPending}
          school={statusAction.school}
          action={statusAction.action}
        />
      )}
      <PlatformSchoolDetailsSheet
        open={selectedSchoolId !== null}
        school={selectedSchool}
        canManage={canManageSchools}
        isLoading={schoolDetails.isPending}
        detailsError={schoolDetails.error}
        onRetryDetails={() => void schoolDetails.refetch()}
        isUpdating={updateSchool.isPending}
        isChangingStatus={changeStatus.isPending}
        updateError={updateSchool.error}
        statusError={changeStatus.error}
        onOpenChange={(open) => {
          if (!open) setSelectedSchoolId(null);
        }}
        onUpdate={async (input) => {
          if (!selectedSchoolId) return;
          await updateSchool.mutateAsync({ schoolId: selectedSchoolId, input });
          await queryClient.invalidateQueries({
            queryKey: ["platform-school-details", selectedSchoolId],
          });
        }}
        onChangeStatus={async (input) => {
          if (!selectedSchoolId) return;
          await changeStatus.mutateAsync({ schoolId: selectedSchoolId, ...input });
          await queryClient.invalidateQueries({
            queryKey: ["platform-school-details", selectedSchoolId],
          });
        }}
      />
    </div>
  );
}
