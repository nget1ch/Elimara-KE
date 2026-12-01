import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@elimara/database";
import { PortalAccessEnforcer } from "./portal-access-enforcer.js";
import { getTestPrismaClient, ensureDatabaseConnected } from "../../test/integration/setup.js";

let prisma: PrismaClient;
let enforcer: PortalAccessEnforcer;
let testSchool: any;
let testUser: any;
let testMembership: any;
let financeRole: any;
let teacherRole: any;
let financePermission: any;

beforeAll(async () => {
  prisma = getTestPrismaClient();
  await ensureDatabaseConnected(prisma);
  enforcer = new PortalAccessEnforcer(prisma);

  // Create test data
  testUser = await prisma.user.create({
    data: {
      email: `portal-access-test-${Date.now()}@example.com`,
      status: "ACTIVE",
    },
  });

  testSchool = await prisma.school.create({
    data: {
      name: `Portal Access Test School ${Date.now()}`,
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
  await prisma.schoolPortalEntitlementOverride.deleteMany({
    where: { schoolId: testSchool.id },
  });
  await prisma.schoolSubscription.deleteMany({
    where: { schoolId: testSchool.id },
  });
  await prisma.saasPlan.deleteMany({});
  await prisma.schoolRole.deleteMany({
    where: { schoolId: testSchool.id },
  });
  await prisma.schoolMembership.deleteMany({
    where: { schoolId: testSchool.id },
  });
  await prisma.school.delete({ where: { id: testSchool.id } });
  await prisma.user.delete({ where: { id: testUser.id } });
});

describe("PortalAccessEnforcer - Phase 3 Portal-Entry Enforcement", () => {
  describe("Test 1: Entitled user with correct role and enabled portal can access", () => {
    it("allows access when user has role and portal is enabled via subscription", async () => {
      // Create subscription with FINANCE entitlement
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

      // Assign finance_officer role
      await prisma.membershipRoleGrant.create({
        data: {
          schoolId: testSchool.id,
          membershipId: testMembership.id,
          roleId: financeRole.id,
        },
      });

      const result = await enforcer.checkPortalAccess(testUser.id, testSchool.id, "FINANCE");
      expect(result.allowed).toBe(true);
      expect(result.reason).toBeUndefined();
    });
  });

  describe("Test 2: Disabled portal returns 403", () => {
    it("denies access when portal is disabled via DENY override", async () => {
      // Add DENY override for FINANCE
      await prisma.schoolPortalEntitlementOverride.create({
        data: {
          schoolId: testSchool.id,
          portalKey: "FINANCE",
          action: "DENY",
          createdByUserId: testUser.id,
        },
      });

      const result = await enforcer.checkPortalAccess(testUser.id, testSchool.id, "FINANCE");
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("PORTAL_NOT_ENTITLED");
    });
  });

  describe("Test 3: DENY override blocks access", () => {
    it("denies access with DENY override even with valid role", async () => {
      // DENY override already set from previous test
      const result = await enforcer.checkPortalAccess(testUser.id, testSchool.id, "FINANCE");
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("PORTAL_NOT_ENTITLED");
    });
  });

  describe("Test 4: GRANT override enables access independently of subscription", () => {
    it("allows access with GRANT override despite subscription ambiguity", async () => {
      // Create ambiguous subscription state (multiple subscriptions)
      const plan1 = await prisma.saasPlan.create({
        data: {
          code: `PLAN-${Date.now()}-A`,
          name: "Plan A",
          active: true,
          entitlements: { FINANCE: false, TEACHER: true, SCHOOL_ADMIN: true, DIRECTOR: true, HEADTEACHER: true, DEPUTY_HEADTEACHER: true, ACADEMICS: true, REGISTRAR: true, LIBRARIAN: true, PARENT: true, HR: true },
        },
      });

      const plan2 = await prisma.saasPlan.create({
        data: {
          code: `PLAN-${Date.now()}-B`,
          name: "Plan B",
          active: true,
          entitlements: { FINANCE: true, TEACHER: false, SCHOOL_ADMIN: true, DIRECTOR: true, HEADTEACHER: true, DEPUTY_HEADTEACHER: true, ACADEMICS: true, REGISTRAR: true, LIBRARIAN: true, PARENT: true, HR: true },
        },
      });

      // Create multiple subscriptions (ambiguous)
      await prisma.schoolSubscription.create({
        data: {
          schoolId: testSchool.id,
          planId: plan1.id,
          planCode: plan1.code,
          planName: plan1.name,
          entitlements: plan1.entitlements,
          assignedByUserId: testUser.id,
        },
      });

      await prisma.schoolSubscription.create({
        data: {
          schoolId: testSchool.id,
          planId: plan2.id,
          planCode: plan2.code,
          planName: plan2.name,
          entitlements: plan2.entitlements,
          assignedByUserId: testUser.id,
        },
      });

      // Add GRANT override
      await prisma.schoolPortalEntitlementOverride.create({
        data: {
          schoolId: testSchool.id,
          portalKey: "FINANCE",
          action: "GRANT",
          createdByUserId: testUser.id,
        },
      });

      // Should allow access despite SUBSCRIPTION_AMBIGUOUS
      const result = await enforcer.checkPortalAccess(testUser.id, testSchool.id, "FINANCE");
      expect(result.allowed).toBe(true);
      expect(result.reason).toBeUndefined();
    });
  });

  describe("Test 5: RESET follows current subscription entitlement", () => {
    it("respects RESET override and falls through to subscription", async () => {
      // Add RESET override
      await prisma.schoolPortalEntitlementOverride.create({
        data: {
          schoolId: testSchool.id,
          portalKey: "FINANCE",
          action: "RESET",
          createdByUserId: testUser.id,
        },
      });

      // Should follow subscription (which is ambiguous for FINANCE)
      const result = await enforcer.checkPortalAccess(testUser.id, testSchool.id, "FINANCE");
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("SUBSCRIPTION_AMBIGUOUS");
    });
  });

  describe("Test 6: Missing subscription fails closed", () => {
    it("denies access when no subscription exists", async () => {
      // Create new school with no subscription
      const school2 = await prisma.school.create({
        data: { name: `School ${Date.now()}`, status: "ACTIVE" },
      });
      const membership2 = await prisma.schoolMembership.create({
        data: { schoolId: school2.id, userId: testUser.id, status: "ACTIVE" },
      });
      const role2 = await prisma.schoolRole.create({
        data: { schoolId: school2.id, key: "finance_officer", displayName: "Finance Officer", active: true },
      });
      await prisma.membershipRoleGrant.create({
        data: { schoolId: school2.id, membershipId: membership2.id, roleId: role2.id },
      });

      const result = await enforcer.checkPortalAccess(testUser.id, school2.id, "FINANCE");
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("PLAN_NOT_FOUND");

      // Clean up
      await prisma.membershipRoleGrant.deleteMany({ where: { schoolId: school2.id } });
      await prisma.schoolRole.deleteMany({ where: { schoolId: school2.id } });
      await prisma.schoolMembership.deleteMany({ where: { schoolId: school2.id } });
      await prisma.school.delete({ where: { id: school2.id } });
    });
  });

  describe("Test 7: Ambiguous subscriptions fail closed", () => {
    it("denies access when multiple subscriptions exist and no override", async () => {
      // Add RESET to fall through to subscription
      await prisma.schoolPortalEntitlementOverride.deleteMany({
        where: { schoolId: testSchool.id, portalKey: "FINANCE" },
      });

      const result = await enforcer.checkPortalAccess(testUser.id, testSchool.id, "FINANCE");
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("SUBSCRIPTION_AMBIGUOUS");
    });
  });

  describe("Test 8: Wrong-school membership rejected", () => {
    it("denies access when user is not a member of the school", async () => {
      const otherSchool = await prisma.school.create({
        data: { name: `Other School ${Date.now()}`, status: "ACTIVE" },
      });

      const result = await enforcer.checkPortalAccess(testUser.id, otherSchool.id, "FINANCE");
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("MISSING_MEMBERSHIP");

      // Clean up
      await prisma.school.delete({ where: { id: otherSchool.id } });
    });
  });

  describe("Test 9: Missing role assignment rejected", () => {
    it("denies access when user has no role assignments in school", async () => {
      const otherUser = await prisma.user.create({
        data: { email: `other-${Date.now()}@example.com`, status: "ACTIVE" },
      });
      const otherMembership = await prisma.schoolMembership.create({
        data: { schoolId: testSchool.id, userId: otherUser.id, status: "ACTIVE" },
      });

      const result = await enforcer.checkPortalAccess(otherUser.id, testSchool.id, "FINANCE");
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("MISSING_ROLE");

      // Clean up
      await prisma.schoolMembership.deleteMany({ where: { id: otherMembership.id } });
      await prisma.user.delete({ where: { id: otherUser.id } });
    });
  });

  describe("Test 10: Missing permissions (implicit in role mapping)", () => {
    it("denies access when user role doesn't map to portal", async () => {
      // User has teacher role, trying to access FINANCE portal
      await prisma.membershipRoleGrant.create({
        data: {
          schoolId: testSchool.id,
          membershipId: testMembership.id,
          roleId: teacherRole.id,
        },
      });

      // Clean subscriptions and overrides for clean test
      await prisma.schoolSubscription.deleteMany({ where: { schoolId: testSchool.id } });
      await prisma.schoolPortalEntitlementOverride.deleteMany({ where: { schoolId: testSchool.id } });

      // Create single subscription with both portals enabled
      const plan = await prisma.saasPlan.create({
        data: {
          code: `PLAN-${Date.now()}-clean`,
          name: "Clean Plan",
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

      // User with TEACHER role cannot access FINANCE portal
      const result = await enforcer.checkPortalAccess(testUser.id, testSchool.id, "FINANCE");
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("UNKNOWN_ROLE");
    });
  });

  describe("Test 12: Disabling one portal doesn't affect another", () => {
    it("independently controls access to different portals", async () => {
      // User has finance and teacher roles
      // FINANCE is disabled, TEACHER is enabled
      await prisma.schoolPortalEntitlementOverride.create({
        data: {
          schoolId: testSchool.id,
          portalKey: "FINANCE",
          action: "DENY",
          createdByUserId: testUser.id,
        },
      });

      const financeResult = await enforcer.checkPortalAccess(testUser.id, testSchool.id, "FINANCE");
      expect(financeResult.allowed).toBe(false);

      const teacherResult = await enforcer.checkPortalAccess(testUser.id, testSchool.id, "TEACHER");
      expect(teacherResult.allowed).toBe(true);
    });
  });
});
