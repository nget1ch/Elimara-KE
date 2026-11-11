import type { ReactNode } from "react";
import { RequestError } from "@/components/api/request-state";
import {
  DashboardDataTable,
  DashboardLoadingSkeleton,
} from "@/components/dashboard/dashboard-primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, UnauthorizedState } from "@/components/ui/data-states";
import type { ReportType } from "@/config/report-permissions";
import { ApiClientError } from "@/lib/api/client";
import { type ApiPage, useSchoolData, useSchoolList } from "@/lib/api/school-data";
import { formatKes } from "@/lib/finance-format";

export const reportPageSize = 25;

export type ReportViewRequest = {
  report: ReportType;
  from: string;
  to: string;
  academicYearId: string;
  termId: string;
  offset: number;
};

type StudentReportRow = {
  id: string;
  admissionNumber: string;
  givenName: string;
  familyName: string;
  status: string;
  createdAt: string;
};

type StaffReportRow = {
  id: string;
  staffNumber: string;
  givenName: string;
  familyName: string;
  positionTitle: string;
  department: string | null;
  status: string;
};

type AttendanceReportRow = { date: string; status: string; total: number };

type AcademicReport = {
  assessmentCount: number;
  eligibleCount: number;
  enteredCount: number;
  missingCount: number;
  publishedCount: number;
};

type FinanceReport = {
  from: string;
  to: string;
  paymentsReceived: string;
  paymentCount: number;
  chargeCount: number;
  outstandingCharges: string;
  unappliedCredit: string;
  reconciliationExceptionCount: number;
};

type QueryState = {
  isPending: boolean;
  isError: boolean;
  error: Error | null;
  refetch: () => unknown;
};

function formatLabel(value: string) {
  const text = value.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function ReportQueryState({ query, children }: { query: QueryState; children: () => ReactNode }) {
  if (query.isPending) {
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only" role="status">
          Loading report...
        </span>
        <DashboardLoadingSkeleton rows={3} />
      </div>
    );
  }
  if (query.isError) {
    if (query.error instanceof ApiClientError && query.error.status === 403) {
      return (
        <UnauthorizedState
          className="rounded-lg border border-dashed p-6"
          description="The server did not authorize this report for your current school permissions."
          title="Report not available"
        />
      );
    }
    return (
      <div className="space-y-3">
        <RequestError error={query.error} />
        <Button onClick={() => void query.refetch()} size="sm" type="button" variant="outline">
          Retry report
        </Button>
      </div>
    );
  }
  return children();
}

function MetricGrid({ items }: { items: readonly { label: string; value: string | number }[] }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <div className="rounded-lg border p-4" key={item.label}>
          <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Pagination({
  meta,
  shown,
  noun,
  onOffsetChange,
  disabled,
}: {
  meta: ApiPage<unknown>["meta"];
  shown: number;
  noun: string;
  onOffsetChange: (offset: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-muted-foreground">
        Showing {shown ? meta.offset + 1 : 0}–{meta.offset + shown} of {meta.total} {noun}
      </p>
      <div className="flex gap-2">
        <Button
          disabled={disabled || meta.offset === 0}
          onClick={() => onOffsetChange(Math.max(0, meta.offset - reportPageSize))}
          size="sm"
          type="button"
          variant="outline"
        >
          Previous
        </Button>
        <Button
          disabled={disabled || meta.offset + reportPageSize >= meta.total}
          onClick={() => onOffsetChange(meta.offset + reportPageSize)}
          size="sm"
          type="button"
          variant="outline"
        >
          Next
        </Button>
      </div>
    </div>
  );
}

function StudentsReport({
  request,
  onOffsetChange,
}: {
  request: ReportViewRequest;
  onOffsetChange: (offset: number) => void;
}) {
  const query = useSchoolList<StudentReportRow>("/reports/students", {
    limit: reportPageSize,
    offset: request.offset,
  });
  return (
    <ReportQueryState query={query}>
      {() => {
        const page = query.data as ApiPage<StudentReportRow>;
        if (page.meta.total === 0) {
          return (
            <EmptyState
              className="rounded-lg border border-dashed p-6"
              description="No student records are available for this report."
              title="No students"
            />
          );
        }
        return (
          <div className="space-y-4">
            <DashboardDataTable
              caption="Student directory report"
              headers={["Admission number", "Name", "Status", "Created"]}
            >
              {page.data.map((row) => (
                <tr className="border-t" key={row.id}>
                  <th className="px-4 py-3 text-left font-mono text-xs font-medium" scope="row">
                    {row.admissionNumber}
                  </th>
                  <td className="px-4 py-3">
                    {row.givenName} {row.familyName}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="outline">{formatLabel(row.status)}</Badge>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{formatDate(row.createdAt)}</td>
                </tr>
              ))}
            </DashboardDataTable>
            <Pagination
              disabled={query.isFetching}
              meta={page.meta}
              noun="students"
              onOffsetChange={onOffsetChange}
              shown={page.data.length}
            />
          </div>
        );
      }}
    </ReportQueryState>
  );
}

function StaffReport({
  request,
  onOffsetChange,
}: {
  request: ReportViewRequest;
  onOffsetChange: (offset: number) => void;
}) {
  const query = useSchoolList<StaffReportRow>("/reports/staff", {
    limit: reportPageSize,
    offset: request.offset,
  });
  return (
    <ReportQueryState query={query}>
      {() => {
        const page = query.data as ApiPage<StaffReportRow>;
        if (page.meta.total === 0) {
          return (
            <EmptyState
              className="rounded-lg border border-dashed p-6"
              description="No staff records are available for this report."
              title="No staff"
            />
          );
        }
        return (
          <div className="space-y-4">
            <DashboardDataTable
              caption="Staff directory report"
              headers={["Staff number", "Name", "Position", "Department", "Status"]}
            >
              {page.data.map((row) => (
                <tr className="border-t" key={row.id}>
                  <th className="px-4 py-3 text-left font-mono text-xs font-medium" scope="row">
                    {row.staffNumber}
                  </th>
                  <td className="px-4 py-3">
                    {row.givenName} {row.familyName}
                  </td>
                  <td className="px-4 py-3">{row.positionTitle}</td>
                  <td className="px-4 py-3 text-muted-foreground">{row.department ?? "—"}</td>
                  <td className="px-4 py-3">
                    <Badge variant="outline">{formatLabel(row.status)}</Badge>
                  </td>
                </tr>
              ))}
            </DashboardDataTable>
            <Pagination
              disabled={query.isFetching}
              meta={page.meta}
              noun="staff"
              onOffsetChange={onOffsetChange}
              shown={page.data.length}
            />
          </div>
        );
      }}
    </ReportQueryState>
  );
}

function AttendanceReport({ request }: { request: ReportViewRequest }) {
  const query = useSchoolData<{ data: AttendanceReportRow[] }>("/reports/attendance", {
    from: request.from,
    to: request.to,
  });
  return (
    <ReportQueryState query={query}>
      {() => {
        const rows = query.data?.data ?? [];
        if (rows.length === 0) {
          return (
            <EmptyState
              className="rounded-lg border border-dashed p-6"
              description="No attendance records were found for this date range."
              title="No attendance records"
            />
          );
        }
        const totals = new Map<string, number>();
        for (const row of rows) totals.set(row.status, (totals.get(row.status) ?? 0) + row.total);
        return (
          <div className="space-y-4">
            <MetricGrid
              items={[...totals].map(([status, total]) => ({
                label: formatLabel(status),
                value: total,
              }))}
            />
            <DashboardDataTable
              caption="Attendance counts by date and status"
              headers={["Date", "Status", "Records"]}
            >
              {rows.map((row) => (
                <tr className="border-t" key={`${row.date}-${row.status}`}>
                  <th className="px-4 py-3 text-left font-medium" scope="row">
                    {formatDate(`${row.date}T00:00:00`)}
                  </th>
                  <td className="px-4 py-3">{formatLabel(row.status)}</td>
                  <td className="px-4 py-3 tabular-nums">{row.total}</td>
                </tr>
              ))}
            </DashboardDataTable>
          </div>
        );
      }}
    </ReportQueryState>
  );
}

function AcademicsReport({ request }: { request: ReportViewRequest }) {
  const query = useSchoolData<{ data: AcademicReport }>("/reports/academics", {
    academicYearId: request.academicYearId,
    termId: request.termId,
  });
  return (
    <ReportQueryState query={query}>
      {() => {
        const report = query.data?.data;
        if (!report || report.assessmentCount === 0) {
          return (
            <EmptyState
              className="rounded-lg border border-dashed p-6"
              description="No assessments exist for the selected academic year and term."
              title="No assessments"
            />
          );
        }
        return (
          <MetricGrid
            items={[
              { label: "Assessments", value: report.assessmentCount },
              { label: "Eligible results", value: report.eligibleCount },
              { label: "Entered results", value: report.enteredCount },
              { label: "Missing results", value: report.missingCount },
              { label: "Published results", value: report.publishedCount },
            ]}
          />
        );
      }}
    </ReportQueryState>
  );
}

function FinanceReportView({ request }: { request: ReportViewRequest }) {
  const query = useSchoolData<{ data: FinanceReport }>("/reports/finance", {
    from: request.from,
    to: request.to,
  });
  return (
    <ReportQueryState query={query}>
      {() => {
        const report = query.data?.data;
        if (!report) {
          return (
            <EmptyState
              className="rounded-lg border border-dashed p-6"
              description="The finance report returned no summary."
              title="No finance summary"
            />
          );
        }
        return (
          <MetricGrid
            items={[
              { label: "Payments received", value: formatKes(report.paymentsReceived) },
              { label: "Payments", value: report.paymentCount },
              { label: "Charges posted", value: report.chargeCount },
              { label: "Outstanding charges", value: formatKes(report.outstandingCharges) },
              { label: "Unapplied credit", value: formatKes(report.unappliedCredit) },
              { label: "Reconciliation exceptions", value: report.reconciliationExceptionCount },
            ]}
          />
        );
      }}
    </ReportQueryState>
  );
}

export function ReportResult({
  request,
  onOffsetChange,
}: {
  request: ReportViewRequest;
  onOffsetChange: (offset: number) => void;
}) {
  switch (request.report) {
    case "students":
      return <StudentsReport onOffsetChange={onOffsetChange} request={request} />;
    case "staff":
      return <StaffReport onOffsetChange={onOffsetChange} request={request} />;
    case "attendance":
      return <AttendanceReport request={request} />;
    case "academics":
      return <AcademicsReport request={request} />;
    case "finance":
      return <FinanceReportView request={request} />;
  }
}
