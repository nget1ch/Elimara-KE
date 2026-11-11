import { describe, expect, it } from "vitest";
import type { PlatformRole } from "@/lib/api/platform-types";
import {
  formatAccountStatus,
  formatAssignmentStatus,
  formatPlatformRole,
  platformAssignmentStatuses,
  platformRoleLabels,
} from "./platform-roles";

describe("platform role and status labels", () => {
  it("uses the contract's display name for every fixed role", () => {
    expect(platformRoleLabels).toEqual({
      PLATFORM_OWNER: "Platform Owner",
      PLATFORM_ADMINISTRATOR: "Platform Administrator",
      PLATFORM_SECURITY_ADMINISTRATOR: "Platform Security Administrator",
      PLATFORM_ANALYST: "Platform Analyst",
      PLATFORM_SUPPORT: "Platform Support",
    } satisfies Record<PlatformRole, string>);
  });

  it("never presents a missing or unknown role as a valid role", () => {
    expect(formatPlatformRole(null)).toBe("Unmapped role");
  });

  it("describes assignment statuses in the contract's precedence order", () => {
    expect(platformAssignmentStatuses.map((entry) => entry.status)).toEqual([
      "REVOKED",
      "INACTIVE",
      "UNMAPPED",
      "ACTIVE",
    ]);
    expect(formatAssignmentStatus("UNMAPPED")).toBe("Unmapped");
    for (const entry of platformAssignmentStatuses.filter((item) => item.status !== "ACTIVE")) {
      expect(entry.description).toMatch(/grants no (access|permissions)/);
    }
  });

  it.each([
    ["ACTIVE", "Active"],
    ["SUSPENDED", "Suspended"],
    ["PENDING", "Pending"],
    ["DEACTIVATED", "Deactivated"],
    ["PENDING_REVIEW", "Pending review"],
    ["already formatted", "already formatted"],
  ])("formats account status %s as %s", (status, label) => {
    expect(formatAccountStatus(status)).toBe(label);
  });
});
