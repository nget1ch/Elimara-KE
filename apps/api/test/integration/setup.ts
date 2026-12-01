import { randomUUID } from "node:crypto";
import { PrismaClient } from "@elimara/database";
import { assertSafeIntegrationDatabase } from "./database-safety.js";

/**
 * Validates the integration-test environment and returns the approved
 * DATABASE_URL. See `database-safety.ts` for the fail-closed rules: explicit
 * disposable confirmation, local hosts only (CI service containers only inside
 * GitHub Actions), an exact `elimara_test`/`elimara_ci` database name, matching
 * DATABASE_URL and DIRECT_URL targets, and no NODE_ENV=production.
 */
export function assertSafeTestDatabase(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): string {
  return assertSafeIntegrationDatabase(environment);
}

let prismaClientInstance: PrismaClient | null = null;

export function getTestPrismaClient(): PrismaClient {
  if (!prismaClientInstance) {
    const safeUrl = assertSafeTestDatabase(process.env);
    prismaClientInstance = new PrismaClient({
      datasources: {
        db: {
          url: safeUrl,
        },
      },
    });
  }
  return prismaClientInstance;
}

/**
 * Asserts connectivity to the test database. Provides clear diagnostic guidance
 * if the database is unreachable in local or CI environments.
 */
export async function ensureDatabaseConnected(prisma: PrismaClient): Promise<void> {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (err) {
    throw new Error(
      `Unable to connect to PostgreSQL test database.\n` +
        `To run integration tests locally, ensure PostgreSQL is running with migrations deployed.\n` +
        `In CI, integration tests run automatically against the postgres service container.\n` +
        `Original error: ${err}`,
    );
  }
}

export type TestSchoolFixture = {
  id: string;
  name: string;
};

/**
 * Creates an isolated test school with an active status.
 */
export async function createTestSchool(
  prisma: PrismaClient,
  namePrefix = "Test School",
): Promise<TestSchoolFixture> {
  const id = randomUUID();
  const school = await prisma.school.create({
    data: {
      id,
      name: `${namePrefix} [${id.slice(0, 8)}]`,
      status: "ACTIVE",
    },
  });
  return { id: school.id, name: school.name };
}

/**
 * Cleans up all data created for the specified test schools in a deterministic,
 * reverse-dependency order. Leaves all other school records untouched.
 */
export async function cleanupTestSchools(prisma: PrismaClient, schoolIds: string[]): Promise<void> {
  if (!schoolIds.length) return;

  const filter = { schoolId: { in: schoolIds } };

  // Delete dependent records first to satisfy ON DELETE RESTRICT
  await prisma.libraryLoan.deleteMany({ where: filter }).catch(() => {});
  await prisma.libraryReservation.deleteMany({ where: filter }).catch(() => {});
  await prisma.libraryCopy.deleteMany({ where: filter }).catch(() => {});
  await prisma.libraryItem.deleteMany({ where: filter }).catch(() => {});
  await prisma.libraryCategory.deleteMany({ where: filter }).catch(() => {});

  await prisma.assessmentResult.deleteMany({ where: filter }).catch(() => {});
  await prisma.assessment.deleteMany({ where: filter }).catch(() => {});
  await prisma.gradingScaleBand.deleteMany({ where: filter }).catch(() => {});
  await prisma.gradingScale.deleteMany({ where: filter }).catch(() => {});

  await prisma.attendanceRecord.deleteMany({ where: filter }).catch(() => {});
  await prisma.attendanceRegister.deleteMany({ where: filter }).catch(() => {});

  await prisma.paymentAllocationReversal.deleteMany({ where: filter }).catch(() => {});
  await prisma.paymentAllocation.deleteMany({ where: filter }).catch(() => {});
  await prisma.chargeReversal.deleteMany({ where: filter }).catch(() => {});
  await prisma.paymentReconciliation.deleteMany({ where: filter }).catch(() => {});
  await prisma.paymentRefund.deleteMany({ where: filter }).catch(() => {});
  await prisma.financialAdjustment.deleteMany({ where: filter }).catch(() => {});
  await prisma.financialReceipt.deleteMany({ where: filter }).catch(() => {});
  await prisma.financialPayment.deleteMany({ where: filter }).catch(() => {});
  await prisma.feeChargeItem.deleteMany({ where: filter }).catch(() => {});
  await prisma.studentFeeCharge.deleteMany({ where: filter }).catch(() => {});
  await prisma.studentFinancialAccount.deleteMany({ where: filter }).catch(() => {});
  await prisma.feeStructureItem.deleteMany({ where: filter }).catch(() => {});
  await prisma.feeStructure.deleteMany({ where: filter }).catch(() => {});

  await prisma.staffClassAssignment.deleteMany({ where: filter }).catch(() => {});
  await prisma.staffSubjectAssignment.deleteMany({ where: filter }).catch(() => {});
  await prisma.staffEmployment.deleteMany({ where: filter }).catch(() => {});
  await prisma.staff.deleteMany({ where: filter }).catch(() => {});
  await prisma.staffDepartment.deleteMany({ where: filter }).catch(() => {});

  await prisma.studentPlacement.deleteMany({ where: filter }).catch(() => {});
  await prisma.studentGuardian.deleteMany({ where: filter }).catch(() => {});
  await prisma.guardian.deleteMany({ where: filter }).catch(() => {});
  await prisma.student.deleteMany({ where: filter }).catch(() => {});
  await prisma.admissionApplication.deleteMany({ where: filter }).catch(() => {});

  await prisma.timetableSlot.deleteMany({ where: filter }).catch(() => {});
  await prisma.timetablePeriodDefinition.deleteMany({ where: filter }).catch(() => {});
  await prisma.timetable.deleteMany({ where: filter }).catch(() => {});

  await prisma.academicStream.deleteMany({ where: filter }).catch(() => {});
  await prisma.academicClass.deleteMany({ where: filter }).catch(() => {});
  await prisma.academicTerm.deleteMany({ where: filter }).catch(() => {});
  await prisma.academicYear.deleteMany({ where: filter }).catch(() => {});
  await prisma.subject.deleteMany({ where: filter }).catch(() => {});

  await prisma.schoolSubscription.deleteMany({ where: filter }).catch(() => {});
  await prisma.schoolRolePermission
    .deleteMany({
      where: { role: { schoolId: { in: schoolIds } } },
    })
    .catch(() => {});
  await prisma.membershipRoleGrant.deleteMany({ where: filter }).catch(() => {});
  await prisma.schoolRole.deleteMany({ where: filter }).catch(() => {});
  await prisma.schoolMembership.deleteMany({ where: filter }).catch(() => {});

  await prisma.school.deleteMany({ where: { id: { in: schoolIds } } }).catch(() => {});
}
