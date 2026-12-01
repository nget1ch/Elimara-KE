import {
  AcademicRecordStatus,
  AttendanceRegisterType,
  AttendanceStatus,
  type PrismaClient,
  SchoolStatus,
  StudentStatus,
} from "@prisma/client";
import {
  type AttendanceFollowUpSetting,
  type AttendanceFollowUpStore,
  AttendanceFollowUpStoreError,
  DEFAULT_ATTENDANCE_FOLLOW_UP,
  type RepeatedAbsenceQuery,
  type RepeatedAbsenceReport,
  type RepeatedAbsenceRow,
} from "./attendance-follow-up-contracts.js";
import {
  assertValidSetting,
  selectSchoolDays,
  tallyAbsentDays,
} from "./attendance-follow-up-rules.js";

const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const asDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

/** School days are searched within this many calendar days before `asOf`. */
const lookbackDays = 366;

/**
 * Prisma store for TD-9 Stage 3a. Every query is filtered by `schoolId`. It reads only register
 * dates, ABSENT marks and the minimum student identity; absence reasons are never selected.
 */
export class PrismaAttendanceFollowUpStore implements AttendanceFollowUpStore {
  constructor(private readonly prisma: PrismaClient) {}

  async getSetting(schoolId: string): Promise<AttendanceFollowUpSetting> {
    const row = await this.prisma.attendanceFollowUpSetting.findUnique({
      where: { schoolId },
      select: { absentDaysThreshold: true, windowSchoolDays: true, updatedAt: true },
    });
    return row
      ? { ...row, isDefault: false }
      : { ...DEFAULT_ATTENDANCE_FOLLOW_UP, isDefault: true, updatedAt: null };
  }

  async saveSetting(input: {
    schoolId: string;
    actorUserId: string;
    requestId: string;
    absentDaysThreshold: number;
    windowSchoolDays: number;
  }): Promise<AttendanceFollowUpSetting> {
    assertValidSetting(input.absentDaysThreshold, input.windowSchoolDays);
    return this.prisma.$transaction(async (tx) => {
      const school = await tx.school.findFirst({
        where: { id: input.schoolId, status: SchoolStatus.ACTIVE },
        select: { id: true },
      });
      if (!school) {
        throw new AttendanceFollowUpStoreError(
          "SCHOOL_NOT_FOUND",
          "The active school was not found.",
        );
      }
      const values = {
        absentDaysThreshold: input.absentDaysThreshold,
        windowSchoolDays: input.windowSchoolDays,
        updatedByUserId: input.actorUserId,
      };
      const row = await tx.attendanceFollowUpSetting.upsert({
        where: { schoolId: input.schoolId },
        create: { schoolId: input.schoolId, ...values },
        update: values,
        select: { absentDaysThreshold: true, windowSchoolDays: true, updatedAt: true },
      });
      await tx.securityAuditEvent.create({
        data: {
          schoolId: input.schoolId,
          actorUserId: input.actorUserId,
          eventType: "ATTENDANCE_FOLLOW_UP_SETTING_SAVED",
          outcome: "SUCCESS",
          requestId: input.requestId,
          metadata: {
            absentDaysThreshold: input.absentDaysThreshold,
            windowSchoolDays: input.windowSchoolDays,
          },
        },
      });
      return { ...row, isDefault: false };
    });
  }

  async repeatedAbsence(
    schoolId: string,
    query: RepeatedAbsenceQuery,
  ): Promise<RepeatedAbsenceReport> {
    const setting = await this.getSetting(schoolId);
    const earliest = asDate(query.asOf);
    earliest.setUTCDate(earliest.getUTCDate() - lookbackDays);
    const [registers, terms] = await Promise.all([
      this.prisma.attendanceRegister.findMany({
        where: {
          schoolId,
          type: AttendanceRegisterType.STUDENT_DAILY,
          date: { gte: earliest, lte: asDate(query.asOf) },
        },
        distinct: ["date"],
        select: { date: true },
      }),
      this.prisma.term.findMany({
        where: { schoolId, status: AcademicRecordStatus.ACTIVE },
        select: { startsOn: true, endsOn: true },
      }),
    ]);
    const schoolDays = selectSchoolDays(
      registers.map((register) => isoDate(register.date)),
      terms.map((term) => ({ startsOn: isoDate(term.startsOn), endsOn: isoDate(term.endsOn) })),
      query.asOf,
      setting.windowSchoolDays,
    );
    const window = {
      from: schoolDays[0] ?? null,
      to: schoolDays.at(-1) ?? null,
      schoolDays: schoolDays.length,
      complete: schoolDays.length >= setting.windowSchoolDays,
    };
    if (schoolDays.length === 0) return { setting, window, items: [], total: 0 };

    const marks = await this.prisma.attendanceRecord.findMany({
      where: {
        schoolId,
        status: AttendanceStatus.ABSENT,
        studentId: { not: null },
        register: {
          schoolId,
          type: AttendanceRegisterType.STUDENT_DAILY,
          date: { in: schoolDays.map(asDate) },
        },
      },
      select: { studentId: true, status: true, register: { select: { date: true } } },
    });
    const tallies = tallyAbsentDays(
      marks.flatMap((mark) =>
        mark.studentId
          ? [{ studentId: mark.studentId, date: isoDate(mark.register.date), status: mark.status }]
          : [],
      ),
      new Set(schoolDays),
    );
    const candidates = [...tallies].filter(
      ([, dates]) => dates.length >= setting.absentDaysThreshold,
    );
    if (candidates.length === 0) return { setting, window, items: [], total: 0 };

    const students = await this.prisma.student.findMany({
      where: {
        schoolId,
        status: StudentStatus.ACTIVE,
        id: { in: candidates.map(([studentId]) => studentId) },
      },
      select: {
        id: true,
        admissionNumber: true,
        givenName: true,
        familyName: true,
        placements: {
          where: { endedAt: null },
          orderBy: [{ startedAt: "desc" }, { id: "asc" }],
          take: 1,
          select: { classId: true, branchId: true, academicClass: { select: { name: true } } },
        },
      },
    });
    const rows: RepeatedAbsenceRow[] = students.flatMap((student) => {
      const placement = student.placements[0];
      const dates = tallies.get(student.id) ?? [];
      if (query.branchId && placement?.branchId !== query.branchId) return [];
      if (query.classId && placement?.classId !== query.classId) return [];
      return [
        {
          student: {
            id: student.id,
            admissionNumber: student.admissionNumber,
            givenName: student.givenName,
            familyName: student.familyName,
          },
          classId: placement?.classId ?? null,
          className: placement?.academicClass.name ?? null,
          branchId: placement?.branchId ?? null,
          absentDays: dates.length,
          absentDates: dates,
        },
      ];
    });
    rows.sort(
      (left, right) =>
        right.absentDays - left.absentDays ||
        left.student.familyName.localeCompare(right.student.familyName) ||
        left.student.givenName.localeCompare(right.student.givenName) ||
        left.student.id.localeCompare(right.student.id),
    );
    return {
      setting,
      window,
      items: rows.slice(query.offset, query.offset + query.limit),
      total: rows.length,
    };
  }
}
