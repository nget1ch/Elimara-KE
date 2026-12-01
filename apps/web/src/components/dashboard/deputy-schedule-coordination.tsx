import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { DashboardDataTable } from "@/components/dashboard/dashboard-primitives";
import {
  examinationsHref,
  type SupervisedAssessment,
  stageLabels,
  useTermAssessments,
} from "@/components/dashboard/deputy-academic-supervision";
import {
  fetchAll,
  fetchUnpaged,
  inPool,
  isCount,
  isRecord,
  isText,
  localDate,
  MalformedResponseError,
  Notice,
  PartialNotice,
  QueryFailure,
} from "@/components/dashboard/deputy-read-helpers";
import type { AcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import {
  academicYearListQuery,
  isNamedRecord,
} from "@/components/examinations/use-assessment-reference-names";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Deputy Headteacher timetable and examination coordination: read-only.
 *
 * Built only from existing, server-authorized reads:
 * - timetable check, on request: the selected timetable's lessons and the school's periods
 *   (`timetable.read`), classes and class subjects (`academics.configuration.read`), and for the
 *   teachers in that timetable their availability (`timetable.read`), status
 *   (`staff.profile.read`) and subject assignments (`staff.assignment.read`);
 * - examination schedule: the selected term's assessments (`assessments.read`), shared with the
 *   academic supervision section through one cache key;
 * - term dates: the academic period selection already loaded by the dashboard.
 *
 * Authority: nothing here writes. Drafts are prepared on the Timetable and Examinations pages
 * under `timetable.manage` and `assessments.manage`. Publishing and unpublishing a timetable need
 * `timetable.publish`; an assessment's dates can be changed only while it is a draft, and results
 * finalization and publication need their own permissions. This view never assumes them.
 *
 * School events and preparation checklists are on the shared calendar page (TD-9 Stage 4d), under
 * the calendar permissions. Not built, pending approval: examination sittings, and submitting a
 * draft timetable for approval (see docs/architecture/school-calendar-activities-proposal.md).
 */

/** Read limits for the on-demand timetable check. */
export const timetableCheckLimits = {
  classes: 500,
  offeringsPerClass: 200,
  subjects: 1000,
  staff: 500,
  assignments: 500,
};

/** How far ahead the examination schedule looks, in days. */
export const examLookaheadDays = 14;

const weekdayOrder = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;
const dayLabel = (weekday: string) => weekday.charAt(0) + weekday.slice(1).toLowerCase();

// ---------------------------------------------------------------------------------------------
// Timetable check
// ---------------------------------------------------------------------------------------------

type Lesson = {
  id: string;
  classId: string;
  streamId: string | null;
  classSubjectAssignmentId: string;
  staffId: string;
  roomId: string | null;
  weekday: string;
  startPeriodId: string;
  endPeriodId: string;
};

type Period = { id: string; name: string; position: number; startsAt: string; endsAt: string };

function parseLesson(value: unknown): Lesson | null {
  if (
    !isRecord(value) ||
    !isText(value.id) ||
    !isText(value.classId) ||
    !isText(value.classSubjectAssignmentId) ||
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
    streamId: isText(value.streamId) ? value.streamId : null,
    classSubjectAssignmentId: value.classSubjectAssignmentId,
    staffId: value.staffId,
    roomId: isText(value.roomId) ? value.roomId : null,
    weekday: value.weekday,
    startPeriodId: value.startPeriodId,
    endPeriodId: value.endPeriodId,
  };
}

function parsePeriod(value: unknown): Period | null {
  if (
    !isRecord(value) ||
    !isText(value.id) ||
    !isCount(value.position) ||
    !isText(value.startsAt) ||
    !isText(value.endsAt)
  ) {
    return null;
  }
  return {
    id: value.id,
    name: typeof value.name === "string" ? value.name.trim() : "",
    position: value.position,
    startsAt: value.startsAt,
    endsAt: value.endsAt,
  };
}

export type ProblemKind =
  | "TEACHER_DOUBLE_BOOKED"
  | "CLASS_DOUBLE_BOOKED"
  | "ROOM_DOUBLE_BOOKED"
  | "TEACHER_INACTIVE"
  | "TEACHER_NOT_ASSIGNED"
  | "OUTSIDE_AVAILABILITY"
  | "CLASS_INACTIVE"
  | "SUBJECT_INACTIVE";

const problemLabels: Record<ProblemKind, string> = {
  TEACHER_DOUBLE_BOOKED: "Teacher double-booked",
  CLASS_DOUBLE_BOOKED: "Class double-booked",
  ROOM_DOUBLE_BOOKED: "Room double-booked",
  TEACHER_INACTIVE: "Teacher no longer active",
  TEACHER_NOT_ASSIGNED: "Teacher no longer assigned to this subject",
  OUTSIDE_AVAILABILITY: "Outside the teacher's availability",
  CLASS_INACTIVE: "Class no longer active",
  SUBJECT_INACTIVE: "Class subject no longer active",
};

type Problem = {
  kind: ProblemKind;
  lessonId: string;
  when: string;
  className: string;
  detail: string;
};
type Unscheduled = { classSubjectId: string; className: string; subjectName: string };

type CheckResult = {
  lessonCount: number;
  problems: Problem[];
  unscheduled: Unscheduled[];
  /** Checks that did not run because a permission is missing. */
  skipped: string[];
  partial: boolean;
};

function namesOf(rows: readonly unknown[]) {
  return new Map(
    rows.flatMap((row) =>
      isRecord(row) && isText(row.id) && typeof row.name === "string"
        ? [[row.id, row.name.trim()] as const]
        : [],
    ),
  );
}

function staffName(row: Record<string, unknown>) {
  return (
    [row.givenName, row.familyName]
      .filter((part): part is string => isText(part))
      .map((part) => part.trim())
      .join(" ") || "Name unavailable"
  );
}

async function checkTimetable(
  schoolId: string,
  academicYearId: string,
  timetableId: string,
  access: { staffProfiles: boolean; staffAssignments: boolean },
  signal: AbortSignal,
): Promise<CheckResult> {
  const [lessonRows, periodRows, classes, subjects] = await Promise.all([
    fetchUnpaged(schoolId, `/timetables/${encodeURIComponent(timetableId)}/lessons`, signal),
    fetchUnpaged(schoolId, "/timetable-periods", signal),
    fetchAll(schoolId, "/classes", { academicYearId }, timetableCheckLimits.classes, signal),
    fetchAll(schoolId, "/subjects", {}, timetableCheckLimits.subjects, signal),
  ]);
  const lessons = lessonRows.map(parseLesson);
  const periodList = periodRows.map(parsePeriod);
  if (lessons.some((item) => item === null) || periodList.some((item) => item === null)) {
    throw new MalformedResponseError();
  }
  const validLessons = lessons as Lesson[];
  const periods = new Map((periodList as Period[]).map((period) => [period.id, period]));

  const classRows = classes.items.filter(isRecord);
  const classNames = namesOf(classRows);
  const classActive = new Map(
    classRows.flatMap((row) =>
      isText(row.id) ? [[row.id, row.status === "ACTIVE"] as const] : [],
    ),
  );
  const subjectNames = namesOf(subjects.items);

  // Class subjects of every class in the year, all statuses, so inactive ones can be named.
  const offeringLists = await inPool([...classNames.keys()], (classId) =>
    fetchAll(
      schoolId,
      "/class-subjects",
      { classId },
      timetableCheckLimits.offeringsPerClass,
      signal,
    ),
  );
  const offerings = offeringLists.flatMap((list) => list.items).filter(isRecord);
  const offeringById = new Map(
    offerings.flatMap((row) => (isText(row.id) ? [[row.id, row] as const] : [])),
  );

  const teacherIds = [...new Set(validLessons.map((lesson) => lesson.staffId))];
  const [availability, staff, assignmentLists] = await Promise.all([
    inPool(teacherIds, (staffId) =>
      fetchUnpaged(schoolId, `/staff/${encodeURIComponent(staffId)}/availability`, signal),
    ),
    access.staffProfiles
      ? fetchAll(schoolId, "/staff", {}, timetableCheckLimits.staff, signal)
      : Promise.resolve(null),
    access.staffAssignments
      ? inPool(teacherIds, (staffId) =>
          fetchAll(
            schoolId,
            `/staff/${encodeURIComponent(staffId)}/assignments`,
            {},
            timetableCheckLimits.assignments,
            signal,
          ),
        )
      : Promise.resolve(null),
  ]);

  const staffRows = new Map(
    (staff?.items ?? []).flatMap((row) =>
      isRecord(row) && isText(row.id) ? [[row.id, row] as const] : [],
    ),
  );
  const teacher = (staffId: string) => {
    const row = staffRows.get(staffId);
    return row ? staffName(row) : "A teacher";
  };
  const windowsByTeacher = new Map(
    teacherIds.map((staffId, index) => [staffId, (availability[index] ?? []).filter(isRecord)]),
  );
  const activeSubjectAssignments = new Map(
    teacherIds.map((staffId, index) => [
      staffId,
      new Set(
        (assignmentLists?.[index]?.items ?? []).flatMap((row) =>
          isRecord(row) &&
          row.kind === "SUBJECT" &&
          row.endedAt === null &&
          isText(row.classSubjectAssignmentId)
            ? [row.classSubjectAssignmentId]
            : [],
        ),
      ),
    ]),
  );

  const span = (lesson: Lesson) => {
    const start = periods.get(lesson.startPeriodId);
    const end = periods.get(lesson.endPeriodId);
    return start && end ? { start, end } : null;
  };
  const when = (lesson: Lesson) => {
    const range = span(lesson);
    if (!range) return `${dayLabel(lesson.weekday)}, period unavailable`;
    const label =
      range.start.id === range.end.id
        ? range.start.name
        : `${range.start.name} to ${range.end.name}`;
    return `${dayLabel(lesson.weekday)}, ${label}`;
  };
  const className = (lesson: Lesson) => classNames.get(lesson.classId) ?? "Class name unavailable";
  const subjectOf = (lesson: Lesson) => {
    const offering = offeringById.get(lesson.classSubjectAssignmentId);
    return (offering && isText(offering.subjectId) && subjectNames.get(offering.subjectId)) || "";
  };

  const problems: Problem[] = [];
  const add = (kind: ProblemKind, lesson: Lesson, detail: string) =>
    problems.push({
      kind,
      lessonId: lesson.id,
      when: when(lesson),
      className: className(lesson),
      detail,
    });

  // Double bookings. The server rejects these when lessons are written; this re-checks them.
  for (let i = 0; i < validLessons.length; i += 1) {
    const a = validLessons[i] as Lesson;
    const aSpan = span(a);
    if (!aSpan) continue;
    for (let j = i + 1; j < validLessons.length; j += 1) {
      const b = validLessons[j] as Lesson;
      const bSpan = span(b);
      if (!bSpan || a.weekday !== b.weekday) continue;
      const overlaps =
        aSpan.start.position <= bSpan.end.position && bSpan.start.position <= aSpan.end.position;
      if (!overlaps) continue;
      if (a.staffId === b.staffId) {
        add("TEACHER_DOUBLE_BOOKED", b, `${teacher(b.staffId)} also teaches ${className(a)}.`);
      }
      if (
        a.classId === b.classId &&
        (a.streamId === null || b.streamId === null || a.streamId === b.streamId)
      ) {
        add("CLASS_DOUBLE_BOOKED", b, "Two lessons for the same class at once.");
      }
      if (a.roomId && a.roomId === b.roomId) {
        add("ROOM_DOUBLE_BOOKED", b, `The room is also used by ${className(a)}.`);
      }
    }
  }

  for (const lesson of validLessons) {
    const subject = subjectOf(lesson);
    const label = subject ? `${subject}, ${teacher(lesson.staffId)}` : teacher(lesson.staffId);
    if (classActive.get(lesson.classId) === false) add("CLASS_INACTIVE", lesson, label);
    const offering = offeringById.get(lesson.classSubjectAssignmentId);
    if (offering && offering.status !== "ACTIVE") add("SUBJECT_INACTIVE", lesson, label);
    const staffRow = staffRows.get(lesson.staffId);
    if (staffRow && staffRow.status !== "ACTIVE") add("TEACHER_INACTIVE", lesson, label);
    if (
      assignmentLists &&
      !activeSubjectAssignments.get(lesson.staffId)?.has(lesson.classSubjectAssignmentId)
    ) {
      add("TEACHER_NOT_ASSIGNED", lesson, label);
    }
    const range = span(lesson);
    const windows = (windowsByTeacher.get(lesson.staffId) ?? []).filter(
      (window) => window.weekday === lesson.weekday,
    );
    if (
      range &&
      windows.length > 0 &&
      !windows.some(
        (window) =>
          isText(window.startsAt) &&
          isText(window.endsAt) &&
          window.startsAt <= range.start.startsAt &&
          range.end.endsAt <= window.endsAt,
      )
    ) {
      add(
        "OUTSIDE_AVAILABILITY",
        lesson,
        `${label}: ${range.start.startsAt} to ${range.end.endsAt}`,
      );
    }
  }

  const dayIndex = (problem: Problem) =>
    weekdayOrder.findIndex((day) => problem.when.toUpperCase().startsWith(day));
  problems.sort(
    (left, right) =>
      dayIndex(left) - dayIndex(right) ||
      left.when.localeCompare(right.when) ||
      left.className.localeCompare(right.className),
  );

  const scheduled = new Set(validLessons.map((lesson) => lesson.classSubjectAssignmentId));
  const unscheduled = offerings
    .filter(
      (row) =>
        isText(row.id) &&
        isText(row.classId) &&
        row.status === "ACTIVE" &&
        classActive.get(row.classId) === true &&
        !scheduled.has(row.id),
    )
    .map((row) => ({
      classSubjectId: row.id as string,
      className: classNames.get(row.classId as string) ?? "Class name unavailable",
      subjectName:
        (isText(row.subjectId) && subjectNames.get(row.subjectId)) || "Subject name unavailable",
    }))
    .sort(
      (left, right) =>
        left.className.localeCompare(right.className) ||
        left.subjectName.localeCompare(right.subjectName),
    );

  const skipped: string[] = [];
  if (!access.staffProfiles) skipped.push("whether each teacher is still active");
  if (!access.staffAssignments) skipped.push("whether each teacher still holds the subject");

  return {
    lessonCount: validLessons.length,
    problems,
    unscheduled,
    skipped,
    partial:
      classes.partial ||
      subjects.partial ||
      Boolean(staff?.partial) ||
      offeringLists.some((list) => list.partial) ||
      Boolean(assignmentLists?.some((list) => list.partial)),
  };
}

type TimetableSummary = { id: string; name: string; status: "DRAFT" | "PUBLISHED" };

function parseTimetables(rows: readonly unknown[]): TimetableSummary[] {
  const parsed = rows.map((row) =>
    isRecord(row) && isText(row.id) && (row.status === "DRAFT" || row.status === "PUBLISHED")
      ? {
          id: row.id,
          name: typeof row.name === "string" && row.name.trim() ? row.name.trim() : "Timetable",
          status: row.status,
        }
      : null,
  );
  if (parsed.some((item) => item === null)) throw new MalformedResponseError();
  // Drafts first: they are what the Deputy prepares.
  return (parsed as TimetableSummary[]).sort(
    (left, right) =>
      (left.status === "DRAFT" ? 0 : 1) - (right.status === "DRAFT" ? 0 : 1) ||
      left.name.localeCompare(right.name),
  );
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
    <section aria-labelledby={`deputy-schedule-${id}-heading`}>
      <Card className="h-full shadow-none">
        <CardHeader className="space-y-1">
          <CardTitle className="text-base" id={`deputy-schedule-${id}-heading`}>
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

function ActionLink({
  canAct,
  href,
  actLabel,
  viewLabel,
}: {
  canAct: boolean;
  href: string;
  actLabel: string;
  viewLabel: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link
        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        to={href}
      >
        {canAct ? actLabel : viewLabel}
      </Link>
      <Badge variant={canAct ? "default" : "outline"}>{canAct ? "You can act" : "Read-only"}</Badge>
    </div>
  );
}

function addDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(year as number, (month as number) - 1, day as number);
  value.setDate(value.getDate() + days);
  return localDate(value);
}

const dateRange = (item: SupervisedAssessment) =>
  item.startsOn && item.endsOn && item.startsOn !== item.endsOn
    ? `${item.startsOn} to ${item.endsOn}`
    : (item.startsOn ?? "Date unavailable");

const notYetAvailable = [
  "Examination sittings with times, rooms and invigilators",
  "Submitting a draft timetable to the Headteacher for approval",
];

export function DeputyScheduleCoordination({
  academicPeriod,
}: {
  academicPeriod: AcademicPeriodSelection;
}) {
  const { school } = useAuth();
  const schoolId = school?.id ?? "";
  const granted = new Set(school?.permissions ?? []);
  const has = (permission: string) => granted.has(permission);
  const controlId = useId();
  const [today] = useState(() => localDate(new Date()));

  const canReadConfiguration = has("academics.configuration.read");
  const canReadTimetable = has("timetable.read");
  const canCheckTimetable = canReadTimetable && canReadConfiguration;
  const canReadExams = has("assessments.read") && canReadConfiguration;
  const canManageTimetable = has("timetable.manage");
  const canPublishTimetable = has("timetable.publish");
  const canManageExams = has("assessments.manage");
  const yearId = academicPeriod.selectedYearId;

  const timetables = useQuery({
    queryKey: ["school-data", school?.id, "deputy-schedule-timetables", yearId],
    queryFn: async ({ signal }) =>
      parseTimetables(
        await fetchUnpaged(
          schoolId,
          `/academic-years/${encodeURIComponent(yearId)}/timetables`,
          signal,
        ),
      ),
    enabled: canCheckTimetable && Boolean(school) && Boolean(yearId),
  });
  const [chosenId, setChosenId] = useState("");
  const [requestedId, setRequestedId] = useState("");
  const list = timetables.data ?? [];
  const selectedId = list.some((item) => item.id === chosenId) ? chosenId : (list[0]?.id ?? "");
  const check = useQuery({
    queryKey: ["school-data", school?.id, "deputy-timetable-check", yearId, requestedId],
    queryFn: ({ signal }) =>
      checkTimetable(
        schoolId,
        yearId,
        requestedId,
        {
          staffProfiles: has("staff.profile.read"),
          staffAssignments: has("staff.assignment.read"),
        },
        signal,
      ),
    enabled: canCheckTimetable && Boolean(school) && Boolean(requestedId),
  });

  const exams = useTermAssessments(academicPeriod, canReadExams);
  const examClasses = useQuery(
    academicYearListQuery(school?.id, "/classes", yearId, canReadExams && Boolean(yearId)),
  );

  if (!canReadTimetable && !has("assessments.read")) return null;

  // --- Timetable status and check
  let timetableBody: ReactNode;
  if (!canCheckTimetable) {
    timetableBody = <Notice>Needs timetable and academic configuration read access.</Notice>;
  } else if (!yearId) {
    timetableBody = <Notice>Select an academic year under School report.</Notice>;
  } else if (timetables.isError) {
    timetableBody = (
      <QueryFailure
        error={timetables.error}
        label="Retry timetables"
        onRetry={() => void timetables.refetch()}
      />
    );
  } else if (timetables.isPending) {
    timetableBody = <Loading>Loading timetables...</Loading>;
  } else if (list.length === 0) {
    timetableBody = <Notice>No timetable has been created for this academic year.</Notice>;
  } else {
    const selected = list.find((item) => item.id === selectedId);
    const checking = requestedId === selectedId;
    let result: ReactNode = null;
    if (checking && check.isError) {
      result = (
        <QueryFailure
          error={check.error}
          label="Retry timetable check"
          onRetry={() => void check.refetch()}
        />
      );
    } else if (checking && check.isPending) {
      result = <Loading>Checking the timetable...</Loading>;
    } else if (checking && check.data) {
      const data = check.data;
      result = (
        <div className="space-y-3">
          {data.partial && (
            <PartialNotice>
              The school has more records than this check can read, so other problems may exist.
            </PartialNotice>
          )}
          {data.skipped.length > 0 && (
            <Notice>
              Not checked, because your permissions do not include it: {data.skipped.join("; ")}.
            </Notice>
          )}
          {data.problems.length === 0 ? (
            <Notice>
              {data.partial
                ? `No problem was found in the ${data.lessonCount} lessons that could be checked.`
                : `No problem was found in ${data.lessonCount} ${data.lessonCount === 1 ? "lesson" : "lessons"}.`}
            </Notice>
          ) : (
            <DashboardDataTable
              caption="Timetable problems"
              headers={["Problem", "When", "Class", "Detail"]}
            >
              {data.problems.map((problem) => (
                <tr
                  className="border-t"
                  data-problem={problem.kind}
                  key={`${problem.kind}-${problem.lessonId}`}
                >
                  <th className="px-4 py-3 font-medium" scope="row">
                    {problemLabels[problem.kind]}
                  </th>
                  <td className="px-4 py-3">{problem.when}</td>
                  <td className="px-4 py-3">{problem.className}</td>
                  <td className="px-4 py-3">{problem.detail}</td>
                </tr>
              ))}
            </DashboardDataTable>
          )}
          {data.unscheduled.length > 0 && (
            <DashboardDataTable
              caption="Class subjects with no lesson in this timetable"
              headers={["Class", "Subject"]}
            >
              {data.unscheduled.map((row) => (
                <tr
                  className="border-t"
                  data-unscheduled={row.classSubjectId}
                  key={row.classSubjectId}
                >
                  <th className="px-4 py-3 font-medium" scope="row">
                    {row.className}
                  </th>
                  <td className="px-4 py-3">{row.subjectName}</td>
                </tr>
              ))}
            </DashboardDataTable>
          )}
        </div>
      );
    }
    timetableBody = (
      <>
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-sm" htmlFor={`${controlId}-timetable`}>
            <span className="block font-medium">Timetable</span>
            <select
              className="h-9 rounded-md border bg-background px-2"
              id={`${controlId}-timetable`}
              onChange={(event) => setChosenId(event.target.value)}
              value={selectedId}
            >
              {list.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.status === "DRAFT" ? "draft" : "published"})
                </option>
              ))}
            </select>
          </label>
          <Button onClick={() => setRequestedId(selectedId)} size="sm" type="button">
            Check this timetable
          </Button>
        </div>
        {selected && (
          <p className="text-sm" data-testid="timetable-authority">
            {selected.status === "PUBLISHED"
              ? "Published timetables are locked. Changing one means preparing a new draft or having it unpublished by someone with publish permission."
              : canManageTimetable
                ? "You can prepare this draft."
                : "You can review this draft."}{" "}
            {canPublishTimetable
              ? "Your permissions also allow publishing timetables."
              : "Publishing and unpublishing stay with the Headteacher; your permissions do not include them."}
          </p>
        )}
        {result}
        <ActionLink
          actLabel="Prepare drafts on the Timetable page"
          canAct={canManageTimetable}
          href="/timetable"
          viewLabel="View the school timetable"
        />
      </>
    );
  }

  // --- Examination schedule
  let examBody: ReactNode;
  if (!canReadExams) {
    examBody = <Notice>Needs assessment and academic configuration read access.</Notice>;
  } else if (!academicPeriod.selectedTermId) {
    examBody = <Notice>Select an academic year and term under School report.</Notice>;
  } else if (exams.isError) {
    examBody = (
      <QueryFailure
        error={exams.error}
        label="Retry examination schedule"
        onRetry={() => void exams.refetch()}
      />
    );
  } else if (exams.isPending) {
    examBody = <Loading>Loading the examination schedule...</Loading>;
  } else {
    const horizon = addDays(today, examLookaheadDays);
    const classNames = new Map(
      (examClasses.data?.data ?? [])
        .filter(isNamedRecord)
        .map((record) => [record.id, record.name.trim()]),
    );
    const upcoming = exams.data.items
      .filter(
        (item) =>
          item.startsOn !== null &&
          item.startsOn <= horizon &&
          (item.endsOn ?? item.startsOn) >= today,
      )
      .sort(
        (left, right) =>
          (left.startsOn ?? "").localeCompare(right.startsOn ?? "") ||
          left.name.localeCompare(right.name),
      );
    const draftsStarted = exams.data.items.filter(
      (item) => item.status === "DRAFT" && item.startsOn !== null && item.startsOn <= today,
    ).length;
    const draftsSoon = exams.data.items.filter(
      (item) =>
        item.status === "DRAFT" &&
        item.startsOn !== null &&
        item.startsOn > today &&
        item.startsOn <= horizon,
    ).length;
    const overdueMarks = exams.data.items.filter(
      (item) =>
        item.status === "OPEN" &&
        item.endsOn !== null &&
        item.endsOn < today &&
        item.missingCount > 0,
    ).length;
    const termId = academicPeriod.selectedTermId;
    examBody = (
      <>
        {exams.data.partial && (
          <PartialNotice>
            Only some of this term's assessments could be read, so the schedule may be incomplete.
          </PartialNotice>
        )}
        <dl className="grid gap-3 sm:grid-cols-3" data-testid="exam-preparation">
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">Start date passed, still a draft</dt>
            <dd className="text-xl font-semibold tabular-nums">{draftsStarted}</dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">
              Starting within {examLookaheadDays} days, still a draft
            </dt>
            <dd className="text-xl font-semibold tabular-nums">{draftsSoon}</dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">Ended with marks still missing</dt>
            <dd className="text-xl font-semibold tabular-nums">{overdueMarks}</dd>
          </div>
        </dl>
        {upcoming.length === 0 ? (
          <Notice>
            No assessment is under way or starting in the next {examLookaheadDays} days.
          </Notice>
        ) : (
          <DashboardDataTable
            caption={`Assessments under way or starting by ${horizon}`}
            headers={["Dates", "Assessment", "Class", "Stage", "Schedule"]}
          >
            {upcoming.map((item) => (
              <tr className="border-t" data-assessment={item.id} key={item.id}>
                <th className="px-4 py-3 font-medium tabular-nums" scope="row">
                  {dateRange(item)}
                </th>
                <td className="px-4 py-3">{item.name}</td>
                <td className="px-4 py-3">
                  {classNames.get(item.classId) ?? "Class name unavailable"}
                </td>
                <td className="px-4 py-3">{stageLabels[item.status]}</td>
                <td className="px-4 py-3">
                  {item.status === "DRAFT"
                    ? canManageExams
                      ? "Draft: you can change the dates"
                      : "Draft"
                    : "Locked"}
                </td>
              </tr>
            ))}
          </DashboardDataTable>
        )}
        <p className="text-xs leading-5 text-muted-foreground">
          An assessment's dates can be changed only while it is a draft; once opened, the server
          keeps them. Finalizing and publishing results need separate permissions.
        </p>
        <ActionLink
          actLabel="Adjust draft schedules on the Examinations page"
          canAct={canManageExams}
          href={examinationsHref(canManageExams ? { status: "DRAFT", termId } : { termId })}
          viewLabel="Review the examination schedule"
        />
      </>
    );
  }

  // --- Term dates (already loaded by the dashboard's period selection)
  const terms = [...academicPeriod.terms]
    .filter((term) => term.startsOn && term.endsOn)
    .sort((left, right) => (left.startsOn ?? "").localeCompare(right.startsOn ?? ""));

  return (
    <section aria-labelledby="deputy-schedule-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight" id="deputy-schedule-heading">
          Timetable and examination coordination
        </h2>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Preparation and checks only: this view changes nothing. Drafts are prepared on the
          Timetable and Examinations pages; publishing stays with whoever holds that permission.
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {canReadTimetable && (
          <Panel
            description="Checks a timetable for clashes, teachers no longer available or assigned, inactive classes, and subjects with no lesson."
            id="timetable"
            title="Timetable check"
          >
            {timetableBody}
          </Panel>
        )}
        {has("assessments.read") && (
          <Panel
            description={`The selected term's assessments under way or starting in the next ${examLookaheadDays} days, and preparation still outstanding.`}
            id="exams"
            title="Examination schedule"
          >
            {examBody}
          </Panel>
        )}
        <Panel
          description="The selected academic year's term dates. These are the only school dates Elimara records."
          id="terms"
          title="Term dates"
        >
          {terms.length === 0 ? (
            <Notice>No term dates are available for the selected year.</Notice>
          ) : (
            <ul className="space-y-1 text-sm" data-testid="term-dates">
              {terms.map((term) => {
                const current = (term.startsOn ?? "") <= today && today <= (term.endsOn ?? "");
                return (
                  <li key={term.id}>
                    <span className="font-medium">{term.name}</span>: {term.startsOn} to{" "}
                    {term.endsOn}
                    {current && (
                      <Badge className="ml-2" variant="outline">
                        Current term
                      </Badge>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <Panel
          description="School events and their preparation checklists are on the school calendar."
          id="not-available"
          title="Events and activities"
        >
          <p className="text-sm" data-testid="schedule-calendar-link">
            {granted.has("calendar.read") ? (
              <Link
                className="font-medium text-primary underline-offset-4 hover:underline"
                to="/calendar"
              >
                Open the school calendar
              </Link>
            ) : (
              "The school calendar needs calendar.read."
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            Not available yet; these need new records, permissions or approvals:
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="schedule-not-available">
            {notYetAvailable.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            Raise scheduling problems with the Headteacher as a matter under Leadership
            coordination, where your permissions allow it.
          </p>
        </Panel>
      </div>
    </section>
  );
}
