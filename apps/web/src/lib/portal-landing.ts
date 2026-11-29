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
  // Extract server-issued primary role key for non-leadership users (presentation only).
  const primaryRoleKey =
    roleContext?.status === "resolved" ? roleContext.rawPrimaryRoleKey : undefined;

  // Get all authorized portals for this user
  const authorizedPortals = getAuthorizedPortals(permissions, primaryRoleKey ?? undefined, roleContext);

  // Rule 1: Try to restore previously active portal if still authorized and has a route
  if (activePortalId) {
    const restoredPortal = authorizedPortals.find(
      (portal) => portal.id === activePortalId && portal.hasDedicatedRoute && portal.href,
    );
    if (restoredPortal?.href) {
      return restoredPortal.href;
    }
    // If we tried to restore but couldn't find it, return null (don't auto-redirect to something else)
    return null;
  }

  // Filter to portals with dedicated routes (excludes modular navigation portals like school-admin, hr)
  const portalsWithRoutes = authorizedPortals.filter(
    (portal) => portal.hasDedicatedRoute && portal.href,
  );

  // Rule 2: If user has a primary role, prefer landing on that role's portal (single-role user priority)
  if (primaryRoleKey && portalsWithRoutes.length > 0) {
    const primaryRolePortal = portalsWithRoutes.find(
      (portal) => {
        // Map primary role key to portal id
        const normalizedRole = primaryRoleKey.toLowerCase().replace(/[._]/g, "-");
        return portal.id === normalizedRole ||
               portal.id === "finance" && (primaryRoleKey === "finance.officer" || primaryRoleKey === "finance") ||
               portal.id === "library" && (primaryRoleKey === "librarian" || primaryRoleKey === "library") ||
               portal.id === "registrar" && primaryRoleKey === "registrar" ||
               portal.id === "teacher" && primaryRoleKey === "teacher" ||
               portal.id === "parent" && primaryRoleKey === "parent" ||
               portal.id === "student" && primaryRoleKey === "student" ||
               portal.id === "headteacher" && primaryRoleKey === "principal_headteacher" ||
               portal.id === "deputy-headteacher" && primaryRoleKey === "deputy_headteacher" ||
               portal.id === "school-owner-director" && (primaryRoleKey === "school_owner_director" || primaryRoleKey === "school-owner-director") ||
               portal.id === "academics" && (primaryRoleKey === "academic-dean" || primaryRoleKey === "academics");
      }
    );

    if (primaryRolePortal?.href) {
      return primaryRolePortal.href;
    }
  }

  // Rule 3: Single portal user - land directly on their portal
  if (portalsWithRoutes.length === 1) {
    return portalsWithRoutes[0].href;
  }

  // Rule 4: Multi-portal user or no portals with routes - return null for portal selection or dashboard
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
  // If there's a valid landing path (single portal or restored or primary role), don't show portal selection
  if (getPortalLandingPath(permissions, roleContext, activePortalId)) {
    return false;
  }

  // Otherwise, check if user has multiple portals - if so, show selection
  // This should only be true for multi-role users (e.g., School Admin) without a primary role
  const primaryRoleKey =
    roleContext?.status === "resolved" ? roleContext.rawPrimaryRoleKey : undefined;
  const authorizedPortals = getAuthorizedPortals(permissions, primaryRoleKey ?? undefined, roleContext);
  const portalsWithRoutes = authorizedPortals.filter(
    (portal) => portal.hasDedicatedRoute && portal.href,
  );

  // Only show selection if no primary role AND multiple portals
  return !primaryRoleKey && portalsWithRoutes.length > 1;
}

/**
 * Gets the list of portals that should be presented in portal selection.
 */
export function getPortalSelectionOptions(
  permissions: readonly string[] = [],
  roleContext?: SchoolRoleContext,
) {
  const primaryRoleKey =
    roleContext?.status === "resolved" ? roleContext.rawPrimaryRoleKey : undefined;
  const authorizedPortals = getAuthorizedPortals(permissions, primaryRoleKey ?? undefined, roleContext);
  return authorizedPortals.filter((portal) => portal.hasDedicatedRoute && portal.href);
}
