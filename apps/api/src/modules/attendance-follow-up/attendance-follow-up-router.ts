import {
  type AttendanceFollowUpSetting,
  ATTENDANCE_FOLLOW_UP_LIMITS as limits,
  type RepeatedAbsenceReport,
} from "@elimara/database";
import { type Request, type RequestHandler, type Response, Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import { ApiError } from "../../http/errors/api-error.js";
import { validateRequest } from "../../http/middleware/validate-request.js";
import {
  requireAuthentication,
  requireBranchPermission,
  requireCsrf,
  requireSchoolMembership,
  requireSchoolPermission,
} from "../identity/auth-middleware.js";
import type { AuthService } from "../identity/auth-service.js";
import type { AttendanceFollowUpService } from "./attendance-follow-up-service.js";

/**
 * TD-9 Stage 3a routes: school-configurable repeated-absence follow-up.
 * Contract: docs/api/attendance.md ("Repeated-absence follow-up").
 *
 * - The school-wide report needs `attendance.register.read` and `students.profile.read` from
 *   school-wide grants (a branch-only grant never reaches it).
 * - The branch report needs both keys on that exact branch and lists only students whose current
 *   placement is in it.
 * - The setting is read with `attendance.register.read` or `school.profile.read`, and changed only
 *   with `school.profile.update` (the existing key for school operational settings).
 *
 * No absence reason, date of birth or guardian detail is returned, and nothing here records a
 * welfare or disciplinary finding.
 */

const keys = {
  attendanceRead: "attendance.register.read",
  studentsRead: "students.profile.read",
  profileRead: "school.profile.read",
  profileUpdate: "school.profile.update",
} as const;

const schoolParams = z.object({ schoolId: z.uuid() }).strict();
const branchParams = schoolParams.extend({ branchId: z.uuid() }).strict();
const reportQuery = z
  .object({
    asOf: z.iso.date().optional(),
    classId: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
  })
  .strict();
const settingBody = z
  .object({
    absentDaysThreshold: z.number().int().min(limits.minThreshold).max(limits.maxWindow),
    windowSchoolDays: z.number().int().min(limits.minWindow).max(limits.maxWindow),
  })
  .strict()
  .refine((body) => body.absentDaysThreshold <= body.windowSchoolDays, {
    message: "The threshold cannot exceed the window.",
    path: ["absentDaysThreshold"],
  });

export function createAttendanceFollowUpRouter(
  service: AttendanceFollowUpService,
  authService: AuthService,
  config: AppConfig,
): Router {
  const router = Router();
  const authenticate = requireAuthentication(authService, config);
  const csrf = requireCsrf(config);

  router.get(
    "/schools/:schoolId/attendance/follow-up-setting",
    authenticate,
    validateRequest({ params: schoolParams }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const granted = response.locals.schoolAccess?.permissions ?? [];
      if (!granted.includes(keys.attendanceRead) && !granted.includes(keys.profileRead)) {
        throw new ApiError(403, "FORBIDDEN", "You do not have permission to perform this action.");
      }
      response.json({ data: serializeSetting(await service.getSetting(schoolId(request))) });
    }),
  );

  router.put(
    "/schools/:schoolId/attendance/follow-up-setting",
    authenticate,
    csrf,
    validateRequest({ params: schoolParams, body: settingBody }),
    requireSchoolPermission(authService, keys.profileUpdate),
    route(async (request, response) => {
      const body = settingBody.parse(request.body);
      const setting = await service.saveSetting({
        schoolId: schoolId(request),
        actorUserId: actor(response),
        requestId: response.getHeader("x-request-id")?.toString() ?? "unknown",
        ...body,
      });
      response.json({ data: serializeSetting(setting) });
    }),
  );

  router.get(
    "/schools/:schoolId/attendance/repeated-absence",
    authenticate,
    validateRequest({ params: schoolParams, query: reportQuery }),
    requireSchoolPermission(authService, keys.attendanceRead),
    requireSchoolPermission(authService, keys.studentsRead),
    route(async (request, response) => {
      const query = reportQuery.parse(request.query);
      const report = await service.repeatedAbsence(schoolId(request), {
        ...query,
        asOf: query.asOf ?? today(),
      });
      response.json(serializeReport(report, query));
    }),
  );

  router.get(
    "/schools/:schoolId/branches/:branchId/attendance/repeated-absence",
    authenticate,
    validateRequest({ params: branchParams, query: reportQuery }),
    requireBranchPermission(authService, keys.attendanceRead),
    requireBranchPermission(authService, keys.studentsRead),
    route(async (request, response) => {
      const query = reportQuery.parse(request.query);
      const branchId = request.params["branchId"];
      if (typeof branchId !== "string") {
        throw new ApiError(400, "INVALID_CONTEXT", "A branch is required.");
      }
      const report = await service.repeatedAbsence(schoolId(request), {
        ...query,
        asOf: query.asOf ?? today(),
        branchId,
      });
      response.json(serializeReport(report, query));
    }),
  );

  return router;
}

/** The server's calendar date (UTC). The school has no configured timezone yet. */
function today() {
  return new Date().toISOString().slice(0, 10);
}

function schoolId(request: Request): string {
  const value = request.params["schoolId"];
  if (typeof value !== "string") {
    throw new ApiError(400, "INVALID_SCHOOL", "A school context is required.");
  }
  return value;
}

function actor(response: Response): string {
  const auth = response.locals.auth;
  if (!auth) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
  return auth.user.id;
}

function serializeSetting(setting: AttendanceFollowUpSetting) {
  return { ...setting, updatedAt: setting.updatedAt?.toISOString() ?? null };
}

function serializeReport(report: RepeatedAbsenceReport, query: { limit: number; offset: number }) {
  return {
    data: report.items,
    meta: {
      limit: query.limit,
      offset: query.offset,
      total: report.total,
      setting: serializeSetting(report.setting),
      window: report.window,
    },
  };
}

function route(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}
