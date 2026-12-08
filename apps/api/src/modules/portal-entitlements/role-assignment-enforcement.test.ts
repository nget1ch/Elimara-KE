import { describe, it, expect, beforeEach, vi } from "vitest";
import { isValidPortalKey } from "@elimara/database";
import {
  ROLE_TO_PORTAL_MAPPING,
  PortalAwareRoleAssignmentEnforcer,
  RoleAssignmentEnforcementError,
  SHARED_MODULE_ROLES,
} from "./role-assignment-enforcement.js";

/**
 * Mock Prisma client for testing without database access.
 * Tests verify enforcement logic in isolation.
 */
class MockPrismaClient {
  subscriptionCount = 0;
  subscription: any = null;
  overrides: Record<string, any> = {};

  schoolSubscription = {
    count: vi.fn(async () => this.subscriptionCount),
    findFirst: vi.fn(async () => (this.subscriptionCount === 1 ? this.subscription : null)),
  };

  schoolPortalEntitlementOverride = {
    findMany: vi.fn(async () => Object.values(this.overrides)),
  };
}

describe("PortalAwareRoleAssignmentEnforcer", () => {
  let enforcer: PortalAwareRoleAssignmentEnforcer;
  let mockClient: any;

  beforeEach(() => {
    mockClient = new MockPrismaClient();
    enforcer = new PortalAwareRoleAssignmentEnforcer(mockClient as any);
  });

  describe("Role mappings", () => {
    it("confirms the portal-specific role mappings", () => {
      expect(ROLE_TO_PORTAL_MAPPING).toEqual({
        school_admin: "SCHOOL_ADMIN",
        school_owner_director: "DIRECTOR",
        principal_headteacher: "HEADTEACHER",
        deputy_headteacher: "DEPUTY_HEADTEACHER",
        finance_officer: "FINANCE",
        teacher: "TEACHER",
        librarian: "LIBRARIAN",
        hr_manager: "HR",
        academic_dean: "ACADEMICS",
      });
    });

    it("classifies the Admissions Officer as a shared-module role", () => {
      expect(SHARED_MODULE_ROLES.has("admissions_officer")).toBe(true);
      expect(enforcer.getRolePortalMapping("admissions_officer")).toBeNull();
    });

    it("allows assigning the Admissions Officer without any portal entitlement", async () => {
      mockClient.subscriptionCount = 0; // even with no plan at all

      await expect(
        enforcer.validateRoleAssignment("school-123", "admissions_officer"),
      ).resolves.toBeUndefined();
    });

    it.each([
      ["librarian", "LIBRARIAN"],
      ["hr_manager", "HR"],
      ["academic_dean", "ACADEMICS"],
    ])("allows assigning %s when the %s portal is enabled and rejects it when denied", async (roleKey, portalKey) => {
      mockClient.subscriptionCount = 1;
      mockClient.subscription = { entitlements: { [portalKey]: true } };
      await expect(enforcer.validateRoleAssignment("school-123", roleKey)).resolves.toBeUndefined();

      mockClient.overrides = { deny: { id: "o-1", portalKey, action: "DENY" } };
      await expect(enforcer.validateRoleAssignment("school-123", roleKey)).rejects.toThrow(
        expect.objectContaining({ code: "PORTAL_NOT_ENTITLED" }),
      );
    });

    it("rejects unknown role identifiers", async () => {
      mockClient.subscriptionCount = 1;
      mockClient.subscription = {
        entitlements: { UNKNOWN_PORTAL: true },
      };

      await expect(
        enforcer.validateRoleAssignment("school-123", "unknown_role_key"),
      ).rejects.toThrow(
        expect.objectContaining({
          code: "UNKNOWN_ROLE",
          message: expect.stringContaining("not recognized"),
        }),
      );
    });
  });

  describe("Portal entitlement checks", () => {
    it("allows assignment when portal is enabled (GRANT)", async () => {
      mockClient.subscriptionCount = 1;
      mockClient.subscription = {
        entitlements: { FINANCE: false },
      };
      mockClient.overrides = {
        "override-1": {
          action: "GRANT",
          portalKey: "FINANCE",
          createdAt: new Date(),
          id: "override-1",
        },
      };

      // Should not throw
      await enforcer.validateRoleAssignment("school-123", "finance_officer");
    });

    it("rejects assignment when portal is disabled (DENY)", async () => {
      mockClient.subscriptionCount = 1;
      mockClient.subscription = {
        entitlements: { FINANCE: true },
      };
      mockClient.overrides = {
        "override-1": {
          action: "DENY",
          portalKey: "FINANCE",
          createdAt: new Date(),
          id: "override-1",
        },
      };

      await expect(
        enforcer.validateRoleAssignment("school-123", "finance_officer"),
      ).rejects.toThrow(
        expect.objectContaining({
          code: "PORTAL_NOT_ENTITLED",
        }),
      );
    });

    it("rejects assignment when no subscription exists (PLAN_NOT_FOUND)", async () => {
      mockClient.subscriptionCount = 0;
      mockClient.subscription = null;
      mockClient.findMany = async () => [];

      await expect(
        enforcer.validateRoleAssignment("school-123", "teacher"),
      ).rejects.toThrow(
        expect.objectContaining({
          code: "PLAN_NOT_FOUND",
        }),
      );
    });

    it("rejects assignment when multiple subscriptions exist (SUBSCRIPTION_AMBIGUOUS)", async () => {
      mockClient.subscriptionCount = 2;
      mockClient.subscription = null;
      mockClient.findMany = async () => [];

      await expect(
        enforcer.validateRoleAssignment("school-123", "school_admin"),
      ).rejects.toThrow(
        expect.objectContaining({
          code: "SUBSCRIPTION_AMBIGUOUS",
        }),
      );
    });

    it("allows assignment when portal is enabled via subscription", async () => {
      mockClient.subscriptionCount = 1;
      mockClient.subscription = {
        entitlements: {
          SCHOOL_ADMIN: true,
          DIRECTOR: true,
          HEADTEACHER: true,
          DEPUTY_HEADTEACHER: true,
          FINANCE: true,
          TEACHER: true,
        },
      };
      mockClient.findMany = async () => [];

      // Should not throw for any mapped role
      for (const roleKey of Object.keys(ROLE_TO_PORTAL_MAPPING)) {
        await enforcer.validateRoleAssignment("school-123", roleKey);
      }
    });
  });

  describe("RESET override behavior", () => {
    it("respects RESET override (reverts to subscription)", async () => {
      mockClient.subscriptionCount = 1;
      mockClient.subscription = {
        entitlements: { TEACHER: false }, // Subscription disables TEACHER
      };
      mockClient.overrides = {
        "override-1": {
          action: "RESET",
          portalKey: "TEACHER",
          createdAt: new Date(),
          id: "override-1",
        },
      };

      // RESET reverts to subscription, which disables TEACHER
      await expect(
        enforcer.validateRoleAssignment("school-123", "teacher"),
      ).rejects.toThrow(
        expect.objectContaining({
          code: "PORTAL_NOT_ENTITLED",
        }),
      );
    });
  });

  describe("Role portal mapping helper", () => {
    it("returns correct portal key for mapped role", () => {
      expect(enforcer.getRolePortalMapping("school_admin")).toBe("SCHOOL_ADMIN");
      expect(enforcer.getRolePortalMapping("finance_officer")).toBe("FINANCE");
      expect(enforcer.getRolePortalMapping("teacher")).toBe("TEACHER");
    });

    it("throws for unknown role", () => {
      expect(() => enforcer.getRolePortalMapping("unknown_role")).toThrow(
        expect.objectContaining({
          code: "UNKNOWN_ROLE",
        }),
      );
    });
  });

  describe("Error types and codes", () => {
    it("throws RoleAssignmentEnforcementError with correct code", async () => {
      mockClient.subscriptionCount = 0;
      mockClient.subscription = null;
      mockClient.findMany = async () => [];

      try {
        await enforcer.validateRoleAssignment("school-123", "teacher");
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(RoleAssignmentEnforcementError);
        expect((error as any).code).toBe("PLAN_NOT_FOUND");
      }
    });
  });

  describe("Consistency checks", () => {
    it("all role mappings reference valid portals", () => {
      for (const [roleKey, portalKey] of Object.entries(ROLE_TO_PORTAL_MAPPING)) {
        if (portalKey !== null) {
          expect(isValidPortalKey(portalKey)).toBe(
            true,
            `Role "${roleKey}" maps to invalid portal "${portalKey}"`,
          );
        }
      }
    });

    it("no role maps to null (all portal-specific)", () => {
      for (const [roleKey, portalKey] of Object.entries(ROLE_TO_PORTAL_MAPPING)) {
        expect(portalKey).not.toBeNull(`Role "${roleKey}" should not map to null`);
      }
    });
  });
});
