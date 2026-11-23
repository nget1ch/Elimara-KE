import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@elimara/database";
import { RoleAssignmentService } from "./role-assignment-service.js";
import { ApiError } from "../../http/errors/api-error.js";
import { getTestPrismaClient, ensureDatabaseConnected } from "../../../test/integration/setup.js";

let prisma: PrismaClient;
let service: RoleAssignmentService;
let testSchool: any;
let testUser: any;
let testMembership: any;
let financeRole: any;
let teacherRole: any;

beforeAll(async () => {
  prisma = getTestPrismaClient();
  await ensureDatabaseConnected(prisma);
  service = new RoleAssignmentService(prisma);

  // Create test data
  testUser = await prisma.user.create({
    data: {
      email: `role-assign-test-${Date.now()}@example.com`,
      status: "ACTIVE",
    },
  });

  testSchool = await prisma.school.create({
    data: {
      name: `Role Assignment Test School ${Date.now()}`,
      status: "ACTIVE",
    },
  });

  testMembership = await prisma.schoolMembership.create({
    data: {
      schoolId: testSchool.id,
      userId: testUser.id,
      status: "ACTIVE",
    },
  });

  // Create roles for testing
  financeRole = await prisma.schoolRole.create({
    data: {
      schoolId: testSchool.id,
      key: "finance_officer",
      displayName: "Finance Officer",
      active: true,
    },
  });

  teacherRole = await prisma.schoolRole.create({
    data: {
      schoolId: testSchool.id,
      key: "teacher",
      displayName: "Teacher",
      active: true,
    },
  });
});

afterAll(async () => {
  // Clean up
  await prisma.membershipRoleGrant.deleteMany({
    where: { schoolId: testSchool.id },
  });
  await prisma.schoolRole.deleteMany({
    where: { schoolId: testSchool.id },
  });
  await prisma.schoolMembership.deleteMany({
    where: { schoolId: testSchool.id },
  });
  await prisma.school.delete({ where: { id: testSchool.id } });
  await prisma.user.delete({ where: { id: testUser.id } });
});

describe("RoleAssignmentService with Phase 2 Enforcement", () => {
  describe("Role assignment with portal entitlement checks", () => {
    it("rejects assignment when no subscription exists (fail closed)", async () => {
      // No subscription = no entitlements = all portals disabled (fail closed)
      await expect(
        service.assignRole({
          schoolId: testSchool.id,
          membershipId: testMembership.id,
          roleId: financeRole.id,
          actorUserId: testUser.id,
        })
      ).rejects.toThrow(
        expect.objectContaining({
          statusCode: 403,
          code: "PLAN_NOT_FOUND",
        })
      );
    });

    it("allows assignment when portal is enabled via subscription", async () => {
      // Create subscription with entitlements
      const plan = await prisma.saasPlan.create({
        data: {
          code: `PLAN-${Date.now()}`,
          name: "Test Plan",
          active: true,
          entitlements: {
            FINANCE: true,
            TEACHER: true,
            SCHOOL_ADMIN: true,
            DIRECTOR: true,
            HEADTEACHER: true,
            DEPUTY_HEADTEACHER: true,
            ACADEMICS: true,
            REGISTRAR: true,
            LIBRARIAN: true,
            PARENT: true,
            HR: true,
          },
        },
      });

      await prisma.schoolSubscription.create({
        data: {
          schoolId: testSchool.id,
          planId: plan.id,
          planCode: plan.code,
          planName: plan.name,
          entitlements: plan.entitlements,
          assignedByUserId: testUser.id,
        },
      });

      // Should succeed now
      const grant = await service.assignRole({
        schoolId: testSchool.id,
        membershipId: testMembership.id,
        roleId: financeRole.id,
        actorUserId: testUser.id,
      });

      expect(grant.role.key).toBe("finance_officer");
      expect(grant.membershipId).toBe(testMembership.id);
    });

    it("rejects duplicate role assignment", async () => {
      // Finance role already assigned in previous test
      await expect(
        service.assignRole({
          schoolId: testSchool.id,
          membershipId: testMembership.id,
          roleId: financeRole.id,
          actorUserId: testUser.id,
        })
      ).rejects.toThrow(
        expect.objectContaining({
          statusCode: 409,
          code: "GRANT_ALREADY_EXISTS",
        })
      );
    });

    it("rejects assignment to disabled portal (DENY override)", async () => {
      // Disable TEACHER portal via DENY override
      await prisma.schoolPortalEntitlementOverride.create({
        data: {
          schoolId: testSchool.id,
          portalKey: "TEACHER",
          action: "DENY",
          createdByUserId: testUser.id,
        },
      });

      // Should reject assignment
      await expect(
        service.assignRole({
          schoolId: testSchool.id,
          membershipId: testMembership.id,
          roleId: teacherRole.id,
          actorUserId: testUser.id,
        })
      ).rejects.toThrow(
        expect.objectContaining({
          statusCode: 403,
          code: "PORTAL_NOT_ENTITLED",
        })
      );
    });

    it("allows assignment after GRANT override enables portal", async () => {
      // Add GRANT override to re-enable TEACHER portal
      await prisma.schoolPortalEntitlementOverride.create({
        data: {
          schoolId: testSchool.id,
          portalKey: "TEACHER",
          action: "GRANT",
          createdByUserId: testUser.id,
        },
      });

      // Should succeed
      const grant = await service.assignRole({
        schoolId: testSchool.id,
        membershipId: testMembership.id,
        roleId: teacherRole.id,
        actorUserId: testUser.id,
      });

      expect(grant.role.key).toBe("teacher");
    });

    it("rejects assignment with unknown/unmapped role", async () => {
      // Create unmapped role
      const unknownRole = await prisma.schoolRole.create({
        data: {
          schoolId: testSchool.id,
          key: "unknown_unmapped_role",
          displayName: "Unknown Role",
          active: true,
        },
      });

      await expect(
        service.assignRole({
          schoolId: testSchool.id,
          membershipId: testMembership.id,
          roleId: unknownRole.id,
          actorUserId: testUser.id,
        })
      ).rejects.toThrow(
        expect.objectContaining({
          statusCode: 400,
          code: "UNKNOWN_ROLE",
        })
      );

      // Clean up
      await prisma.schoolRole.delete({ where: { id: unknownRole.id } });
    });

    it("rejects assignment with inactive role", async () => {
      // Deactivate the teacher role
      await prisma.schoolRole.update({
        where: { id: teacherRole.id },
        data: { active: false },
      });

      await expect(
        service.assignRole({
          schoolId: testSchool.id,
          membershipId: testMembership.id,
          roleId: teacherRole.id,
          actorUserId: testUser.id,
        })
      ).rejects.toThrow(
        expect.objectContaining({
          statusCode: 400,
          code: "ROLE_INACTIVE",
        })
      );

      // Restore active status
      await prisma.schoolRole.update({
        where: { id: teacherRole.id },
        data: { active: true },
      });
    });
  });

  describe("Existing assignments preserved", () => {
    it("does not delete existing grants when portal is disabled", async () => {
      // Finance role was already assigned in earlier test
      // Disable FINANCE portal
      await prisma.schoolPortalEntitlementOverride.create({
        data: {
          schoolId: testSchool.id,
          portalKey: "FINANCE",
          action: "DENY",
          createdByUserId: testUser.id,
        },
      });

      // List assignments - finance grant should still exist
      const grants = await service.listMembershipRoles(testSchool.id, testMembership.id);
      const financeGrant = grants.find((g) => g.role.key === "finance_officer");

      expect(financeGrant).toBeDefined();
      expect(financeGrant?.role.key).toBe("finance_officer");
    });
  });

  describe("Role revocation", () => {
    it("allows revocation regardless of portal entitlement status", async () => {
      // Get the finance grant
      const grants = await service.listMembershipRoles(testSchool.id, testMembership.id);
      const financeGrant = grants.find((g) => g.role.key === "finance_officer");

      expect(financeGrant).toBeDefined();

      // Revoke it (should succeed even though FINANCE is disabled)
      const revoked = await service.revokeRole({
        schoolId: testSchool.id,
        grantId: financeGrant!.id,
        actorUserId: testUser.id,
      });

      expect(revoked).toBe(true);

      // Verify it's gone
      const grantsAfter = await service.listMembershipRoles(testSchool.id, testMembership.id);
      const financeAfter = grantsAfter.find((g) => g.role.key === "finance_officer");
      expect(financeAfter).toBeUndefined();
    });
  });
});
