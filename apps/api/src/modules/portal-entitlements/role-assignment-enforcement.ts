import type { PrismaClient } from "@elimara/database";
import { SCHOOL_PORTAL_CATALOGUE, type PortalKey } from "@elimara/database";
import { resolveAllPortalEntitlements } from "./portal-entitlements-service.js";

/**
 * Portal-role mapping: maps SchoolRole.key to portal key (or null if not portal-specific).
 * Phase 2 enforcement: assigns only to portal-entitled schools.
 * Unmapped roles: explicitly rejected unless architecture classifies as shared/non-portal.
 */
export const ROLE_TO_PORTAL_MAPPING: Record<string, PortalKey | null> = {
  // Mapped portal-specific roles
  school_admin: "SCHOOL_ADMIN",
  school_owner_director: "DIRECTOR",
  principal_headteacher: "HEADTEACHER",
  deputy_headteacher: "DEPUTY_HEADTEACHER",
  finance_officer: "FINANCE",
  teacher: "TEACHER",
  librarian: "LIBRARIAN",
  hr_manager: "HR",
  academic_dean: "ACADEMICS",
};

/**
 * Shared/non-portal roles that do not require portal entitlement checks.
 * These roles provide shared-module access via permission checks only.
 * Portal entitlement enforcement does not apply to these roles.
 */
export const SHARED_MODULE_ROLES = new Set<string>([
  // Admissions and student records are shared modules (also used by School Admin) and are not
  // gated by a portal entitlement, so the Admissions Officer is a shared-module role.
  "admissions_officer",
]);

export class RoleAssignmentEnforcementError extends Error {
  constructor(
    readonly code:
      | "PORTAL_NOT_ENTITLED"
      | "UNKNOWN_ROLE"
      | "PLAN_NOT_FOUND"
      | "SUBSCRIPTION_AMBIGUOUS",
    message: string,
  ) {
    super(message);
    this.name = "RoleAssignmentEnforcementError";
  }
}

/**
 * Portal-aware role assignment enforcement service.
 *
 * Before assigning a role to a staff member, verify:
 * 1. Role exists and is known (mapped or explicitly shared)
 * 2. If role maps to a portal, resolve that portal's entitlement for this school
 * 3. Reject if portal is disabled (unless explicit GRANT override enables it)
 * 4. Reject if subscription state is ambiguous or missing (fail closed)
 *
 * This service does NOT modify assignments when portals are disabled.
 * Existing assignments remain intact; they are not revoked or deleted.
 *
 * Security:
 * - Validates role identifiers against known mappings
 * - Reuses Phase 1 entitlement resolution (no duplication)
 * - Preserves school tenancy and existing authorization checks
 * - Fails closed on ambiguous subscription state
 */
export class PortalAwareRoleAssignmentEnforcer {
  constructor(private readonly client: PrismaClient) {}

  /**
   * Validate that a role can be assigned to a staff member in a school.
   * Throws if assignment is not allowed; returns silently if assignment is allowed.
   *
   * @param schoolId - School where assignment is happening (tenancy boundary)
   * @param roleKey - SchoolRole.key identifier
   * @throws RoleAssignmentEnforcementError if assignment is not allowed
   */
  async validateRoleAssignment(schoolId: string, roleKey: string): Promise<void> {
    // Case 1: Unknown role (not mapped to any portal, not shared)
    if (!this.isKnownRole(roleKey)) {
      throw new RoleAssignmentEnforcementError(
        "UNKNOWN_ROLE",
        `Role "${roleKey}" is not recognized. Mapped roles: ${Object.keys(ROLE_TO_PORTAL_MAPPING).join(", ")}. Shared roles: ${Array.from(SHARED_MODULE_ROLES).join(", ") || "(none)"}`,
      );
    }

    // Case 2: Shared/non-portal role (no entitlement check needed)
    if (SHARED_MODULE_ROLES.has(roleKey)) {
      return; // Assignment allowed; shared roles don't require portal entitlement
    }

    // Case 3: Portal-specific role (requires entitlement check)
    const portalKey = ROLE_TO_PORTAL_MAPPING[roleKey];
    if (!portalKey) {
      // This should not happen (covered by isKnownRole), but be defensive
      throw new RoleAssignmentEnforcementError(
        "UNKNOWN_ROLE",
        `Role "${roleKey}" mapping is inconsistent`,
      );
    }

    // Resolve entitlement for this portal in this school
    const resolved = await resolveAllPortalEntitlements(schoolId, this.client);
    const portalEntitlement = resolved[portalKey];

    if (!portalEntitlement.enabled) {
      // Portal is disabled; reject assignment
      throw new RoleAssignmentEnforcementError(
        portalEntitlement.source === "PLAN_NOT_FOUND"
          ? "PLAN_NOT_FOUND"
          : portalEntitlement.source === "SUBSCRIPTION_AMBIGUOUS"
            ? "SUBSCRIPTION_AMBIGUOUS"
            : "PORTAL_NOT_ENTITLED",
        `Cannot assign role "${roleKey}" (portal: ${portalKey}). Portal entitlement: ${portalEntitlement.source}`,
      );
    }

    // Portal is enabled; assignment allowed
  }

  /**
   * Check if a role is known (either mapped to a portal or explicitly shared).
   * Unknown roles must be explicitly decided before use.
   */
  private isKnownRole(roleKey: string): boolean {
    return roleKey in ROLE_TO_PORTAL_MAPPING || SHARED_MODULE_ROLES.has(roleKey);
  }

  /**
   * Get the portal key for a role, or null if the role is not portal-specific.
   * Returns null for shared/non-portal roles.
   * Throws if role is unknown.
   */
  getRolePortalMapping(roleKey: string): PortalKey | null {
    if (!this.isKnownRole(roleKey)) {
      throw new RoleAssignmentEnforcementError(
        "UNKNOWN_ROLE",
        `Unknown role: "${roleKey}"`,
      );
    }

    return ROLE_TO_PORTAL_MAPPING[roleKey] ?? null;
  }
}
