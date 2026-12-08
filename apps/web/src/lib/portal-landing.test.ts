import { describe, it, expect } from "vitest";
import { getPortalLandingPath, shouldShowPortalSelection, getPortalSelectionOptions } from "./portal-landing";

describe("Portal Landing Logic", () => {
  describe("getPortalLandingPath", () => {
    it("should redirect librarian-only users to /library", () => {
      const permissions = ["library.catalog.read"];
      const path = getPortalLandingPath(permissions);
      expect(path).toBe("/library");
    });

    it("should redirect finance-only users to /finance", () => {
      const permissions = ["finance.fees.read", "finance.accounts.read"];
      const path = getPortalLandingPath(permissions);
      expect(path).toBe("/finance");
    });

    it("should redirect teacher-only users to /teacher", () => {
      const permissions = ["staff.teaching.read"];
      const path = getPortalLandingPath(permissions);
      expect(path).toBe("/teacher");
    });

    it("should redirect parent-only users to /parent", () => {
      const permissions = ["portal.children.read"];
      const path = getPortalLandingPath(permissions);
      expect(path).toBe("/parent");
    });

    it("should redirect student-only users to /student", () => {
      const permissions = ["portal.self.read"];
      const path = getPortalLandingPath(permissions);
      expect(path).toBe("/student");
    });

    it("should return null for multi-portal users (show selection)", () => {
      const permissions = [
        "library.catalog.read",
        "finance.fees.read",
      ];
      const path = getPortalLandingPath(permissions);
      expect(path).toBeNull();
    });

    it("should restore previously active portal if still authorized", () => {
      const permissions = [
        "library.catalog.read",
        "finance.fees.read",
      ];
      const path = getPortalLandingPath(permissions, undefined, "library");
      expect(path).toBe("/library");
    });

    it("should return null if restored portal is no longer authorized", () => {
      const permissions = ["finance.fees.read"];
      const path = getPortalLandingPath(permissions, undefined, "library");
      expect(path).toBeNull(); // Library permission removed, so shouldn't restore
    });

    it("should return null for empty permissions", () => {
      const path = getPortalLandingPath([]);
      expect(path).toBeNull();
    });

    it("should return null for modular-only portals (hr, school-admin)", () => {
      const permissions = ["staff.profile.read"]; // HR only permission
      const path = getPortalLandingPath(permissions);
      expect(path).toBeNull(); // HR has no dedicated route
    });

    it("should land Finance Officer with guardians.profile.read on /finance (not registrar)", () => {
      const permissions = [
        "finance.fees.read",
        "finance.payments.read",
        "guardians.profile.read", // For billing, but shouldn't trigger registrar
      ];
      const path = getPortalLandingPath(permissions);
      expect(path).toBe("/finance");
    });

    it("should land librarian-only users on /library even with extra read permissions", () => {
      const permissions = [
        "library.catalog.read",
        "library.loans.read",
        "reports.library.read", // Extra read permission
      ];
      const path = getPortalLandingPath(permissions);
      expect(path).toBe("/library");
    });
  });

  describe("shouldShowPortalSelection", () => {
    it("should return true for multi-portal users with no active portal", () => {
      const permissions = [
        "library.catalog.read",
        "finance.fees.read",
      ];
      const show = shouldShowPortalSelection(permissions);
      expect(show).toBe(true);
    });

    it("should return false for single-portal users", () => {
      const permissions = ["library.catalog.read"];
      const show = shouldShowPortalSelection(permissions);
      expect(show).toBe(false);
    });

    it("should return false when active portal is still authorized", () => {
      const permissions = [
        "library.catalog.read",
        "finance.fees.read",
      ];
      const show = shouldShowPortalSelection(permissions, undefined, "library");
      expect(show).toBe(false); // Restores to /library, no selection needed
    });
  });

  describe("getPortalSelectionOptions", () => {
    it("should return all portals with dedicated routes", () => {
      const permissions = [
        "library.catalog.read",
        "finance.fees.read",
        "staff.teaching.read",
      ];
      const options = getPortalSelectionOptions(permissions);
      expect(options.length).toBe(3);
      expect(options.map(p => p.id)).toContain("library");
      expect(options.map(p => p.id)).toContain("finance");
      expect(options.map(p => p.id)).toContain("teacher");
      expect(options.every(p => p.href)).toBe(true); // All should have hrefs
    });

    it("should exclude portals without dedicated routes (hr, school-admin)", () => {
      const permissions = [
        "staff.profile.read", // HR
        "school.profile.read", // Could be admin
      ];
      const options = getPortalSelectionOptions(permissions);
      // Should have no portals with dedicated routes
      expect(options.filter(p => p.href === null)).toHaveLength(0);
    });
  });
});

describe("Registrar as an independent, optional portal", () => {
  const financeWithGuardianRead = [
    "finance.fees.read",
    "finance.payments.read",
    "finance.reports.read",
    "guardians.profile.read",
  ];
  const registrarRecords = ["students.profile.read", "guardians.profile.read", "students.transfer.read"];

  it("never offers Registrar when the school has not enabled it", () => {
    const options = getPortalSelectionOptions([...registrarRecords, "finance.fees.read"]);
    expect(options.map((p) => p.id)).not.toContain("registrar");
    expect(getPortalLandingPath(registrarRecords)).toBeNull();
  });

  it("offers Registrar to registrar-record users when the school has enabled it", () => {
    expect(getPortalLandingPath(registrarRecords, undefined, null, ["registrar"])).toBe("/registrar");
  });

  it.each([[[]], [["registrar" as const]]])(
    "keeps a Finance user (with guardian reads) on Finance only, enabled portals: %j",
    (enabled) => {
      const options = getPortalSelectionOptions(financeWithGuardianRead, undefined, enabled);
      expect(options.map((p) => p.id)).toEqual(["finance"]);
      expect(getPortalLandingPath(financeWithGuardianRead, undefined, null, enabled)).toBe("/finance");
      expect(shouldShowPortalSelection(financeWithGuardianRead, undefined, null, enabled)).toBe(false);
    },
  );

  it("does not restore a remembered Registrar portal after the school disables it", () => {
    expect(getPortalLandingPath(registrarRecords, undefined, "registrar", [])).toBeNull();
    expect(getPortalLandingPath(registrarRecords, undefined, "registrar", ["registrar"])).toBe(
      "/registrar",
    );
  });

  it("presents Finance and Registrar as separate portals for a user who holds both", () => {
    const both = [...registrarRecords, "finance.fees.read", "finance.payments.read"];
    const ids = getPortalSelectionOptions(both, undefined, ["registrar"]).map((p) => p.id);
    expect(ids).toContain("finance");
    expect(ids).toContain("registrar");
    expect(getPortalSelectionOptions(both, undefined, []).map((p) => p.id)).toEqual(["finance"]);
  });
});
