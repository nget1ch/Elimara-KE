import type { LucideIcon } from "lucide-react";
import {
  ArrowUpRight,
  CalendarDays,
  CircleAlert,
  ClipboardCheck,
  GraduationCap,
  ListChecks,
  MessageSquareText,
  UsersRound,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import type { AcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";
import { canViewReport, type ReportType } from "@/config/report-permissions";
import { ApiClientError } from "@/lib/api/client";
import { useSchoolData, useSchoolList } from "@/lib/api/school-data";

/**
 * Deputy Headteacher coordination view.
 *
 * Every figure comes from an existing, server-authorized read endpoint, and each request is made
 * only when the server-returned permissions allow it. Nothing is estimated, sampled or invented:
 * a figure that cannot be loaded shows its state instead of a number. Permission checks here only
 * decide what to request and which links to offer; the server authorizes every request and action.
 */

type Signal =
  | { status: "off"; reason: string }
  | { status: "loading" }
  | { status: "restricted" }
  | { status: "error"; retry: () => void }
  | { status: "invalid" }
  | { status: "ready"; count: number };

type QueryLike<T> = {
  isPending: boolean;
  isError: boolean;
  error: Error | null;
  data: T | undefined;
  refetch: () => unknown;
};

function toSignal<T>(
  enabled: boolean,
  offReason: string,
  query: QueryLike<T>,
  pick: (data: T) => unknown,
): Signal {
  if (!enabled) return { status: "off", reason: offReason };
  if (query.isError) {
    return query.error instanceof ApiClientError && query.error.status === 403
      ? { status: "restricted" }
      : { status: "error", retry: () => void query.refetch() };
  }
  if (query.isPending || query.data === undefined) return { status: "loading" };
  const count = pick(query.data);
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0
    ? { status: "ready", count }
    : { status: "invalid" };
}

type AttendanceRow = { date: string; status: string; total: number };

/** Sum of one attendance status, or NaN when the response is not the documented shape. */
function sumStatus(data: { data: unknown }, status: string): number {
  if (!Array.isArray(data.data)) return Number.NaN;
  let total = 0;
  for (const row of data.data as AttendanceRow[]) {
    if (typeof row?.total !== "number" || typeof row.status !== "string") return Number.NaN;
    if (row.status === status) total += row.total;
  }
  return total;
}

function countTimetables(data: { data: unknown }, status: "DRAFT" | "PUBLISHED"): number {
  if (!Array.isArray(data.data)) return Number.NaN;
  return (data.data as Array<{ status?: unknown }>).filter((row) => row?.status === status).length;
}

function localDate(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

/** The last seven days, inclusive of today, matching the School report's default range. */
function useLastSevenDays() {
  const [range] = useState(() => {
    const start = new Date();
    start.setDate(start.getDate() - 6);
    return { from: localDate(start), to: localDate(new Date()) };
  });
  return range;
}

const noPeriod = "Select an academic year and term under School report.";

function useDeputySignals(period: AcademicPeriodSelection) {
  const { school } = useAuth();
  const granted = new Set(school?.permissions ?? []);
  const has = (permission: string) => granted.has(permission);
  const { selectedYearId: academicYearId, selectedTermId: termId } = period;
  const hasPeriod = Boolean(academicYearId && termId);
  const { from, to } = useLastSevenDays();

  const canReadAssessments = has("assessments.read") && has("academics.configuration.read");
  const canReadAcademicReport = canViewReport("academics", granted);
  const canReadAttendanceReport = canViewReport("attendance", granted);
  const canReadTimetable = has("timetable.read") && has("academics.configuration.read");
  const canReadStaff = has("staff.profile.read");

  // Same query string as the Assessments by stage panel, so the request is shared.
  const moderation = useSchoolList<unknown>(
    "/assessments",
    { academicYearId, termId, status: "MODERATION", limit: 1, offset: 0 },
    { enabled: canReadAssessments && hasPeriod },
  );
  // Same query string as the School report's academic section, so the request is shared.
  const academics = useSchoolData<{ data: { missingCount?: unknown } }>(
    "/reports/academics",
    { academicYearId, termId },
    { enabled: canReadAcademicReport && hasPeriod },
  );
  const studentAttendance = useSchoolData<{ data: unknown }>(
    "/reports/attendance",
    { from, to, type: "STUDENT_DAILY" },
    { enabled: canReadAttendanceReport },
  );
  const staffAttendance = useSchoolData<{ data: unknown }>(
    "/reports/attendance",
    { from, to, type: "STAFF_DAILY" },
    { enabled: canReadAttendanceReport },
  );
  const timetables = useSchoolData<{ data: unknown }>(
    `/academic-years/${encodeURIComponent(academicYearId)}/timetables`,
    {},
    { enabled: canReadTimetable && Boolean(academicYearId) },
  );
  const activeStaff = useSchoolList<unknown>(
    "/staff",
    { status: "ACTIVE", limit: 1, offset: 0 },
    { enabled: canReadStaff },
  );
  const activeDepartments = useSchoolList<unknown>(
    "/departments",
    { status: "ACTIVE", limit: 1, offset: 0 },
    { enabled: canReadStaff },
  );

  const assessmentsOff = !canReadAssessments
    ? "Needs assessment and academic configuration read access."
    : noPeriod;
  const academicOff = !canReadAcademicReport ? "Needs academic report access." : noPeriod;
  const attendanceOff = "Needs attendance report access.";
  const timetableOff = !canReadTimetable
    ? "Needs timetable and academic configuration read access."
    : "Select an academic year under School report.";
  const staffOff = "Needs staff profile read access.";

  return {
    from,
    to,
    has,
    moderation: toSignal(
      canReadAssessments && hasPeriod,
      assessmentsOff,
      moderation,
      (data) => data.meta?.total,
    ),
    missingResults: toSignal(
      canReadAcademicReport && hasPeriod,
      academicOff,
      academics,
      (data) => data.data?.missingCount,
    ),
    studentAbsences: toSignal(canReadAttendanceReport, attendanceOff, studentAttendance, (data) =>
      sumStatus(data, "ABSENT"),
    ),
    studentLate: toSignal(canReadAttendanceReport, attendanceOff, studentAttendance, (data) =>
      sumStatus(data, "LATE"),
    ),
    staffAbsences: toSignal(canReadAttendanceReport, attendanceOff, staffAttendance, (data) =>
      sumStatus(data, "ABSENT"),
    ),
    draftTimetables: toSignal(
      canReadTimetable && Boolean(academicYearId),
      timetableOff,
      timetables,
      (data) => countTimetables(data, "DRAFT"),
    ),
    publishedTimetables: toSignal(
      canReadTimetable && Boolean(academicYearId),
      timetableOff,
      timetables,
      (data) => countTimetables(data, "PUBLISHED"),
    ),
    activeStaff: toSignal(canReadStaff, staffOff, activeStaff, (data) => data.meta?.total),
    activeDepartments: toSignal(
      canReadStaff,
      staffOff,
      activeDepartments,
      (data) => data.meta?.total,
    ),
  };
}

type DeputySignals = ReturnType<typeof useDeputySignals>;

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/** Hrefs of the school modules the current permissions expose. */
function useVisibleHrefs() {
  const { school } = useAuth();
  return new Set(getVisibleSchoolNavigationItems(school).map((item) => item.href));
}

type AttentionCheck = {
  id: string;
  name: string;
  signal: Signal;
  describe: (count: number) => string;
  href: string;
};

function attentionChecks(signals: DeputySignals): AttentionCheck[] {
  return [
    {
      id: "moderation",
      name: "Assessments awaiting moderation",
      signal: signals.moderation,
      describe: (count) =>
        `${plural(count, "assessment is", "assessments are")} awaiting moderation this term.`,
      href: "/examinations",
    },
    {
      id: "missing-results",
      name: "Results not yet entered",
      signal: signals.missingResults,
      describe: (count) =>
        `${plural(count, "expected result has", "expected results have")} not been entered this term.`,
      href: "/examinations",
    },
    {
      id: "draft-timetables",
      name: "Unpublished timetables",
      signal: signals.draftTimetables,
      describe: (count) =>
        `${plural(count, "timetable is", "timetables are")} still in draft for this academic year.`,
      href: "/timetable",
    },
    {
      id: "student-absences",
      name: "Student absences",
      signal: signals.studentAbsences,
      describe: (count) =>
        `${plural(count, "student absence was", "student absences were")} marked on daily registers in the last 7 days.`,
      href: "/attendance",
    },
    {
      id: "staff-absences",
      name: "Staff absences",
      signal: signals.staffAbsences,
      describe: (count) =>
        `${plural(count, "staff absence was", "staff absences were")} marked on staff registers in the last 7 days.`,
      href: "/attendance",
    },
  ];
}

function flaggedChecks(signals: DeputySignals) {
  return attentionChecks(signals).filter(
    (check) => check.signal.status === "ready" && check.signal.count > 0,
  );
}

function periodLabel(period: AcademicPeriodSelection) {
  return period.selectedYear && period.selectedTerm
    ? `${period.selectedYear.name} · ${period.selectedTerm.name}`
    : null;
}

/** Record-based items for the Deputy to follow up, shown above the school overview. */
export function DeputyAttentionSummary({
  academicPeriod,
}: {
  academicPeriod: AcademicPeriodSelection;
}) {
  const signals = useDeputySignals(academicPeriod);
  const visibleHrefs = useVisibleHrefs();
  const checks = attentionChecks(signals);
  const flagged = flaggedChecks(signals);
  const loading = checks.filter((check) => check.signal.status === "loading");
  const failed = checks.filter(
    (check) =>
      check.signal.status === "error" ||
      check.signal.status === "restricted" ||
      check.signal.status === "invalid",
  );
  const notChecked = checks.filter((check) => check.signal.status === "off");
  const ran = checks.length - notChecked.length;
  const period = periodLabel(academicPeriod);

  return (
    <section aria-labelledby="deputy-attention-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight" id="deputy-attention-heading">
          Needs attention
        </h2>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Flagged from current school records{period ? ` for ${period}` : ""} and the last 7 days (
          {signals.from} to {signals.to}). This list is read-only; open a module to act.
        </p>
      </div>
      <Card className="shadow-none">
        <CardContent className="space-y-4 p-4 sm:p-5">
          {flagged.length > 0 && (
            <ul aria-label="Flagged items" className="divide-y">
              {flagged.map((check) => (
                <li
                  className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  data-attention={check.id}
                  key={check.id}
                >
                  <div className="flex items-start gap-3">
                    <CircleAlert
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                    />
                    <p className="text-sm">
                      {check.signal.status === "ready" ? check.describe(check.signal.count) : null}
                    </p>
                  </div>
                  {visibleHrefs.has(check.href) && (
                    <Link
                      className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline"
                      to={check.href}
                    >
                      Review<span className="sr-only">: {check.name.toLowerCase()}</span>
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
          {loading.length > 0 && (
            <p className="text-sm text-muted-foreground" role="status">
              Checking school records...
            </p>
          )}
          {flagged.length === 0 && loading.length === 0 && failed.length === 0 && ran > 0 && (
            <p className="text-sm text-muted-foreground" role="status">
              Nothing is flagged in the records you can see.
            </p>
          )}
          {ran === 0 && (
            <p className="text-sm text-muted-foreground" role="status">
              No attention checks can run with the current permissions and period.
            </p>
          )}
          {failed.length > 0 && (
            <div
              className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3"
              role="alert"
            >
              <p className="text-sm">
                Not checked because the server could not provide the data:{" "}
                {failed.map((check) => check.name.toLowerCase()).join(", ")}.
              </p>
              <div className="flex flex-wrap gap-2">
                {failed.map((check) =>
                  check.signal.status === "error" ? (
                    <Button
                      key={check.id}
                      onClick={check.signal.retry}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Retry {check.name.toLowerCase()}
                    </Button>
                  ) : null,
                )}
              </div>
            </div>
          )}
          {notChecked.length > 0 && (
            <p className="text-xs leading-5 text-muted-foreground">
              Not checked: {notChecked.map((check) => check.name.toLowerCase()).join(", ")}. These
              need a permission this workspace does not hold, or a selected academic period.
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function SignalFigure({ label, signal, note }: { label: string; signal: Signal; note: string }) {
  let value: ReactNode;
  let detail = note;
  switch (signal.status) {
    case "ready":
      value = signal.count;
      break;
    case "loading":
      value = "Loading...";
      break;
    case "off":
      value = "Not available";
      detail = signal.reason;
      break;
    case "restricted":
      value = "Not authorized";
      detail = "The server did not authorize this figure.";
      break;
    case "invalid":
      value = "Unavailable";
      detail = "The server did not return a usable figure.";
      break;
    case "error":
      value = "Unavailable";
      detail = "This figure could not be loaded.";
      break;
  }
  return (
    <div className="rounded-lg border p-3" data-signal-state={signal.status}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd
        className={
          typeof value === "number"
            ? "mt-1 text-xl font-semibold tabular-nums"
            : "mt-1 text-sm font-medium text-muted-foreground"
        }
      >
        {value}
      </dd>
      <dd className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</dd>
      {signal.status === "error" && (
        <dd className="mt-2">
          <Button onClick={signal.retry} size="sm" type="button" variant="outline">
            Retry {label.toLowerCase()}
          </Button>
        </dd>
      )}
    </div>
  );
}

type ModuleAction = {
  href: string;
  manageLabel: string;
  viewLabel: string;
  /** Any of these lets the user change records in the module; otherwise it is read-only. */
  managePermissions: readonly string[];
};

/**
 * Links to modules the current permissions expose, labelled as an authorized action or as
 * read-only. Modules the user cannot open are not linked at all.
 */
function ModuleActions({ actions }: { actions: readonly ModuleAction[] }) {
  const { school } = useAuth();
  const visibleHrefs = useVisibleHrefs();
  const granted = new Set(school?.permissions ?? []);
  const available = actions.filter((action) => visibleHrefs.has(action.href));
  if (available.length === 0) {
    return (
      <p className="text-xs leading-5 text-muted-foreground">
        No module in this area is available to the current permissions.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {available.map((action) => {
        const canManage = action.managePermissions.some((permission) => granted.has(permission));
        return (
          <li className="flex flex-wrap items-center justify-between gap-2" key={action.href}>
            <Link
              className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
              to={action.href}
            >
              {canManage ? action.manageLabel : action.viewLabel}
              <ArrowUpRight aria-hidden="true" className="size-3.5" />
            </Link>
            <Badge variant={canManage ? "default" : "outline"}>
              {canManage ? "You can act" : "Read-only"}
            </Badge>
          </li>
        );
      })}
    </ul>
  );
}

function NotRecorded({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-dashed p-3 text-xs leading-5 text-muted-foreground">
      {children}
    </p>
  );
}

function CoordinationCard({
  id,
  title,
  description,
  icon: Icon,
  children,
}: {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`deputy-${id}-heading`}>
      <Card className="h-full shadow-none">
        <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base" id={`deputy-${id}-heading`}>
              {title}
            </CardTitle>
            <p className="text-sm leading-6 text-muted-foreground">{description}</p>
          </div>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
            <Icon aria-hidden="true" className="size-4" />
          </span>
        </CardHeader>
        <CardContent className="space-y-4">{children}</CardContent>
      </Card>
    </section>
  );
}

const studentWritePermissions = [
  "students.profile.update",
  "students.profile.status",
  "students.guardian.manage",
  "guardians.profile.manage",
  "admissions.application.admit",
];

const reportNames: Record<ReportType, string> = {
  students: "Students",
  attendance: "Attendance",
  academics: "Academic results",
  finance: "Finance",
  staff: "Staff",
};

/** Coordination areas for the Deputy Headteacher, shown below the school overview. */
export function DeputyCoordinationSections({
  academicPeriod,
}: {
  academicPeriod: AcademicPeriodSelection;
}) {
  const { school } = useAuth();
  const signals = useDeputySignals(academicPeriod);
  const granted = new Set(school?.permissions ?? []);
  const flagged = flaggedChecks(signals);
  const availableReports = (Object.keys(reportNames) as ReportType[]).filter((report) =>
    canViewReport(report, granted),
  );
  const canPublishTimetable = signals.has("timetable.publish");

  return (
    <section aria-labelledby="deputy-coordination-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight" id="deputy-coordination-heading">
          Coordination and supervision
        </h2>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Figures come from live school records. "You can act" marks modules where your permissions
          allow changes; "Read-only" modules can be reviewed but not changed.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CoordinationCard
          description="Assessment progress and academic configuration for the selected term."
          icon={GraduationCap}
          id="academic"
          title="Academic supervision"
        >
          <dl className="grid gap-3 sm:grid-cols-2">
            <SignalFigure
              label="Awaiting moderation"
              note="Assessments in the moderation stage"
              signal={signals.moderation}
            />
            <SignalFigure
              label="Results not entered"
              note="Expected results still missing"
              signal={signals.missingResults}
            />
          </dl>
          <ModuleActions
            actions={[
              {
                href: "/examinations",
                manageLabel: "Coordinate assessments",
                viewLabel: "Review assessments",
                managePermissions: ["assessments.manage", "results.moderate"],
              },
              {
                href: "/academics",
                manageLabel: "Manage academic configuration",
                viewLabel: "View academic configuration",
                managePermissions: ["academics.configuration.manage"],
              },
            ]}
          />
        </CoordinationCard>

        <CoordinationCard
          description="Staffing, departments and teaching assignments."
          icon={UsersRound}
          id="staff"
          title="Staff coordination"
        >
          <dl className="grid gap-3 sm:grid-cols-3">
            <SignalFigure
              label="Active staff"
              note="Active staff records"
              signal={signals.activeStaff}
            />
            <SignalFigure
              label="Active departments"
              note="Active departments"
              signal={signals.activeDepartments}
            />
            <SignalFigure
              label="Staff absences"
              note="Staff registers, last 7 days"
              signal={signals.staffAbsences}
            />
          </dl>
          <ModuleActions
            actions={[
              {
                href: "/staff",
                manageLabel: "Manage teaching assignments",
                viewLabel: "View staff and assignments",
                managePermissions: ["staff.assignment.manage"],
              },
            ]}
          />
          <NotRecorded>
            Teaching workload and classes without a teacher are not reported by Elimara yet.
          </NotRecorded>
        </CoordinationCard>

        <CoordinationCard
          description="Daily student registers for the last 7 days and student records."
          icon={ClipboardCheck}
          id="welfare"
          title="Student attendance and welfare"
        >
          <dl className="grid gap-3 sm:grid-cols-2">
            <SignalFigure
              label="Absences"
              note="Absent marks on daily registers"
              signal={signals.studentAbsences}
            />
            <SignalFigure
              label="Late arrivals"
              note="Late marks on daily registers"
              signal={signals.studentLate}
            />
          </dl>
          <ModuleActions
            actions={[
              {
                href: "/attendance",
                manageLabel: "Take or update registers",
                viewLabel: "Review attendance registers",
                managePermissions: ["attendance.register.manage"],
              },
              {
                href: "/students",
                manageLabel: "Manage student records",
                viewLabel: "View students",
                managePermissions: studentWritePermissions,
              },
            ]}
          />
          <NotRecorded>
            Discipline, counselling and welfare cases are not recorded in Elimara yet, so none are
            shown.
          </NotRecorded>
        </CoordinationCard>

        <CoordinationCard
          description="Timetables for the selected academic year."
          icon={CalendarDays}
          id="timetable"
          title="Timetable and school activities"
        >
          <dl className="grid gap-3 sm:grid-cols-2">
            <SignalFigure
              label="Draft timetables"
              note="Not yet published"
              signal={signals.draftTimetables}
            />
            <SignalFigure
              label="Published timetables"
              note="Visible to the school"
              signal={signals.publishedTimetables}
            />
          </dl>
          <ModuleActions
            actions={[
              {
                href: "/timetable",
                manageLabel: "Prepare the timetable",
                viewLabel: "View the timetable",
                managePermissions: ["timetable.manage"],
              },
            ]}
          />
          {signals.has("timetable.read") && (
            <p className="text-xs leading-5 text-muted-foreground">
              {canPublishTimetable
                ? "Your permissions also allow publishing timetables."
                : "Publishing a timetable needs the timetable publish permission, which this workspace does not hold."}
            </p>
          )}
          {granted.has("calendar.read") ? (
            <ModuleActions
              actions={[
                {
                  href: "/calendar",
                  manageLabel: "Prepare school events",
                  viewLabel: "View the school calendar",
                  managePermissions: ["calendar.manage"],
                },
              ]}
            />
          ) : (
            <NotRecorded>
              School events need the calendar read permission, which your account does not have, so
              none are shown.
            </NotRecorded>
          )}
        </CoordinationCard>

        <CoordinationCard
          description="Tasks delegated by the Headteacher and their follow-up."
          icon={ListChecks}
          id="tasks"
          title="Delegated tasks and follow-ups"
        >
          {granted.has("leadership.tasks.work") ? (
            <ModuleActions
              actions={[
                {
                  href: "/leadership-coordination",
                  manageLabel: "Open your delegated tasks",
                  viewLabel: "Open your delegated tasks",
                  managePermissions: ["leadership.tasks.work"],
                },
              ]}
            />
          ) : (
            <NotRecorded>
              Delegated tasks need the task permission, which your account does not have, so no
              tasks are shown. Use Needs attention above for follow-ups found in school records.
            </NotRecorded>
          )}
        </CoordinationCard>

        <CoordinationCard
          description="Reports to review and matters to brief the Headteacher on."
          icon={MessageSquareText}
          id="briefing"
          title="Reports and Headteacher briefing"
        >
          <div className="space-y-1 text-sm">
            <p className="font-medium">Matters to raise with the Headteacher</p>
            <p className="text-muted-foreground" data-testid="deputy-briefing-count">
              {flagged.length === 0
                ? "No record-based matters are flagged right now."
                : `${plural(flagged.length, "matter is", "matters are")} flagged under Needs attention: ${flagged
                    .map((check) => check.name.toLowerCase())
                    .join(", ")}.`}
            </p>
          </div>
          {availableReports.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm">
                <span className="font-medium">Reports you can review: </span>
                <span className="text-muted-foreground">
                  {availableReports.map((report) => reportNames[report]).join(", ")}.
                </span>
              </p>
              <ModuleActions
                actions={[
                  {
                    href: "/reports",
                    manageLabel: "Open reports",
                    viewLabel: "Open reports",
                    managePermissions: [],
                  },
                ]}
              />
            </div>
          ) : (
            <p className="text-xs leading-5 text-muted-foreground">
              No school report is available to the current permissions.
            </p>
          )}
          {granted.has("leadership.reports.submit") || granted.has("leadership.matters.raise") ? (
            <ModuleActions
              actions={[
                {
                  href: "/leadership-coordination",
                  manageLabel: "Prepare a report or raise a matter with the Headteacher",
                  viewLabel: "Prepare a report or raise a matter with the Headteacher",
                  managePermissions: ["leadership.reports.submit", "leadership.matters.raise"],
                },
              ]}
            />
          ) : (
            <NotRecorded>
              Reporting to the Headteacher needs the leadership report or matter permissions, which
              your account does not have. Share these matters through your school's usual channels.
            </NotRecorded>
          )}
        </CoordinationCard>
      </div>
    </section>
  );
}
