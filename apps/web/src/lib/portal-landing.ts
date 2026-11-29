/**
 * Centralized portal landing logic.
 *
 * Determines where an authenticated user should land after login or session restoration,
 * handling single-portal users, multi-portal users, and leadership roles consistently.
 *
 * This is the single source of truth for portal routing decisions.
 */

import type { SchoolRoleContext } from "@/lib/auth/school-role-context";
import { getAuthorizedPortals } from "@/lib/portal-utils";
import { holdsSchoolLeadershipRole } from "@/lib/auth/school-role-context";
import { getLeadershipLandingPath } from "@/components/leadership/school-leadership-route";

/**
 * Determines the correct landing path for an authenticated user.
 *
 * Rules:
 * 1. If an activePortalId is provided and still authorized, restore it
 * 2. If user has exactly one authorized portal, land on that portal directly
 * 3. If user has multiple authorized portals, return null (show portal selection)
 * 4. Otherwise return null (show generic dashboard)
 *
 * @param permissions User's permissions for the active school
 * @param roleContext Server-verified role context
 * @param activePortalId Previously selected portal ID (if any)
 * @returns Landing path (e.g., "/library", "/finance") or null for multi-portal/selection
 */
export function getPortalLandingPath(
  permissions: readonly string[] = [],
  roleContext?: SchoolRoleContext,
  activePortalId?: string | null,
): string | null {
  // Get all authorized portals for this user
  const authorizedPortals = getAuthorizedPortals(permissions, undefined, roleContext);

  // Rule 1: Try to restore previously active portal if still authorized and has a route
  if (activePortalId) {
    const restoredPortal = authorizedPortals.find(
      (portal) => portal.id === activePortalId && portal.hasDedicatedRoute && portal.href,
    );
    if (restoredPortal?.href) {
      return restoredPortal.href;
    }
  }

  // Filter to portals with dedicated routes (excludes modular navigation portals like school-admin, hr)
  const portalsWithRoutes = authorizedPortals.filter(
    (portal) => portal.hasDedicatedRoute && portal.href,
  );

  // Rule 2: Single portal user - land directly on their portal
  if (portalsWithRoutes.length === 1) {
    return portalsWithRoutes[0].href;
  }

  // Rule 3 & 4: Multi-portal user or no portals with routes - return null for portal selection or dashboard
  return null;
}

/**
 * Determines whether a user should see portal selection instead of a specific portal.
 *
 * Portal selection is shown when:
 * - User has multiple authorized portals with dedicated routes
 * - And no previously active portal is being restored
 */
export function shouldShowPortalSelection(
  permissions: readonly string[] = [],
  roleContext?: SchoolRoleContext,
  activePortalId?: string | null,
): boolean {
  // If there's a valid landing path, don't show portal selection
  if (getPortalLandingPath(permissions, roleContext, activePortalId)) {
    return false;
  }

  // If we cleared the restored portal but there are multiple portals, show selection
  if (activePortalId) {
    const authorizedPortals = getAuthorizedPortals(permissions, undefined, roleContext);
    const portalsWithRoutes = authorizedPortals.filter(
      (portal) => portal.hasDedicatedRoute && portal.href,
    );
    return portalsWithRoutes.length > 1;
  }

  return false;
}

/**
 * Gets the list of portals that should be presented in portal selection.
 */
export function getPortalSelectionOptions(
  permissions: readonly string[] = [],
  roleContext?: SchoolRoleContext,
) {
  const authorizedPortals = getAuthorizedPortals(permissions, undefined, roleContext);
  return authorizedPortals.filter((portal) => portal.hasDedicatedRoute && portal.href);
}
