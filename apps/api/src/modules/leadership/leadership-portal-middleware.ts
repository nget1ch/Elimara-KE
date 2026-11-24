import type { RequestHandler } from "express";
import type { PrismaClient } from "@elimara/database";
import { ApiError } from "../../http/errors/api-error.js";
import { PortalAccessEnforcer } from "../portal-entitlements/portal-access-enforcer.js";
import type { AuthService } from "../identity/auth-service.js";

/**
 * Leadership Portal Middleware: Role-specific portal enforcement
 * - HEADTEACHER users require ONLY HEADTEACHER portal (no fallback to DEPUTY)
 * - DEPUTY_HEADTEACHER users require ONLY DEPUTY_HEADTEACHER portal (no fallback to HEADTEACHER)
 * - Individual route permission middleware enforce role-specific actions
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

      // Determine user's specific leadership role
      const leadershipRoles = schoolContext.leadershipRoleKeys || [];
      const isHeadteacher = leadershipRoles.includes("principal_headteacher");
      const isDeputyHeadteacher = leadershipRoles.includes("deputy_headteacher");

      // Reject users without either role
      if (!isHeadteacher && !isDeputyHeadteacher) {
        throw new ApiError(403, "PORTAL_ACCESS_DENIED", "Access to this portal is not available.");
      }

      // Determine which portal to check based on the user's role (strict, no fallback)
      const portalToCheck: "HEADTEACHER" | "DEPUTY_HEADTEACHER" = isHeadteacher
        ? "HEADTEACHER"
        : "DEPUTY_HEADTEACHER";

      // Check ONLY the portal corresponding to this user's role
      const enforcer = new PortalAccessEnforcer(prisma);
      const result = await enforcer.checkPortalAccess(auth.user.id, schoolId, portalToCheck);

      if (!result.allowed) {
        throw new ApiError(403, "PORTAL_ACCESS_DENIED", "Access to this portal is not available.");
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
