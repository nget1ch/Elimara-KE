import type { PrismaClient } from "@elimara/database";
import type {
  TeacherAssessment,
  TeacherAttendanceRegister,
  TeacherClass,
  TeacherStudent,
  TeacherTimetableLesson,
} from "./teaching-service.js";

/**
 * Data access layer for teaching-related queries.
 * All queries enforce school scoping and user (teacher) scoping.
 */
export interface TeachingStore {
  getTeacherClasses(schoolId: string, teacherId: string): Promise<TeacherClass[]>;
  getTeacherStudents(schoolId: string, teacherId: string): Promise<TeacherStudent[]>;
  getTeacherTimetable(schoolId: string, teacherId: string): Promise<TeacherTimetableLesson[]>;
  getTeacherAttendance(schoolId: string, teacherId: string): Promise<TeacherAttendanceRegister[]>;
  getTeacherAssessments(schoolId: string, teacherId: string): Promise<TeacherAssessment[]>;
}

export class PrismaTeachingStore implements TeachingStore {
  constructor(private readonly prisma: PrismaClient) {}

  private async getTeacherAssignedClassIds(schoolId: string, staffId: string): Promise<string[]> {
    const [classAssignments, subjectAssignments] = await Promise.all([
      this.prisma.staffClassAssignment.findMany({
        where: { schoolId, staffId, endedAt: null },
        select: { classId: true },
      }),
      this.prisma.staffSubjectAssignment.findMany({
        where: { schoolId, staffId, endedAt: null },
        include: { classSubjectAssignment: { select: { classId: true } } },
      }),
    ]);

    const classIds = new Set<string>();
    for (const ca of classAssignments) {
      if (ca.classId) classIds.add(ca.classId);
    }
    for (const sa of subjectAssignments) {
      if (sa.classSubjectAssignment?.classId) classIds.add(sa.classSubjectAssignment.classId);
    }

    return Array.from(classIds);
  }

  async getTeacherClasses(schoolId: string, teacherId: string): Promise<TeacherClass[]> {
    const staff = await this.prisma.staff.findFirst({
      where: {
        schoolId,
        userId: teacherId,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    if (!staff) {
      return [];
    }

    const classAssignments = await this.prisma.staffClassAssignment.findMany({
      where: {
        schoolId,
        staffId: staff.id,
        endedAt: null,
      },
      include: {
        academicClass: {
          include: {
            academicYear: {
              select: {
                id: true,
                name: true,
              },
            },
            subjects: {
              where: { status: "ACTIVE" },
              include: {
                subject: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
              },
            },
            studentPlacements: {
              where: {
                endedAt: null,
                student: { status: "ACTIVE" },
              },
              select: {
                id: true,
              },
            },
          },
        },
      },
    });

    const subjectAssignments = await this.prisma.staffSubjectAssignment.findMany({
      where: {
        schoolId,
        staffId: staff.id,
        endedAt: null,
      },
      include: {
        classSubjectAssignment: {
          include: {
            subject: {
              select: {
                id: true,
                name: true,
              },
            },
            class: {
              include: {
                academicYear: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
                studentPlacements: {
                  where: {
                    endedAt: null,
                    student: { status: "ACTIVE" },
                  },
                  select: {
                    id: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    const classMap = new Map<string, TeacherClass>();

    for (const ca of classAssignments) {
      const cls = ca.academicClass;
      if (!cls) continue;
      if (!classMap.has(cls.id)) {
        classMap.set(cls.id, {
          id: cls.id,
          name: cls.name,
          academicYearId: cls.academicYear?.id ?? "",
          academicYearName: cls.academicYear?.name ?? "",
          classCode: cls.name,
          studentCount: cls.studentPlacements?.length ?? 0,
          subjects: (cls.subjects ?? []).map((s) => ({
            id: s.subject.id,
            name: s.subject.name,
          })),
        });
      }
    }

    for (const sa of subjectAssignments) {
      const csa = sa.classSubjectAssignment;
      if (!csa || !csa.class) continue;
      const cls = csa.class;
      if (!classMap.has(cls.id)) {
        classMap.set(cls.id, {
          id: cls.id,
          name: cls.name,
          academicYearId: cls.academicYear?.id ?? "",
          academicYearName: cls.academicYear?.name ?? "",
          classCode: cls.name,
          studentCount: cls.studentPlacements?.length ?? 0,
          subjects: [],
        });
      }
      const existing = classMap.get(cls.id)!;
      if (csa.subject && !existing.subjects.some((s) => s.id === csa.subject.id)) {
        existing.subjects.push({
          id: csa.subject.id,
          name: csa.subject.name,
        });
      }
    }

    return Array.from(classMap.values());
  }

  async getTeacherStudents(schoolId: string, teacherId: string): Promise<TeacherStudent[]> {
    const staff = await this.prisma.staff.findFirst({
      where: {
        schoolId,
        userId: teacherId,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    if (!staff) {
      return [];
    }

    const classIds = await this.getTeacherAssignedClassIds(schoolId, staff.id);
    if (classIds.length === 0) {
      return [];
    }

    const placements = await this.prisma.studentPlacement.findMany({
      where: {
        schoolId,
        classId: { in: classIds },
        endedAt: null,
        student: { status: "ACTIVE" },
      },
      include: {
        student: {
          select: {
            id: true,
            admissionNumber: true,
            givenName: true,
            familyName: true,
            status: true,
          },
        },
        academicClass: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: [
        { student: { familyName: "asc" } },
        { student: { givenName: "asc" } },
      ],
    });

    const studentMap = new Map<string, TeacherStudent>();
    for (const p of placements) {
      if (!studentMap.has(p.student.id)) {
        studentMap.set(p.student.id, {
          id: p.student.id,
          admissionNumber: p.student.admissionNumber,
          givenName: p.student.givenName,
          familyName: p.student.familyName,
          status: p.student.status,
          classId: p.classId,
          className: p.academicClass?.name ?? "Unassigned",
        });
      }
    }

    return Array.from(studentMap.values());
  }

  async getTeacherTimetable(schoolId: string, teacherId: string): Promise<TeacherTimetableLesson[]> {
    const staff = await this.prisma.staff.findFirst({
      where: {
        schoolId,
        userId: teacherId,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    if (!staff) {
      return [];
    }

    const lessons = await this.prisma.timetableLesson.findMany({
      where: {
        schoolId,
        staffId: staff.id,
      },
      include: {
        startPeriod: {
          select: {
            startsAt: true,
          },
        },
        endPeriod: {
          select: {
            endsAt: true,
          },
        },
        academicClass: {
          select: {
            name: true,
          },
        },
        classSubject: {
          include: {
            subject: {
              select: {
                name: true,
              },
            },
          },
        },
        stream: {
          select: {
            name: true,
          },
        },
        room: {
          select: {
            name: true,
          },
        },
      },
      orderBy: [
        { weekday: "asc" },
      ],
    });

    const formatTime = (d: Date) =>
      `${d.getUTCHours().toString().padStart(2, "0")}:${d.getUTCMinutes().toString().padStart(2, "0")}`;

    return lessons.map((l) => ({
      id: l.id,
      weekday: l.weekday,
      startsAt: formatTime(l.startPeriod.startsAt),
      endsAt: formatTime(l.endPeriod.endsAt),
      className: l.academicClass.name,
      subjectName: l.classSubject.subject.name,
      streamName: l.stream?.name ?? null,
      roomName: l.room?.name ?? null,
    }));
  }

  async getTeacherAttendance(schoolId: string, teacherId: string): Promise<TeacherAttendanceRegister[]> {
    const staff = await this.prisma.staff.findFirst({
      where: {
        schoolId,
        userId: teacherId,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    if (!staff) {
      return [];
    }

    const classIds = await this.getTeacherAssignedClassIds(schoolId, staff.id);
    if (classIds.length === 0) {
      return [];
    }

    const registers = await this.prisma.attendanceRegister.findMany({
      where: {
        schoolId,
        classId: { in: classIds },
      },
      include: {
        academicClass: {
          select: {
            name: true,
          },
        },
      },
      orderBy: {
        date: "desc",
      },
      take: 50,
    });

    return registers.map((r) => ({
      id: r.id,
      classId: r.classId ?? "",
      className: r.academicClass?.name ?? "General",
      date: r.date.toISOString().split("T")[0]!,
      status: r.status as "OPEN" | "FINALIZED",
    }));
  }

  async getTeacherAssessments(schoolId: string, teacherId: string): Promise<TeacherAssessment[]> {
    const staff = await this.prisma.staff.findFirst({
      where: {
        schoolId,
        userId: teacherId,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    if (!staff) {
      return [];
    }

    const classIds = await this.getTeacherAssignedClassIds(schoolId, staff.id);
    if (classIds.length === 0) {
      return [];
    }

    const assessments = await this.prisma.assessment.findMany({
      where: {
        schoolId,
        classId: { in: classIds },
      },
      include: {
        academicClass: {
          select: {
            name: true,
          },
        },
        classSubjectAssignment: {
          include: {
            subject: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 50,
    });

    return assessments.map((a) => ({
      id: a.id,
      title: a.name,
      classId: a.classId,
      className: a.academicClass.name,
      subjectId: a.classSubjectAssignment.subject.id,
      subjectName: a.classSubjectAssignment.subject.name,
      status: a.status,
    }));
  }
}
