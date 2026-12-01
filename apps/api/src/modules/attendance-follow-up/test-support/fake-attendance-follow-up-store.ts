import {
  type AttendanceFollowUpSetting,
  type AttendanceFollowUpStore,
  DEFAULT_ATTENDANCE_FOLLOW_UP,
  type RepeatedAbsenceQuery,
  type RepeatedAbsenceReport,
  type RepeatedAbsenceRow,
  attendanceFollowUpRules as rules,
} from "@elimara/database";

type Register = { id: string; schoolId: string; date: string; type: string };
type Mark = { registerId: string; studentId: string; status: string; reasonId?: string };
type Student = {
  id: string;
  schoolId: string;
  admissionNumber: string;
  givenName: string;
  familyName: string;
  status: string;
  dateOfBirth: string;
  classId: string | null;
  className: string | null;
  branchId: string | null;
};

/** In-memory store for router tests; applies the same counting rules as the Prisma store. */
export class FakeAttendanceFollowUpStore implements AttendanceFollowUpStore {
  readonly settings = new Map<string, { absentDaysThreshold: number; windowSchoolDays: number }>();
  readonly registers: Register[] = [];
  readonly marks: Mark[] = [];
  readonly students: Student[] = [];
  readonly terms: Array<{ schoolId: string; startsOn: string; endsOn: string }> = [];
  readonly audit: Array<{ eventType: string; metadata: Record<string, number> }> = [];

  async getSetting(schoolId: string): Promise<AttendanceFollowUpSetting> {
    const saved = this.settings.get(schoolId);
    return saved
      ? { ...saved, isDefault: false, updatedAt: new Date("2026-11-19T00:00:00.000Z") }
      : { ...DEFAULT_ATTENDANCE_FOLLOW_UP, isDefault: true, updatedAt: null };
  }

  async saveSetting(input: {
    schoolId: string;
    absentDaysThreshold: number;
    windowSchoolDays: number;
  }) {
    rules.assertValidSetting(input.absentDaysThreshold, input.windowSchoolDays);
    this.settings.set(input.schoolId, {
      absentDaysThreshold: input.absentDaysThreshold,
      windowSchoolDays: input.windowSchoolDays,
    });
    this.audit.push({
      eventType: "ATTENDANCE_FOLLOW_UP_SETTING_SAVED",
      metadata: {
        absentDaysThreshold: input.absentDaysThreshold,
        windowSchoolDays: input.windowSchoolDays,
      },
    });
    return this.getSetting(input.schoolId);
  }

  async repeatedAbsence(
    schoolId: string,
    query: RepeatedAbsenceQuery,
  ): Promise<RepeatedAbsenceReport> {
    const setting = await this.getSetting(schoolId);
    const daily = this.registers.filter(
      (register) => register.schoolId === schoolId && register.type === "STUDENT_DAILY",
    );
    const schoolDays = rules.selectSchoolDays(
      daily.map((register) => register.date),
      this.terms.filter((term) => term.schoolId === schoolId),
      query.asOf,
      setting.windowSchoolDays,
    );
    const window = {
      from: schoolDays[0] ?? null,
      to: schoolDays.at(-1) ?? null,
      schoolDays: schoolDays.length,
      complete: schoolDays.length >= setting.windowSchoolDays,
    };
    const dateOf = new Map(daily.map((register) => [register.id, register.date]));
    const tallies = rules.tallyAbsentDays(
      this.marks.flatMap((mark) => {
        const date = dateOf.get(mark.registerId);
        return date ? [{ studentId: mark.studentId, date, status: mark.status }] : [];
      }),
      new Set(schoolDays),
    );
    const rows: RepeatedAbsenceRow[] = this.students
      .filter(
        (student) =>
          student.schoolId === schoolId &&
          student.status === "ACTIVE" &&
          (tallies.get(student.id)?.length ?? 0) >= setting.absentDaysThreshold &&
          (!query.branchId || student.branchId === query.branchId) &&
          (!query.classId || student.classId === query.classId),
      )
      .map((student) => {
        const dates = tallies.get(student.id) ?? [];
        return {
          student: {
            id: student.id,
            admissionNumber: student.admissionNumber,
            givenName: student.givenName,
            familyName: student.familyName,
          },
          classId: student.classId,
          className: student.className,
          branchId: student.branchId,
          absentDays: dates.length,
          absentDates: dates,
        };
      })
      .sort(
        (left, right) =>
          right.absentDays - left.absentDays ||
          left.student.familyName.localeCompare(right.student.familyName),
      );
    return {
      setting,
      window,
      items: rows.slice(query.offset, query.offset + query.limit),
      total: rows.length,
    };
  }
}
