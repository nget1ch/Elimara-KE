import { randomUUID } from "node:crypto";
import {
  FINANCE_OFFICER_ROLE_KEY,
  syncFinanceOfficerAcademicReadPermission,
} from "@elimara/database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  cleanupTestSchools,
  createTestSchool,
  ensureDatabaseConnected,
  getTestPrismaClient,
  type TestSchoolFixture,
} from "./setup.js";

describe("PostgreSQL Integration: Finance Officer Scoped Permission Synchronization", () => {
  const prisma = getTestPrismaClient();
  let schoolA: TestSchoolFixture;
  let schoolB: TestSchoolFixture;
  const createdSchoolIds: string[] = [];

  beforeAll(async () => {
    await ensureDatabaseConnected(prisma);
    schoolA = await createTestSchool(prisma, "Finance Perm School A");
    schoolB = await createTestSchool(prisma, "Finance Perm School B");
    createdSchoolIds.push(schoolA.id, schoolB.id);
  });

  afterAll(async () => {
    await cleanupTestSchools(prisma, createdSchoolIds);
    await prisma.$disconnect();
  });

  it("synchronizes academics.configuration.read to finance_officer across schools idempotently", async () => {
    // 1. Create finance_officer role in School A with an existing finance permission
    const roleA = await prisma.schoolRole.create({
      data: {
        schoolId: schoolA.id,
        key: FINANCE_OFFICER_ROLE_KEY,
        displayName: "Finance Officer A",
        active: true,
      },
    });
    await prisma.schoolRolePermission.create({
      data: {
        schoolId: schoolA.id,
        roleId: roleA.id,
        permissionKey: "finance.fees.read",
      },
    });

    // 2. Create finance_officer role in School B
    const roleB = await prisma.schoolRole.create({
      data: {
        schoolId: schoolB.id,
        key: FINANCE_OFFICER_ROLE_KEY,
        displayName: "Finance Officer B",
        active: true,
      },
    });

    // 3. Create a non-finance role (teacher) in School A to verify isolation
    const teacherRole = await prisma.schoolRole.create({
      data: {
        schoolId: schoolA.id,
        key: "teacher",
        displayName: "Teacher",
        active: true,
      },
    });
    await prisma.schoolRolePermission.create({
      data: {
        schoolId: schoolA.id,
        roleId: teacherRole.id,
        permissionKey: "timetable.read",
      },
    });

    // 4. Run synchronization (First Pass)
    const result1 = await syncFinanceOfficerAcademicReadPermission(prisma);
    expect(result1.roleKey).toBe("finance_officer");
    expect(result1.permissionKey).toBe("academics.configuration.read");
    expect(result1.addedPermissionCount).toBeGreaterThanOrEqual(2);

    // 5. Verify School A finance_officer permissions
    const permsA = await prisma.schoolRolePermission.findMany({
      where: { schoolId: schoolA.id, roleId: roleA.id },
      select: { permissionKey: true },
    });
    const permKeysA = permsA.map((p) => p.permissionKey);
    expect(permKeysA).toContain("finance.fees.read"); // Preserved
    expect(permKeysA).toContain("academics.configuration.read"); // Added
    expect(permKeysA).not.toContain("academics.configuration.manage"); // Denied

    // 6. Verify School B finance_officer permissions
    const permsB = await prisma.schoolRolePermission.findMany({
      where: { schoolId: schoolB.id, roleId: roleB.id },
      select: { permissionKey: true },
    });
    const permKeysB = permsB.map((p) => p.permissionKey);
    expect(permKeysB).toContain("academics.configuration.read"); // Added

    // 7. Verify Teacher role was untouched
    const teacherPerms = await prisma.schoolRolePermission.findMany({
      where: { schoolId: schoolA.id, roleId: teacherRole.id },
      select: { permissionKey: true },
    });
    expect(teacherPerms).toHaveLength(1);
    expect(teacherPerms[0].permissionKey).toBe("timetable.read");

    // 8. Run synchronization (Second Pass — Idempotency)
    const result2 = await syncFinanceOfficerAcademicReadPermission(prisma);
    expect(result2.addedPermissionCount).toBe(0);
    expect(result2.alreadyPresentCount).toBeGreaterThanOrEqual(2);
  });
});

