import { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import type { PrismaClient } from "@elimara/database";
import { ApiError } from "../../http/errors/api-error.js";
import { validateRequest } from "../../http/middleware/validate-request.js";
import { requireAuthentication, requireSchoolPermission } from "../identity/auth-middleware.js";
import { requirePortalAccess } from "../portal-entitlements/index.js";
import type { AuthService } from "../identity/auth-service.js";
import type { ParentService } from "./parent-service.js";

const schoolParams = z.object({ schoolId: z.string().uuid() }).strict();
const childParams = z.object({ schoolId: z.string().uuid(), childId: z.string().uuid() }).strict();

const attendanceQuery = z
  .object({
    limit: z
      .string()
      .optional()
      .transform((v) => (v ? parseInt(v, 10) : 25))
      .pipe(z.number().int().min(1).max(100)),
    offset: z
      .string()
      .optional()
      .transform((v) => (v ? parseInt(v, 10) : 0))
      .pipe(z.number().int().min(0)),
    from: z.string().date().optional(),
    to: z.string().date().optional(),
  })
  .strict();

export function createParentRouter(
  service: ParentService,
  authService: AuthService,
  config: AppConfig,
  prisma: PrismaClient,
): Router {
  const router = Router();
  const authenticate = requireAuthentication(authService, config);
  const requireParentPortal = requireSchoolPermission(authService, "portal.children.read");
  const portalAccess = requirePortalAccess(prisma, "PARENT");

  /**
   * GET /schools/:schoolId/me/children
   * Returns all children linked to the authenticated guardian with authorised access.
   * Requires: portal.children.read permission
   */
  router.get(
    "/schools/:schoolId/me/children",
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams }),
    requireParentPortal,
    async (request: Request, response: Response) => {
      const schoolId = request.params["schoolId"] as string;
      const userId = response.locals.auth?.user.id;

      if (!userId) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      }

      const children = await service.getLinkedChildren(schoolId, userId);
      response.json({ data: children });
    },
  );

  /**
   * GET /schools/:schoolId/me/children/:childId/fee-balance
   * Returns the outstanding fee balance for a linked child.
   * Requires: portal.children.read permission
   * Returns 404 RECORD_NOT_FOUND if the child is not linked to this guardian.
   */
  router.get(
    "/schools/:schoolId/me/children/:childId/fee-balance",
    authenticate,
    portalAccess,
    validateRequest({ params: childParams }),
    requireParentPortal,
    async (request: Request, response: Response) => {
      const schoolId = request.params["schoolId"] as string;
      const childId = request.params["childId"] as string;
      const userId = response.locals.auth?.user.id;

      if (!userId) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      }

      const balance = await service.getChildFeeBalance(schoolId, userId, childId);
      response.json({ data: balance });
    },
  );

  /**
   * GET /schools/:schoolId/me/children/:childId/attendance
   * Returns paginated attendance records for a linked child.
   * Requires: portal.children.read permission
   * Query params: limit (1–100, default 25), offset (default 0), from (date), to (date)
   */
  router.get(
    "/schools/:schoolId/me/children/:childId/attendance",
    authenticate,
    portalAccess,
    validateRequest({ params: childParams, query: attendanceQuery }),
    requireParentPortal,
    async (request: Request, response: Response) => {
      const schoolId = request.params["schoolId"] as string;
      const childId = request.params["childId"] as string;
      const userId = response.locals.auth?.user.id;

      if (!userId) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      }

      const query = request.query as unknown as {
        limit: number;
        offset: number;
        from?: string;
        to?: string;
      };

      const page = await service.getChildAttendance(schoolId, userId, childId, {
        limit: Number(query.limit ?? 25),
        offset: Number(query.offset ?? 0),
        from: query.from,
        to: query.to,
      });

      response.json(page);
    },
  );

  return router;
}
