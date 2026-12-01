import { SUBSCRIPTION_POLICY_LIMITS, SUBSCRIPTION_TERM_LIMITS } from "@elimara/database";
import { type Request, type RequestHandler, type Response, Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import { ApiError } from "../../http/errors/api-error.js";
import { validateRequest } from "../../http/middleware/validate-request.js";
import type { PlatformPermission } from "../authorization/platform-permissions.js";
import {
  requireAuthentication,
  requireCsrf,
  requirePlatformAdminsRead,
  requirePlatformAuditRead,
  requirePlatformPermission,
} from "../identity/auth-middleware.js";
import type { AuthService } from "../identity/auth-service.js";
import type {
  PlatformAdminRequestContext,
  PlatformAdminService,
} from "./platform-admin-service.js";

const idParamsSchema = z.object({ id: z.uuid() }).strict();
const schoolParamsSchema = z.object({ schoolId: z.uuid() }).strict();
const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  search: z.string().trim().min(1).max(100).optional(),
});
const directoryQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  })
  .strict();
const schoolListQuerySchema = pageQuerySchema.extend({
  status: z.enum(["ACTIVE", "PAUSED", "SUSPENDED", "CLOSED"]).optional(),
});
const regulatoryRegistrationSchema = z
  .object({
    registrationNumber: z.string().trim().min(1).max(120).nullable().optional(),
    status: z.enum(["REGISTERED", "PENDING", "NOT_REGISTERED"]).nullable().optional(),
    issuingAuthority: z.string().trim().min(1).max(160).nullable().optional(),
    certificateType: z.string().trim().min(1).max(120).nullable().optional(),
    certificateIssueDate: z.iso.date().nullable().optional(),
    certificateExpiryDate: z.iso.date().nullable().optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (
      input.certificateIssueDate &&
      input.certificateExpiryDate &&
      input.certificateExpiryDate < input.certificateIssueDate
    ) {
      context.addIssue({
        code: "custom",
        message: "Certificate expiry date cannot be before its issue date.",
        path: ["certificateExpiryDate"],
      });
    }
  });
const planListQuerySchema = pageQuerySchema.extend({
  active: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});
const createSchoolSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    contactEmail: z.email().max(320).optional(),
    contactPhone: z.string().trim().min(7).max(40).optional(),
    planId: z.uuid(),
    registration: z
      .object({
        ownership: z.enum(["PUBLIC", "PRIVATE"]).nullable().optional(),
        schoolType: z.enum(["DAY", "BOARDING", "MIXED"]).nullable().optional(),
        county: z.string().trim().min(1).max(100).nullable().optional(),
        subCounty: z.string().trim().min(1).max(100).nullable().optional(),
        physicalLocation: z.string().trim().min(1).max(500).nullable().optional(),
        ownerOrSponsor: z.string().trim().min(1).max(200).nullable().optional(),
        headteacherFullName: z.string().trim().min(1).max(200).nullable().optional(),
        headteacherPhone: z.string().trim().min(7).max(40).nullable().optional(),
        headteacherEmail: z.email().max(320).nullable().optional(),
        curriculum: z.string().trim().min(1).max(120).nullable().optional(),
        approximateLearnerCount: z.number().int().nonnegative().nullable().optional(),
        approximateTeacherCount: z.number().int().nonnegative().nullable().optional(),
        approximateNonTeachingCount: z.number().int().nonnegative().nullable().optional(),
        primaryContactPerson: z.string().trim().min(1).max(200).nullable().optional(),
        primaryContactPhone: z.string().trim().min(7).max(40).nullable().optional(),
        regulatory: regulatoryRegistrationSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
const registrationDraftSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    contactEmail: z.email().max(320).nullable().optional(),
    contactPhone: z.string().trim().min(7).max(40).nullable().optional(),
    registration: createSchoolSchema.shape.registration.unwrap().partial(),
  })
  .strict()
  .refine(
    (input) =>
      Object.keys(input).some((key) => key !== "registration") ||
      Object.keys(input.registration).length > 0,
    "Provide at least one field to update.",
  );
const reviewRegistrationSchema = z
  .object({
    action: z.enum(["START_REVIEW", "REQUEST_CHANGES", "APPROVE", "REJECT"]),
    comments: z.string().trim().max(4000).optional(),
    reason: z.string().trim().max(4000).optional(),
  })
  .strict();
const checklistResultSchema = z
  .object({
    outcome: z.enum(["PENDING", "VERIFIED", "NOT_VERIFIED", "NOT_APPLICABLE"]),
    comments: z.string().trim().max(4000).optional(),
    reason: z.string().trim().max(4000).optional(),
  })
  .strict();
const regulatoryVerificationSchema = z
  .object({
    outcome: z.enum(["VERIFIED", "DISCREPANCY"]),
    comments: z.string().trim().max(4000).nullable().optional(),
  })
  .strict();
const checklistParamsSchema = z
  .object({ schoolId: z.uuid(), itemKey: z.string().min(1).max(80) })
  .strict();
const updateSchoolSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    contactEmail: z.email().max(320).nullable().optional(),
    contactPhone: z.string().trim().min(7).max(40).nullable().optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, "Provide at least one field to update.");
const statusSchema = z
  .object({
    status: z.enum(["ACTIVE", "PAUSED", "SUSPENDED", "CLOSED"]),
    reason: z.string().trim().min(1).max(500),
    confirmed: z.boolean().optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.status !== "CLOSED" && input.confirmed !== undefined) {
      context.addIssue({
        code: "custom",
        message: "Closure confirmation is only valid when closing a school.",
        path: ["confirmed"],
      });
    }
  });
const entitlementSchema = z
  .record(
    z.string().regex(/^[a-z][a-z0-9_.-]{0,79}$/),
    z.union([z.boolean(), z.number().finite().nonnegative(), z.string().max(250)]),
  )
  .refine((value) => Object.keys(value).length <= 100, "At most 100 entitlements are allowed.");
/** TD-5: a plan's subscription term in whole days; null makes the plan open-ended. */
const termLengthSchema = z
  .number()
  .int()
  .min(SUBSCRIPTION_TERM_LIMITS.minDays)
  .max(SUBSCRIPTION_TERM_LIMITS.maxDays)
  .nullable();
const reminderOffsetsSchema = (maximum: number) =>
  z
    .array(z.number().int().min(1).max(maximum))
    .max(SUBSCRIPTION_POLICY_LIMITS.maxReminderOffsets)
    .refine((values) => new Set(values).size === values.length, "Reminder days must be unique.");
const subscriptionPolicySchema = z
  .object({
    gracePeriodDays: z.number().int().min(0).max(SUBSCRIPTION_POLICY_LIMITS.maxGracePeriodDays),
    reminderDaysBeforeExpiry: reminderOffsetsSchema(SUBSCRIPTION_POLICY_LIMITS.maxDaysBeforeExpiry),
    remindOnExpiryDay: z.boolean(),
    graceReminderIntervalDays: z
      .number()
      .int()
      .min(1)
      .max(SUBSCRIPTION_POLICY_LIMITS.maxGraceReminderIntervalDays)
      .nullable(),
    reminderDaysBeforeGraceEnd: reminderOffsetsSchema(
      SUBSCRIPTION_POLICY_LIMITS.maxDaysBeforeGraceEnd,
    ),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.gracePeriodDays === 0 && input.graceReminderIntervalDays !== null) {
      context.addIssue({
        code: "custom",
        message: "Grace reminders need a grace period.",
        path: ["graceReminderIntervalDays"],
      });
    }
    if (input.gracePeriodDays === 0 && input.reminderDaysBeforeGraceEnd.length > 0) {
      context.addIssue({
        code: "custom",
        message: "Grace reminders need a grace period.",
        path: ["reminderDaysBeforeGraceEnd"],
      });
    }
    if (input.reminderDaysBeforeGraceEnd.some((days) => days >= input.gracePeriodDays)) {
      context.addIssue({
        code: "custom",
        message: "Reminders before the grace period ends must fall within the grace period.",
        path: ["reminderDaysBeforeGraceEnd"],
      });
    }
  });
const phoneSchema = z
  .string()
  .trim()
  .min(7)
  .max(40)
  .regex(/^\+?[0-9 ()-]+$/, "Use digits, spaces, brackets, hyphens and an optional leading +.");
const accountProfileSchema = z
  .object({
    contactPhone: phoneSchema.nullable().optional(),
    themePreference: z.enum(["LIGHT", "DARK", "SYSTEM"]).nullable().optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, "Provide at least one field to update.");
const supportContactsSchema = z
  .object({
    supportEmail: z.email().max(320).nullable(),
    supportPhone: phoneSchema.nullable(),
    supportUrl: z
      .url({ protocol: /^https$/ })
      .max(500)
      .nullable(),
    supportHours: z.string().trim().min(1).max(200).nullable(),
  })
  .strict();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");
const recordPaymentSchema = z
  .object({
    schoolId: z.uuid(),
    subscriptionId: z.uuid().nullable().optional(),
    amountMinor: z.number().int().min(1).max(2_000_000_000),
    currency: z.string().regex(/^[A-Z]{3}$/, "Use a 3-letter ISO currency code."),
    receivedOn: isoDate,
    reference: z.string().trim().min(1).max(120),
  })
  .strict()
  .refine((input) => new Date(`${input.receivedOn}T00:00:00.000Z`).getTime() <= Date.now(), {
    message: "The received date cannot be in the future.",
    path: ["receivedOn"],
  });
const voidPaymentSchema = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
const paymentListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    schoolId: z.uuid().optional(),
    includeVoided: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
  })
  .strict();
const revenueQuerySchema = z
  .object({ months: z.coerce.number().int().min(1).max(36).default(12) })
  .strict();
const auditQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    search: z.string().trim().min(1).max(100).optional(),
    eventType: z
      .string()
      .regex(/^[A-Z][A-Z0-9_]{0,99}$/)
      .optional(),
    outcome: z
      .string()
      .regex(/^[A-Z_]{1,40}$/)
      .optional(),
    actorUserId: z.uuid().optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .strict();
const paymentParamsSchema = z.object({ paymentId: z.uuid() });
const createPlanSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Z0-9][A-Z0-9_-]{1,79}$/),
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(1000).optional(),
    entitlements: entitlementSchema,
    termLengthDays: termLengthSchema.optional(),
  })
  .strict();
const updatePlanSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Z0-9][A-Z0-9_-]{1,79}$/)
      .optional(),
    name: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    entitlements: entitlementSchema.optional(),
    termLengthDays: termLengthSchema.optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, "Provide at least one field to update.");
const assignPlanSchema = z.object({ planId: z.uuid() }).strict();
const mfaEnrollmentSchema = z.object({ password: z.string().min(1).max(1024) }).strict();
const mfaCodeSchema = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();

export function createPlatformAdminRouter(
  service: PlatformAdminService,
  authService: AuthService,
  config: AppConfig,
): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    next();
  });
  const authenticate = requireAuthentication(authService, config);
  const protectedRoute = (permission: PlatformPermission) => [
    authenticate,
    requirePlatformPermission(authService, permission),
  ];
  const writeRoute = (permission: PlatformPermission) => [
    authenticate,
    requireCsrf(config),
    requirePlatformPermission(authService, permission),
  ];

  router.post(
    "/platform/mfa/enrollment",
    authenticate,
    requireCsrf(config),
    requirePlatformPermission(authService, "platform.mfa.self.enroll", false),
    validateRequest({ body: mfaEnrollmentSchema }),
    endpoint(async (request, response) => {
      const body = mfaEnrollmentSchema.parse(request.body);
      const result = await service.startTotpEnrollment(
        platformContext(request, response),
        body.password,
      );
      response.setHeader("Cache-Control", "no-store");
      response.status(201).json({ data: result });
    }),
  );

  router.get(
    "/platform/mfa/status",
    authenticate,
    requirePlatformPermission(authService, "platform.mfa.self.read", false),
    endpoint(async (request, response) => {
      response.json({ data: await service.getTotpStatus(platformContext(request, response)) });
    }),
  );

  router.post(
    "/platform/mfa/enrollment/confirm",
    authenticate,
    requireCsrf(config),
    requirePlatformPermission(authService, "platform.mfa.self.verify", false),
    validateRequest({ body: mfaCodeSchema }),
    endpoint(async (request, response) => {
      await service.completeTotpEnrollment(
        platformContext(request, response),
        mfaCodeSchema.parse(request.body).code,
      );
      response.status(204).end();
    }),
  );

  router.post(
    "/platform/mfa/verify",
    authenticate,
    requireCsrf(config),
    requirePlatformPermission(authService, "platform.mfa.self.verify", false),
    validateRequest({ body: mfaCodeSchema }),
    endpoint(async (request, response) => {
      await service.verifyTotp(
        platformContext(request, response),
        mfaCodeSchema.parse(request.body).code,
      );
      response.status(204).end();
    }),
  );

  router.get(
    "/platform/summary",
    ...protectedRoute("platform.overview.read"),
    endpoint(async (request, response) => {
      response.json({ data: await service.getSummary(platformContext(request, response)) });
    }),
  );

  router.get(
    "/platform/admins",
    authenticate,
    requirePlatformAdminsRead(authService),
    validateRequest({ query: directoryQuerySchema }),
    endpoint(async (request, response) => {
      const query = directoryQuerySchema.parse(request.query);
      const page = await service.listPlatformAdmins(platformContext(request, response), query);
      response.json({
        data: page.items,
        meta: { limit: query.limit, offset: query.offset, total: page.total },
      });
    }),
  );

  router.get(
    "/platform/schools",
    ...protectedRoute("platform.schools.read"),
    validateRequest({ query: schoolListQuerySchema }),
    endpoint(async (request, response) => {
      const query = schoolListQuerySchema.parse(request.query);
      const page = await service.listSchools(platformContext(request, response), query);
      response.json({
        data: page.items,
        meta: { limit: query.limit, offset: query.offset, total: page.total },
      });
    }),
  );

  router.post(
    "/platform/schools",
    ...writeRoute("platform.schools.create"),
    requirePlatformPermission(authService, "platform.subscriptions.assign"),
    validateRequest({ body: createSchoolSchema }),
    endpoint(async (request, response) => {
      const school = await service.createSchool(
        platformContext(request, response),
        createSchoolSchema.parse(request.body),
      );
      response.status(201).json({ data: school });
    }),
  );

  router.get(
    "/platform/schools/:schoolId/registration",
    ...protectedRoute("platform.schools.read"),
    validateRequest({ params: schoolParamsSchema }),
    endpoint(async (request, response) => {
      response.json({
        data: await service.getSchoolRegistration(
          platformContext(request, response),
          schoolId(request),
        ),
      });
    }),
  );

  router.patch(
    "/platform/schools/:schoolId/registration",
    ...writeRoute("platform.schools.update"),
    validateRequest({ params: schoolParamsSchema, body: registrationDraftSchema }),
    endpoint(async (request, response) => {
      response.json({
        data: await service.updateSchoolRegistrationDraft(platformContext(request, response), {
          ...registrationDraftSchema.parse(request.body),
          schoolId: schoolId(request),
        }),
      });
    }),
  );

  router.post(
    "/platform/schools/:schoolId/registration/submit",
    ...writeRoute("platform.schools.update"),
    validateRequest({ params: schoolParamsSchema }),
    endpoint(async (request, response) => {
      response.json({
        data: await service.submitSchoolRegistration(
          platformContext(request, response),
          schoolId(request),
        ),
      });
    }),
  );

  router.post(
    "/platform/schools/:schoolId/registration/review",
    ...writeRoute("platform.schools.update"),
    validateRequest({ params: schoolParamsSchema, body: reviewRegistrationSchema }),
    endpoint(async (request, response) => {
      response.json({
        data: await service.reviewSchoolRegistration(platformContext(request, response), {
          ...reviewRegistrationSchema.parse(request.body),
          schoolId: schoolId(request),
        }),
      });
    }),
  );

  router.put(
    "/platform/schools/:schoolId/registration/checklist/:itemKey",
    ...writeRoute("platform.schools.update"),
    validateRequest({ params: checklistParamsSchema, body: checklistResultSchema }),
    endpoint(async (request, response) => {
      const params = checklistParamsSchema.parse(request.params);
      response.json({
        data: await service.updateSchoolRegistrationChecklist(platformContext(request, response), {
          ...checklistResultSchema.parse(request.body),
          schoolId: params.schoolId,
          itemKey: params.itemKey,
        }),
      });
    }),
  );

  router.put(
    "/platform/schools/:schoolId/registration/regulatory-verification",
    ...writeRoute("platform.schools.update"),
    validateRequest({ params: schoolParamsSchema, body: regulatoryVerificationSchema }),
    endpoint(async (request, response) => {
      response.json({
        data: await service.updateSchoolRegulatoryVerification(platformContext(request, response), {
          ...regulatoryVerificationSchema.parse(request.body),
          schoolId: schoolId(request),
        }),
      });
    }),
  );

  router.get(
    "/platform/schools/:schoolId",
    ...protectedRoute("platform.schools.read"),
    validateRequest({ params: schoolParamsSchema }),
    endpoint(async (request, response) => {
      response.json({
        data: await service.getSchool(platformContext(request, response), schoolId(request)),
      });
    }),
  );

  router.patch(
    "/platform/schools/:schoolId",
    ...writeRoute("platform.schools.update"),
    validateRequest({ params: schoolParamsSchema, body: updateSchoolSchema }),
    endpoint(async (request, response) => {
      const school = await service.updateSchool(platformContext(request, response), {
        ...updateSchoolSchema.parse(request.body),
        schoolId: schoolId(request),
      });
      response.json({ data: school });
    }),
  );

  router.patch(
    "/platform/schools/:schoolId/status",
    ...writeRoute("platform.schools.status.change"),
    validateRequest({ params: schoolParamsSchema }),
    (request, _response, next) => {
      if (
        typeof request.body === "object" &&
        request.body !== null &&
        "status" in request.body &&
        request.body.status === "CLOSED"
      ) {
        next(
          new ApiError(
            409,
            "INVALID_TRANSITION",
            "School closure and reopening are unavailable in Milestone 1.",
          ),
        );
        return;
      }
      next();
    },
    validateRequest({ body: statusSchema }),
    endpoint(async (request, response) => {
      const body = statusSchema.parse(request.body);
      const school = await service.changeSchoolStatus(platformContext(request, response), {
        schoolId: schoolId(request),
        status: body.status,
        reason: body.reason,
      });
      response.json({ data: school });
    }),
  );

  router.post(
    "/platform/schools/:schoolId/reopen",
    ...writeRoute("platform.schools.status.change"),
    validateRequest({ params: schoolParamsSchema }),
    endpoint(async () => {
      throw new ApiError(
        409,
        "INVALID_TRANSITION",
        "School closure and reopening are unavailable in Milestone 1.",
      );
    }),
  );

  router.get(
    "/platform/plans",
    ...protectedRoute("platform.plans.read"),
    validateRequest({ query: planListQuerySchema }),
    endpoint(async (request, response) => {
      const query = planListQuerySchema.parse(request.query);
      const page = await service.listPlans(platformContext(request, response), query);
      response.json({
        data: page.items,
        meta: { limit: query.limit, offset: query.offset, total: page.total },
      });
    }),
  );

  router.post(
    "/platform/plans",
    ...writeRoute("platform.plans.create"),
    validateRequest({ body: createPlanSchema }),
    endpoint(async (request, response) => {
      const plan = await service.createPlan(
        platformContext(request, response),
        createPlanSchema.parse(request.body),
      );
      response.status(201).json({ data: plan });
    }),
  );

  router.get(
    "/platform/plans/:id",
    ...protectedRoute("platform.plans.read"),
    validateRequest({ params: idParamsSchema }),
    endpoint(async (request, response) => {
      response.json({
        data: await service.getPlan(platformContext(request, response), planId(request)),
      });
    }),
  );

  router.patch(
    "/platform/plans/:id",
    authenticate,
    requireCsrf(config),
    (request, response, next) => {
      const permission =
        typeof request.body === "object" &&
        request.body !== null &&
        "active" in request.body &&
        request.body.active === false
          ? "platform.plans.deactivate"
          : "platform.plans.update";
      requirePlatformPermission(authService, permission)(request, response, next);
    },
    validateRequest({ params: idParamsSchema, body: updatePlanSchema }),
    endpoint(async (request, response) => {
      const plan = await service.updatePlan(platformContext(request, response), {
        ...updatePlanSchema.parse(request.body),
        planId: planId(request),
      });
      response.json({ data: plan });
    }),
  );

  router.get(
    "/platform/schools/:schoolId/subscriptions",
    ...protectedRoute("platform.subscriptions.read"),
    validateRequest({ params: schoolParamsSchema, query: pageQuerySchema }),
    endpoint(async (request, response) => {
      const query = pageQuerySchema.parse(request.query);
      const page = await service.listSubscriptions(
        platformContext(request, response),
        schoolId(request),
        query,
      );
      response.json({
        data: page.items,
        meta: { limit: query.limit, offset: query.offset, total: page.total },
      });
    }),
  );

  router.put(
    "/platform/schools/:schoolId/subscription",
    ...writeRoute("platform.subscriptions.assign"),
    validateRequest({ params: schoolParamsSchema, body: assignPlanSchema }),
    endpoint(async (request, response) => {
      const subscription = await service.assignPlan(platformContext(request, response), {
        schoolId: schoolId(request),
        planId: assignPlanSchema.parse(request.body).planId,
      });
      response.json({ data: subscription });
    }),
  );

  router.post(
    "/platform/schools/:schoolId/subscription/renew",
    ...writeRoute("platform.subscriptions.assign"),
    validateRequest({ params: schoolParamsSchema }),
    endpoint(async (request, response) => {
      const subscription = await service.renewSubscription(platformContext(request, response), {
        schoolId: schoolId(request),
      });
      response.json({ data: subscription });
    }),
  );

  router.get(
    "/platform/subscription-policy",
    ...protectedRoute("platform.subscriptions.read"),
    endpoint(async (request, response) => {
      const policy = await service.getSubscriptionPolicy(platformContext(request, response));
      response.json({ data: policy });
    }),
  );

  router.put(
    "/platform/subscription-policy",
    ...writeRoute("platform.plans.update"),
    validateRequest({ body: subscriptionPolicySchema }),
    endpoint(async (request, response) => {
      const policy = await service.updateSubscriptionPolicy(
        platformContext(request, response),
        subscriptionPolicySchema.parse(request.body),
      );
      response.json({ data: policy });
    }),
  );

  router.post(
    "/platform/schools/:schoolId/subscription/end",
    ...writeRoute("platform.subscriptions.end"),
    validateRequest({ params: schoolParamsSchema }),
    endpoint(async (request, response) => {
      await service.endSubscription(platformContext(request, response), {
        schoolId: schoolId(request),
      });
      response.status(204).end();
    }),
  );

  router.get(
    "/platform/me/profile",
    authenticate,
    requirePlatformPermission(authService, "platform.profile.self.read", false),
    endpoint(async (request, response) => {
      response.json({ data: await service.getAccountProfile(platformContext(request, response)) });
    }),
  );

  router.patch(
    "/platform/me/profile",
    ...writeRoute("platform.profile.self.update"),
    validateRequest({ body: accountProfileSchema }),
    endpoint(async (request, response) => {
      const profile = await service.updateAccountProfile(
        platformContext(request, response),
        accountProfileSchema.parse(request.body),
      );
      response.json({ data: profile });
    }),
  );

  router.get(
    "/platform/support-contacts",
    ...protectedRoute("platform.settings.support.read"),
    endpoint(async (request, response) => {
      response.json({ data: await service.getSupportContacts(platformContext(request, response)) });
    }),
  );

  router.put(
    "/platform/support-contacts",
    ...writeRoute("platform.settings.support.update"),
    validateRequest({ body: supportContactsSchema }),
    endpoint(async (request, response) => {
      const contacts = await service.updateSupportContacts(
        platformContext(request, response),
        supportContactsSchema.parse(request.body),
      );
      response.json({ data: contacts });
    }),
  );

  router.get(
    "/platform/payments",
    ...protectedRoute("platform.payments.read"),
    validateRequest({ query: paymentListQuerySchema }),
    endpoint(async (request, response) => {
      const query = paymentListQuerySchema.parse(request.query);
      const page = await service.listPayments(platformContext(request, response), query);
      response.json({
        data: page.items,
        meta: { limit: query.limit, offset: query.offset, total: page.total },
      });
    }),
  );

  router.post(
    "/platform/payments",
    ...writeRoute("platform.payments.record"),
    validateRequest({ body: recordPaymentSchema }),
    endpoint(async (request, response) => {
      const payment = await service.recordPayment(
        platformContext(request, response),
        recordPaymentSchema.parse(request.body),
      );
      response.status(201).json({ data: payment });
    }),
  );

  router.post(
    "/platform/payments/:paymentId/void",
    ...writeRoute("platform.payments.record"),
    validateRequest({ params: paymentParamsSchema, body: voidPaymentSchema }),
    endpoint(async (request, response) => {
      const payment = await service.voidPayment(platformContext(request, response), {
        paymentId: paymentParamsSchema.parse(request.params).paymentId,
        reason: voidPaymentSchema.parse(request.body).reason,
      });
      response.json({ data: payment });
    }),
  );

  router.get(
    "/platform/revenue",
    ...protectedRoute("platform.payments.read"),
    validateRequest({ query: revenueQuerySchema }),
    endpoint(async (request, response) => {
      const { months } = revenueQuerySchema.parse(request.query);
      response.json({
        data: await service.getRevenueByMonth(platformContext(request, response), months),
      });
    }),
  );

  router.get(
    "/platform/audit-events",
    authenticate,
    requirePlatformAuditRead(authService),
    validateRequest({ query: auditQuerySchema }),
    endpoint(async (request, response) => {
      const { from, to, ...rest } = auditQuerySchema.parse(request.query);
      const query = {
        ...rest,
        occurredFrom: from ? new Date(`${from}T00:00:00.000Z`) : undefined,
        occurredBefore: to
          ? new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86_400_000)
          : undefined,
      };
      const page = await service.listAuditEvents(platformContext(request, response), query);
      response.json({
        data: page.items,
        meta: { limit: query.limit, offset: query.offset, total: page.total },
      });
    }),
  );

  return router;
}

type AsyncHandler = (request: Request, response: Response) => Promise<void>;

function endpoint(handler: AsyncHandler): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function authenticated(response: Response) {
  const auth = response.locals.auth;
  if (!auth) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
  return auth;
}

function platformContext(request: Request, response: Response): PlatformAdminRequestContext {
  return {
    authenticatedSession: authenticated(response),
    requestId: requestId(response),
    address: request.ip || "unknown",
  };
}

function schoolId(request: Request): string {
  const value = request.params["schoolId"];
  if (typeof value !== "string") throw new ApiError(400, "INVALID_SCHOOL", "Invalid school ID.");
  return value;
}

function planId(request: Request): string {
  const value = request.params["id"];
  if (typeof value !== "string") throw new ApiError(400, "INVALID_PLAN", "Invalid plan ID.");
  return value;
}

function requestId(response: Response): string {
  return response.getHeader("x-request-id")?.toString() ?? "unknown";
}
