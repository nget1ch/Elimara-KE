import { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import type { PrismaClient } from "@elimara/database";
import { ApiError } from "../../http/errors/api-error.js";
import { validateRequest } from "../../http/middleware/validate-request.js";
import { requireAuthentication, requireSchoolPermission } from "../identity/auth-middleware.js";
import { requirePortalAccess } from "../portal-entitlements/index.js";
import type { AuthService } from "../identity/auth-service.js";
import type { TeachingService } from "./teaching-service.js";

const schoolParams = z.object({ schoolId: z.uuid() }).strict();

export function createTeachingRouter(
  service: TeachingService,
  authService: AuthService,
  config: AppConfig,
  prisma: PrismaClient,
): Router {
  const router = Router();
  const authenticate = requireAuthentication(authService, config);
  const requireTeachingRead = requireSchoolPermission(authService, "staff.teaching.read");
  const portalAccess = requirePortalAccess(prisma, "TEACHER");

  /**
   * GET /schools/:schoolId/teaching/my-classes
   * Returns classes assigned to the authenticated teacher in the school.
   * Requires: staff.teaching.read permission
   */
  router.get(
    "/schools/:schoolId/teaching/my-classes",
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams }),
    requireTeachingRead,
    async (request: Request, response: Response) => {
      const schoolId = request.params["schoolId"] as string;
      const userId = response.locals.auth?.user.id;

      if (!userId) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      }

      const classes = await service.getTeacherClasses(schoolId, userId);
      response.json({ data: classes });
    },
  );

  /**
   * GET /schools/:schoolId/teaching/my-students
   * Returns students in classes taught by the authenticated teacher.
   * Requires: staff.teaching.read permission
   */
  router.get(
    "/schools/:schoolId/teaching/my-students",
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams }),
    requireTeachingRead,
    async (request: Request, response: Response) => {
      const schoolId = request.params["schoolId"] as string;
      const userId = response.locals.auth?.user.id;

      if (!userId) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      }

      const students = await service.getTeacherStudents(schoolId, userId);
      response.json({ data: students });
    },
  );

  /**
   * GET /schools/:schoolId/teaching/my-timetable
   * Returns timetable lessons for the authenticated teacher.
   * Requires: staff.teaching.read permission
   */
  router.get(
    "/schools/:schoolId/teaching/my-timetable",
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams }),
    requireTeachingRead,
    async (request: Request, response: Response) => {
      const schoolId = request.params["schoolId"] as string;
      const userId = response.locals.auth?.user.id;

      if (!userId) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      }

      const timetable = await service.getTeacherTimetable(schoolId, userId);
      response.json({ data: timetable });
    },
  );

  /**
   * GET /schools/:schoolId/teaching/my-attendance
   * Returns attendance registers for classes taught by the authenticated teacher.
   * Requires: staff.teaching.read permission
   */
  router.get(
    "/schools/:schoolId/teaching/my-attendance",
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams }),
    requireTeachingRead,
    async (request: Request, response: Response) => {
      const schoolId = request.params["schoolId"] as string;
      const userId = response.locals.auth?.user.id;

      if (!userId) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      }

      const attendance = await service.getTeacherAttendance(schoolId, userId);
      response.json({ data: attendance });
    },
  );

  /**
   * GET /schools/:schoolId/teaching/my-assessments
   * Returns assessments for classes taught by the authenticated teacher.
   * Requires: staff.teaching.read permission
   */
  router.get(
    "/schools/:schoolId/teaching/my-assessments",
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams }),
    requireTeachingRead,
    async (request: Request, response: Response) => {
      const schoolId = request.params["schoolId"] as string;
      const userId = response.locals.auth?.user.id;

      if (!userId) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      }

      const assessments = await service.getTeacherAssessments(schoolId, userId);
      response.json({ data: assessments });
    },
  );

  return router;
}
