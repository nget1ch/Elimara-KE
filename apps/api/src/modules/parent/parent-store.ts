import { type PrismaClient, PrismaFinanceStore } from "@elimara/database";
import { ApiError } from "../../http/errors/api-error.js";

/** A child linked to the authenticated guardian. */
export type LinkedChild = {
  id: string;
  admissionNumber: string;
  givenName: string;
  middleName: string | null;
  familyName: string;
  status: string;
};

/** Outstanding fee balance for a child. */
export type ChildFeeBalance = {
  totalCharges: string;
  totalPayments: string;
  outstandingCharges: string;
  unappliedCredit: string;
};

/** A single attendance record for a child. */
export type ChildAttendanceRecord = {
  date: string;
  type: "STUDENT_DAILY" | "STUDENT_LESSON" | "STAFF_DAILY";
  status: "PRESENT" | "ABSENT" | "LATE" | "EARLY_DEPARTURE";
  reasonName: string | null;
};

export interface AttendanceQuery {
  limit: number;
  offset: number;
  from?: string;
  to?: string;
}

export interface AttendancePage {
  data: ChildAttendanceRecord[];
  meta: { limit: number; offset: number; total: number };
}

export interface ParentStore {
  getLinkedChildren(schoolId: string, userId: string): Promise<LinkedChild[]>;
  getChildFeeBalance(
    schoolId: string,
    guardianUserId: string,
    childId: string,
  ): Promise<ChildFeeBalance>;
  getChildAttendance(
    schoolId: string,
    guardianUserId: string,
    childId: string,
    query: AttendanceQuery,
  ): Promise<AttendancePage>;
}

/**
 * Prisma-backed implementation of ParentStore.
 *
 * Authorization model: every method derives the guardian from the session userId
 * (via guardian.userId field). A client-supplied childId only selects among the
 * guardian's authorized children — it never bypasses the user-scoped guard.
 */
export class PrismaParentStore implements ParentStore {
  private readonly financeStore: PrismaFinanceStore;

  constructor(private readonly prisma: PrismaClient) {
    this.financeStore = new PrismaFinanceStore(prisma);
  }

  async getLinkedChildren(schoolId: string, userId: string): Promise<LinkedChild[]> {
    // Find guardian linked by userId
    const guardian = await this.prisma.guardian.findFirst({
      where: {
        schoolId,
        userId,
      },
      select: { id: true },
    });

    if (!guardian) {
      return [];
    }

    // Return all actively-linked ACTIVE students.
    const links = await this.prisma.studentGuardian.findMany({
      where: {
        schoolId,
        guardianId: guardian.id,
        authorizedAccess: true,
        student: { status: "ACTIVE" },
      },
      select: {
        student: {
          select: {
            id: true,
            admissionNumber: true,
            givenName: true,
            middleName: true,
            familyName: true,
            status: true,
          },
        },
      },
      orderBy: [{ student: { familyName: "asc" } }, { student: { givenName: "asc" } }],
    });

    return links.map((link) => ({
      id: link.student.id,
      admissionNumber: link.student.admissionNumber,
      givenName: link.student.givenName,
      middleName: link.student.middleName,
      familyName: link.student.familyName,
      status: link.student.status,
    }));
  }

  private async assertChildLinked(
    schoolId: string,
    userId: string,
    childId: string,
  ): Promise<void> {
    const guardian = await this.prisma.guardian.findFirst({
      where: { schoolId, userId },
      select: { id: true },
    });

    if (!guardian) {
      throw new ApiError(404, "RECORD_NOT_FOUND", "Child not found or access not authorised.");
    }

    const link = await this.prisma.studentGuardian.findFirst({
      where: {
        schoolId,
        guardianId: guardian.id,
        studentId: childId,
        authorizedAccess: true,
        student: { status: "ACTIVE" },
      },
      select: { id: true },
    });

    if (!link) {
      throw new ApiError(404, "RECORD_NOT_FOUND", "Child not found or access not authorised.");
    }
  }

  async getChildFeeBalance(
    schoolId: string,
    guardianUserId: string,
    childId: string,
  ): Promise<ChildFeeBalance> {
    await this.assertChildLinked(schoolId, guardianUserId, childId);

    const summary = await this.financeStore.getAccountSummary(schoolId, childId);

    if (!summary) {
      return {
        totalCharges: "0.00",
        totalPayments: "0.00",
        outstandingCharges: "0.00",
        unappliedCredit: "0.00",
      };
    }

    return {
      totalCharges: summary.totalCharges,
      totalPayments: summary.totalPayments,
      outstandingCharges: summary.outstandingCharges,
      unappliedCredit: summary.unappliedCredit,
    };
  }

  async getChildAttendance(
    schoolId: string,
    guardianUserId: string,
    childId: string,
    query: AttendanceQuery,
  ): Promise<AttendancePage> {
    await this.assertChildLinked(schoolId, guardianUserId, childId);

    const where = {
      schoolId,
      studentId: childId,
      ...(query.from || query.to
        ? {
            register: {
              date: {
                ...(query.from ? { gte: new Date(query.from) } : {}),
                ...(query.to ? { lte: new Date(query.to) } : {}),
              },
            },
          }
        : {}),
    };

    const [records, total] = await Promise.all([
      this.prisma.attendanceRecord.findMany({
        where,
        orderBy: [{ register: { date: "desc" } }, { markedAt: "desc" }],
        skip: query.offset,
        take: query.limit,
        select: {
          status: true,
          register: {
            select: { date: true, type: true },
          },
          reason: { select: { name: true } },
        },
      }),
      this.prisma.attendanceRecord.count({ where }),
    ]);

    return {
      data: records.map((r) => ({
        date: r.register.date.toISOString().slice(0, 10),
        type: r.register.type as "STUDENT_DAILY" | "STUDENT_LESSON" | "STAFF_DAILY",
        status: r.status as "PRESENT" | "ABSENT" | "LATE" | "EARLY_DEPARTURE",
        reasonName: r.reason?.name ?? null,
      })),
      meta: {
        limit: query.limit,
        offset: query.offset,
        total,
      },
    };
  }
}
