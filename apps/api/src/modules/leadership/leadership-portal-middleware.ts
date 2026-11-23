import type { RequestHandler } from "express";
import type { PrismaClient } from "@elimara/database";
import { ApiError } from "../../http/errors/api-error.js";
import { PortalAccessEnforcer } from "../portal-entitlements/portal-access-enforcer.js";
import type { AuthService } from "../identity/auth-service.js";

/**
 * Leadership Portal Middleware: Accept HEADTEACHER or DEPUTY_HEADTEACHER
 * Both roles access the same leadership portal routes with different permissions.
 * Individual route permission middleware enforce role-specific actions.
 *
 * Usage: router.get("/...", authenticate, leadershipPortal, handler);
 */
export function requireLeadershipPortalAccess(
  prisma: PrismaClient,
  authService: AuthService,
): RequestHandler {
  return async (request, response, next) => {
    try {
      const auth = response.locals.auth;
      if (!auth) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      }

      const schoolId = request.params["schoolId"];
      if (typeof schoolId !== "string") {
        throw new ApiError(400, "INVALID_SCHOOL", "A school context is required.");
      }

      // Get school access context
      const schoolContext = await authService.getSchoolAccessContext(auth.user.id, schoolId);
      if (!schoolContext) {
        throw new ApiError(403, "NO_SCHOOL_ACCESS", "No access to this school.");
      }

      // Check if user has any leadership role (HEADTEACHER or DEPUTY_HEADTEACHER)
      const leadershipRoles = schoolContext.leadershipRoleKeys || [];
      const hasLeadershipRole =
        leadershipRoles.includes("principal_headteacher") ||
        leadershipRoles.includes("deputy_headteacher");

      if (!hasLeadershipRole) {
        // User has neither leadership role - deny access
        throw new ApiError(403, "PORTAL_ACCESS_DENIED", "Access to this portal is not available.");
      }

      // For users with leadership roles, check portal entitlements
      const enforcer = new PortalAccessEnforcer(prisma);

      // Try HEADTEACHER first, then DEPUTY_HEADTEACHER
      let result = await enforcer.checkPortalAccess(auth.user.id, schoolId, "HEADTEACHER");
      if (!result.allowed) {
        result = await enforcer.checkPortalAccess(auth.user.id, schoolId, "DEPUTY_HEADTEACHER");
      }

      if (!result.allowed) {
        throw new ApiError(403, "PORTAL_ACCESS_DENIED", "Access to this portal is not available.");
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
