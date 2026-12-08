import {
  OPTIONAL_PORTAL_KEYS,
  type PortalKey,
  type PrismaClient,
  SCHOOL_PORTAL_CATALOGUE,
  isOptionalPortalKey,
} from "@elimara/database";
import { type Request, type RequestHandler, type Response, Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import { ApiError } from "../../http/errors/api-error.js";
import { validateRequest } from "../../http/middleware/validate-request.js";
import {
  requireAuthentication,
  requireCsrf,
  requirePlatformPermission,
  requireSchoolMembership,
} from "../identity/auth-middleware.js";
import type { AuthService } from "../identity/auth-service.js";
import {
  recordPortalOverride,
  resolveAllPortalEntitlements,
} from "./portal-entitlements-service.js";

const schoolParamsSchema = z.object({ schoolId: z.uuid() }).strict();
const portalParamsSchema = z.object({ schoolId: z.uuid(), portalKey: z.string() }).strict();
const optionalPortalChangeSchema = z
  .object({
    enabled: z.boolean(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

type AsyncHandler = (request: Request, response: Response) => Promise<void>;

function endpoint(handler: AsyncHandler): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function requestIdOf(response: Response): string | undefined {
  const value = response.getHeader("x-request-id")?.toString();
  // The override table stores request IDs as UUIDs; anything else is kept in the audit only.
  return value && z.uuid().safeParse(value).success ? value : undefined;
}

/**
 * Optional (per-school provisioned) portals, e.g. Registrar / Student Records.
 *
 * Reuses the Phase 1 entitlement architecture: resolution via `resolveAllPortalEntitlements`
 * and changes recorded as immutable GRANT/DENY rows in `school_portal_entitlement_overrides`.
 * Only optional portals can be changed here, so standard portals such as FINANCE are never
 * affected by enabling or disabling Registrar.
 */
export function createPortalEntitlementsRouter(
  authService: AuthService,
  config: AppConfig,
  prisma: PrismaClient,
): Router {
  const router = Router();
  const authenticate = requireAuthentication(authService, config);

  /**
   * School members: which optional portals this school has. Presentation only; portal routes
   * and API requests remain server-authorized. Fails closed (all disabled) on resolution errors.
   */
  router.get(
    "/schools/:schoolId/portal-entitlements",
    authenticate,
    validateRequest({ params: schoolParamsSchema }),
    requireSchoolMembership(authService),
    endpoint(async (request, response) => {
      const { schoolId } = schoolParamsSchema.parse(request.params);
      let resolved: Awaited<ReturnType<typeof resolveAllPortalEntitlements>> | null = null;
      try {
        resolved = await resolveAllPortalEntitlements(schoolId, prisma);
      } catch {
        resolved = null;
      }
      response.json({
        data: {
          schoolId,
          optionalPortals: OPTIONAL_PORTAL_KEYS.map((key) => ({
            key,
            enabled: resolved?.[key]?.enabled === true,
          })),
        },
      });
    }),
  );

  /** Superadmin: optional portal state for a school, with the resolution source. */
  router.get(
    "/platform/schools/:schoolId/portal-entitlements",
    authenticate,
    requirePlatformPermission(authService, "platform.schools.read"),
    validateRequest({ params: schoolParamsSchema }),
    endpoint(async (request, response) => {
      const { schoolId } = schoolParamsSchema.parse(request.params);
      await requireSchool(prisma, schoolId);
      const resolved = await resolveAllPortalEntitlements(schoolId, prisma);
      response.json({ data: { schoolId, optionalPortals: describe(resolved) } });
    }),
  );

  /** Superadmin: enable or disable an optional portal for one school. */
  router.put(
    "/platform/schools/:schoolId/portal-entitlements/:portalKey",
    authenticate,
    requireCsrf(config),
    requirePlatformPermission(authService, "platform.schools.update"),
    validateRequest({ params: portalParamsSchema, body: optionalPortalChangeSchema }),
    endpoint(async (request, response) => {
      const { schoolId, portalKey } = portalParamsSchema.parse(request.params);
      const body = optionalPortalChangeSchema.parse(request.body);
      if (!isOptionalPortalKey(portalKey)) {
        throw new ApiError(
          404,
          "NOT_FOUND",
          "Only optional portals can be provisioned per school.",
        );
      }
      const auth = response.locals.auth;
      if (!auth) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      await requireSchool(prisma, schoolId);

      const requestId = requestIdOf(response);
      const action = body.enabled ? "GRANT" : "DENY";
      await prisma.$transaction(async (transaction) => {
        const override = await recordPortalOverride(
          { schoolId, portalKey, action, createdByUserId: auth.user.id, requestId },
          transaction as unknown as PrismaClient,
        );
        await transaction.securityAuditEvent.create({
          data: {
            actorUserId: auth.user.id,
            eventType: "PLATFORM_SCHOOL_PORTAL_ENTITLEMENT_CHANGED",
            outcome: "SUCCESS",
            requestId: response.getHeader("x-request-id")?.toString() ?? null,
            metadata: {
              schoolId,
              portalKey,
              action,
              overrideId: override.id,
              reason: body.reason,
            },
          },
        });
      });

      const resolved = await resolveAllPortalEntitlements(schoolId, prisma);
      response.json({ data: { schoolId, optionalPortals: describe(resolved) } });
    }),
  );

  return router;
}

async function requireSchool(prisma: PrismaClient, schoolId: string): Promise<void> {
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true } });
  if (!school) throw new ApiError(404, "NOT_FOUND", "School was not found.");
}

function describe(
  resolved: Awaited<ReturnType<typeof resolveAllPortalEntitlements>>,
): Array<{ key: PortalKey; displayName: string; enabled: boolean; source: string }> {
  return OPTIONAL_PORTAL_KEYS.map((key) => ({
    key,
    displayName: SCHOOL_PORTAL_CATALOGUE[key].displayName,
    enabled: resolved[key]?.enabled === true,
    source: resolved[key]?.source ?? "PLAN_NOT_FOUND",
  }));
}
