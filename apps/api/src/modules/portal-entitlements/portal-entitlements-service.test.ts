import { describe, it, expect } from "vitest";
import { resolvePortalEntitlement } from "./portal-entitlements-service.js";
import type { SchoolPortalEntitlementOverride, SchoolSubscription } from "@prisma/client";

const TEST_SCHOOL_ID = "school-123";
const TEST_USER_ID = "user-456";

const createSubscription = (overrides?: Partial<SchoolSubscription>): SchoolSubscription => ({
  id: "sub-1",
  schoolId: TEST_SCHOOL_ID,
  planId: "plan-1",
  planCode: "BASIC",
  planName: "Basic Plan",
  entitlements: {
    TEACHER: true,
    FINANCE: false,
    HEADTEACHER: true,
  },
  assignedByUserId: TEST_USER_ID,
  assignedAt: new Date("2026-01-01"),
  endedAt: null,
  termEndsAt: null,
  graceEndsAt: null,
  expiryRecordedAt: null,
  ...overrides,
});

const createOverride = (overrides?: Partial<SchoolPortalEntitlementOverride>): SchoolPortalEntitlementOverride => ({
  id: "override-1",
  schoolId: TEST_SCHOOL_ID,
  portalKey: "TEACHER",
  action: "GRANT",
  createdAt: new Date("2026-11-23"),
  createdByUserId: TEST_USER_ID,
  requestId: null,
  ...overrides,
});

describe("resolvePortalEntitlement", () => {
  describe("Invalid inputs", () => {
    it("throws on invalid portal key", () => {
      expect(() =>
        resolvePortalEntitlement(TEST_SCHOOL_ID, "INVALID_KEY" as any, null, null)
      ).toThrow("Invalid portal key");
    });
  });

  describe("No subscription, no override", () => {
    it("fails closed when no subscription exists (PLAN_NOT_FOUND)", () => {
      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", null, null, 0);

      expect(result).toEqual({
        portalKey: "TEACHER",
        enabled: false,
        source: "PLAN_NOT_FOUND",
        overrideId: null,
      });
    });
  });

  describe("Multiple active subscriptions (ambiguous)", () => {
    it("fails closed when multiple active subscriptions exist", () => {
      const sub = createSubscription();
      const result = resolvePortalEntitlement(
        TEST_SCHOOL_ID,
        "TEACHER",
        sub,
        null,
        2 // Two active subscriptions
      );

      expect(result).toEqual({
        portalKey: "TEACHER",
        enabled: false,
        source: "SUBSCRIPTION_AMBIGUOUS",
        overrideId: null,
      });
    });
  });

  describe("Subscription entitlements (no override)", () => {
    it("returns enabled from subscription when portal is entitled", () => {
      const sub = createSubscription();
      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", sub, null, 1);

      expect(result).toEqual({
        portalKey: "TEACHER",
        enabled: true,
        source: "SUBSCRIPTION",
        overrideId: null,
      });
    });

    it("returns disabled from subscription when portal is not entitled", () => {
      const sub = createSubscription();
      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "FINANCE", sub, null, 1);

      expect(result).toEqual({
        portalKey: "FINANCE",
        enabled: false,
        source: "SUBSCRIPTION",
        overrideId: null,
      });
    });

    it("defaults a standard portal to enabled if its key is not in subscription entitlements", () => {
      const sub = createSubscription();
      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "LIBRARIAN", sub, null, 1);

      expect(result).toEqual({
        portalKey: "LIBRARIAN",
        enabled: true,
        source: "SUBSCRIPTION",
        overrideId: null,
      });
    });

    it("defaults the optional REGISTRAR portal to disabled if its key is not in subscription entitlements", () => {
      const sub = createSubscription();
      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "REGISTRAR", sub, null, 1);

      expect(result).toEqual({
        portalKey: "REGISTRAR",
        enabled: false,
        source: "SUBSCRIPTION",
        overrideId: null,
      });
    });

    it("enables the optional REGISTRAR portal only when the plan lists it explicitly", () => {
      const sub = createSubscription({ entitlements: { REGISTRAR: true } });
      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "REGISTRAR", sub, null, 1);

      expect(result.enabled).toBe(true);
    });

    it("does not derive REGISTRAR from FINANCE entitlement", () => {
      const sub = createSubscription({ entitlements: { FINANCE: true } });

      expect(resolvePortalEntitlement(TEST_SCHOOL_ID, "FINANCE", sub, null, 1).enabled).toBe(true);
      expect(resolvePortalEntitlement(TEST_SCHOOL_ID, "REGISTRAR", sub, null, 1).enabled).toBe(
        false,
      );
    });

    it("enables REGISTRAR with a GRANT override and disables it with DENY, without touching FINANCE", () => {
      const sub = createSubscription({ entitlements: { FINANCE: true } });
      const grant = createOverride({ portalKey: "REGISTRAR", action: "GRANT" });
      const deny = createOverride({ portalKey: "REGISTRAR", action: "DENY" });

      expect(resolvePortalEntitlement(TEST_SCHOOL_ID, "REGISTRAR", sub, grant, 1).enabled).toBe(
        true,
      );
      expect(resolvePortalEntitlement(TEST_SCHOOL_ID, "REGISTRAR", sub, deny, 1).enabled).toBe(
        false,
      );
      expect(resolvePortalEntitlement(TEST_SCHOOL_ID, "FINANCE", sub, null, 1).enabled).toBe(true);
    });
  });

  describe("GRANT override", () => {
    it("enables portal with GRANT override (overrides subscription)", () => {
      const sub = createSubscription();
      const override = createOverride({ action: "GRANT" });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", sub, override, 1);

      expect(result).toEqual({
        portalKey: "TEACHER",
        enabled: true,
        source: "GRANT",
        overrideId: "override-1",
      });
    });

    it("GRANT overrides disabled subscription", () => {
      const sub = createSubscription();
      const override = createOverride({ portalKey: "FINANCE", action: "GRANT" });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "FINANCE", sub, override, 1);

      expect(result).toEqual({
        portalKey: "FINANCE",
        enabled: true,
        source: "GRANT",
        overrideId: "override-1",
      });
    });

    it("GRANT works without subscription (still granted despite PLAN_NOT_FOUND)", () => {
      const override = createOverride({ action: "GRANT" });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", null, override, 0);

      expect(result).toEqual({
        portalKey: "TEACHER",
        enabled: true,
        source: "GRANT",
        overrideId: "override-1",
      });
    });
  });

  describe("DENY override", () => {
    it("disables portal with DENY override", () => {
      const sub = createSubscription();
      const override = createOverride({ action: "DENY" });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", sub, override, 1);

      expect(result).toEqual({
        portalKey: "TEACHER",
        enabled: false,
        source: "DENY",
        overrideId: "override-1",
      });
    });

    it("DENY overrides enabled subscription", () => {
      const sub = createSubscription();
      const override = createOverride({ portalKey: "HEADTEACHER", action: "DENY" });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "HEADTEACHER", sub, override, 1);

      expect(result).toEqual({
        portalKey: "HEADTEACHER",
        enabled: false,
        source: "DENY",
        overrideId: "override-1",
      });
    });

    it("DENY works without subscription (still denied)", () => {
      const override = createOverride({ action: "DENY" });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", null, override, 0);

      expect(result).toEqual({
        portalKey: "TEACHER",
        enabled: false,
        source: "DENY",
        overrideId: "override-1",
      });
    });
  });

  describe("RESET override", () => {
    it("RESET reverts to subscription entitlement (enabled)", () => {
      const sub = createSubscription();
      const override = createOverride({ action: "RESET" });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", sub, override, 1);

      expect(result).toEqual({
        portalKey: "TEACHER",
        enabled: true,
        source: "SUBSCRIPTION",
        overrideId: null,
      });
    });

    it("RESET reverts to subscription entitlement (disabled)", () => {
      const sub = createSubscription();
      const override = createOverride({ portalKey: "FINANCE", action: "RESET" });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "FINANCE", sub, override, 1);

      expect(result).toEqual({
        portalKey: "FINANCE",
        enabled: false,
        source: "SUBSCRIPTION",
        overrideId: null,
      });
    });

    it("RESET fails closed when no subscription (PLAN_NOT_FOUND)", () => {
      const override = createOverride({ action: "RESET" });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", null, override, 0);

      expect(result).toEqual({
        portalKey: "TEACHER",
        enabled: false,
        source: "PLAN_NOT_FOUND",
        overrideId: null,
      });
    });
  });

  describe("Complex sequences", () => {
    it("GRANT → DENY → RESET shows latest override", () => {
      // After GRANT → DENY → RESET, latest override is RESET
      const sub = createSubscription();
      const reset = createOverride({ action: "RESET", createdAt: new Date("2026-11-23T03:00:00Z") });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", sub, reset, 1);

      // RESET reverts to subscription
      expect(result.source).toBe("SUBSCRIPTION");
      expect(result.enabled).toBe(true);
    });

    it("GRANT → DENY → RESET → GRANT enables portal", () => {
      // After GRANT → DENY → RESET → GRANT, latest override is GRANT
      const sub = createSubscription();
      const grant = createOverride({ action: "GRANT", createdAt: new Date("2026-11-23T04:00:00Z") });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", sub, grant, 1);

      expect(result.source).toBe("GRANT");
      expect(result.enabled).toBe(true);
    });

    it("Subscription change after RESET uses new subscription", () => {
      // If subscription is updated after a RESET, resolution uses new subscription
      const newSub = createSubscription({
        id: "sub-2",
        assignedAt: new Date("2026-11-20"),
        entitlements: {
          TEACHER: false, // Changed!
          FINANCE: true,
          HEADTEACHER: true,
        },
      });
      const reset = createOverride({ action: "RESET", createdAt: new Date("2026-11-23") });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", newSub, reset, 1);

      // RESET uses new subscription, which disables TEACHER
      expect(result.source).toBe("SUBSCRIPTION");
      expect(result.enabled).toBe(false);
    });

    it("GRANT override works despite multiple subscriptions (overrides are explicit)", () => {
      // If multiple subscriptions exist but there's an explicit GRANT override, honor it
      // (Explicit overrides are independent of subscription state ambiguity)
      const override = createOverride({ action: "GRANT" });

      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", null, override, 2);

      // GRANT override works; subscription ambiguity doesn't apply to explicit actions
      expect(result.source).toBe("GRANT");
      expect(result.enabled).toBe(true);
    });

    it("Multiple subscriptions fail closed when no override (subscription fallback)", () => {
      // If multiple subscriptions exist and no override, fail closed
      const result = resolvePortalEntitlement(TEST_SCHOOL_ID, "TEACHER", null, null, 2);

      expect(result.source).toBe("SUBSCRIPTION_AMBIGUOUS");
      expect(result.enabled).toBe(false);
    });
  });
});
