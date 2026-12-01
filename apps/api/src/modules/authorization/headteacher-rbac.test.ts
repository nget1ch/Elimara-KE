import { describe, expect, it, vi } from "vitest";
import {
  HEADTEACHER_ROLE_KEY,
  HEADTEACHER_OPERATIONAL_PERMISSIONS,
  TEACHER_BASELINE_PERMISSIONS,
  FINANCE_OFFICER_BASELINE_PERMISSIONS,
  SYSTEM_PERMISSIONS,
  syncHeadteacherAssignmentPermission,
} from "@elimara/database";
import type { PrismaClient } from "@prisma/client";

describe("Headteacher M7 Operational Permission: staff.assignment.manage", () => {
  const registeredKeys = new Set(SYSTEM_PERMISSIONS.map((p) => p.key));
  const permissionByKey = new Map(SYSTEM_PERMISSIONS.map((p) => [p.key, p]));

  const PERMISSION_KEY = "staff.assignment.manage" as const;

  // ── Types matching the mock structure ───────────────────────────────────────
  type MockRole = { id: string; schoolId: string; key: string };
  type MockRolePermission = { schoolId: string; roleId: string; permissionKey: string };

  function createMockPrisma(initialRoles: MockRole[], initialRolePermissions: MockRolePermission[]) {
    const roles = [...initialRoles];
    const rolePermissions = [...initialRolePermissions];
    const createdRows: MockRolePermission[] = [];

    const mockClient = {
      permission: {
        findUnique: vi.fn(async ({ where }: { where: { key: string } }) => {
          const found = SYSTEM_PERMISSIONS.find((p) => p.key === where.key);
          return found ?? null;
        }),
      },
      schoolRole: {
        findMany: vi.fn(async ({ where }: { where: { key: string } }) => {
          return roles.filter((r) => r.key === where.key).map((r) => ({ id: r.id, schoolId: r.schoolId }));
        }),
      },
      schoolRolePermission: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { schoolId_roleId_permissionKey: { schoolId: string; roleId: string; permissionKey: string } };
          }) => {
            const { schoolId, roleId, permissionKey } = where.schoolId_roleId_permissionKey;
            return (
              rolePermissions.find(
                (rp) => rp.schoolId === schoolId && rp.roleId === roleId && rp.permissionKey === permissionKey,
              ) ?? null
            );
          },
        ),
        create: vi.fn(
          async ({ data }: { data: { schoolId: string; roleId: string; permissionKey: string } }) => {
            const row = { schoolId: data.schoolId, roleId: data.roleId, permissionKey: data.permissionKey };
            rolePermissions.push(row);
            createdRows.push(row);
            return row;
          },
        ),
      },
    } as unknown as PrismaClient;

    return { mockClient, roles, rolePermissions, createdRows };
  }

  // ── 1. Baseline Invariants ─────────────────────────────────────────────────

  describe("1. Baseline Invariants & Security Boundaries", () => {
    it("1. proves HEADTEACHER_ROLE_KEY is exactly 'principal_headteacher'", () => {
      expect(HEADTEACHER_ROLE_KEY).toBe("principal_headteacher");
    });

    it("2. proves HEADTEACHER_OPERATIONAL_PERMISSIONS contains exactly ['staff.assignment.manage']", () => {
      expect(HEADTEACHER_OPERATIONAL_PERMISSIONS).toHaveLength(1);
      expect(HEADTEACHER_OPERATIONAL_PERMISSIONS).toContain(PERMISSION_KEY);
    });

    it("3. proves staff.assignment.manage is a registered system permission key", () => {
      expect(registeredKeys.has(PERMISSION_KEY)).toBe(true);
    });

    it("4. proves staff.assignment.manage has the correct catalog description", () => {
      const def = permissionByKey.get(PERMISSION_KEY);
      expect(def).toBeDefined();
      expect(def?.key).toBe(PERMISSION_KEY);
      expect(def?.description).toMatch(/assign/i);
    });

    it("5. proves staff.assignment.manage is not in the Teacher baseline (separation of duties)", () => {
      expect(TEACHER_BASELINE_PERMISSIONS).not.toContain(PERMISSION_KEY);
    });

    it("6. proves staff.assignment.manage is not in the Finance Officer baseline (separation of duties)", () => {
      expect(FINANCE_OFFICER_BASELINE_PERMISSIONS).not.toContain(PERMISSION_KEY);
    });

    it("7. proves HEADTEACHER_OPERATIONAL_PERMISSIONS does not include any finance, results, or attendance keys", () => {
      const forbiddenPrefixes = ["finance.", "results.", "attendance.", "students."];
      for (const key of HEADTEACHER_OPERATIONAL_PERMISSIONS) {
        for (const prefix of forbiddenPrefixes) {
          expect(key.startsWith(prefix)).toBe(false);
        }
      }
    });
  });

  // ── 2. Scoped Provisioning Logic ───────────────────────────────────────────

  describe("2. Scoped Provisioning Logic (Unit Tests with In-Memory Mock)", () => {
    it("8. adds staff.assignment.manage to a single principal_headteacher role", async () => {
      const school1 = "school-1111-1111";
      const initialRoles: MockRole[] = [
        { id: "role-ht-1", schoolId: school1, key: HEADTEACHER_ROLE_KEY },
      ];

      const { mockClient, createdRows } = createMockPrisma(initialRoles, []);

      const result = await syncHeadteacherAssignmentPermission(mockClient);

      expect(result.roleKey).toBe(HEADTEACHER_ROLE_KEY);
      expect(result.permissionKey).toBe(PERMISSION_KEY);
      expect(result.matchedRoleCount).toBe(1);
      expect(result.addedPermissionCount).toBe(1);
      expect(result.alreadyPresentCount).toBe(0);

      expect(createdRows).toHaveLength(1);
      expect(createdRows[0]).toEqual({
        schoolId: school1,
        roleId: "role-ht-1",
        permissionKey: PERMISSION_KEY,
      });
    });

    it("9. is idempotent — second run adds nothing when permission already present", async () => {
      const school1 = "school-1111-1111";
      const initialRoles: MockRole[] = [
        { id: "role-ht-1", schoolId: school1, key: HEADTEACHER_ROLE_KEY },
      ];
      const initialRolePermissions: MockRolePermission[] = [
        { schoolId: school1, roleId: "role-ht-1", permissionKey: "staff.assignment.read" },
      ];

      const { mockClient, createdRows } = createMockPrisma(initialRoles, initialRolePermissions);

      // Run 1 — adds the permission
      const result1 = await syncHeadteacherAssignmentPermission(mockClient);
      expect(result1.addedPermissionCount).toBe(1);
      expect(result1.alreadyPresentCount).toBe(0);
      expect(createdRows).toHaveLength(1);

      // Run 2 — idempotent, nothing added
      const result2 = await syncHeadteacherAssignmentPermission(mockClient);
      expect(result2.matchedRoleCount).toBe(1);
      expect(result2.addedPermissionCount).toBe(0);
      expect(result2.alreadyPresentCount).toBe(1);
      expect(createdRows).toHaveLength(1); // No new creation
    });

    it("10. grants permission to multiple schools independently (multi-tenant isolation)", async () => {
      const schoolA = "school-aaaa-aaaa";
      const schoolB = "school-bbbb-bbbb";
      const initialRoles: MockRole[] = [
        { id: "role-ht-a", schoolId: schoolA, key: HEADTEACHER_ROLE_KEY },
        { id: "role-ht-b", schoolId: schoolB, key: HEADTEACHER_ROLE_KEY },
      ];

      const { mockClient, createdRows } = createMockPrisma(initialRoles, []);

      const result = await syncHeadteacherAssignmentPermission(mockClient);

      expect(result.matchedRoleCount).toBe(2);
      expect(result.addedPermissionCount).toBe(2);
      expect(result.alreadyPresentCount).toBe(0);

      const grantA = createdRows.find((r) => r.roleId === "role-ht-a");
      const grantB = createdRows.find((r) => r.roleId === "role-ht-b");

      // Each row is strictly tied to its own school
      expect(grantA?.schoolId).toBe(schoolA);
      expect(grantA?.permissionKey).toBe(PERMISSION_KEY);
      expect(grantB?.schoolId).toBe(schoolB);
      expect(grantB?.permissionKey).toBe(PERMISSION_KEY);
    });

    it("11. never touches deputy_headteacher, teacher, school_admin, or other roles", async () => {
      const school1 = "school-1111-1111";
      const initialRoles: MockRole[] = [
        { id: "role-ht", schoolId: school1, key: HEADTEACHER_ROLE_KEY },
        { id: "role-dht", schoolId: school1, key: "deputy_headteacher" },
        { id: "role-teacher", schoolId: school1, key: "teacher" },
        { id: "role-admin", schoolId: school1, key: "school_admin" },
        { id: "role-finance", schoolId: school1, key: "finance_officer" },
      ];

      const { mockClient, rolePermissions } = createMockPrisma(initialRoles, []);

      const result = await syncHeadteacherAssignmentPermission(mockClient);

      // Only the headteacher role was matched
      expect(result.matchedRoleCount).toBe(1);
      expect(result.addedPermissionCount).toBe(1);

      // Verify no permission was written for unrelated roles
      const dhtPerms = rolePermissions.filter((p) => p.roleId === "role-dht");
      const teacherPerms = rolePermissions.filter((p) => p.roleId === "role-teacher");
      const adminPerms = rolePermissions.filter((p) => p.roleId === "role-admin");
      const financePerms = rolePermissions.filter((p) => p.roleId === "role-finance");

      expect(dhtPerms).toHaveLength(0);
      expect(teacherPerms).toHaveLength(0);
      expect(adminPerms).toHaveLength(0);
      expect(financePerms).toHaveLength(0);
    });

    it("12. throws when staff.assignment.manage is absent from the permission catalog", async () => {
      // Override permission.findUnique to simulate missing catalog entry
      const { mockClient } = createMockPrisma([], []);
      (mockClient.permission.findUnique as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);

      await expect(syncHeadteacherAssignmentPermission(mockClient)).rejects.toThrow(
        /Cannot synchronize missing catalog permission: "staff\.assignment\.manage"/,
      );
    });

    it("13. counts alreadyPresentCount accurately when multiple schools have the permission", async () => {
      const schoolA = "school-aaaa-aaaa";
      const schoolB = "school-bbbb-bbbb";
      const initialRoles: MockRole[] = [
        { id: "role-ht-a", schoolId: schoolA, key: HEADTEACHER_ROLE_KEY },
        { id: "role-ht-b", schoolId: schoolB, key: HEADTEACHER_ROLE_KEY },
      ];
      // School A already has the permission; School B does not
      const initialRolePermissions: MockRolePermission[] = [
        { schoolId: schoolA, roleId: "role-ht-a", permissionKey: PERMISSION_KEY },
      ];

      const { mockClient, createdRows } = createMockPrisma(initialRoles, initialRolePermissions);

      const result = await syncHeadteacherAssignmentPermission(mockClient);

      expect(result.matchedRoleCount).toBe(2);
      expect(result.addedPermissionCount).toBe(1);   // School B added
      expect(result.alreadyPresentCount).toBe(1);    // School A already had it

      expect(createdRows).toHaveLength(1);
      expect(createdRows[0].schoolId).toBe(schoolB);
    });

    it("14. preserves existing permissions on the headteacher role (additive only)", async () => {
      const school1 = "school-1111-1111";
      const initialRoles: MockRole[] = [
        { id: "role-ht", schoolId: school1, key: HEADTEACHER_ROLE_KEY },
      ];
      const existingPerms: MockRolePermission[] = [
        { schoolId: school1, roleId: "role-ht", permissionKey: "staff.assignment.read" },
        { schoolId: school1, roleId: "role-ht", permissionKey: "academics.configuration.read" },
        { schoolId: school1, roleId: "role-ht", permissionKey: "timetable.read" },
      ];

      const { mockClient, rolePermissions } = createMockPrisma(initialRoles, existingPerms);

      await syncHeadteacherAssignmentPermission(mockClient);

      // All 3 original permissions must remain
      expect(rolePermissions.some((p) => p.permissionKey === "staff.assignment.read")).toBe(true);
      expect(rolePermissions.some((p) => p.permissionKey === "academics.configuration.read")).toBe(true);
      expect(rolePermissions.some((p) => p.permissionKey === "timetable.read")).toBe(true);

      // The new permission was added
      expect(rolePermissions.some((p) => p.permissionKey === PERMISSION_KEY)).toBe(true);

      // Total: 3 original + 1 new = 4
      expect(rolePermissions).toHaveLength(4);
    });

    it("15. returns zero counts when no principal_headteacher roles exist in any school", async () => {
      // No headteacher roles exist — empty school
      const { mockClient, createdRows } = createMockPrisma([], []);

      const result = await syncHeadteacherAssignmentPermission(mockClient);

      expect(result.roleKey).toBe(HEADTEACHER_ROLE_KEY);
      expect(result.permissionKey).toBe(PERMISSION_KEY);
      expect(result.matchedRoleCount).toBe(0);
      expect(result.addedPermissionCount).toBe(0);
      expect(result.alreadyPresentCount).toBe(0);
      expect(createdRows).toHaveLength(0);
    });
  });
});
