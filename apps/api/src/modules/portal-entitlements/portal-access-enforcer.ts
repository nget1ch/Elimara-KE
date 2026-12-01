import type { PrismaClient } from "@elimara/database";
import { SCHOOL_PORTAL_CATALOGUE, type PortalKey, isValidPortalKey } from "@elimara/database";
import { ROLE_TO_PORTAL_MAPPING } from "./role-assignment-enforcement.js";
import { resolveAllPortalEntitlements } from "./portal-entitlements-service.js";

/**
 * Result of portal access enforcement check.
 *
 * Access is allowed only when:
 * 1. User has school membership and is active
 * 2. User has a role assignment in the school
 * 3. User's role maps to the portal
 * 4. The portal is entitled (not disabled by DENY override or failed subscription)
 * 5. Portal key is valid and in catalogue
 */
export type PortalAccessResult = {
  readonly allowed: boolean;
  readonly reason?: "MISSING_MEMBERSHIP" | "MISSING_ROLE" | "UNKNOWN_ROLE" | "PORTAL_NOT_ENTITLED" | "PLAN_NOT_FOUND" | "SUBSCRIPTION_AMBIGUOUS" | "INVALID_PORTAL";
};

/**
 * Central enforcer for portal-entry access.
 *
 * Validates that an authenticated user can enter a specific school portal.
 * Integrates Phase 2 (role-to-portal mapping) and Phase 1 (entitlement resolution).
 *
 * Note: This enforces access to portal-specific operations, not shared modules.
 * Shared modules (Attendance, Assessments, Reports, Timetable, Calendar, Communication)
 * use existing permission checks only; never gated by portal entitlement.
 */
export class PortalAccessEnforcer {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Check if a user can access a portal in a school.
   *
   * @param userId - Authenticated user ID
   * @param schoolId - School context
   * @param portalKey - Portal from SCHOOL_PORTAL_CATALOGUE
   * @returns Access result with reason if denied
   */
  async checkPortalAccess(userId: string, schoolId: string, portalKey: PortalKey): Promise<PortalAccessResult> {
    // Step 1: Validate portal key
    if (!isValidPortalKey(portalKey)) {
      return { allowed: false, reason: "INVALID_PORTAL" };
    }

    // Step 2: Verify user has active membership in school
    const membership = await this.prisma.schoolMembership.findFirst({
      where: {
        userId,
        schoolId,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    if (!membership) {
      return { allowed: false, reason: "MISSING_MEMBERSHIP" };
    }

    // Step 3: Get user's roles in this school
    const roleGrants = await this.prisma.membershipRoleGrant.findMany({
      where: { schoolId, membershipId: membership.id },
      include: { role: { select: { key: true } } },
    });

    if (roleGrants.length === 0) {
      return { allowed: false, reason: "MISSING_ROLE" };
    }

    // Step 4: Check if any user role maps to this portal
    let userHasPortalRole = false;
    for (const grant of roleGrants) {
      const mappedPortal =
        ROLE_TO_PORTAL_MAPPING[grant.role.key as keyof typeof ROLE_TO_PORTAL_MAPPING] ??
        (grant.role.key === "parent" ? "PARENT" : null);
      if (mappedPortal === portalKey) {
        userHasPortalRole = true;
        break;
      }
    }

    if (!userHasPortalRole) {
      // User has roles but none map to this portal
      return { allowed: false, reason: "UNKNOWN_ROLE" };
    }

    // Step 5: Resolve school's portal entitlements (Phase 1)
    try {
      const entitlements = await resolveAllPortalEntitlements(schoolId, this.prisma);
      const entitlement = entitlements[portalKey];

      if (!entitlement) {
        return { allowed: false, reason: "INVALID_PORTAL" };
      }

      if (!entitlement.enabled) {
        // Portal is disabled; return appropriate reason
        if (entitlement.source === "PLAN_NOT_FOUND") {
          return { allowed: false, reason: "PLAN_NOT_FOUND" };
        }
        if (entitlement.source === "SUBSCRIPTION_AMBIGUOUS") {
          return { allowed: false, reason: "SUBSCRIPTION_AMBIGUOUS" };
        }
        // Portal is disabled by DENY or not in subscription
        return { allowed: false, reason: "PORTAL_NOT_ENTITLED" };
      }

      // All checks passed
      return { allowed: true };
    } catch (error) {
      // Fail closed: any error in entitlement resolution = access denied
      return { allowed: false, reason: "PLAN_NOT_FOUND" };
    }
  }
}
