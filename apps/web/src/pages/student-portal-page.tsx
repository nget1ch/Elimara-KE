import { CalendarDays, IdCard, UserRound } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { RoleDashboardLayout } from "@/components/dashboard/role-dashboard-layout";
import {
  type StudentAttendanceRecordPresentation,
  StudentAttendanceSection,
} from "@/components/dashboard/student-attendance-section";
import { FormField } from "@/components/students/form-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  UnauthorizedState,
} from "@/components/ui/data-states";
import { ApiClientError } from "@/lib/api/client";
import {
  hasStudentPortalAccess,
  type StudentAttendanceItem,
  type StudentSelfSummary,
  useStudentAttendance,
  useStudentSelf,
} from "@/lib/api/student-portal";

const pageSize = 25;
const controlClassName =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Capabilities the current backend contract does not supply to a student. */
export const studentPortalUnavailableCapabilities = [
  "Timetable: the backend has no student-scoped timetable endpoint, and school timetables are not shown to students.",
  "Examination results and academic progress: published results exist, but a student cannot yet list the academic years and terms the results request requires.",
  "Class, stream and subjects: the student summary does not include placement or subject details.",
  "Assignments and learning materials: no assignments or learning-materials API exists.",
  "Fee balances: shown to linked parents only, by school decision.",
] as const;

function fullName(student: StudentSelfSummary): string {
  return [student.givenName, student.middleName, student.familyName].filter(Boolean).join(" ");
}

function statusLabel(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
}

export function StudentPortalPage() {
  const { school } = useAuth();
  if (!hasStudentPortalAccess(school?.permissions)) {
    return (
      <UnauthorizedState
        description="This account does not have student portal access in the selected school."
        title="Student portal unavailable"
      />
    );
  }
  return <StudentPortal />;
}

function StudentPortal() {
  const self = useStudentSelf(true);

  if (self.isPending) return <LoadingState message="Loading your student record..." />;
  if (self.error) {
    if (
      self.error instanceof ApiClientError &&
      self.error.status === 404 &&
      self.error.code === "RECORD_NOT_FOUND"
    ) {
      return (
        <EmptyState
          description="Your account is not linked to an active student record in this school. Ask the school office to check your account."
          title="No student record linked"
        />
      );
    }
    if (
      self.error instanceof ApiClientError &&
      self.error.status === 404 &&
      self.error.code === "NOT_FOUND"
    ) {
      return (
        <EmptyState
          description="This server does not provide the student portal yet. Your records are unchanged."
          title="Student portal not available yet"
        />
      );
    }
    if (self.error instanceof ApiClientError && self.error.status === 403) {
      return (
        <UnauthorizedState
          description="The server did not allow access to the student portal for this account."
          title="Student portal unavailable"
        />
      );
    }
    return (
      <ErrorState
        message="Your student record could not be loaded."
        onRetry={() => void self.refetch()}
      />
    );
  }

  const student = self.data.data;
  return (
    <RoleDashboardLayout
      description="Your own school records. Only information the school has made available to students is shown."
      emptyModulesMessage="Student accounts use only the personal views on this page."
      icon={UserRound}
      moduleSectionTitle="School modules"
      modules={[]}
      title="Student portal"
      unavailableCapabilities={studentPortalUnavailableCapabilities}
      welcomeMessage={`Welcome, ${student.givenName}`}
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StudentOverviewCard student={student} />
        <StudentDetailsCard student={student} />
        <StudentAttendancePanel />
      </div>
    </RoleDashboardLayout>
  );
}

function StudentOverviewCard({ student }: { student: StudentSelfSummary }) {
  const latest = useStudentAttendance({ limit: 1, offset: 0 }, true);
  const record = latest.data?.data[0];
  return (
    <section aria-labelledby="student-overview-heading" className="min-w-0">
      <Card className="h-full shadow-none">
        <CardHeader className="pb-3">
          <h2 className="text-base font-semibold leading-6" id="student-overview-heading">
            Overview
          </h2>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 break-words text-lg font-semibold">{fullName(student)}</p>
            <Badge variant="secondary">{statusLabel(student.status)}</Badge>
          </div>
          <div className="flex items-start gap-2">
            <CalendarDays
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            />
            <div className="min-w-0 text-sm">
              <p className="font-medium">Latest attendance</p>
              {latest.isPending ? (
                <p className="text-muted-foreground">Loading...</p>
              ) : latest.error ? (
                <p className="text-muted-foreground">Unavailable right now.</p>
              ) : record ? (
                <p className="text-muted-foreground">
                  {record.date}: {statusLabel(record.status)}
                </p>
              ) : (
                <p className="text-muted-foreground">No attendance recorded yet.</p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

function StudentDetailsCard({ student }: { student: StudentSelfSummary }) {
  const fields = [
    { label: "Full name", value: fullName(student) },
    { label: "Admission number", value: student.admissionNumber },
    { label: "Enrollment status", value: statusLabel(student.status) },
  ];
  return (
    <section
      aria-labelledby="student-details-heading"
      className="min-w-0 sm:col-span-1 xl:col-span-2"
    >
      <Card className="h-full shadow-none">
        <CardHeader className="pb-3">
          <h2 className="text-base font-semibold leading-6" id="student-details-heading">
            Profile and academic details
          </h2>
        </CardHeader>
        <CardContent className="space-y-3">
          <dl className="grid gap-3 sm:grid-cols-3">
            {fields.map((field) => (
              <div className="min-w-0 space-y-1" key={field.label}>
                <dt className="text-xs font-medium text-muted-foreground">{field.label}</dt>
                <dd className="break-words text-sm font-medium">{field.value}</dd>
              </div>
            ))}
          </dl>
          <p className="flex items-start gap-2 text-sm leading-6 text-muted-foreground">
            <IdCard aria-hidden="true" className="mt-1 size-4 shrink-0" />
            Class, stream, date of birth and guardian details are not part of the student record
            shared with students.
          </p>
        </CardContent>
      </Card>
    </section>
  );
}

function toPresentation(
  items: readonly StudentAttendanceItem[],
  offset: number,
): StudentAttendanceRecordPresentation[] {
  return items.map((item, index) => ({
    id: `${item.date}-${item.type}-${offset + index}`,
    date: item.type === "STUDENT_LESSON" ? `${item.date} (lesson)` : item.date,
    status: item.status,
  }));
}

function StudentAttendancePanel() {
  const [draft, setDraft] = useState({ from: "", to: "" });
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const [offset, setOffset] = useState(0);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const attendance = useStudentAttendance({ limit: pageSize, offset, ...range }, true);

  function applyRange(event: FormEvent) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setRangeError("The start date must be on or before the end date.");
      return;
    }
    setRangeError(null);
    setOffset(0);
    setRange({
      ...(draft.from ? { from: draft.from } : {}),
      ...(draft.to ? { to: draft.to } : {}),
    });
  }

  const total = attendance.data?.meta.total ?? 0;
  const items = attendance.data?.data ?? [];

  return (
    <div className="grid min-w-0 gap-3 sm:col-span-2 xl:col-span-3">
      <form
        aria-label="Attendance date range"
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        noValidate
        onSubmit={applyRange}
      >
        <FormField id="student-attendance-from" label="From">
          <input
            className={controlClassName}
            id="student-attendance-from"
            onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))}
            type="date"
            value={draft.from}
          />
        </FormField>
        <FormField id="student-attendance-to" label="To">
          <input
            className={controlClassName}
            id="student-attendance-to"
            onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))}
            type="date"
            value={draft.to}
          />
        </FormField>
        <Button type="submit" variant="outline">
          Apply dates
        </Button>
        {rangeError ? (
          <p className="text-sm text-destructive sm:col-span-3" role="alert">
            {rangeError}
          </p>
        ) : null}
      </form>

      {attendance.isPending ? (
        <LoadingState message="Loading attendance..." />
      ) : attendance.error ? (
        <ErrorState
          message="Your attendance could not be loaded."
          onRetry={() => void attendance.refetch()}
        />
      ) : (
        <>
          <StudentAttendanceSection
            attendance={{
              state: "available",
              summary: null,
              records: toPresentation(items, offset),
            }}
          />
          {total > 0 ? (
            <nav
              aria-label="Attendance pages"
              className="flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <p className="text-muted-foreground">
                Showing {offset + 1}–{offset + items.length} of {total}
              </p>
              <div className="flex gap-2">
                <Button
                  disabled={offset === 0}
                  onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
                  size="sm"
                  variant="outline"
                >
                  Previous
                </Button>
                <Button
                  disabled={offset + items.length >= total}
                  onClick={() => setOffset((current) => current + pageSize)}
                  size="sm"
                  variant="outline"
                >
                  Next
                </Button>
              </div>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
