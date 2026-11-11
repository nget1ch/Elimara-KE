import { randomUUID } from "node:crypto";
import { PrismaPlatformAdminStore } from "@elimara/database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureDatabaseConnected, getTestPrismaClient } from "./setup.js";

const rolePriority: Record<string, number> = {
  PLATFORM_OWNER: 0,
  PLATFORM_ADMINISTRATOR: 1,
  PLATFORM_SECURITY_ADMINISTRATOR: 2,
  PLATFORM_ANALYST: 3,
  PLATFORM_SUPPORT: 4,
};

function compareDirectoryRows(
  left: { role: string | null; userId: string },
  right: { role: string | null; userId: string },
): number {
  const leftPriority = left.role ? (rolePriority[left.role] ?? 5) : 5;
  const rightPriority = right.role ? (rolePriority[right.role] ?? 5) : 5;
  return (
    leftPriority - rightPriority ||
    (left.userId < right.userId ? -1 : left.userId > right.userId ? 1 : 0)
  );
}

describe("PostgreSQL Integration: Platform Users directory", () => {
  const prisma = getTestPrismaClient();
  const store = new PrismaPlatformAdminStore(prisma);
  const createdUserIds: string[] = [];
  let assignmentIds: Record<string, string> = {};
  let unassignedUserId = "";
  let baselineTotal = 0;
  let baselineAnalystTotal = 0;

  beforeAll(async () => {
    await ensureDatabaseConnected(prisma);
    const [allBeforeSetup, analystsBeforeSetup] = await Promise.all([
      store.listPlatformAdmins({
        limit: 1,
        offset: 0,
        analystAssignmentsOnly: false,
        includeEmail: false,
        includeMfaEnrolled: false,
      }),
      store.listPlatformAdmins({
        limit: 1,
        offset: 0,
        analystAssignmentsOnly: true,
        includeEmail: false,
        includeMfaEnrolled: false,
      }),
    ]);
    baselineTotal = allBeforeSetup.total;
    baselineAnalystTotal = analystsBeforeSetup.total;

    const token = randomUUID();
    const assignmentSpecs = [
      { key: "owner", role: "PLATFORM_OWNER", active: true, revokedAt: null },
      {
        key: "administrator",
        role: "PLATFORM_ADMINISTRATOR",
        active: true,
        revokedAt: null,
      },
      {
        key: "security",
        role: "PLATFORM_SECURITY_ADMINISTRATOR",
        active: true,
        revokedAt: null,
      },
      { key: "analyst-active", role: "PLATFORM_ANALYST", active: true, revokedAt: null },
      { key: "analyst-inactive", role: "PLATFORM_ANALYST", active: false, revokedAt: null },
      {
        key: "analyst-revoked",
        role: "PLATFORM_ANALYST",
        active: false,
        revokedAt: new Date("2026-10-25T10:00:00.000Z"),
      },
      { key: "support", role: "PLATFORM_SUPPORT", active: true, revokedAt: null },
    ] as const;
    assignmentIds = {};

    for (const spec of assignmentSpecs) {
      const user = await prisma.user.create({
        data: {
          email: `platform-directory-${spec.key}-${token}@example.test`,
          status: "ACTIVE",
        },
      });
      createdUserIds.push(user.id);
      assignmentIds[spec.key] = user.id;
    }

    const unassignedUser = await prisma.user.create({
      data: {
        email: `platform-directory-unassigned-${token}@example.test`,
        status: "ACTIVE",
      },
    });
    unassignedUserId = unassignedUser.id;
    createdUserIds.push(unassignedUser.id);

    await prisma.platformAdminAssignment.createMany({
      data: assignmentSpecs.map((spec) => {
        const userId = assignmentIds[spec.key];
        if (!userId) throw new Error(`Missing fixture user for ${spec.key}.`);
        return {
          userId,
          platformRole: spec.role,
          active: spec.active,
          revokedAt: spec.revokedAt,
          totpEnabledAt: new Date("2026-10-24T10:00:00.000Z"),
          totpSecretEncrypted: "test-only-encrypted-fixture",
        };
      }),
    });
  });

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        await prisma.platformAdminAssignment.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("filters assignment rows before counting and paginating, with stable ordering", async () => {
    const allAssignments = await store.listPlatformAdmins({
      limit: 100,
      offset: 0,
      analystAssignmentsOnly: false,
      includeEmail: false,
      includeMfaEnrolled: false,
    });
    const expectedOrder = [...allAssignments.items]
      .sort(compareDirectoryRows)
      .map((row) => row.userId);

    expect(allAssignments.total).toBe(baselineTotal + 7);
    expect(allAssignments.items.map((row) => row.userId)).toEqual(expectedOrder);
    expect(allAssignments.items.some((row) => row.userId === unassignedUserId)).toBe(false);
    expect(allAssignments.items.every((row) => row.email === null)).toBe(true);
    expect(allAssignments.items.every((row) => row.mfaEnrolled === null)).toBe(true);

    const page = await store.listPlatformAdmins({
      limit: 2,
      offset: 2,
      analystAssignmentsOnly: false,
      includeEmail: false,
      includeMfaEnrolled: false,
    });
    expect(page.total).toBe(baselineTotal + 7);
    expect(page.items.map((row) => row.userId)).toEqual(expectedOrder.slice(2, 4));

    const analystPage = await store.listPlatformAdmins({
      limit: 1,
      offset: 1,
      analystAssignmentsOnly: true,
      includeEmail: false,
      includeMfaEnrolled: false,
    });
    expect(analystPage.total).toBe(baselineAnalystTotal + 3);

    const analystRows = await store.listPlatformAdmins({
      limit: 100,
      offset: 0,
      analystAssignmentsOnly: true,
      includeEmail: false,
      includeMfaEnrolled: false,
    });
    const expectedAnalystOrder = [...analystRows.items]
      .sort(compareDirectoryRows)
      .map((row) => row.userId);
    expect(analystRows.total).toBe(baselineAnalystTotal + 3);
    expect(analystRows.items.map((row) => row.userId)).toEqual(expectedAnalystOrder);
    expect(analystPage.items.map((row) => row.userId)).toEqual(expectedAnalystOrder.slice(1, 2));
    expect(
      analystRows.items.find((row) => row.userId === assignmentIds["analyst-inactive"]),
    ).toMatchObject({
      active: false,
      revokedAt: null,
    });
    expect(
      analystRows.items.find((row) => row.userId === assignmentIds["analyst-revoked"]),
    ).toMatchObject({
      active: false,
      revokedAt: new Date("2026-10-25T10:00:00.000Z"),
    });
  });
});
