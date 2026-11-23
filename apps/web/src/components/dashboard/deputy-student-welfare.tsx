import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { DashboardDataTable } from "@/components/dashboard/dashboard-primitives";
import {
  fetchAll,
  isCount,
  isRecord,
  isText,
  localDate,
  Notice,
  PartialNotice,
  QueryFailure,
} from "@/components/dashboard/deputy-read-helpers";
import type { AcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSchoolData } from "@/lib/api/school-data";

/**
 * Deputy Headteacher student attendance follow-up: read-only.
 *
 * - Daily totals: `GET /attendance/summary?type=STUDENT_DAILY` (`attendance.register.read`), which
 *   returns counts only and identifies no student.
 * - Repeated absences (TD-9 Stage 3a): `GET /attendance/repeated-absence`, which needs
 *   `attendance.register.read` and `students.profile.read`. The server applies the school's
 *   setting (default: 3 absent school days within the last 20 school days), counts only ABSENT
 *   marks on daily registers on school days, and returns the minimum identification. Without
 *   `students.profile.read` it is not requested.
 *
 * Absence reasons are never shown, and nothing here is a welfare or disciplinary finding.
 *
 * Not built, pending an approved design: welfare concerns, conduct incidents, follow-up actions,
 * escalation to the Headteacher and decision records (see
 * docs/architecture/student-welfare-discipline-proposal.md).
 */

export const windowOptions = [7, 14, 30] as const;
type WindowDays = (typeof windowOptions)[number];
const classLimit = 500;

function rangeFor(days: WindowDays, today: string) {
  const [year, month, day] = today.split("-").map(Number);
  const start = new Date(year as number, (month as number) - 1, day as number);
  start.setDate(start.getDate() - (days - 1));
  return { from: localDate(start), to: today };
}

// ---------------------------------------------------------------------------------------------
// Daily totals
// ---------------------------------------------------------------------------------------------

type DailyTotals = { date: string; present: number; absent: number; late: number; left: number };

function dailyTotals(data: unknown): DailyTotals[] | null {
  if (!isRecord(data) || !Array.isArray(data.data)) return null;
  const byDate = new Map<string, DailyTotals>();
  for (const row of data.data) {
    if (!isRecord(row) || !isText(row.date) || !isCount(row.total)) return null;
    const date = row.date.slice(0, 10);
    const totals = byDate.get(date) ?? { date, present: 0, absent: 0, late: 0, left: 0 };
    if (row.status === "PRESENT") totals.present += row.total;
    else if (row.status === "ABSENT") totals.absent += row.total;
    else if (row.status === "LATE") totals.late += row.total;
    else if (row.status === "EARLY_DEPARTURE") totals.left += row.total;
    else return null;
    byDate.set(date, totals);
  }
  return [...byDate.values()].sort((left, right) => right.date.localeCompare(left.date));
}

// ---------------------------------------------------------------------------------------------
// Repeated absences (server report)
// ---------------------------------------------------------------------------------------------

export type RepeatedAbsenceRow = {
  student: { id: string; admissionNumber: string; givenName: string; familyName: string };
  classId: string | null;
  className: string | null;
  branchId: string | null;
  absentDays: number;
  absentDates: string[];
};

type RepeatedAbsenceResponse = {
  data: RepeatedAbsenceRow[];
  meta: {
    total: number;
    limit: number;
    offset: number;
    setting: { absentDaysThreshold: number; windowSchoolDays: number; isDefault: boolean };
    window: { from: string | null; to: string | null; schoolDays: number; complete: boolean };
  };
};

/** The report in its documented shape, or null when the server returned something else. */
function parseReport(value: unknown): RepeatedAbsenceResponse | null {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.meta)) return null;
  const { setting, window, total } = value.meta;
  if (
    !isRecord(setting) ||
    !isCount(setting.absentDaysThreshold) ||
    !isCount(setting.windowSchoolDays) ||
    typeof setting.isDefault !== "boolean" ||
    !isRecord(window) ||
    !isCount(window.schoolDays) ||
    typeof window.complete !== "boolean" ||
    !isCount(total)
  ) {
    return null;
  }
  const rowsValid = value.data.every(
    (row) =>
      isRecord(row) &&
      isRecord(row.student) &&
      isText(row.student.id) &&
      isText(row.student.admissionNumber) &&
      isCount(row.absentDays) &&
      Array.isArray(row.absentDates),
  );
  return rowsValid ? (value as RepeatedAbsenceResponse) : null;
}

/** Read limit for one page of the repeated-absence list. */
export const repeatedAbsenceLimit = 100;

// ---------------------------------------------------------------------------------------------
// View
// ---------------------------------------------------------------------------------------------

function Panel({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`deputy-welfare-${id}-heading`}>
      <Card className="h-full shadow-none">
        <CardHeader className="space-y-1">
          <CardTitle className="text-base" id={`deputy-welfare-${id}-heading`}>
            {title}
          </CardTitle>
          <p className="text-sm leading-6 text-muted-foreground">{description}</p>
        </CardHeader>
        <CardContent className="space-y-4">{children}</CardContent>
      </Card>
    </section>
  );
}

function Loading({ children }: { children: ReactNode }) {
  return (
    <p className="text-sm text-muted-foreground" role="status">
      {children}
    </p>
  );
}

function AttendanceLink({ canManage }: { canManage: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link
        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        to="/attendance"
      >
        {canManage ? "Take or correct student registers" : "Review student registers"}
      </Link>
      <Badge variant={canManage ? "default" : "outline"}>
        {canManage ? "You can act" : "Read-only"}
      </Badge>
    </div>
  );
}

const notYetAvailable = [
  "Recording welfare concerns or safeguarding matters",
  "Recording conduct or disciplinary incidents",
  "Tracking follow-up actions and their status",
  "Escalating serious incidents to the Headteacher",
  "Recording decisions and the actions taken",
];

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

export function DeputyStudentWelfare({
  academicPeriod,
}: {
  academicPeriod: AcademicPeriodSelection;
}) {
  const { school } = useAuth();
  const schoolId = school?.id ?? "";
  const granted = new Set(school?.permissions ?? []);
  const has = (permission: string) => granted.has(permission);
  const controlId = useId();

  const canReadAttendance = has("attendance.register.read");
  const canIdentifyStudents = canReadAttendance && has("students.profile.read");
  const canReadClasses = has("academics.configuration.read");
  const yearId = academicPeriod.selectedYearId;

  const [today] = useState(() => localDate(new Date()));
  const [windowDays, setWindowDays] = useState<WindowDays>(14);
  const [classId, setClassId] = useState("");
  const { from, to } = rangeFor(windowDays, today);

  const summary = useSchoolData<unknown>(
    "/attendance/summary",
    { from, to, type: "STUDENT_DAILY" },
    { enabled: canReadAttendance },
  );
  const classes = useQuery({
    queryKey: ["school-data", school?.id, "deputy-welfare-classes", yearId],
    queryFn: ({ signal }) =>
      fetchAll(schoolId, "/classes", { academicYearId: yearId }, classLimit, signal),
    enabled: canIdentifyStudents && canReadClasses && Boolean(school) && Boolean(yearId),
  });
  const repeated = useSchoolData<unknown>(
    "/attendance/repeated-absence",
    { limit: repeatedAbsenceLimit, ...(classId ? { classId } : {}) },
    { enabled: canIdentifyStudents },
  );

  if (!canReadAttendance) return null;

  const classNames = new Map(
    (classes.data?.items ?? []).flatMap((row) =>
      isRecord(row) && isText(row.id) && typeof row.name === "string"
        ? [[row.id, row.name.trim()] as const]
        : [],
    ),
  );
  const canManageRegisters = has("attendance.register.manage");

  // --- Daily totals
  let totalsBody: ReactNode;
  if (summary.isError) {
    totalsBody = (
      <QueryFailure
        error={summary.error}
        label="Retry daily attendance"
        onRetry={() => void summary.refetch()}
      />
    );
  } else if (summary.isPending) {
    totalsBody = <Loading>Loading daily attendance...</Loading>;
  } else {
    const rows = dailyTotals(summary.data);
    totalsBody =
      rows === null ? (
        <Notice>The server returned attendance in an unexpected format.</Notice>
      ) : rows.length === 0 ? (
        <Notice>No student daily registers were marked in this period.</Notice>
      ) : (
        <DashboardDataTable
          caption={`Student daily attendance, ${from} to ${to}`}
          headers={["Date", "Present", "Absent", "Late", "Left early"]}
        >
          {rows.map((row) => (
            <tr className="border-t" key={row.date}>
              <th className="px-4 py-3 font-medium tabular-nums" scope="row">
                {row.date}
              </th>
              <td className="px-4 py-3 tabular-nums">{row.present}</td>
              <td className="px-4 py-3 tabular-nums">{row.absent}</td>
              <td className="px-4 py-3 tabular-nums">{row.late}</td>
              <td className="px-4 py-3 tabular-nums">{row.left}</td>
            </tr>
          ))}
        </DashboardDataTable>
      );
  }

  // --- Repeated absences
  let absenceBody: ReactNode;
  let rule = "the school's repeated-absence setting";
  if (!canIdentifyStudents) {
    absenceBody = (
      <Notice>
        Identifying individual students needs student record read access, so no student-level
        attendance is shown.
      </Notice>
    );
  } else if (repeated.isError) {
    absenceBody = (
      <QueryFailure
        error={repeated.error}
        label="Retry repeated absences"
        onRetry={() => void repeated.refetch()}
      />
    );
  } else if (repeated.isPending) {
    absenceBody = <Loading>Checking student registers...</Loading>;
  } else if (!parseReport(repeated.data)) {
    absenceBody = <Notice>The server returned the report in an unexpected format.</Notice>;
  } else {
    const report = parseReport(repeated.data) as RepeatedAbsenceResponse;
    const { setting, window, total } = report.meta;
    rule = `absent on at least ${setting.absentDaysThreshold} of the last ${setting.windowSchoolDays} school days (${setting.isDefault ? "school default" : "set by the school"})`;
    const rows = report.data;
    absenceBody =
      window.schoolDays === 0 ? (
        <Notice>No school day with a student daily register was found.</Notice>
      ) : (
        <>
          <p className="text-sm" data-testid="repeated-absence-window">
            Counting {window.schoolDays} school {plural(window.schoolDays, "day", "days")} from{" "}
            {window.from} to {window.to}.
          </p>
          {!window.complete && (
            <PartialNotice>
              Fewer school days have registers than the {setting.windowSchoolDays}-day window, so
              the count covers only those days.
            </PartialNotice>
          )}
          {total > rows.length && (
            <PartialNotice>
              Showing the first {rows.length} of {total} students. Choose a class to narrow the
              list.
            </PartialNotice>
          )}
          {rows.length === 0 ? (
            <Notice>No student meets the follow-up rule in this period.</Notice>
          ) : (
            <DashboardDataTable
              caption={`Students absent on at least ${setting.absentDaysThreshold} of the last ${setting.windowSchoolDays} school days`}
              headers={["Student", "Class", "Days absent", "Absent on"]}
            >
              {rows.map((row) => (
                <tr className="border-t" data-student={row.student.id} key={row.student.id}>
                  <th className="px-4 py-3 font-medium" scope="row">
                    <Link
                      className="text-primary underline-offset-4 hover:underline"
                      to={`/students?q=${encodeURIComponent(row.student.admissionNumber)}`}
                    >
                      {row.student.givenName} {row.student.familyName}
                      <span className="block text-xs text-muted-foreground">
                        {row.student.admissionNumber}
                      </span>
                    </Link>
                  </th>
                  <td className="px-4 py-3">{row.className ?? "Class not shown"}</td>
                  <td className="px-4 py-3 tabular-nums">{row.absentDays}</td>
                  <td className="px-4 py-3 text-xs tabular-nums">{row.absentDates.join(", ")}</td>
                </tr>
              ))}
            </DashboardDataTable>
          )}
        </>
      );
  }

  return (
    <section aria-labelledby="deputy-student-welfare-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight" id="deputy-student-welfare-heading">
          Student attendance follow-up
        </h2>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Read-only: this view changes no register, student record or status. It is an attendance
          follow-up list, not a welfare or disciplinary finding, and absence reasons are not shown.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <label className="space-y-1 text-sm" htmlFor={`${controlId}-window`}>
          <span className="block font-medium">Daily totals period</span>
          <select
            className="h-9 rounded-md border bg-background px-2"
            id={`${controlId}-window`}
            onChange={(event) => setWindowDays(Number(event.target.value) as WindowDays)}
            value={windowDays}
          >
            {windowOptions.map((days) => (
              <option key={days} value={days}>
                Last {days} days
              </option>
            ))}
          </select>
        </label>
        {canIdentifyStudents && canReadClasses && classNames.size > 0 && (
          <label className="space-y-1 text-sm" htmlFor={`${controlId}-class`}>
            <span className="block font-medium">Class</span>
            <select
              className="h-9 rounded-md border bg-background px-2"
              id={`${controlId}-class`}
              onChange={(event) => setClassId(event.target.value)}
              value={classId}
            >
              <option value="">All classes</option>
              {[...classNames].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          description={`Totals from student daily registers, ${from} to ${to}. No student is identified.`}
          id="daily"
          title="Daily student attendance"
        >
          {totalsBody}
          <AttendanceLink canManage={canManageRegisters} />
        </Panel>
        <Panel
          description={`Students ${rule}. Only absences on daily registers on school days count.`}
          id="repeated"
          title="Repeated absences"
        >
          {absenceBody}
          <p className="text-xs leading-5 text-muted-foreground">
            School days are weekdays with a daily register, inside an active term. Late arrivals and
            early departures are not counted as absences.
          </p>
        </Panel>
      </div>

      <Panel
        description="These need new records, permissions and an approved privacy design before they can be built."
        id="not-available"
        title="Welfare and discipline: not available yet"
      >
        <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="welfare-not-available">
          {notYetAvailable.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          Until then, record and escalate welfare and conduct matters through the school's existing
          procedures, not in Elimara.
        </p>
      </Panel>
    </section>
  );
}
