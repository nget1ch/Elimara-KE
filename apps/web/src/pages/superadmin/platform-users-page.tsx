import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  DashboardDataTable,
  DashboardLoadingSkeleton,
} from "@/components/dashboard/dashboard-primitives";
import { PageHeader } from "@/components/layout/page-header";
import { usePlatformAccess } from "@/components/superadmin/superadmin-access-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PlatformQueryError } from "@/components/superadmin/platform-query-error";
import { EmptyState } from "@/components/ui/data-states";
import {
  formatAccountStatus,
  formatAssignmentStatus,
  formatPlatformRole,
  platformAssignmentStatuses,
  platformDirectoryScopes,
} from "@/config/platform-roles";
import { apiRequest } from "@/lib/api/client";
import type { PlatformAdminDirectoryEntry, PlatformPage } from "@/lib/api/platform-types";

const pageSize = 25;

export function PlatformUsersPage() {
  const { role } = usePlatformAccess();
  const directoryScope = platformDirectoryScopes[role];
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const directory = useQuery({
    queryKey: ["platform-admins", offset],
    queryFn: ({ signal }) =>
      apiRequest<PlatformPage<PlatformAdminDirectoryEntry>>(
        `/platform/admins?limit=${pageSize}&offset=${offset}`,
        { signal },
      ),
    placeholderData: (previousData) => previousData,
    retry: false,
  });
  useEffect(() => {
    if (!directory.isSuccess || directory.data.meta.offset !== offset) return;
    const lastPageOffset =
      Math.max(0, Math.ceil(directory.data.meta.total / pageSize) - 1) * pageSize;
    if (offset > lastPageOffset) {
      void queryClient.invalidateQueries({
        queryKey: ["platform-admins", lastPageOffset],
        exact: true,
        refetchType: "none",
      });
      setOffset(lastPageOffset);
    }
  }, [directory.data, directory.isSuccess, offset, queryClient]);
  const rows = directory.data?.data ?? [];
  const hasEmail = rows.some((row) => row.email !== undefined);
  const hasMfa = rows.some((row) => row.mfaEnrolled !== undefined);
  const headers = [
    "User ID",
    "Role",
    "Assignment status",
    "Account status",
    "Granted",
    "Revoked",
    ...(hasEmail ? ["Email"] : []),
    ...(hasMfa ? ["MFA enrolled"] : []),
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        description="Read-only platform assignment directory. Rows and fields are filtered by your server-verified platform role."
        eyebrow={<Badge variant="outline">Read only · server filtered</Badge>}
        title="Platform Users"
      />

      <Card className="shadow-none">
        <CardContent className="space-y-4 p-4 sm:p-5">
          {directory.isPending || directory.isPlaceholderData ? (
            <DashboardLoadingSkeleton rows={4} />
          ) : directory.isError ? (
            <PlatformQueryError
              error={directory.error}
              onRetry={() => void directory.refetch()}
              resource="the platform user directory"
            />
          ) : rows.length === 0 ? (
            <EmptyState
              description="No platform assignment rows are visible for this role."
              title="No platform users"
            />
          ) : (
            <DashboardDataTable
              caption="Server-filtered platform assignment directory"
              headers={headers}
            >
              {rows.map((row) => (
                <tr className="border-t" key={row.userId}>
                  <th
                    className="max-w-56 truncate px-4 py-3 text-left font-mono text-xs font-medium"
                    scope="row"
                  >
                    {row.userId}
                  </th>
                  <td className="px-4 py-3">
                    <Badge variant="outline">{formatPlatformRole(row.role)}</Badge>
                    {row.role && (
                      <span className="mt-1 block font-mono text-[10px] text-muted-foreground">
                        {row.role}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={row.assignmentStatus === "ACTIVE" ? "secondary" : "outline"}>
                      {formatAssignmentStatus(row.assignmentStatus)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">{formatAccountStatus(row.accountStatus)}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {formatTimestamp(row.grantedAt)}
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {formatTimestamp(row.revokedAt)}
                  </td>
                  {hasEmail && <td className="max-w-64 break-all px-4 py-3">{row.email ?? "—"}</td>}
                  {hasMfa && (
                    <td className="px-4 py-3">
                      {row.mfaEnrolled === undefined
                        ? "—"
                        : row.mfaEnrolled
                          ? "Enrolled"
                          : "Not enrolled"}
                    </td>
                  )}
                </tr>
              ))}
            </DashboardDataTable>
          )}

          {directory.isSuccess && (
            <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                Showing {rows.length ? directory.data.meta.offset + 1 : 0}–
                {rows.length ? directory.data.meta.offset + rows.length : 0} of{" "}
                {directory.data.meta.total} visible assignments
              </p>
              <div className="flex gap-2">
                <Button
                  disabled={offset === 0 || directory.isFetching}
                  onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
                  size="sm"
                  variant="outline"
                >
                  Previous
                </Button>
                <Button
                  disabled={offset + pageSize >= directory.data.meta.total || directory.isFetching}
                  onClick={() => setOffset((current) => current + pageSize)}
                  size="sm"
                  variant="outline"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
          {directory.isSuccess && rows.length > 0 && (
            <details className="border-t pt-4 text-xs text-muted-foreground">
              <summary className="cursor-pointer rounded-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
                What the statuses mean
              </summary>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                {platformAssignmentStatuses.map((entry) => (
                  <div className="rounded-md border p-3" key={entry.status}>
                    <dt className="font-medium text-foreground">{entry.label}</dt>
                    <dd className="mt-1 leading-5">{entry.description}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 leading-5">
                Account status is the user's global account state and is reported separately. An
                inactive account cannot use platform access even when its assignment is active.
              </p>
            </details>
          )}
          {directoryScope && (
            <p className="border-t pt-4 text-xs text-muted-foreground">{directoryScope}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function formatTimestamp(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "—";
}
