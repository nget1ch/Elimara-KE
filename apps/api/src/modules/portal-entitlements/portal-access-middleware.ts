import type { RequestHandler } from "express";
import type { PrismaClient } from "@elimara/database";
import type { PortalKey } from "@elimara/database";
import { ApiError } from "../../http/errors/api-error.js";
import { PortalAccessEnforcer } from "./portal-access-enforcer.js";

/**
 * Middleware: Require portal access for school portal operations.
 *
 * Usage: router.get("/...", requireAuthentication(...), requireSchoolPermission(...), requirePortalAccess(prisma, "FINANCE"), handler);
 *
 * Integration pattern:
 * 1. User is authenticated (requireAuthentication)
 * 2. User has required permission (requireSchoolPermission)
 * 3. User can access portal (requirePortalAccess) ← This middleware
 * 4. Handler executes
 *
 * Returns 403 FORBIDDEN with generic message if portal access is denied.
 * Does not expose internal subscription state or entitlement details to unauthorized users.
 */
export function requirePortalAccess(prisma: PrismaClient, portalKey: PortalKey): RequestHandler {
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

      const enforcer = new PortalAccessEnforcer(prisma);
      const result = await enforcer.checkPortalAccess(auth.user.id, schoolId, portalKey);

      if (!result.allowed) {
        // Return generic 403 for all denial reasons
        // Do not expose internal subscription state or entitlement details
        throw new ApiError(403, "PORTAL_ACCESS_DENIED", "Access to this portal is not available.");
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
