import { describe, expect, it, vi } from "vitest";
import {
  FINANCE_OFFICER_BASELINE_PERMISSIONS,
  FINANCE_OFFICER_ROLE_KEY,
  TEACHER_BASELINE_PERMISSIONS,
  SYSTEM_PERMISSIONS,
  syncFinanceOfficerAcademicReadPermission,
} from "@elimara/database";
import type { PrismaClient } from "@prisma/client";

describe("Authoritative Finance Officer Baseline & Scoped Provisioning", () => {
  const registeredKeys = new Set(SYSTEM_PERMISSIONS.map((p) => p.key));
  const permissionByKey = new Map(SYSTEM_PERMISSIONS.map((p) => [p.key, p]));

  const APPROVED_11_PERMISSIONS = [
    "finance.fees.read",
    "finance.fees.manage",
    "finance.accounts.read",
    "finance.charges.post",
    "finance.payments.read",
    "finance.payments.record",
    "finance.payments.reconcile",
    "finance.receipts.read",
    "finance.reports.read",
    "reports.finance.read",
    "academics.configuration.read",
  ] as const;

  const UNAPPROVED_PERMISSIONS = [
    "finance.refunds.manage",
    "finance.waivers.apply",
    "finance.configurations.manage",
    "finance.invoices.manage",
    "finance.adjustments.manage",
    "academics.configuration.manage",
    "students.profile.read",
    "attendance.register.read",
    "results.enter",
  ] as const;

  describe("1. Baseline Invariants & Security Boundaries", () => {

    it("1. proves the authoritative Finance Officer baseline contains exactly the 11 approved permissions", () => {
      expect(FINANCE_OFFICER_BASELINE_PERMISSIONS).toHaveLength(11);
      expect(new Set(FINANCE_OFFICER_BASELINE_PERMISSIONS)).toEqual(
        new Set(APPROVED_11_PERMISSIONS),
      );
      for (const key of FINANCE_OFFICER_BASELINE_PERMISSIONS) {
        expect(registeredKeys.has(key)).toBe(true);
      }
    });

    it("2. proves all 10 existing Finance permissions remain intact", () => {
      const existingFinanceKeys = [
        "finance.fees.read",
        "finance.fees.manage",
        "finance.accounts.read",
        "finance.charges.post",
        "finance.payments.read",
        "finance.payments.record",
        "finance.payments.reconcile",
        "finance.receipts.read",
        "finance.reports.read",
        "reports.finance.read",
      ];

      for (const key of existingFinanceKeys) {
        expect(FINANCE_OFFICER_BASELINE_PERMISSIONS).toContain(key);
      }
    });

    it("3. explicitly proves unapproved permissions (refunds, waivers, configurations, invoices, etc.) are absent", () => {
      for (const key of UNAPPROVED_PERMISSIONS) {
        expect(FINANCE_OFFICER_BASELINE_PERMISSIONS).not.toContain(key);
      }
    });

    it("4. proves academics.configuration.read is included and is strictly read-only", () => {
      expect(FINANCE_OFFICER_BASELINE_PERMISSIONS).toContain("academics.configuration.read");

      const def = permissionByKey.get("academics.configuration.read");
      expect(def).toBeDefined();
      expect(def?.category).toBe("academics");
      expect(def?.description.toLowerCase()).toContain("view");
      expect(def?.description.toLowerCase()).not.toContain("manage");
      expect(def?.description.toLowerCase()).not.toContain("create");
      expect(def?.description.toLowerCase()).not.toContain("update");
    });

    it("5. proves academics.configuration.manage is strictly excluded", () => {
      expect(FINANCE_OFFICER_BASELINE_PERMISSIONS).not.toContain("academics.configuration.manage");
    });

    it("6. proves other roles are unaffected (e.g. Teacher retains separate baseline)", () => {
      // Teacher retains its distinct minimal academic read baseline
      expect(TEACHER_BASELINE_PERMISSIONS).toContain("academics.configuration.read");
      expect(TEACHER_BASELINE_PERMISSIONS).not.toContain("finance.fees.manage");
      expect(TEACHER_BASELINE_PERMISSIONS).not.toContain("finance.fees.read");

      // Finance Officer does not gain Teacher results/timetable access
      expect(FINANCE_OFFICER_BASELINE_PERMISSIONS).not.toContain("results.enter");
      expect(FINANCE_OFFICER_BASELINE_PERMISSIONS).not.toContain("timetable.read");
    });
  });

  describe("2. Scoped Provisioning Logic (Unit Tests with In-Memory Mock)", () => {
    type MockRole = { id: string; schoolId: string; key: string };
    type MockRolePermission = { schoolId: string; roleId: string; permissionKey: string };

    function createMockPrisma(initialRoles: MockRole[], initialRolePermissions: MockRolePermission[]) {
      const roles = [...initialRoles];
      const rolePermissions = [...initialRolePermissions];
      const createdRows: MockRolePermission[] = [];
      const deletedRows: MockRolePermission[] = [];

      const mockClient = {
        permission: {
          findUnique: vi.fn(async ({ where }: { where: { key: string } }) => {
            return registeredKeys.has(where.key as any) ? { key: where.key, description: "desc" } : null;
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
                  (p) => p.schoolId === schoolId && p.roleId === roleId && p.permissionKey === permissionKey,
                ) ?? null
              );
            },
          ),
          create: vi.fn(async ({ data }: { data: MockRolePermission }) => {
            createdRows.push(data);
            rolePermissions.push(data);
            return data;
          }),
          delete: vi.fn(async () => {
            throw new Error("Deletion is forbidden during provisioning");
          }),
          deleteMany: vi.fn(async () => {
            throw new Error("Deletion is forbidden during provisioning");
          }),
        },
      } as unknown as PrismaClient;

      return { mockClient, roles, rolePermissions, createdRows, deletedRows };
    }

    it("7. proves provisioning inserts ONLY academics.configuration.read and never unapproved permissions", async () => {
      const school1 = "school-1111-1111";
      const initialRoles: MockRole[] = [
        { id: "role-fin-1", schoolId: school1, key: FINANCE_OFFICER_ROLE_KEY },
      ];

      const { mockClient, createdRows } = createMockPrisma(initialRoles, []);
      const result = await syncFinanceOfficerAcademicReadPermission(mockClient);

      expect(result.permissionKey).toBe("academics.configuration.read");
      expect(createdRows).toHaveLength(1);
      expect(createdRows[0].permissionKey).toBe("academics.configuration.read");

      // Verify no other keys (e.g. refunds, waivers, etc.) were created by the synchronizer
      for (const unapproved of UNAPPROVED_PERMISSIONS) {
        expect(createdRows.some((r) => r.permissionKey === unapproved)).toBe(false);
      }
    });

    it("8. proves provisioning is idempotent (duplicate runs add nothing)", async () => {
      const school1 = "school-1111-1111";
      const initialRoles: MockRole[] = [
        { id: "role-fin-1", schoolId: school1, key: FINANCE_OFFICER_ROLE_KEY },
      ];
      const initialRolePermissions: MockRolePermission[] = [
        { schoolId: school1, roleId: "role-fin-1", permissionKey: "finance.fees.read" },
      ];

      const { mockClient, createdRows } = createMockPrisma(initialRoles, initialRolePermissions);

      // Run 1: Should add academics.configuration.read
      const result1 = await syncFinanceOfficerAcademicReadPermission(mockClient);
      expect(result1.matchedRoleCount).toBe(1);
      expect(result1.addedPermissionCount).toBe(1);
      expect(result1.alreadyPresentCount).toBe(0);
      expect(createdRows).toHaveLength(1);
      expect(createdRows[0]).toEqual({
        schoolId: school1,
        roleId: "role-fin-1",
        permissionKey: "academics.configuration.read",
      });

      // Run 2: Idempotent repeat run — nothing added
      const result2 = await syncFinanceOfficerAcademicReadPermission(mockClient);
      expect(result2.matchedRoleCount).toBe(1);
      expect(result2.addedPermissionCount).toBe(0);
      expect(result2.alreadyPresentCount).toBe(1);
      expect(createdRows).toHaveLength(1); // No new creation
    });

    it("9. proves school boundaries and multi-tenant isolation are respected", async () => {
      const schoolA = "school-aaaa-aaaa";
      const schoolB = "school-bbbb-bbbb";
      const initialRoles: MockRole[] = [
        { id: "role-fin-a", schoolId: schoolA, key: FINANCE_OFFICER_ROLE_KEY },
        { id: "role-fin-b", schoolId: schoolB, key: FINANCE_OFFICER_ROLE_KEY },
      ];

      const { mockClient, createdRows } = createMockPrisma(initialRoles, []);

      const result = await syncFinanceOfficerAcademicReadPermission(mockClient);
      expect(result.matchedRoleCount).toBe(2);
      expect(result.addedPermissionCount).toBe(2);

      // Verify each permission row is strictly tied to its parent role's schoolId
      const grantA = createdRows.find((r) => r.roleId === "role-fin-a");
      const grantB = createdRows.find((r) => r.roleId === "role-fin-b");

      expect(grantA?.schoolId).toBe(schoolA);
      expect(grantB?.schoolId).toBe(schoolB);
    });

    it("10. proves existing permission rows are preserved and other role keys are never touched", async () => {
      const school1 = "school-1111-1111";
      const initialRoles: MockRole[] = [
        { id: "role-fin", schoolId: school1, key: FINANCE_OFFICER_ROLE_KEY },
        { id: "role-teacher", schoolId: school1, key: "teacher" },
        { id: "role-admin", schoolId: school1, key: "school_admin" },
      ];
      const initialRolePermissions: MockRolePermission[] = [
        { schoolId: school1, roleId: "role-fin", permissionKey: "finance.fees.read" },
        { schoolId: school1, roleId: "role-fin", permissionKey: "finance.fees.manage" },
        { schoolId: school1, roleId: "role-teacher", permissionKey: "timetable.read" },
      ];

      const { mockClient, rolePermissions } = createMockPrisma(initialRoles, initialRolePermissions);

      const result = await syncFinanceOfficerAcademicReadPermission(mockClient);
      expect(result.matchedRoleCount).toBe(1); // Only matched finance_officer
      expect(result.addedPermissionCount).toBe(1);

      // Verify existing finance permissions remain intact
      expect(rolePermissions).toContainEqual({
        schoolId: school1,
        roleId: "role-fin",
        permissionKey: "finance.fees.read",
      });
      expect(rolePermissions).toContainEqual({
        schoolId: school1,
        roleId: "role-fin",
        permissionKey: "finance.fees.manage",
      });

      // Verify teacher permissions remain completely untouched
      const teacherPerms = rolePermissions.filter((p) => p.roleId === "role-teacher");
      expect(teacherPerms).toHaveLength(1);
      expect(teacherPerms[0].permissionKey).toBe("timetable.read");

      // Verify no permissions were created for school_admin
      const adminPerms = rolePermissions.filter((p) => p.roleId === "role-admin");
      expect(adminPerms).toHaveLength(0);
    });
  });
});
