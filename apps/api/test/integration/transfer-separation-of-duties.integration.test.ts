import { randomUUID } from "node:crypto";
import { PrismaAdmissionsStore } from "@elimara/database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestSchool,
  ensureDatabaseConnected,
  getTestPrismaClient,
  type TestSchoolFixture,
} from "./setup.js";

/**
 * TD-9 Stage 2 (system-owner decision, 2026-11-19): the person who initiated an outgoing
 * transfer cannot approve it. Proves the rule in the real Prisma admissions store.
 *
 * Runs only against the disposable integration database accepted by `database-safety.ts`; every
 * row is test fixture data in that database and is removed in afterAll.
 */
describe("PostgreSQL integration: outgoing transfer separation of duties", () => {
  const prisma = getTestPrismaClient();
  const store = new PrismaAdmissionsStore(prisma);
  let schoolA: TestSchoolFixture;
  let schoolB: TestSchoolFixture;
  const userIds: string[] = [];
  let initiator = "";
  let approver = "";
  let studentId = "";

  async function createUser(label: string) {
    const user = await prisma.user.create({
      data: { email: `transfer-${label}-${randomUUID()}@example.test`, status: "ACTIVE" },
    });
    userIds.push(user.id);
    return user.id;
  }

  beforeAll(async () => {
    await ensureDatabaseConnected(prisma);
    schoolA = await createTestSchool(prisma, "Transfer Source School");
    schoolB = await createTestSchool(prisma, "Transfer Destination School");
    initiator = await createUser("initiator");
    approver = await createUser("approver");
    const year = await prisma.academicYear.create({
      data: {
        schoolId: schoolA.id,
        name: "2026",
        nameKey: `2026-${randomUUID().slice(0, 8)}`,
        startsOn: new Date("2026-01-05"),
        endsOn: new Date("2026-12-04"),
      },
    });
    const academicClass = await prisma.academicClass.create({
      data: {
        schoolId: schoolA.id,
        academicYearId: year.id,
        name: "Grade 7",
        nameKey: `grade-7-${randomUUID().slice(0, 8)}`,
      },
    });
    // Students originate from an admission application or a transfer (database check).
    const application = await prisma.admissionApplication.create({
      data: {
        schoolId: schoolA.id,
        createdByUserId: initiator,
        idempotencyKey: randomUUID(),
        requestFingerprint: "0".repeat(64),
        givenName: "Amina",
        familyName: "Otieno",
      },
    });
    const student = await prisma.student.create({
      data: {
        schoolId: schoolA.id,
        admissionApplicationId: application.id,
        admissionYearId: year.id,
        admissionNumber: `T-${randomUUID().slice(0, 8)}`,
        givenName: "Amina",
        familyName: "Otieno",
      },
    });
    studentId = student.id;
    await prisma.studentPlacement.create({
      data: {
        schoolId: schoolA.id,
        studentId,
        academicYearId: year.id,
        classId: academicClass.id,
        assignedByUserId: initiator,
      },
    });
  });

  afterAll(async () => {
    const schoolIds = [schoolA.id, schoolB.id];
    try {
      const transfers = await prisma.studentTransfer.findMany({
        where: { sourceSchoolId: { in: schoolIds } },
        select: { id: true },
      });
      const transferIds = transfers.map((transfer) => transfer.id);
      await prisma.studentTransferEvent.deleteMany({ where: { transferId: { in: transferIds } } });
      await prisma.studentTransfer.deleteMany({ where: { id: { in: transferIds } } });
      await prisma.securityAuditEvent.deleteMany({ where: { schoolId: { in: schoolIds } } });
      await prisma.studentPlacement.deleteMany({ where: { schoolId: { in: schoolIds } } });
      await prisma.student.deleteMany({ where: { schoolId: { in: schoolIds } } });
      await prisma.admissionApplication.deleteMany({ where: { schoolId: { in: schoolIds } } });
      await prisma.academicClass.deleteMany({ where: { schoolId: { in: schoolIds } } });
      await prisma.academicYear.deleteMany({ where: { schoolId: { in: schoolIds } } });
      await prisma.school.deleteMany({ where: { id: { in: schoolIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it("refuses approval by the initiator and accepts it from a different person", async () => {
    const transfer = await store.createStudentTransfer({
      schoolId: schoolA.id,
      actorUserId: initiator,
      requestId: `it-${randomUUID()}`,
      studentId,
      type: "INTER_SCHOOL",
      destinationSchoolId: schoolB.id,
      reason: "Family moved to the destination school's area",
      effectiveDate: "2026-12-01",
      expectedSourceBranchId: null,
    });
    expect(transfer.status).toBe("PENDING");

    await expect(
      store.transitionStudentTransfer({
        schoolId: schoolA.id,
        actorUserId: initiator,
        requestId: `it-${randomUUID()}`,
        id: transfer.id,
        action: "approve",
        expectedSourceBranchId: null,
      }),
    ).rejects.toMatchObject({ code: "SELF_APPROVAL_NOT_ALLOWED" });
    const unchanged = await prisma.studentTransfer.findUniqueOrThrow({
      where: { id: transfer.id },
      select: { status: true, approvedByUserId: true },
    });
    expect(unchanged).toEqual({ status: "PENDING", approvedByUserId: null });

    const approved = await store.transitionStudentTransfer({
      schoolId: schoolA.id,
      actorUserId: approver,
      requestId: `it-${randomUUID()}`,
      id: transfer.id,
      action: "approve",
      expectedSourceBranchId: null,
    });
    expect(approved?.status).toBe("APPROVED");
    expect(approved?.approvedByUserId).toBe(approver);
  });
});
