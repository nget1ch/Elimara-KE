import {
  LEADERSHIP_PERMISSIONS as keys,
  LEADERSHIP_REPORT_SECTIONS,
  type LeadershipContext,
  type LeadershipMatterRecord,
  type LeadershipReportRecord,
  type LeadershipReportSummary,
  type LeadershipTaskRecord,
} from "@elimara/database";
import type { PrismaClient } from "@elimara/database";
import { type Request, type RequestHandler, type Response, Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import { ApiError } from "../../http/errors/api-error.js";
import { validateRequest } from "../../http/middleware/validate-request.js";
import {
  requireAuthentication,
  requireCsrf,
  requireSchoolMembership,
} from "../identity/auth-middleware.js";
import { requireLeadershipPortalAccess } from "./leadership-portal-middleware.js";
import type { AuthService } from "../identity/auth-service.js";
import type { LeadershipService } from "./leadership-service.js";

/**
 * TD-9 Stage 1 routes: Deputy-to-Headteacher reporting, delegated tasks and matters.
 * docs/api/leadership-coordination.md describes the contract.
 *
 * Every route authenticates, validates, and requires at least one of its permission keys from the
 * caller's school-wide grants (branch-only grants never count). Record-level rules (own reports,
 * no self-review, assignee-only actions, the two parties to a matter) are enforced in the store.
 * Mutations require CSRF.
 */

const schoolParams = z.object({ schoolId: z.uuid() }).strict();
const reportParams = schoolParams.extend({ reportId: z.uuid() }).strict();
const taskParams = schoolParams.extend({ taskId: z.uuid() }).strict();
const matterParams = schoolParams.extend({ matterId: z.uuid() }).strict();

const page = {
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
};
const reportStatus = z.enum(["DRAFT", "SUBMITTED", "FOLLOW_UP_REQUESTED", "CLOSED"]);
const taskStatus = z.enum(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"]);
const matterStatus = z.enum(["OPEN", "RESPONDED", "CLOSED"]);

const reportListQuery = z
  .object({ ...page, scope: z.enum(["mine", "submitted"]), status: reportStatus.optional() })
  .strict();
const taskListQuery = z
  .object({ ...page, scope: z.enum(["mine", "all"]), status: taskStatus.optional() })
  .strict();
const matterListQuery = z.object({ ...page, status: matterStatus.optional() }).strict();

const sectionText = z.string().trim().max(4000);
const reportBody = z
  .object({
    academicYearId: z.uuid().nullable().default(null),
    termId: z.uuid().nullable().default(null),
    periodFrom: z.iso.date(),
    periodTo: z.iso.date(),
    supersedesReportId: z.uuid().nullable().default(null),
    sections: z
      .object(
        Object.fromEntries(
          LEADERSHIP_REPORT_SECTIONS.map((section) => [section, sectionText.optional()]),
        ) as Record<(typeof LEADERSHIP_REPORT_SECTIONS)[number], z.ZodOptional<typeof sectionText>>,
      )
      .strict()
      .default({}),
  })
  .strict()
  .refine((body) => body.periodFrom <= body.periodTo, {
    message: "periodFrom must be on or before periodTo.",
    path: ["periodTo"],
  })
  .refine(
    (body) =>
      (Date.parse(`${body.periodTo}T00:00:00Z`) - Date.parse(`${body.periodFrom}T00:00:00Z`)) /
        86_400_000 <=
      365,
    { message: "A report period cannot exceed 366 days.", path: ["periodTo"] },
  )
  .refine((body) => !body.termId || body.academicYearId, {
    message: "A term needs its academic year.",
    path: ["academicYearId"],
  });

const reportEntryBody = z
  .object({
    kind: z.enum(["RESPONSE", "FOLLOW_UP_REQUESTED", "FOLLOW_UP_PROVIDED", "CLOSED"]),
    body: z.string().trim().max(2000).nullable().default(null),
  })
  .strict()
  .transform((entry) => ({ ...entry, body: entry.body ? entry.body : null }))
  .refine((entry) => entry.kind === "CLOSED" || entry.body !== null, {
    message: "This entry needs text.",
    path: ["body"],
  });

const taskBody = z
  .object({
    title: z.string().trim().min(1).max(160),
    detail: z.string().trim().max(2000).nullable().default(null),
    assigneeMembershipId: z.uuid(),
    dueOn: z.iso.date().nullable().default(null),
    calendarEventId: z.uuid().nullable().default(null),
  })
  .strict()
  .transform((task) => ({ ...task, detail: task.detail ? task.detail : null }));

const taskUpdateBody = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    detail: z.string().trim().max(2000).nullable().optional(),
    dueOn: z.iso.date().nullable().optional(),
    calendarEventId: z.uuid().nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, "At least one field must be provided.")
  .transform((task) => ({
    ...task,
    ...(task.detail !== undefined ? { detail: task.detail ? task.detail : null } : {}),
  }));

const taskEntryBody = z
  .object({
    action: z.enum(["START", "NOTE", "COMPLETE", "CANCEL"]),
    note: z.string().trim().max(1000).nullable().default(null),
  })
  .strict()
  .transform((entry) => ({ ...entry, note: entry.note ? entry.note : null }))
  .refine((entry) => entry.action !== "NOTE" || entry.note !== null, {
    message: "A note needs text.",
    path: ["note"],
  });

const matterBody = z
  .object({
    subject: z.string().trim().min(1).max(160),
    body: z.string().trim().min(1).max(2000),
    addressedToMembershipId: z.uuid(),
  })
  .strict();

const matterEntryBody = z
  .object({
    body: z.string().trim().min(1).max(2000),
    close: z.boolean().default(false),
  })
  .strict();

export function createLeadershipRouter(
  service: LeadershipService,
  authService: AuthService,
  config: AppConfig,
  prisma: PrismaClient,
): Router {
  const router = Router();
  const authenticate = requireAuthentication(authService, config);
  const csrf = requireCsrf(config);
  const member = requireSchoolMembership(authService);
  const portalAccess = requireLeadershipPortalAccess(prisma, authService);

  const base = "/schools/:schoolId/leadership";

  // Reports ------------------------------------------------------------------------------------

  router.get(
    `${base}/reports`,
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams, query: reportListQuery }),
    member,
    route(async (request, response) => {
      const query = reportListQuery.parse(request.query);
      requireAny(response, [query.scope === "mine" ? keys.reportsSubmit : keys.reportsReview]);
      const result = await service.listReports(context(request, response), query);
      response.json({
        data: result.items.map(serializeReportSummary),
        meta: meta(query, result.total),
      });
    }),
  );

  router.post(
    `${base}/reports`,
    authenticate,
    portalAccess,
    csrf,
    validateRequest({ params: schoolParams, body: reportBody }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.reportsSubmit]);
      const report = await service.createReport(
        context(request, response),
        reportBody.parse(request.body),
      );
      response.status(201).json({ data: serializeReport(report) });
    }),
  );

  router.get(
    `${base}/reports/:reportId`,
    authenticate,
    portalAccess,
    validateRequest({ params: reportParams }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.reportsSubmit, keys.reportsReview]);
      const report = await service.getReport(context(request, response), id(request, "reportId"));
      response.json({ data: serializeReport(report) });
    }),
  );

  router.patch(
    `${base}/reports/:reportId`,
    authenticate,
    portalAccess,
    csrf,
    validateRequest({ params: reportParams, body: reportBody }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.reportsSubmit]);
      const report = await service.updateReport(
        context(request, response),
        id(request, "reportId"),
        reportBody.parse(request.body),
      );
      response.json({ data: serializeReport(report) });
    }),
  );

  router.post(
    `${base}/reports/:reportId/submit`,
    authenticate,
    portalAccess,
    csrf,
    validateRequest({ params: reportParams }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.reportsSubmit]);
      const report = await service.submitReport(
        context(request, response),
        id(request, "reportId"),
      );
      response.json({ data: serializeReport(report) });
    }),
  );

  router.post(
    `${base}/reports/:reportId/entries`,
    authenticate,
    portalAccess,
    csrf,
    validateRequest({ params: reportParams, body: reportEntryBody }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.reportsSubmit, keys.reportsReview]);
      const report = await service.addReportEntry(
        context(request, response),
        id(request, "reportId"),
        reportEntryBody.parse(request.body),
      );
      response.status(201).json({ data: serializeReport(report) });
    }),
  );

  // Tasks --------------------------------------------------------------------------------------

  router.get(
    `${base}/tasks`,
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams, query: taskListQuery }),
    member,
    route(async (request, response) => {
      const query = taskListQuery.parse(request.query);
      requireAny(response, [query.scope === "mine" ? keys.tasksWork : keys.tasksAssign]);
      const result = await service.listTasks(context(request, response), query);
      response.json({ data: result.items.map(serializeTask), meta: meta(query, result.total) });
    }),
  );

  router.get(
    `${base}/tasks/assignees`,
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.tasksAssign]);
      response.json({ data: await service.listTaskAssignees(context(request, response)) });
    }),
  );

  router.post(
    `${base}/tasks`,
    authenticate,
    portalAccess,
    csrf,
    validateRequest({ params: schoolParams, body: taskBody }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.tasksAssign]);
      const task = await service.createTask(
        context(request, response),
        taskBody.parse(request.body),
      );
      response.status(201).json({ data: serializeTask(task) });
    }),
  );

  router.get(
    `${base}/tasks/:taskId`,
    authenticate,
    portalAccess,
    validateRequest({ params: taskParams }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.tasksAssign, keys.tasksWork]);
      const task = await service.getTask(context(request, response), id(request, "taskId"));
      response.json({ data: serializeTask(task) });
    }),
  );

  router.patch(
    `${base}/tasks/:taskId`,
    authenticate,
    portalAccess,
    csrf,
    validateRequest({ params: taskParams, body: taskUpdateBody }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.tasksAssign]);
      const task = await service.updateTask(
        context(request, response),
        id(request, "taskId"),
        taskUpdateBody.parse(request.body),
      );
      response.json({ data: serializeTask(task) });
    }),
  );

  router.post(
    `${base}/tasks/:taskId/entries`,
    authenticate,
    portalAccess,
    csrf,
    validateRequest({ params: taskParams, body: taskEntryBody }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.tasksAssign, keys.tasksWork]);
      const task = await service.addTaskEntry(
        context(request, response),
        id(request, "taskId"),
        taskEntryBody.parse(request.body),
      );
      response.status(201).json({ data: serializeTask(task) });
    }),
  );

  // Matters ------------------------------------------------------------------------------------

  router.get(
    `${base}/matters`,
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams, query: matterListQuery }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.mattersRaise, keys.mattersRespond]);
      const query = matterListQuery.parse(request.query);
      const result = await service.listMatters(context(request, response), query);
      response.json({ data: result.items.map(serializeMatter), meta: meta(query, result.total) });
    }),
  );

  router.get(
    `${base}/matters/recipients`,
    authenticate,
    portalAccess,
    validateRequest({ params: schoolParams }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.mattersRaise]);
      response.json({ data: await service.listMatterRecipients(context(request, response)) });
    }),
  );

  router.post(
    `${base}/matters`,
    authenticate,
    portalAccess,
    csrf,
    validateRequest({ params: schoolParams, body: matterBody }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.mattersRaise]);
      const matter = await service.createMatter(
        context(request, response),
        matterBody.parse(request.body),
      );
      response.status(201).json({ data: serializeMatter(matter) });
    }),
  );

  router.get(
    `${base}/matters/:matterId`,
    authenticate,
    portalAccess,
    validateRequest({ params: matterParams }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.mattersRaise, keys.mattersRespond]);
      const matter = await service.getMatter(context(request, response), id(request, "matterId"));
      response.json({ data: serializeMatter(matter) });
    }),
  );

  router.post(
    `${base}/matters/:matterId/entries`,
    authenticate,
    portalAccess,
    csrf,
    validateRequest({ params: matterParams, body: matterEntryBody }),
    member,
    route(async (request, response) => {
      requireAny(response, [keys.mattersRaise, keys.mattersRespond]);
      const matter = await service.addMatterEntry(
        context(request, response),
        id(request, "matterId"),
        matterEntryBody.parse(request.body),
      );
      response.status(201).json({ data: serializeMatter(matter) });
    }),
  );

  return router;
}

// ---------------------------------------------------------------------------------------------

/** Denies unless the caller's school-wide permissions include at least one of `permissions`. */
function requireAny(response: Response, permissions: readonly string[]) {
  const granted = response.locals.schoolAccess?.permissions ?? [];
  if (!permissions.some((permission) => granted.includes(permission))) {
    throw new ApiError(403, "FORBIDDEN", "You do not have permission to perform this action.");
  }
}

function context(request: Request, response: Response): LeadershipContext {
  const auth = response.locals.auth;
  if (!auth) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
  return {
    schoolId: id(request, "schoolId"),
    actorUserId: auth.user.id,
    requestId: response.getHeader("x-request-id")?.toString() ?? "unknown",
    permissions: response.locals.schoolAccess?.permissions ?? [],
  };
}

function id(request: Request, key: string): string {
  const value = request.params[key];
  if (typeof value !== "string") throw new ApiError(400, "INVALID_ID", "A record ID is required.");
  return value;
}

function meta(query: { limit: number; offset: number }, total: number) {
  return { limit: query.limit, offset: query.offset, total };
}

const day = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);
const instant = (value: Date | null) => (value ? value.toISOString() : null);

function serializeReportSummary(report: LeadershipReportSummary) {
  return {
    ...report,
    periodFrom: day(report.periodFrom),
    periodTo: day(report.periodTo),
    submittedAt: instant(report.submittedAt),
    createdAt: instant(report.createdAt),
    updatedAt: instant(report.updatedAt),
  };
}

function serializeReport(report: LeadershipReportRecord) {
  return {
    ...serializeReportSummary(report),
    sections: report.sections,
    entries: report.entries.map((entry) => ({ ...entry, createdAt: instant(entry.createdAt) })),
    figures: report.figures,
    outstandingTasks: report.outstandingTasks.map((task) => ({ ...task, dueOn: day(task.dueOn) })),
  };
}

function serializeTask(task: LeadershipTaskRecord) {
  return {
    ...task,
    dueOn: day(task.dueOn),
    createdAt: instant(task.createdAt),
    updatedAt: instant(task.updatedAt),
    ...(task.entries
      ? {
          entries: task.entries.map((entry) => ({ ...entry, createdAt: instant(entry.createdAt) })),
        }
      : {}),
  };
}

function serializeMatter(matter: LeadershipMatterRecord) {
  return {
    ...matter,
    createdAt: instant(matter.createdAt),
    updatedAt: instant(matter.updatedAt),
    ...(matter.entries
      ? {
          entries: matter.entries.map((entry) => ({
            ...entry,
            createdAt: instant(entry.createdAt),
          })),
        }
      : {}),
  };
}

function route(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}
