import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getLatestPortalOverride, recordPortalOverride, resolveAllPortalEntitlements } from "./portal-entitlements-service.js";
import type { School, User, SaasPlan, SchoolSubscription } from "@prisma/client";

const prisma = new PrismaClient();

let testSchool: School;
let testUser: User;
let testPlan: SaasPlan;

beforeAll(async () => {
  // Create test data
  testUser = await prisma.user.create({
    data: {
      email: `portal-entitlements-test-${Date.now()}@example.com`,
      status: "ACTIVE",
    },
  });

  testSchool = await prisma.school.create({
    data: {
      name: `Portal Entitlements Test School ${Date.now()}`,
      status: "ACTIVE",
    },
  });

  testPlan = await prisma.saasPlan.create({
    data: {
      code: `TEST-PLAN-${Date.now()}`,
      name: "Test Plan",
      active: true,
      entitlements: {
        TEACHER: true,
        FINANCE: false,
        HEADTEACHER: true,
        DIRECTOR: true,
        SCHOOL_ADMIN: true,
        ACADEMICS: true,
        REGISTRAR: false,
        LIBRARIAN: true,
        PARENT: false,
        DEPUTY_HEADTEACHER: true,
        HR: false,
      },
    },
  });
});

afterAll(async () => {
  // Clean up test data
  await prisma.schoolPortalEntitlementOverride.deleteMany({
    where: { schoolId: testSchool.id },
  });
  await prisma.schoolSubscription.deleteMany({
    where: { schoolId: testSchool.id },
  });
  await prisma.school.delete({ where: { id: testSchool.id } });
  await prisma.user.delete({ where: { id: testUser.id } });
  await prisma.saasPlan.delete({ where: { id: testPlan.id } });
});

describe("Portal Entitlements Database Integration", () => {
  describe("No active subscription, no override", () => {
    it("resolves all portals as enabled (default)", async () => {
      const resolved = await resolveAllPortalEntitlements(testSchool.id, prisma);

      // With no subscription, all portals should default to enabled
      expect(resolved.TEACHER.enabled).toBe(true);
      expect(resolved.TEACHER.source).toBe("SUBSCRIPTION");
      expect(resolved.FINANCE.enabled).toBe(true);
      expect(resolved.REGISTRAR.enabled).toBe(true);
    });
  });

  describe("Plan-provided entitlements (no override)", () => {
    let subscription: SchoolSubscription;

    beforeAll(async () => {
      subscription = await prisma.schoolSubscription.create({
        data: {
          schoolId: testSchool.id,
          planId: testPlan.id,
          planCode: testPlan.code,
          planName: testPlan.name,
          entitlements: testPlan.entitlements,
          assignedByUserId: testUser.id,
        },
      });
    });

    it("respects subscription entitlements", async () => {
      const resolved = await resolveAllPortalEntitlements(testSchool.id, prisma);

      expect(resolved.TEACHER.enabled).toBe(true);
      expect(resolved.TEACHER.source).toBe("SUBSCRIPTION");
      expect(resolved.FINANCE.enabled).toBe(false);
      expect(resolved.FINANCE.source).toBe("SUBSCRIPTION");
      expect(resolved.REGISTRAR.enabled).toBe(false);
      expect(resolved.REGISTRAR.source).toBe("SUBSCRIPTION");
    });
  });

  describe("Individual GRANT override", () => {
    it("GRANT enables a disabled portal", async () => {
      await recordPortalOverride(
        {
          schoolId: testSchool.id,
          portalKey: "FINANCE",
          action: "GRANT",
          createdByUserId: testUser.id,
        },
        prisma
      );

      const resolved = await resolveAllPortalEntitlements(testSchool.id, prisma);

      expect(resolved.FINANCE.enabled).toBe(true);
      expect(resolved.FINANCE.source).toBe("GRANT");
      expect(resolved.FINANCE.overrideId).toBeTruthy();
    });
  });

  describe("Individual DENY override", () => {
    it("DENY disables an enabled portal", async () => {
      await recordPortalOverride(
        {
          schoolId: testSchool.id,
          portalKey: "TEACHER",
          action: "DENY",
          createdByUserId: testUser.id,
        },
        prisma
      );

      const resolved = await resolveAllPortalEntitlements(testSchool.id, prisma);

      expect(resolved.TEACHER.enabled).toBe(false);
      expect(resolved.TEACHER.source).toBe("DENY");
      expect(resolved.TEACHER.overrideId).toBeTruthy();
    });
  });

  describe("RESET to subscription inheritance", () => {
    it("RESET reverts GRANT back to subscription", async () => {
      // First DENY FINANCE, then RESET
      await prisma.schoolPortalEntitlementOverride.deleteMany({
        where: {
          schoolId: testSchool.id,
          portalKey: "FINANCE",
        },
      });

      await recordPortalOverride(
        {
          schoolId: testSchool.id,
          portalKey: "FINANCE",
          action: "GRANT",
          createdByUserId: testUser.id,
        },
        prisma
      );

      // Verify GRANT worked
      let resolved = await resolveAllPortalEntitlements(testSchool.id, prisma);
      expect(resolved.FINANCE.enabled).toBe(true);
      expect(resolved.FINANCE.source).toBe("GRANT");

      // Now RESET
      await recordPortalOverride(
        {
          schoolId: testSchool.id,
          portalKey: "FINANCE",
          action: "RESET",
          createdByUserId: testUser.id,
        },
        prisma
      );

      // Verify RESET reverts to subscription (disabled)
      resolved = await resolveAllPortalEntitlements(testSchool.id, prisma);
      expect(resolved.FINANCE.enabled).toBe(false);
      expect(resolved.FINANCE.source).toBe("SUBSCRIPTION");
    });
  });

  describe("GRANT → DENY → RESET → GRANT cycle", () => {
    it("tracks all actions in append-only history", async () => {
      const portalKey = "HEADTEACHER";

      // Clean up any prior overrides for this portal
      await prisma.schoolPortalEntitlementOverride.deleteMany({
        where: { schoolId: testSchool.id, portalKey },
      });

      // Initial state: subscription says enabled
      const initialResolved = await resolveAllPortalEntitlements(testSchool.id, prisma);
      expect(initialResolved[portalKey].enabled).toBe(true);

      // 1. GRANT
      await recordPortalOverride(
        {
          schoolId: testSchool.id,
          portalKey,
          action: "GRANT",
          createdByUserId: testUser.id,
        },
        prisma
      );
      let resolved = await resolveAllPortalEntitlements(testSchool.id, prisma);
      expect(resolved[portalKey].source).toBe("GRANT");
      expect(resolved[portalKey].enabled).toBe(true);

      // 2. DENY (even though already enabled, test override capability)
      await recordPortalOverride(
        {
          schoolId: testSchool.id,
          portalKey,
          action: "DENY",
          createdByUserId: testUser.id,
        },
        prisma
      );
      resolved = await resolveAllPortalEntitlements(testSchool.id, prisma);
      expect(resolved[portalKey].source).toBe("DENY");
      expect(resolved[portalKey].enabled).toBe(false);

      // 3. RESET
      await recordPortalOverride(
        {
          schoolId: testSchool.id,
          portalKey,
          action: "RESET",
          createdByUserId: testUser.id,
        },
        prisma
      );
      resolved = await resolveAllPortalEntitlements(testSchool.id, prisma);
      expect(resolved[portalKey].source).toBe("SUBSCRIPTION");
      expect(resolved[portalKey].enabled).toBe(true);

      // 4. GRANT again
      await recordPortalOverride(
        {
          schoolId: testSchool.id,
          portalKey,
          action: "GRANT",
          createdByUserId: testUser.id,
        },
        prisma
      );
      resolved = await resolveAllPortalEntitlements(testSchool.id, prisma);
      expect(resolved[portalKey].source).toBe("GRANT");
      expect(resolved[portalKey].enabled).toBe(true);

      // Verify history is preserved (append-only)
      const allOverrides = await prisma.schoolPortalEntitlementOverride.findMany({
        where: { schoolId: testSchool.id, portalKey },
      });
      expect(allOverrides.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe("Concurrent or same-timestamp override actions", () => {
    it("uses deterministic ordering (createdAt ASC, id ASC)", async () => {
      const portalKey = "ACADEMICS";

      // Clean up
      await prisma.schoolPortalEntitlementOverride.deleteMany({
        where: { schoolId: testSchool.id, portalKey },
      });

      const now = new Date();

      // Create two overrides with same timestamp (using raw SQL to control timestamps)
      await prisma.$executeRaw`
        INSERT INTO school_portal_entitlement_overrides (
          id, school_id, portal_key, action, created_at, created_by_user_id
        ) VALUES
        (
          '00000000-0000-0000-0000-000000000001'::uuid,
          ${testSchool.id},
          ${portalKey},
          'GRANT',
          ${now},
          ${testUser.id}
        ),
        (
          '00000000-0000-0000-0000-000000000002'::uuid,
          ${testSchool.id},
          ${portalKey},
          'DENY',
          ${now},
          ${testUser.id}
        )
      `;

      // The latest override should be the second one (highest id as tiebreaker)
      const latest = await getLatestPortalOverride(prisma, testSchool.id, portalKey);

      expect(latest?.id).toBe("00000000-0000-0000-0000-000000000002");
      expect(latest?.action).toBe("DENY");
    });
  });

  describe("Invalid inputs", () => {
    it("rejects invalid portal keys", async () => {
      expect(async () => {
        await recordPortalOverride(
          {
            schoolId: testSchool.id,
            portalKey: "INVALID_KEY" as any,
            action: "GRANT",
            createdByUserId: testUser.id,
          },
          prisma
        );
      }).rejects.toThrow("Invalid portal key");
    });

    it("rejects invalid actions", async () => {
      expect(async () => {
        await recordPortalOverride(
          {
            schoolId: testSchool.id,
            portalKey: "TEACHER",
            action: "INVALID_ACTION" as any,
            createdByUserId: testUser.id,
          },
          prisma
        );
      }).rejects.toThrow("Invalid action");
    });
  });
});
