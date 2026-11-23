import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@elimara/database";
import { PrismaTeachingStore } from "./teaching-store.js";

const schoolId = "f7c03023-6909-4ca9-81d7-b7e9e66b4ca5";
const teacherUserId = "user-teacher-1";
const staffId = "staff-1";

function createMockPrisma(overrides: {
  staff?: any;
  classAssignments?: any[];
  subjectAssignments?: any[];
  studentPlacements?: any[];
  timetableLessons?: any[];
  attendanceRegisters?: any[];
  assessments?: any[];
}) {
  return {
    staff: {
      findFirst: vi.fn(async (args: any) => {
        if (overrides.staff === null) return null;
        return (
          overrides.staff ?? {
            id: staffId,
            schoolId: args.where.schoolId,
            userId: args.where.userId,
            status: "ACTIVE",
          }
        );
      }),
    },
    staffClassAssignment: {
      findMany: vi.fn(async () => overrides.classAssignments ?? []),
    },
    staffSubjectAssignment: {
      findMany: vi.fn(async () => overrides.subjectAssignments ?? []),
    },
    studentPlacement: {
      findMany: vi.fn(async () => overrides.studentPlacements ?? []),
    },
    timetableLesson: {
      findMany: vi.fn(async () => overrides.timetableLessons ?? []),
    },
    attendanceRegister: {
      findMany: vi.fn(async () => overrides.attendanceRegisters ?? []),
    },
    assessment: {
      findMany: vi.fn(async () => overrides.assessments ?? []),
    },
  } as unknown as PrismaClient;
}

describe("PrismaTeachingStore", () => {
  describe("getTeacherClasses", () => {
    it("returns empty array when teacher has no active staff record", async () => {
      const prisma = createMockPrisma({ staff: null });
      const store = new PrismaTeachingStore(prisma);

      const classes = await store.getTeacherClasses(schoolId, teacherUserId);
      expect(classes).toEqual([]);
      expect(prisma.staff.findFirst).toHaveBeenCalledWith({
        where: { schoolId, userId: teacherUserId, status: "ACTIVE" },
        select: { id: true },
      });
    });

    it("returns empty array when teacher has no class or subject assignments", async () => {
      const prisma = createMockPrisma({ classAssignments: [], subjectAssignments: [] });
      const store = new PrismaTeachingStore(prisma);

      const classes = await store.getTeacherClasses(schoolId, teacherUserId);
      expect(classes).toEqual([]);
    });

    it("returns assigned classes with student count and subjects", async () => {
      const prisma = createMockPrisma({
        classAssignments: [
          {
            id: "ca-1",
            schoolId,
            staffId,
            classId: "class-1",
            endedAt: null,
            academicClass: {
              id: "class-1",
              name: "Grade 4 East",
              academicYear: { id: "year-2026", name: "2026" },
              subjects: [
                { subject: { id: "sub-1", name: "Mathematics" } },
                { subject: { id: "sub-2", name: "English" } },
              ],
              studentPlacements: [{ id: "p-1" }, { id: "p-2" }, { id: "p-3" }],
            },
          },
        ],
        subjectAssignments: [],
      });
      const store = new PrismaTeachingStore(prisma);

      const classes = await store.getTeacherClasses(schoolId, teacherUserId);
      expect(classes).toHaveLength(1);
      expect(classes[0]).toEqual({
        id: "class-1",
        name: "Grade 4 East",
        academicYearId: "year-2026",
        academicYearName: "2026",
        classCode: "Grade 4 East",
        studentCount: 3,
        subjects: [
          { id: "sub-1", name: "Mathematics" },
          { id: "sub-2", name: "English" },
        ],
      });
    });

    it("aggregates multiple subject assignments without duplicating classes", async () => {
      const prisma = createMockPrisma({
        classAssignments: [],
        subjectAssignments: [
          {
            id: "sa-1",
            schoolId,
            staffId,
            classSubjectAssignment: {
              subject: { id: "sub-math", name: "Mathematics" },
              class: {
                id: "class-1",
                name: "Grade 4 East",
                academicYear: { id: "year-2026", name: "2026" },
                studentPlacements: [{ id: "p-1" }],
              },
            },
          },
          {
            id: "sa-2",
            schoolId,
            staffId,
            classSubjectAssignment: {
              subject: { id: "sub-sci", name: "Science" },
              class: {
                id: "class-1",
                name: "Grade 4 East",
                academicYear: { id: "year-2026", name: "2026" },
                studentPlacements: [{ id: "p-1" }],
              },
            },
          },
        ],
      });
      const store = new PrismaTeachingStore(prisma);

      const classes = await store.getTeacherClasses(schoolId, teacherUserId);
      expect(classes).toHaveLength(1);
      expect(classes[0].name).toBe("Grade 4 East");
      expect(classes[0].subjects).toEqual([
        { id: "sub-math", name: "Mathematics" },
        { id: "sub-sci", name: "Science" },
      ]);
    });
  });

  describe("getTeacherStudents", () => {
    it("returns empty array if staff member does not exist", async () => {
      const prisma = createMockPrisma({ staff: null });
      const store = new PrismaTeachingStore(prisma);

      const students = await store.getTeacherStudents(schoolId, teacherUserId);
      expect(students).toEqual([]);
    });

    it("returns active students from assigned classes", async () => {
      const prisma = createMockPrisma({
        classAssignments: [{ classId: "class-1" }],
        subjectAssignments: [],
        studentPlacements: [
          {
            classId: "class-1",
            student: {
              id: "student-1",
              admissionNumber: "ADM-001",
              givenName: "Jane",
              familyName: "Akinyi",
              status: "ACTIVE",
            },
            academicClass: { id: "class-1", name: "Grade 4 East" },
          },
          {
            classId: "class-1",
            student: {
              id: "student-2",
              admissionNumber: "ADM-002",
              givenName: "Brian",
              familyName: "Kiprono",
              status: "ACTIVE",
            },
            academicClass: { id: "class-1", name: "Grade 4 East" },
          },
        ],
      });
      const store = new PrismaTeachingStore(prisma);

      const students = await store.getTeacherStudents(schoolId, teacherUserId);
      expect(students).toHaveLength(2);
      expect(students[0]).toEqual({
        id: "student-1",
        admissionNumber: "ADM-001",
        givenName: "Jane",
        familyName: "Akinyi",
        status: "ACTIVE",
        classId: "class-1",
        className: "Grade 4 East",
      });
      expect(students[1]).toEqual({
        id: "student-2",
        admissionNumber: "ADM-002",
        givenName: "Brian",
        familyName: "Kiprono",
        status: "ACTIVE",
        classId: "class-1",
        className: "Grade 4 East",
      });
    });
  });

  describe("getTeacherTimetable", () => {
    it("returns scheduled lessons for the teacher", async () => {
      const startTime = new Date("2026-01-01T08:00:00.000Z");
      const endTime = new Date("2026-01-01T08:45:00.000Z");
      const prisma = createMockPrisma({
        timetableLessons: [
          {
            id: "lesson-1",
            weekday: "MONDAY",
            startPeriod: { startsAt: startTime },
            endPeriod: { endsAt: endTime },
            academicClass: { name: "Grade 4 East" },
            classSubject: { subject: { name: "Mathematics" } },
            stream: { name: "East" },
            room: { name: "Room 101" },
          },
        ],
      });
      const store = new PrismaTeachingStore(prisma);

      const lessons = await store.getTeacherTimetable(schoolId, teacherUserId);
      expect(lessons).toHaveLength(1);
      expect(lessons[0]).toEqual({
        id: "lesson-1",
        weekday: "MONDAY",
        startsAt: "08:00",
        endsAt: "08:45",
        className: "Grade 4 East",
        subjectName: "Mathematics",
        streamName: "East",
        roomName: "Room 101",
      });
    });
  });

  describe("getTeacherAttendance", () => {
    it("returns attendance registers for assigned classes", async () => {
      const prisma = createMockPrisma({
        classAssignments: [{ classId: "class-1" }],
        subjectAssignments: [],
        attendanceRegisters: [
          {
            id: "reg-1",
            classId: "class-1",
            academicClass: { name: "Grade 4 East" },
            date: new Date("2026-11-22T00:00:00.000Z"),
            status: "OPEN",
          },
        ],
      });
      const store = new PrismaTeachingStore(prisma);

      const registers = await store.getTeacherAttendance(schoolId, teacherUserId);
      expect(registers).toHaveLength(1);
      expect(registers[0].className).toBe("Grade 4 East");
      expect(registers[0].status).toBe("OPEN");
      expect(registers[0].date).toBe("2026-11-22");
    });
  });

  describe("getTeacherAssessments", () => {
    it("returns assessments for assigned classes and subjects", async () => {
      const prisma = createMockPrisma({
        classAssignments: [{ classId: "class-1" }],
        subjectAssignments: [],
        assessments: [
          {
            id: "ass-1",
            name: "Mid-Term Exam",
            classId: "class-1",
            academicClass: { name: "Grade 4 East" },
            classSubjectAssignment: {
              subject: { id: "sub-math", name: "Mathematics" },
            },
            status: "DRAFT",
          },
        ],
      });
      const store = new PrismaTeachingStore(prisma);

      const assessments = await store.getTeacherAssessments(schoolId, teacherUserId);
      expect(assessments).toHaveLength(1);
      expect(assessments[0]).toEqual({
        id: "ass-1",
        title: "Mid-Term Exam",
        classId: "class-1",
        className: "Grade 4 East",
        subjectId: "sub-math",
        subjectName: "Mathematics",
        status: "DRAFT",
      });
    });
  });
});
