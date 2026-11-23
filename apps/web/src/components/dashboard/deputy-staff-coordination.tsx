import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { DashboardDataTable } from "@/components/dashboard/dashboard-primitives";
import {
  fetchAll,
  fetchUnpaged,
  inPool,
  isRecord,
  isText,
  localDate,
  MalformedResponseError,
  Notice,
  PartialNotice,
  QueryFailure,
} from "@/components/dashboard/deputy-read-helpers";
import type { AcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Deputy Headteacher staff coordination: read-only follow-up views.
 *
 * Built only from existing, server-authorized reads, each requested only when the matching
 * permissions are present:
 * - staff attendance: `GET /attendance/registers?type=STAFF_DAILY` and each register's records
 *   (`attendance.register.read`), with names from `GET /staff` (`staff.profile.read`);
 * - lessons needing cover: today's absences against the selected year's published timetable
 *   lessons (`timetable.read`, `academics.configuration.read`);
 * - teaching coverage: active class-subject offerings (`academics.configuration.read`) without an
 *   active subject assignment held by an active staff member (`staff.assignment.read`).
 *
 * Nothing here writes. Staff records, employment, status, assignments and the timetable change
 * only on their own pages, under their own permissions. Every list has a read limit; when a limit
 * is reached the view says so, and the coverage check reports no gaps it cannot prove.
 */

const weekdays = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
] as const;

/** The last 7 days including today, and today's weekday. */
function useWindow() {
  const [range] = useState(() => {
    const now = new Date();
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { from: localDate(start), to: localDate(now), weekday: weekdays[now.getDay()] };
  });
  return range;
}

// ---------------------------------------------------------------------------------------------
// Staff directory (names only)
// ---------------------------------------------------------------------------------------------

/** Read limit for the staff directory used to show names. */
export const staffDirectoryLimit = 500;

type StaffName = { id: string; name: string; active: boolean };

function parseStaff(value: unknown): StaffName | null {
  if (!isRecord(value) || !isText(value.id)) return null;
  const name = [value.givenName, value.familyName]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .map((part) => part.trim())
    .join(" ");
  return { id: value.id, name: name || "Name unavailable", active: value.status === "ACTIVE" };
}

function useStaffDirectory(enabled: boolean) {
  const { school } = useAuth();
  const schoolId = school?.id ?? "";
  return useQuery({
    queryKey: ["school-data", school?.id, "deputy-staff-directory"],
    queryFn: async ({ signal }) => {
      const result = await fetchAll(schoolId, "/staff", {}, staffDirectoryLimit, signal);
      const staff = result.items.map(parseStaff);
      if (staff.some((item) => item === null)) throw new MalformedResponseError();
      return { staff: staff as StaffName[], partial: result.partial };
    },
    enabled: enabled && Boolean(school),
  });
}

// ---------------------------------------------------------------------------------------------
// Staff attendance and punctuality
// ---------------------------------------------------------------------------------------------

/** Read limit for staff daily registers in the 7-day window. */
export const staffRegisterLimit = 50;

type StaffMark = { staffId: string; date: string; status: string };

const markStatuses = ["PRESENT", "ABSENT", "LATE", "EARLY_DEPARTURE"];

function useStaffAttendance(enabled: boolean, from: string, to: string) {
  const { school } = useAuth();
  const schoolId = school?.id ?? "";
  return useQuery({
    queryKey: ["school-data", school?.id, "deputy-staff-attendance", from, to],
    queryFn: async ({ signal }) => {
      const registers = await fetchAll(
        schoolId,
        "/attendance/registers",
        { type: "STAFF_DAILY", from, to },
        staffRegisterLimit,
        signal,
      );
      const parsed = registers.items.map((register) =>
        isRecord(register) && isText(register.id) && isText(register.date)
          ? { id: register.id, date: register.date.slice(0, 10) }
          : null,
      );
      if (parsed.some((item) => item === null)) throw new MalformedResponseError();
      const lists = await inPool(parsed as Array<{ id: string; date: string }>, (register) =>
        fetchUnpaged(
          schoolId,
          `/attendance/registers/${encodeURIComponent(register.id)}/records`,
          signal,
        ).then((records) =>
          records.map((record): StaffMark | null =>
            isRecord(record) &&
            isText(record.staffId) &&
            typeof record.status === "string" &&
            markStatuses.includes(record.status)
              ? { staffId: record.staffId, date: register.date, status: record.status }
              : null,
          ),
        ),
      );
      const marks = lists.flat();
      if (marks.some((mark) => mark === null)) throw new MalformedResponseError();
      return {
        marks: marks as StaffMark[],
        registerCount: parsed.length,
        partial: registers.partial,
      };
    },
    enabled: enabled && Boolean(school),
  });
}

type StaffTally = { staffId: string; absent: number; late: number; earlyDeparture: number };

function tallyMarks(marks: readonly StaffMark[]): StaffTally[] {
  const tallies = new Map<string, StaffTally>();
  for (const mark of marks) {
    if (mark.status === "PRESENT") continue;
    const tally = tallies.get(mark.staffId) ?? {
      staffId: mark.staffId,
      absent: 0,
      late: 0,
      earlyDeparture: 0,
    };
    if (mark.status === "ABSENT") tally.absent += 1;
    if (mark.status === "LATE") tally.late += 1;
    if (mark.status === "EARLY_DEPARTURE") tally.earlyDeparture += 1;
    tallies.set(mark.staffId, tally);
  }
  return [...tallies.values()].sort(
    (left, right) =>
      right.absent - left.absent ||
      right.late - left.late ||
      right.earlyDeparture - left.earlyDeparture,
  );
}

// ---------------------------------------------------------------------------------------------
// Lessons needing cover today
// ---------------------------------------------------------------------------------------------

type Lesson = {
  id: string;
  classId: string;
  staffId: string;
  weekday: string;
  startPeriodId: string;
  endPeriodId: string;
};

function parseLesson(value: unknown): Lesson | null {
  if (
    !isRecord(value) ||
    !isText(value.id) ||
    !isText(value.classId) ||
    !isText(value.staffId) ||
    !isText(value.weekday) ||
    !isText(value.startPeriodId) ||
    !isText(value.endPeriodId)
  ) {
    return null;
  }
  return {
    id: value.id,
    classId: value.classId,
    staffId: value.staffId,
    weekday: value.weekday,
    startPeriodId: value.startPeriodId,
    endPeriodId: value.endPeriodId,
  };
}

function namesOf(rows: readonly unknown[]) {
  return new Map(
    rows.flatMap((row) =>
      isRecord(row) && isText(row.id) && typeof row.name === "string"
        ? [[row.id, row.name.trim()] as const]
        : [],
    ),
  );
}

function usePublishedLessons(enabled: boolean, academicYearId: string) {
  const { school } = useAuth();
  const schoolId = school?.id ?? "";
  return useQuery({
    queryKey: ["school-data", school?.id, "deputy-published-lessons", academicYearId],
    queryFn: async ({ signal }) => {
      const timetables = await fetchUnpaged(
        schoolId,
        `/academic-years/${encodeURIComponent(academicYearId)}/timetables`,
        signal,
      );
      const published = timetables.flatMap((timetable) =>
        isRecord(timetable) && isText(timetable.id) && timetable.status === "PUBLISHED"
          ? [timetable.id]
          : [],
      );
      const [lessonLists, periods, classes] = await Promise.all([
        inPool(published, (id) =>
          fetchUnpaged(schoolId, `/timetables/${encodeURIComponent(id)}/lessons`, signal),
        ),
        fetchUnpaged(schoolId, "/timetable-periods", signal),
        fetchAll(schoolId, "/classes", { academicYearId }, 500, signal),
      ]);
      const lessons = lessonLists.flat().map(parseLesson);
      if (lessons.some((lesson) => lesson === null)) throw new MalformedResponseError();
      return {
        publishedCount: published.length,
        lessons: lessons as Lesson[],
        periodNames: namesOf(periods),
        classNames: namesOf(classes.items),
      };
    },
    enabled: enabled && Boolean(school) && Boolean(academicYearId),
  });
}

// ---------------------------------------------------------------------------------------------
// Teaching coverage
// ---------------------------------------------------------------------------------------------

/** Read limits for the on-demand coverage check. */
export const coverageLimits = {
  classes: 200,
  offeringsPerClass: 200,
  staff: 500,
  assignments: 500,
};

type Gap = { classSubjectId: string; className: string; subjectName: string };

async function checkCoverage(
  schoolId: string,
  academicYearId: string,
  signal: AbortSignal,
): Promise<{ gaps: Gap[]; offeringCount: number; partial: boolean }> {
  const [classes, subjects, staff] = await Promise.all([
    fetchAll(
      schoolId,
      "/classes",
      { academicYearId, status: "ACTIVE" },
      coverageLimits.classes,
      signal,
    ),
    fetchAll(schoolId, "/subjects", {}, 1000, signal),
    fetchAll(schoolId, "/staff", { status: "ACTIVE" }, coverageLimits.staff, signal),
  ]);
  const classNames = namesOf(classes.items);
  const subjectNames = namesOf(subjects.items);
  const offeringLists = await inPool([...classNames.keys()], (classId) =>
    fetchAll(
      schoolId,
      "/class-subjects",
      { classId, status: "ACTIVE" },
      coverageLimits.offeringsPerClass,
      signal,
    ),
  );
  const offerings = offeringLists.flatMap((list) => list.items);
  const staffIds = staff.items.flatMap((row) => (isRecord(row) && isText(row.id) ? [row.id] : []));
  const assignmentLists = await inPool(staffIds, (staffId) =>
    fetchAll(
      schoolId,
      `/staff/${encodeURIComponent(staffId)}/assignments`,
      {},
      coverageLimits.assignments,
      signal,
    ),
  );
  const covered = new Set(
    assignmentLists
      .flatMap((list) => list.items)
      .flatMap((row) =>
        isRecord(row) &&
        row.kind === "SUBJECT" &&
        row.endedAt === null &&
        isText(row.classSubjectAssignmentId)
          ? [row.classSubjectAssignmentId]
          : [],
      ),
  );
  const gaps: Gap[] = [];
  for (const offering of offerings) {
    if (!isRecord(offering) || !isText(offering.id) || !isText(offering.classId)) {
      throw new MalformedResponseError();
    }
    if (covered.has(offering.id)) continue;
    gaps.push({
      classSubjectId: offering.id,
      className: classNames.get(offering.classId) ?? "Class name unavailable",
      subjectName:
        (isText(offering.subjectId) && subjectNames.get(offering.subjectId)) ||
        "Subject name unavailable",
    });
  }
  gaps.sort(
    (left, right) =>
      left.className.localeCompare(right.className) ||
      left.subjectName.localeCompare(right.subjectName),
  );
  const partial =
    classes.partial ||
    subjects.partial ||
    staff.partial ||
    offeringLists.some((list) => list.partial) ||
    assignmentLists.some((list) => list.partial);
  return { gaps, offeringCount: offerings.length, partial };
}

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
    <section aria-labelledby={`deputy-staff-${id}-heading`}>
      <Card className="h-full shadow-none">
        <CardHeader className="space-y-1">
          <CardTitle className="text-base" id={`deputy-staff-${id}-heading`}>
            {title}
          </CardTitle>
          <p className="text-sm leading-6 text-muted-foreground">{description}</p>
        </CardHeader>
        <CardContent className="space-y-4">{children}</CardContent>
      </Card>
    </section>
  );
}

function StaffLink({ canAssign }: { canAssign: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link
        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        to="/staff"
      >
        {canAssign
          ? "Assign teachers on the Staff page"
          : "Review teaching assignments on the Staff page"}
      </Link>
      <Badge variant={canAssign ? "default" : "outline"}>
        {canAssign ? "You can act" : "Read-only"}
      </Badge>
    </div>
  );
}

export function DeputyStaffCoordination({
  academicPeriod,
}: {
  academicPeriod: AcademicPeriodSelection;
}) {
  const { school } = useAuth();
  const granted = new Set(school?.permissions ?? []);
  const has = (permission: string) => granted.has(permission);
  const { from, to, weekday } = useWindow();
  const yearId = academicPeriod.selectedYearId;

  const canReadNames = has("staff.profile.read");
  const canReadAttendance = has("attendance.register.read") && canReadNames;
  const canReadLessons =
    canReadAttendance && has("timetable.read") && has("academics.configuration.read");
  const canCheckCoverage =
    canReadNames && has("staff.assignment.read") && has("academics.configuration.read");
  const canAssign = has("staff.assignment.manage");

  const directory = useStaffDirectory(canReadAttendance);
  const attendance = useStaffAttendance(canReadAttendance, from, to);
  const lessons = usePublishedLessons(canReadLessons, yearId);
  const [coverageRequested, setCoverageRequested] = useState(false);
  const coverage = useQuery({
    queryKey: ["school-data", school?.id, "deputy-teaching-coverage", yearId],
    queryFn: ({ signal }) => checkCoverage(school?.id ?? "", yearId, signal),
    enabled: coverageRequested && canCheckCoverage && Boolean(school) && Boolean(yearId),
  });

  if (!canReadNames) return null;

  const staffNames = new Map(directory.data?.staff.map((staff) => [staff.id, staff.name]) ?? []);
  const nameOf = (staffId: string) => staffNames.get(staffId) ?? "Staff member (name unavailable)";

  // --- Attendance panel
  let attendanceBody: ReactNode;
  if (!canReadAttendance) {
    attendanceBody = <Notice>Staff attendance needs attendance register read access.</Notice>;
  } else if (attendance.isError || directory.isError) {
    const failed = attendance.isError ? attendance : directory;
    attendanceBody = (
      <QueryFailure
        error={failed.error}
        label="Retry staff attendance"
        onRetry={() => void failed.refetch()}
      />
    );
  } else if (attendance.isPending || directory.isPending) {
    attendanceBody = (
      <p className="text-sm text-muted-foreground" role="status">
        Loading staff registers...
      </p>
    );
  } else if (attendance.data.registerCount === 0) {
    attendanceBody = <Notice>No staff registers were taken in the last 7 days.</Notice>;
  } else {
    const tallies = tallyMarks(attendance.data.marks);
    attendanceBody = (
      <>
        {attendance.data.partial && (
          <PartialNotice>
            Only the first {staffRegisterLimit} staff registers in this period were read, so these
            counts are incomplete.
          </PartialNotice>
        )}
        {tallies.length === 0 ? (
          <Notice>
            No absences, late arrivals or early departures were marked on{" "}
            {attendance.data.registerCount} staff{" "}
            {attendance.data.registerCount === 1 ? "register" : "registers"}.
          </Notice>
        ) : (
          <DashboardDataTable
            caption="Staff absences and punctuality, last 7 days"
            headers={["Staff member", "Absent", "Late", "Left early"]}
          >
            {tallies.map((tally) => (
              <tr className="border-t" data-staff={tally.staffId} key={tally.staffId}>
                <th className="px-4 py-3 font-medium" scope="row">
                  {nameOf(tally.staffId)}
                </th>
                <td className="px-4 py-3 tabular-nums">{tally.absent}</td>
                <td className="px-4 py-3 tabular-nums">{tally.late}</td>
                <td className="px-4 py-3 tabular-nums">{tally.earlyDeparture}</td>
              </tr>
            ))}
          </DashboardDataTable>
        )}
        <Link
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          to="/attendance"
        >
          Review staff registers
        </Link>
      </>
    );
  }

  // --- Lessons needing cover today
  let coverBody: ReactNode;
  if (!canReadLessons) {
    coverBody = (
      <Notice>Needs attendance, timetable and academic configuration read access.</Notice>
    );
  } else if (!yearId) {
    coverBody = <Notice>Select an academic year under School report.</Notice>;
  } else if (lessons.isError) {
    coverBody = (
      <QueryFailure
        error={lessons.error}
        label="Retry lessons needing cover"
        onRetry={() => void lessons.refetch()}
      />
    );
  } else if (lessons.isPending || attendance.isPending || directory.isPending) {
    coverBody = (
      <p className="text-sm text-muted-foreground" role="status">
        Checking today's lessons...
      </p>
    );
  } else if (attendance.isError || directory.isError) {
    coverBody = <Notice>Today's staff attendance could not be loaded.</Notice>;
  } else if (lessons.data.publishedCount === 0) {
    coverBody = <Notice>No timetable is published for this academic year.</Notice>;
  } else {
    const absentToday = new Set(
      attendance.data.marks
        .filter((mark) => mark.date === to && mark.status === "ABSENT")
        .map((mark) => mark.staffId),
    );
    const takenToday = attendance.data.marks.some((mark) => mark.date === to);
    const needingCover = lessons.data.lessons.filter(
      (lesson) => lesson.weekday === weekday && absentToday.has(lesson.staffId),
    );
    const period = (lesson: Lesson) => {
      const start = lessons.data.periodNames.get(lesson.startPeriodId) ?? "Period unavailable";
      const end = lessons.data.periodNames.get(lesson.endPeriodId);
      return end && lesson.endPeriodId !== lesson.startPeriodId ? `${start} to ${end}` : start;
    };
    coverBody = !takenToday ? (
      <Notice>Today's staff register has not been taken yet.</Notice>
    ) : needingCover.length === 0 ? (
      <Notice>No published lesson today is assigned to a teacher marked absent.</Notice>
    ) : (
      <DashboardDataTable
        caption="Lessons needing cover today"
        headers={["Class", "Period", "Absent teacher"]}
      >
        {needingCover.map((lesson) => (
          <tr className="border-t" data-lesson={lesson.id} key={lesson.id}>
            <th className="px-4 py-3 font-medium" scope="row">
              {lessons.data.classNames.get(lesson.classId) ?? "Class name unavailable"}
            </th>
            <td className="px-4 py-3">{period(lesson)}</td>
            <td className="px-4 py-3">{nameOf(lesson.staffId)}</td>
          </tr>
        ))}
      </DashboardDataTable>
    );
  }

  // --- Teaching coverage
  let coverageBody: ReactNode;
  if (!canCheckCoverage) {
    coverageBody = <Notice>Needs staff assignment and academic configuration read access.</Notice>;
  } else if (!yearId) {
    coverageBody = <Notice>Select an academic year under School report.</Notice>;
  } else if (!coverageRequested) {
    coverageBody = (
      <div className="space-y-2">
        <Notice>
          Checks every active class subject for an active teacher. It reads each staff member's
          assignments, so it runs only when you ask.
        </Notice>
        <Button onClick={() => setCoverageRequested(true)} size="sm" type="button">
          Check teaching coverage
        </Button>
      </div>
    );
  } else if (coverage.isError) {
    coverageBody = (
      <QueryFailure
        error={coverage.error}
        label="Retry teaching coverage"
        onRetry={() => void coverage.refetch()}
      />
    );
  } else if (coverage.isPending) {
    coverageBody = (
      <p className="text-sm text-muted-foreground" role="status">
        Checking teaching coverage...
      </p>
    );
  } else if (coverage.data.partial) {
    coverageBody = (
      <PartialNotice>
        The school has more records than this check can read, so it cannot confirm which class
        subjects lack a teacher. Use the Staff page to review assignments.
      </PartialNotice>
    );
  } else if (coverage.data.gaps.length === 0) {
    coverageBody = (
      <Notice>
        All {coverage.data.offeringCount} active class subjects have an active teacher.
      </Notice>
    );
  } else {
    coverageBody = (
      <DashboardDataTable
        caption="Class subjects without an active teacher"
        headers={["Class", "Subject"]}
      >
        {coverage.data.gaps.map((gap) => (
          <tr className="border-t" data-gap={gap.classSubjectId} key={gap.classSubjectId}>
            <th className="px-4 py-3 font-medium" scope="row">
              {gap.className}
            </th>
            <td className="px-4 py-3">{gap.subjectName}</td>
          </tr>
        ))}
      </DashboardDataTable>
    );
  }

  return (
    <section aria-labelledby="deputy-staff-follow-up-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight" id="deputy-staff-follow-up-heading">
          Staff follow-up
        </h2>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Coordination only: this view changes no staff record, employment, assignment or timetable.
          Changes are made on the Staff, Attendance and Timetable pages under their own permissions.
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          description={`Staff daily registers from ${from} to ${to}.`}
          id="attendance"
          title="Staff attendance and punctuality"
        >
          {attendanceBody}
        </Panel>
        <Panel
          description="Today's lessons in the published timetable whose teacher is marked absent."
          id="cover"
          title="Lessons needing cover today"
        >
          {coverBody}
          <p className="text-xs leading-5 text-muted-foreground">
            Elimara does not record substitute arrangements yet. Changing a lesson's teacher on the
            Timetable page changes the timetable itself, not just today's lesson.
          </p>
        </Panel>
        <Panel
          description="Active class subjects in the selected academic year with no active teacher."
          id="coverage"
          title="Teaching coverage"
        >
          {coverageBody}
          <StaffLink canAssign={canAssign} />
        </Panel>
        <Panel
          description="Staff coordination features that need approval before they can be built."
          id="unavailable"
          title="Not available yet"
        >
          <ul className="space-y-2 text-xs leading-5 text-muted-foreground">
            <li className="rounded-md border border-dashed p-3">
              Class Teacher designation is designed under TD-3 but not built; teaching assignments
              do not mark a Class Teacher.
            </li>
            <li className="rounded-md border border-dashed p-3">
              Substitute (cover) arrangements are not recorded.
            </li>
            <li className="rounded-md border border-dashed p-3">
              Recording staff concerns as individual records is not available. Staffing points can
              go in a report or a matter to the Headteacher under Leadership coordination.
            </li>
          </ul>
        </Panel>
      </div>
    </section>
  );
}
