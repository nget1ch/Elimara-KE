import { randomUUID } from "node:crypto";
import { PrismaAttendanceFollowUpStore } from "@elimara/database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestSchool,
  ensureDatabaseConnected,
  getTestPrismaClient,
  type TestSchoolFixture,
} from "./setup.js";

/**
 * TD-9 Stage 3a: repeated-absence follow-up against PostgreSQL.
 *
 * Runs only against the disposable integration database accepted by `database-safety.ts`; every
 * row is test fixture data in that database and is removed in afterAll.
 */
describe("PostgreSQL integration: repeated-absence follow-up (TD-9 Stage 3a)", () => {
  const prisma = getTestPrismaClient();
  const store = new PrismaAttendanceFollowUpStore(prisma);
  let schoolA: TestSchoolFixture;
  let schoolB: TestSchoolFixture;
  let userId = "";
  const students: Record<string, string> = {};

  beforeAll(async () => {
    await ensureDatabaseConnected(prisma);
    schoolA = await createTestSchool(prisma, "Follow-up School A");
    schoolB = await createTestSchool(prisma, "Follow-up School B");
    const user = await prisma.user.create({
      data: { email: `follow-up-${randomUUID()}@example.test`, status: "ACTIVE" },
    });
    userId = user.id;

    for (const school of [schoolA, schoolB]) {
      const year = await prisma.academicYear.create({
        data: {
          schoolId: school.id,
          name: "2026",
          nameKey: `2026-${randomUUID().slice(0, 8)}`,
          startsOn: new Date("2026-01-05"),
          endsOn: new Date("2026-12-04"),
        },
      });
      // Term 3 starts on Monday 2026-11-02, so registers before it are outside the term.
      await prisma.term.create({
        data: {
          schoolId: school.id,
          academicYearId: year.id,
          name: "Term 3",
          nameKey: `term-3-${randomUUID().slice(0, 8)}`,
          startsOn: new Date("2026-11-02"),
          endsOn: new Date("2026-12-04"),
        },
      });
      const academicClass = await prisma.academicClass.create({
        data: {
          schoolId: school.id,
          academicYearId: year.id,
          name: "Grade 7",
          nameKey: `grade-7-${randomUUID().slice(0, 8)}`,
        },
      });
      // Daily registers only; lesson registers need a timetable lesson and are covered by the
      // rule and router tests.
      const register = (date: string) =>
        prisma.attendanceRegister.create({
          data: {
            schoolId: school.id,
            academicYearId: year.id,
            date: new Date(`${date}T00:00:00Z`),
            type: "STUDENT_DAILY",
            classId: academicClass.id,
            createdByUserId: userId,
          },
          select: { id: true },
        });
      const make = async (label: string) => {
        const application = await prisma.admissionApplication.create({
          data: {
            schoolId: school.id,
            createdByUserId: userId,
            idempotencyKey: randomUUID(),
            requestFingerprint: "0".repeat(64),
            givenName: label,
            familyName: "Fixture",
          },
        });
        const student = await prisma.student.create({
          data: {
            schoolId: school.id,
            admissionApplicationId: application.id,
            admissionYearId: year.id,
            admissionNumber: `${label}-${randomUUID().slice(0, 6)}`,
            givenName: label,
            familyName: "Fixture",
          },
        });
        await prisma.studentPlacement.create({
          data: {
            schoolId: school.id,
            studentId: student.id,
            academicYearId: year.id,
            classId: academicClass.id,
            assignedByUserId: userId,
          },
        });
        students[`${school === schoolA ? "a" : "b"}-${label}`] = student.id;
        return student.id;
      };
      const mark = (registerId: string, studentId: string, status: "ABSENT" | "LATE" | "PRESENT") =>
        prisma.attendanceRecord.create({
          data: {
            schoolId: school.id,
            registerId,
            studentId,
            status,
            markedByUserId: userId,
            ...(status === "LATE" ? { arrivalAt: new Date("1970-01-01T08:30:00.000Z") } : {}),
          },
        });

      const listed = await make("listed");
      const below = await make("below");
      const lateOnly = await make("late");
      // Fri 2026-10-30 is before the term; Sat 2026-11-07 is a weekend.
      const days = [
        "2026-10-30",
        "2026-11-02",
        "2026-11-03",
        "2026-11-04",
        "2026-11-05",
        "2026-11-07",
      ];
      const ids: Record<string, string> = {};
      for (const day of days) ids[day] = (await register(day)).id;
      for (const day of ["2026-11-02", "2026-11-03", "2026-11-04"]) {
        await mark(ids[day] as string, listed, "ABSENT");
        await mark(ids[day] as string, lateOnly, "LATE");
      }
      // Below the threshold: one school-day absence, plus absences that must not count.
      await mark(ids["2026-11-05"] as string, below, "ABSENT");
      await mark(ids["2026-10-30"] as string, below, "ABSENT");
      await mark(ids["2026-11-07"] as string, below, "ABSENT");
    }
  });

  afterAll(async () => {
    const bySchool = { where: { schoolId: { in: [schoolA.id, schoolB.id] } } };
    try {
      await prisma.attendanceRecord.deleteMany(bySchool);
      await prisma.attendanceRegister.deleteMany(bySchool);
      await prisma.attendanceFollowUpSetting.deleteMany(bySchool);
      await prisma.securityAuditEvent.deleteMany(bySchool);
      await prisma.studentPlacement.deleteMany(bySchool);
      await prisma.student.deleteMany(bySchool);
      await prisma.admissionApplication.deleteMany(bySchool);
      await prisma.academicClass.deleteMany(bySchool);
      await prisma.term.deleteMany(bySchool);
      await prisma.academicYear.deleteMany(bySchool);
      await prisma.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } });
      await prisma.user.deleteMany({ where: { id: userId } });
    } finally {
      await prisma.$disconnect();
    }
  });

  const query = { asOf: "2026-11-30", limit: 50, offset: 0 };

  it("counts only ABSENT marks on weekday daily registers inside the active term", async () => {
    const report = await store.repeatedAbsence(schoolA.id, query);

    expect(report.setting).toMatchObject({
      absentDaysThreshold: 3,
      windowSchoolDays: 20,
      isDefault: true,
    });
    expect(report.window).toEqual({
      from: "2026-11-02",
      to: "2026-11-05",
      schoolDays: 4,
      complete: false,
    });
    expect(report.items.map((row) => row.student.id)).toEqual([students["a-listed"]]);
    expect(report.items[0]).toMatchObject({
      absentDays: 3,
      absentDates: ["2026-11-02", "2026-11-03", "2026-11-04"],
      className: "Grade 7",
    });
  });

  it("saves a school-specific setting, audits it, and keeps it to that school", async () => {
    await store.saveSetting({
      schoolId: schoolA.id,
      actorUserId: userId,
      requestId: `it-${randomUUID()}`,
      absentDaysThreshold: 1,
      windowSchoolDays: 5,
    });

    const schoolAReport = await store.repeatedAbsence(schoolA.id, query);
    expect(schoolAReport.setting).toMatchObject({ absentDaysThreshold: 1, isDefault: false });
    expect(schoolAReport.items.map((row) => row.student.id).sort()).toEqual(
      [students["a-listed"], students["a-below"]].sort(),
    );
    // School B keeps the default and never sees school A's students.
    const schoolBReport = await store.repeatedAbsence(schoolB.id, query);
    expect(schoolBReport.setting.isDefault).toBe(true);
    expect(schoolBReport.items.map((row) => row.student.id)).toEqual([students["b-listed"]]);

    const events = await prisma.securityAuditEvent.findMany({
      where: { schoolId: schoolA.id, eventType: "ATTENDANCE_FOLLOW_UP_SETTING_SAVED" },
      select: { metadata: true },
    });
    expect(events).toEqual([{ metadata: { absentDaysThreshold: 1, windowSchoolDays: 5 } }]);
  });

  it("enforces the setting bounds in the database itself", async () => {
    await expect(
      prisma.attendanceFollowUpSetting.upsert({
        where: { schoolId: schoolB.id },
        create: {
          schoolId: schoolB.id,
          absentDaysThreshold: 30,
          windowSchoolDays: 20,
          updatedByUserId: userId,
        },
        update: {},
      }),
    ).rejects.toThrow(/constraint/i);
    await expect(
      store.saveSetting({
        schoolId: schoolB.id,
        actorUserId: userId,
        requestId: `it-${randomUUID()}`,
        absentDaysThreshold: 3,
        windowSchoolDays: 4,
      }),
    ).rejects.toMatchObject({ code: "INVALID_SETTING" });
  });
});
