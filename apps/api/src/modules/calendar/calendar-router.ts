import {
  CALENDAR_EVENT_CATEGORIES,
  type CalendarChecklistItemRecord,
  type CalendarEventRecord,
  type CalendarScope,
  CALENDAR_PERMISSIONS as keys,
} from "@elimara/database";
import { type Request, type RequestHandler, type Response, Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import { ApiError } from "../../http/errors/api-error.js";
import { validateRequest } from "../../http/middleware/validate-request.js";
import { requireAuthentication, requireCsrf } from "../identity/auth-middleware.js";
import type { AuthService } from "../identity/auth-service.js";
import type { CalendarService } from "./calendar-service.js";

/**
 * TD-9 Stage 4b calendar routes. Each route exists in two exact scopes:
 * - school scope, `/schools/{schoolId}/calendar/...`: school-wide grants only, events with no
 *   branch only;
 * - branch scope, `/schools/{schoolId}/branches/{branchId}/calendar/...`: grants on that exact
 *   branch only, that branch's events only.
 * A school-wide grant never opens branch scope and a branch grant never opens school scope.
 * Records outside the scope return 404. Mutations require CSRF. There is no delete route:
 * cancellation retires an event.
 */

declare global {
  namespace Express {
    interface Locals {
      calendarScope?: CalendarScope;
    }
  }
}

const hhmm = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "Use HH:mm (00:00 to 23:59).");
const title = z.string().trim().min(1).max(120);
const category = z.enum(CALENDAR_EVENT_CATEGORIES);
const status = z.enum(["DRAFT", "CONFIRMED", "CANCELLED"]);

const listQuery = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    category: category.optional(),
    status: status.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
  })
  .strict()
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    message: "from must be on or before to.",
    path: ["to"],
  });

const eventBody = z
  .object({
    category,
    title,
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    startsAt: hhmm.nullable().default(null),
    endsAt: hhmm.nullable().default(null),
    location: z.string().trim().min(1).max(120).nullable().default(null),
  })
  .strict();

const eventPatch = z
  .object({
    category: category.optional(),
    title: title.optional(),
    startsOn: z.iso.date().optional(),
    endsOn: z.iso.date().optional(),
    startsAt: hhmm.nullable().optional(),
    endsAt: hhmm.nullable().optional(),
    location: z.string().trim().min(1).max(120).nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, "At least one field must be provided.");

const checklistBody = z.object({ title, dueOn: z.iso.date() }).strict();
const checklistPatch = z
  .object({
    title: title.optional(),
    dueOn: z.iso.date().optional(),
    completed: z.boolean().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, "At least one field must be provided.");

const calendarKeys: ReadonlySet<string> = new Set(Object.values(keys));

const scopes = [
  { prefix: "/schools/:schoolId", kind: "school", params: { schoolId: z.uuid() } },
  {
    prefix: "/schools/:schoolId/branches/:branchId",
    kind: "branch",
    params: { schoolId: z.uuid(), branchId: z.uuid() },
  },
] as const;

export function createCalendarRouter(
  service: CalendarService,
  authService: AuthService,
  config: AppConfig,
): Router {
  const router = Router();
  const authenticate = requireAuthentication(authService, config);
  const csrf = requireCsrf(config);

  // TD-9 Stage 4d: branch discovery for the calendar scope selector. Read-only.
  router.get(
    "/schools/:schoolId/calendar/branches",
    authenticate,
    validateRequest({ params: z.object({ schoolId: z.uuid() }).strict() }),
    route(async (request, response) => {
      const auth = response.locals.auth;
      if (!auth) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      const schoolId = param(request, "schoolId");
      // An active membership of this school is required: 404 otherwise, as on the school routes.
      // School-wide permissions are deliberately not consulted, because they never open a branch.
      await authService.getSchoolAccess(auth.user.id, schoolId);
      const branches = await service.listBranches(schoolId);
      const entries = await Promise.all(
        branches.map(async (branch) => {
          const access = await authService.getBranchAccess(auth.user.id, schoolId, branch.id);
          // Only grants on this exact branch of this school count.
          const exact = access?.schoolId === schoolId && access.branchId === branch.id;
          const permissions = exact
            ? access.permissions.filter((key) => calendarKeys.has(key)).sort()
            : [];
          return { id: branch.id, name: branch.name, permissions };
        }),
      );
      response.json({ data: entries.filter((entry) => entry.permissions.includes(keys.read)) });
    }),
  );

  for (const scope of scopes) {
    const base = `${scope.prefix}/calendar/events`;
    const params = z.object(scope.params).strict();
    const eventParams = z.object({ ...scope.params, eventId: z.uuid() }).strict();
    const itemParams = z.object({ ...scope.params, eventId: z.uuid(), itemId: z.uuid() }).strict();
    const resolve = resolveScope(authService, scope.kind);

    router.get(
      base,
      authenticate,
      validateRequest({ params, query: listQuery }),
      resolve,
      route(async (request, response) => {
        const current = requireAny(response, [keys.read]);
        const query = listQuery.parse(request.query);
        const result = await service.listEvents(current, query);
        response.json({
          data: result.items.map(serializeEvent),
          meta: { limit: query.limit, offset: query.offset, total: result.total },
        });
      }),
    );

    router.post(
      base,
      authenticate,
      csrf,
      validateRequest({ params, body: eventBody }),
      resolve,
      route(async (request, response) => {
        const current = requireAny(response, [keys.manage]);
        const event = await service.createEvent(current, eventBody.parse(request.body));
        response.status(201).json({ data: serializeEvent(event) });
      }),
    );

    router.patch(
      `${base}/:eventId`,
      authenticate,
      csrf,
      validateRequest({ params: eventParams, body: eventPatch }),
      resolve,
      route(async (request, response) => {
        const current = requireAny(response, [keys.manage, keys.confirm]);
        const event = await service.updateEvent(
          current,
          param(request, "eventId"),
          eventPatch.parse(request.body),
        );
        response.json({ data: serializeEvent(event) });
      }),
    );

    for (const action of ["confirm", "cancel"] as const) {
      router.post(
        `${base}/:eventId/${action}`,
        authenticate,
        csrf,
        validateRequest({ params: eventParams }),
        resolve,
        route(async (request, response) => {
          const current = requireAny(response, [keys.confirm]);
          const id = param(request, "eventId");
          const event =
            action === "confirm"
              ? await service.confirmEvent(current, id)
              : await service.cancelEvent(current, id);
          response.json({ data: serializeEvent(event) });
        }),
      );
    }

    router.get(
      `${base}/:eventId/checklist`,
      authenticate,
      validateRequest({ params: eventParams }),
      resolve,
      route(async (request, response) => {
        const current = requireAny(response, [keys.read]);
        const items = await service.listChecklist(current, param(request, "eventId"));
        response.json({ data: items.map(serializeItem) });
      }),
    );

    router.post(
      `${base}/:eventId/checklist`,
      authenticate,
      csrf,
      validateRequest({ params: eventParams, body: checklistBody }),
      resolve,
      route(async (request, response) => {
        const current = requireAny(response, [keys.manage]);
        const item = await service.addChecklistItem(
          current,
          param(request, "eventId"),
          checklistBody.parse(request.body),
        );
        response.status(201).json({ data: serializeItem(item) });
      }),
    );

    router.patch(
      `${base}/:eventId/checklist/:itemId`,
      authenticate,
      csrf,
      validateRequest({ params: itemParams, body: checklistPatch }),
      resolve,
      route(async (request, response) => {
        const current = requireAny(response, [keys.manage]);
        const item = await service.updateChecklistItem(
          current,
          param(request, "eventId"),
          param(request, "itemId"),
          checklistPatch.parse(request.body),
        );
        response.json({ data: serializeItem(item) });
      }),
    );
  }

  return router;
}

/**
 * Resolves the caller's exact scope: school-wide grants for school routes (an unknown or
 * inaccessible school is 404), or grants on the exact branch for branch routes (403 without one).
 */
function resolveScope(authService: AuthService, kind: "school" | "branch"): RequestHandler {
  return async (request, response, next) => {
    try {
      const auth = response.locals.auth;
      if (!auth) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      const schoolId = param(request, "schoolId");
      const requestId = response.getHeader("x-request-id")?.toString() ?? "unknown";
      if (kind === "school") {
        const access = await authService.getSchoolAccess(auth.user.id, schoolId);
        response.locals.calendarScope = {
          schoolId,
          branchId: null,
          actorUserId: auth.user.id,
          requestId,
          permissions: access.permissions,
        };
      } else {
        const branchId = param(request, "branchId");
        const access = await authService.getBranchAccess(auth.user.id, schoolId, branchId);
        if (!access) throw new ApiError(403, "FORBIDDEN", "No grant for the requested branch.");
        response.locals.calendarScope = {
          schoolId,
          branchId,
          actorUserId: auth.user.id,
          requestId,
          permissions: access.permissions,
        };
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

function requireAny(response: Response, permissions: readonly string[]): CalendarScope {
  const scope = response.locals.calendarScope;
  if (!scope || !permissions.some((permission) => scope.permissions.includes(permission))) {
    throw new ApiError(403, "FORBIDDEN", "You do not have permission to perform this action.");
  }
  return scope;
}

function param(request: Request, key: string): string {
  const value = request.params[key];
  if (typeof value !== "string") throw new ApiError(400, "INVALID_ID", "A record ID is required.");
  return value;
}

function serializeEvent(event: CalendarEventRecord) {
  return {
    ...event,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}

function serializeItem(item: CalendarChecklistItemRecord) {
  return {
    ...item,
    completedAt: item.completedAt?.toISOString() ?? null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

function route(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}
