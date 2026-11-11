import type { Request, RequestHandler, Response } from "express";
import { Router } from "express";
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
import type { AdmissionsService } from "./admissions-service.js";

const permissions = {
  applicationRead: "admissions.application.read",
  applicationCreate: "admissions.application.create",
  applicationReview: "admissions.application.review",
  applicationAdmit: "admissions.application.admit",
  studentRead: "students.profile.read",
  studentUpdate: "students.profile.update",
  studentStatus: "students.profile.status",
  guardianRead: "guardians.profile.read",
  guardianManage: "guardians.profile.manage",
  studentGuardianManage: "students.guardian.manage",
  placementManage: "students.placement.manage",
  transferRead: "students.transfer.read",
  transferInternalInitiate: "students.transfer.internal.initiate",
  transferInternalReview: "students.transfer.internal.review",
  transferOutgoingInitiate: "students.transfer.outgoing.initiate",
  transferOutgoingReview: "students.transfer.outgoing.review",
  transferIncomingReview: "students.transfer.incoming.review",
  transferComplete: "students.transfer.complete",
  transferCancel: "students.transfer.cancel",
} as const;

const schoolParamsSchema = z.object({ schoolId: z.uuid() }).strict();
const recordParamsSchema = schoolParamsSchema.extend({ id: z.uuid() }).strict();
const branchParamsSchema = schoolParamsSchema.extend({ branchId: z.uuid() }).strict();
const guardianParamsSchema = schoolParamsSchema.extend({ guardianId: z.uuid() }).strict();
const studentGuardianParamsSchema = schoolParamsSchema
  .extend({
    id: z.uuid(),
    guardianId: z.uuid(),
  })
  .strict();

const existingGuardianSchema = z
  .object({
    existingGuardianId: z.uuid(),
    relationship: z.string().trim().min(1).max(60),
    authorizedAccess: z.boolean(),
  })
  .strict();
const newGuardianSchema = z
  .object({
    givenName: z.string().trim().min(1).max(100),
    middleName: z.string().trim().min(1).max(100).nullable().optional(),
    familyName: z.string().trim().min(1).max(100),
    email: z.email().max(320).nullable().optional(),
    phone: z.string().trim().min(7).max(40).nullable().optional(),
    relationship: z.string().trim().min(1).max(60),
    authorizedAccess: z.boolean(),
  })
  .strict()
  .refine((value) => Boolean(value.email?.trim() || value.phone?.trim()), {
    message: "New guardians require at least one contact method.",
  });
const guardianSchema = z.union([existingGuardianSchema, newGuardianSchema]);

const personSchema = z.object({
  givenName: z.string().trim().min(1).max(100),
  middleName: z.string().trim().min(1).max(100).nullable().optional(),
  familyName: z.string().trim().min(1).max(100),
  dateOfBirth: z.iso.date().nullable().optional(),
  guardians: z.array(guardianSchema).min(1).max(10),
});

const applicationCreateSchema = personSchema.strict();
const applicationUpdateSchema = personSchema.strict();
const applicationListSchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    status: z
      .enum(["DRAFT", "SUBMITTED", "UNDER_REVIEW", "ACCEPTED", "REJECTED", "WITHDRAWN", "ADMITTED"])
      .optional(),
    q: z.string().trim().min(1).max(100).optional(),
    sortBy: z.enum(["createdAt", "updatedAt", "status"]).default("createdAt"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();
const transitionSchema = z
  .object({ transition: z.enum(["submit", "review", "accept", "reject", "withdraw"]) })
  .strict();
const admitSchema = z
  .object({
    academicYearId: z.uuid(),
    classId: z.uuid(),
    streamId: z.uuid().optional(),
  })
  .strict();

const studentListSchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    status: z.enum(["ACTIVE", "TRANSFERRED", "GRADUATED", "WITHDRAWN"]).optional(),
    q: z.string().trim().min(1).max(100).optional(),
    sortBy: z.enum(["admissionNumber", "familyName", "createdAt"]).default("admissionNumber"),
    sortOrder: z.enum(["asc", "desc"]).default("asc"),
  })
  .strict();
const studentUpdateSchema = z
  .object({
    givenName: z.string().trim().min(1).max(100).optional(),
    middleName: z.string().trim().min(1).max(100).nullable().optional(),
    familyName: z.string().trim().min(1).max(100).optional(),
    dateOfBirth: z.iso.date().nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");
const studentStatusSchema = z.object({ status: z.enum(["GRADUATED", "WITHDRAWN"]) }).strict();

const studentTransferListSchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    type: z.enum(["INTERNAL", "INTER_SCHOOL"]).optional(),
    status: z.enum(["PENDING", "APPROVED", "REJECTED", "COMPLETED", "CANCELLED"]).optional(),
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();
const internalTransferCreateSchema = z
  .object({
    studentId: z.uuid(),
    destinationBranchId: z.uuid().nullable().optional(),
    destinationAcademicYearId: z.uuid(),
    destinationClassId: z.uuid(),
    destinationStreamId: z.uuid().nullable().optional(),
    reason: z.string().trim().min(1).max(2000),
    effectiveDate: z.iso.date(),
  })
  .strict();
const outgoingTransferCreateSchema = z
  .object({
    studentId: z.uuid(),
    destinationSchoolId: z.uuid(),
    reason: z.string().trim().min(1).max(2000),
    effectiveDate: z.iso.date(),
  })
  .strict();
const transferSourceReviewSchema = z
  .object({
    action: z.enum(["approve", "reject"]),
    decisionReason: z.string().trim().min(1).max(2000).optional(),
  })
  .strict()
  .refine((value) => value.action !== "reject" || Boolean(value.decisionReason), {
    message: "A rejection reason is required.",
  });
const incomingTransferReviewSchema = z
  .object({
    action: z.enum(["accept", "reject"]),
    destinationBranchId: z.uuid().nullable().optional(),
    destinationAcademicYearId: z.uuid().optional(),
    destinationClassId: z.uuid().optional(),
    destinationStreamId: z.uuid().nullable().optional(),
    decisionReason: z.string().trim().min(1).max(2000).optional(),
  })
  .strict()
  .refine((value) => value.action !== "reject" || Boolean(value.decisionReason), {
    message: "A rejection reason is required.",
  })
  .refine(
    (value) =>
      value.action !== "accept" ||
      Boolean(value.destinationAcademicYearId && value.destinationClassId),
    { message: "A receiving academic year and class are required to accept." },
  );
const transferReasonSchema = z.object({ reason: z.string().trim().min(1).max(2000) }).strict();
const guardianListSchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    q: z.string().trim().min(1).max(100).optional(),
    sortBy: z.enum(["familyName", "createdAt"]).default("familyName"),
    sortOrder: z.enum(["asc", "desc"]).default("asc"),
  })
  .strict();
const historyQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  })
  .strict();
const guardianCreateSchema = z
  .object({
    givenName: z.string().trim().min(1).max(100),
    middleName: z.string().trim().min(1).max(100).nullable().optional(),
    familyName: z.string().trim().min(1).max(100),
    email: z.email().max(320).nullable().optional(),
    phone: z.string().trim().min(7).max(40).nullable().optional(),
  })
  .strict()
  .refine((value) => Boolean(value.email?.trim() || value.phone?.trim()), {
    message: "At least one contact method is required.",
  });
const guardianUpdateSchema = z
  .object({
    givenName: z.string().trim().min(1).max(100).optional(),
    middleName: z.string().trim().min(1).max(100).nullable().optional(),
    familyName: z.string().trim().min(1).max(100).optional(),
    email: z.email().max(320).nullable().optional(),
    phone: z.string().trim().min(7).max(40).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");
const studentGuardianUpdateSchema = z
  .object({
    relationship: z.string().trim().min(1).max(60).optional(),
    authorizedAccess: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");
const studentGuardianCreateSchema = z
  .object({
    guardianId: z.uuid(),
    relationship: z.string().trim().min(1).max(60),
    authorizedAccess: z.boolean(),
  })
  .strict();

export function createAdmissionsRouter(
  service: AdmissionsService,
  authService: AuthService,
  config: AppConfig,
): Router {
  const router = Router();
  const authenticate = requireAuthentication(authService, config);
  const csrf = requireCsrf(config);

  router.post(
    "/schools/:schoolId/admission-applications",
    authenticate,
    csrf,
    validateRequest({ params: schoolParamsSchema, body: applicationCreateSchema }),
    requireSchoolPermission(authService, permissions.applicationCreate),
    route(async (request, response) => {
      const key = request.get("Idempotency-Key");
      if (!key || key.length > 100) {
        throw new ApiError(400, "INVALID_IDEMPOTENCY_KEY", "A valid Idempotency-Key is required.");
      }
      const result = await service.createApplication({
        ...context(request, response),
        idempotencyKey: key,
        ...applicationCreateSchema.parse(request.body),
      });
      response.status(201).json({ data: serializeApplication(result) });
    }),
  );

  router.get(
    "/schools/:schoolId/admission-applications",
    authenticate,
    validateRequest({ params: schoolParamsSchema, query: applicationListSchema }),
    requireSchoolPermission(authService, permissions.applicationRead),
    route(async (request, response) => {
      const query = applicationListSchema.parse(request.query);
      const result = await service.listApplications(schoolId(request), {
        limit: query.limit,
        offset: query.offset,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        ...(query.status ? { status: query.status } : {}),
        ...(query.q ? { search: query.q } : {}),
      });
      response.json({
        data: result.items.map(serializeApplication),
        meta: pageMeta(query, result.total),
      });
    }),
  );

  router.get(
    "/schools/:schoolId/admission-applications/:id",
    authenticate,
    validateRequest({ params: recordParamsSchema }),
    requireSchoolPermission(authService, permissions.applicationRead),
    route(async (request, response) => {
      const application = await service.getApplication(schoolId(request), recordId(request));
      response.json({ data: serializeApplication(application) });
    }),
  );

  router.patch(
    "/schools/:schoolId/admission-applications/:id",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema, body: applicationUpdateSchema }),
    requireSchoolPermission(authService, permissions.applicationCreate),
    route(async (request, response) => {
      const result = await service.updateDraftApplication({
        ...context(request, response),
        id: recordId(request),
        ...applicationUpdateSchema.parse(request.body),
      });
      response.json({ data: serializeApplication(result) });
    }),
  );

  router.post(
    "/schools/:schoolId/admission-applications/:id/transitions",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema, body: transitionSchema }),
    transitionPermission(authService),
    route(async (request, response) => {
      const body = transitionSchema.parse(request.body);
      const result = await service.transitionApplication({
        ...context(request, response),
        id: recordId(request),
        transition: body.transition,
      });
      response.json({ data: serializeApplication(result) });
    }),
  );

  router.post(
    "/schools/:schoolId/admission-applications/:id/admit",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema, body: admitSchema }),
    requireSchoolPermission(authService, permissions.applicationAdmit),
    route(async (request, response) => {
      const result = await service.admitApplication({
        ...context(request, response),
        id: recordId(request),
        ...admitSchema.parse(request.body),
      });
      response.status(result.replayed ? 200 : 201).json({
        data: serializeStudent(result.student),
        meta: { replayed: result.replayed },
      });
    }),
  );

  registerStudentRoutes(router, service, authService, authenticate, csrf);
  registerStudentTransferRoutes(router, service, authService, authenticate, csrf);
  registerGuardianRoutes(router, service, authService, authenticate, csrf);
  return router;
}

function registerStudentRoutes(
  router: Router,
  service: AdmissionsService,
  authService: AuthService,
  authenticate: RequestHandler,
  csrf: RequestHandler,
) {
  router.get(
    "/schools/:schoolId/students",
    authenticate,
    validateRequest({ params: schoolParamsSchema, query: studentListSchema }),
    requireSchoolPermission(authService, permissions.studentRead),
    route(async (request, response) => {
      const query = studentListSchema.parse(request.query);
      const result = await service.listStudents(schoolId(request), {
        limit: query.limit,
        offset: query.offset,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        ...(query.status ? { status: query.status } : {}),
        ...(query.q ? { search: query.q } : {}),
      });
      response.json({
        data: result.items.map(serializeStudent),
        meta: pageMeta(query, result.total),
      });
    }),
  );

  router.get(
    "/schools/:schoolId/students/:id",
    authenticate,
    validateRequest({ params: recordParamsSchema }),
    requireSchoolPermission(authService, permissions.studentRead),
    route(async (request, response) => {
      const student = await service.getStudent(schoolId(request), recordId(request));
      response.json({ data: serializeStudent(student) });
    }),
  );

  router.patch(
    "/schools/:schoolId/students/:id",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema, body: studentUpdateSchema }),
    requireSchoolPermission(authService, permissions.studentUpdate),
    route(async (request, response) => {
      const student = await service.updateStudentProfile({
        ...context(request, response),
        id: recordId(request),
        ...studentUpdateSchema.parse(request.body),
      });
      response.json({ data: serializeStudent(student) });
    }),
  );

  router.post(
    "/schools/:schoolId/students/:id/status",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema, body: studentStatusSchema }),
    requireSchoolPermission(authService, permissions.studentStatus),
    route(async (request, response) => {
      const student = await service.changeStudentStatus({
        ...context(request, response),
        id: recordId(request),
        ...studentStatusSchema.parse(request.body),
      });
      response.json({ data: serializeStudent(student) });
    }),
  );

  router.get(
    "/schools/:schoolId/students/:id/profile-history",
    authenticate,
    validateRequest({ params: recordParamsSchema, query: historyQuerySchema }),
    requireSchoolPermission(authService, permissions.studentRead),
    route(async (request, response) => {
      const result = await service.listStudentProfileRevisions(
        schoolId(request),
        recordId(request),
        historyQuerySchema.parse(request.query),
      );
      response.json({
        data: result.items.map((revision) => ({
          ...revision,
          dateOfBirth: revision.dateOfBirth?.toISOString().slice(0, 10) ?? null,
          recordedAt: revision.recordedAt.toISOString(),
        })),
        meta: pageMeta(historyQuerySchema.parse(request.query), result.total),
      });
    }),
  );

  router.get(
    "/schools/:schoolId/students/:id/guardians",
    authenticate,
    validateRequest({ params: recordParamsSchema }),
    requireSchoolPermission(authService, permissions.studentRead),
    requireSchoolPermission(authService, permissions.guardianRead),
    route(async (request, response) => {
      const result = await service.listStudentGuardians(schoolId(request), recordId(request));
      response.json({ data: result.map(serializeStudentGuardian) });
    }),
  );

  router.get(
    "/schools/:schoolId/students/:id/guardian-management-access",
    authenticate,
    validateRequest({ params: recordParamsSchema }),
    requireSchoolPermission(authService, permissions.studentRead),
    route(async (request, response) => {
      const access = await studentGuardianManageAccess(
        service,
        authService,
        response,
        schoolId(request),
        recordId(request),
      );
      response.json({ data: { canManage: access.canManage } });
    }),
  );

  router.patch(
    "/schools/:schoolId/students/:id/guardians/:guardianId",
    authenticate,
    csrf,
    validateRequest({ params: studentGuardianParamsSchema, body: studentGuardianUpdateSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const currentBranchId = await assertStudentGuardianManageAccess(
        service,
        authService,
        response,
        schoolId(request),
        recordId(request),
      );
      const result = await service.updateStudentGuardian({
        ...context(request, response),
        studentId: recordId(request),
        guardianId: guardianId(request),
        expectedBranchId: currentBranchId,
        ...studentGuardianUpdateSchema.parse(request.body),
      });
      response.json({ data: serializeStudentGuardian(result) });
    }),
  );

  router.post(
    "/schools/:schoolId/students/:id/guardians",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema, body: studentGuardianCreateSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const currentBranchId = await assertStudentGuardianManageAccess(
        service,
        authService,
        response,
        schoolId(request),
        recordId(request),
      );
      const body = studentGuardianCreateSchema.parse(request.body);
      const result = await service.createStudentGuardian({
        ...context(request, response),
        studentId: recordId(request),
        guardianId: body.guardianId,
        expectedBranchId: currentBranchId,
        relationship: body.relationship,
        authorizedAccess: body.authorizedAccess,
      });
      response.status(201).json({ data: serializeStudentGuardian(result) });
    }),
  );

  router.delete(
    "/schools/:schoolId/students/:id/guardians/:guardianId",
    authenticate,
    csrf,
    validateRequest({ params: studentGuardianParamsSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const currentBranchId = await assertStudentGuardianManageAccess(
        service,
        authService,
        response,
        schoolId(request),
        recordId(request),
      );
      await service.removeStudentGuardian({
        ...context(request, response),
        studentId: recordId(request),
        guardianId: guardianId(request),
        expectedBranchId: currentBranchId,
      });
      response.status(204).end();
    }),
  );

  router.get(
    "/schools/:schoolId/students/:id/placements",
    authenticate,
    validateRequest({ params: recordParamsSchema }),
    requireSchoolPermission(authService, permissions.studentRead),
    route(async (request, response) => {
      const result = await service.listStudentPlacements(schoolId(request), recordId(request));
      response.json({
        data: result.map((placement) => ({
          ...placement,
          startedAt: placement.startedAt.toISOString(),
          endedAt: placement.endedAt?.toISOString() ?? null,
        })),
      });
    }),
  );
}

function registerStudentTransferRoutes(
  router: Router,
  service: AdmissionsService,
  authService: AuthService,
  authenticate: RequestHandler,
  csrf: RequestHandler,
) {
  router.get(
    "/schools/:schoolId/student-transfers/branches",
    authenticate,
    validateRequest({ params: schoolParamsSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const currentSchoolId = schoolId(request);
      const branches = await service.listStudentTransferBranches(currentSchoolId);
      const userId = authenticatedUserId(response);
      const schoolPermissions = response.locals.schoolAccess?.permissions ?? [];
      const canReadSchool = schoolPermissions.includes(permissions.transferRead);
      const transferPermissionKeys = new Set<string>(
        Object.values(permissions).filter((key) => key.startsWith("students.transfer.")),
      );
      const access = await Promise.all(
        branches.map(async (branch) => {
          const grant = await authService.getBranchAccess(userId, currentSchoolId, branch.id);
          const branchPermissions = (grant?.permissions ?? []).filter((key) =>
            transferPermissionKeys.has(key),
          );
          return {
            branch,
            permissions: branchPermissions,
            allowed: canReadSchool || branchPermissions.length > 0,
          };
        }),
      );
      response.json({
        data: access
          .filter((entry) => entry.allowed)
          .map(({ branch, permissions: branchPermissions }) => ({
            ...branch,
            permissions: branchPermissions,
          })),
      });
    }),
  );

  router.get(
    "/schools/:schoolId/student-transfers",
    authenticate,
    validateRequest({ params: schoolParamsSchema, query: studentTransferListSchema }),
    requireSchoolPermission(authService, permissions.transferRead),
    route(async (request, response) => {
      const query = studentTransferListSchema.parse(request.query);
      const result = await service.listStudentTransfers(schoolId(request), {
        limit: query.limit,
        offset: query.offset,
        ...(query.type ? { type: query.type } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.q ? { search: query.q } : {}),
      });
      response.json({
        data: result.items.map((transfer) => serializeStudentTransfer(transfer, schoolId(request))),
        meta: pageMeta(query, result.total),
      });
    }),
  );

  router.get(
    "/schools/:schoolId/student-transfers/:id",
    authenticate,
    validateRequest({ params: recordParamsSchema }),
    requireSchoolPermission(authService, permissions.transferRead),
    route(async (request, response) => {
      const transfer = await service.getStudentTransfer(schoolId(request), recordId(request));
      response.json({
        data: serializeStudentTransfer(transfer, schoolId(request)),
      });
    }),
  );

  router.get(
    "/schools/:schoolId/branches/:branchId/student-transfers",
    authenticate,
    validateRequest({ params: branchParamsSchema, query: studentTransferListSchema }),
    requireBranchPermission(authService, permissions.transferRead),
    route(async (request, response) => {
      const query = studentTransferListSchema.parse(request.query);
      const currentSchoolId = schoolId(request);
      const currentBranchId = branchId(request);
      const currentUserId = authenticatedUserId(response);
      const branchAccess = await authService.getBranchAccess(
        currentUserId,
        currentSchoolId,
        currentBranchId,
      );
      const result = await service.listStudentTransfers(currentSchoolId, {
        limit: query.limit,
        offset: query.offset,
        branchId: currentBranchId,
        includeUnassignedIncoming: Boolean(
          branchAccess?.permissions.includes(permissions.transferIncomingReview),
        ),
        ...(query.type ? { type: query.type } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.q ? { search: query.q } : {}),
      });
      response.json({
        data: result.items.map((transfer) =>
          serializeStudentTransfer(transfer, currentSchoolId, currentBranchId),
        ),
        meta: pageMeta(query, result.total),
      });
    }),
  );

  router.get(
    "/schools/:schoolId/branches/:branchId/student-transfers/:id",
    authenticate,
    validateRequest({ params: branchParamsSchema.extend({ id: z.uuid() }) }),
    requireBranchPermission(authService, permissions.transferRead),
    route(async (request, response) => {
      const currentSchoolId = schoolId(request);
      const currentBranchId = branchId(request);
      const transfer = await service.getStudentTransfer(currentSchoolId, recordId(request));
      const branchAccess = response.locals.branchAccess;
      const canReviewUnassignedIncoming =
        transfer.type === "INTER_SCHOOL" &&
        transfer.status === "APPROVED" &&
        transfer.destinationSchoolId === currentSchoolId &&
        transfer.destinationBranchId === null &&
        branchAccess?.permissions.includes(permissions.transferIncomingReview);
      if (
        transfer.sourceBranchId !== currentBranchId &&
        transfer.destinationBranchId !== currentBranchId &&
        !canReviewUnassignedIncoming
      ) {
        throw recordNotFound("student transfer");
      }
      response.json({
        data: serializeStudentTransfer(transfer, currentSchoolId, currentBranchId),
      });
    }),
  );

  router.post(
    "/schools/:schoolId/student-transfers/internal",
    authenticate,
    csrf,
    validateRequest({ params: schoolParamsSchema, body: internalTransferCreateSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const body = internalTransferCreateSchema.parse(request.body);
      const currentSchoolId = schoolId(request);
      const currentPlacement = await currentStudentPlacement(
        service,
        currentSchoolId,
        body.studentId,
      );
      await assertTransferBranchPermission(
        authService,
        response,
        currentSchoolId,
        currentPlacement.branchId,
        permissions.transferInternalInitiate,
      );
      const destinationBranchId = body.destinationBranchId ?? null;
      await assertTransferBranchPermission(
        authService,
        response,
        currentSchoolId,
        destinationBranchId,
        permissions.transferInternalInitiate,
      );
      const transfer = await service.createStudentTransfer({
        ...context(request, response),
        studentId: body.studentId,
        type: "INTERNAL",
        destinationBranchId: body.destinationBranchId ?? undefined,
        destinationAcademicYearId: body.destinationAcademicYearId,
        destinationClassId: body.destinationClassId,
        destinationStreamId: body.destinationStreamId ?? undefined,
        reason: body.reason,
        effectiveDate: body.effectiveDate,
        expectedSourceBranchId: currentPlacement.branchId,
      });
      response.status(201).json({
        data: serializeStudentTransfer(transfer, currentSchoolId),
      });
    }),
  );

  router.post(
    "/schools/:schoolId/student-transfers/outgoing",
    authenticate,
    csrf,
    validateRequest({ params: schoolParamsSchema, body: outgoingTransferCreateSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const body = outgoingTransferCreateSchema.parse(request.body);
      const currentSchoolId = schoolId(request);
      const currentPlacement = await currentStudentPlacement(
        service,
        currentSchoolId,
        body.studentId,
      );
      await assertTransferBranchPermission(
        authService,
        response,
        currentSchoolId,
        currentPlacement.branchId,
        permissions.transferOutgoingInitiate,
      );
      const transfer = await service.createStudentTransfer({
        ...context(request, response),
        studentId: body.studentId,
        type: "INTER_SCHOOL",
        destinationSchoolId: body.destinationSchoolId,
        reason: body.reason,
        effectiveDate: body.effectiveDate,
        expectedSourceBranchId: currentPlacement.branchId,
      });
      response.status(201).json({
        data: serializeStudentTransfer(transfer, currentSchoolId),
      });
    }),
  );

  router.post(
    "/schools/:schoolId/student-transfers/:id/internal-review",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema, body: transferSourceReviewSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const currentSchoolId = schoolId(request);
      const transfer = await service.getStudentTransfer(currentSchoolId, recordId(request));
      if (transfer.type !== "INTERNAL" || transfer.sourceSchoolId !== currentSchoolId) {
        throw recordNotFound("student transfer");
      }
      await assertTransferBranchPermission(
        authService,
        response,
        currentSchoolId,
        transfer.sourceBranchId,
        permissions.transferInternalReview,
      );
      const body = transferSourceReviewSchema.parse(request.body);
      const updated = await service.transitionStudentTransfer({
        ...context(request, response),
        id: transfer.id,
        action: body.action,
        ...(body.decisionReason ? { decisionReason: body.decisionReason } : {}),
        expectedSourceBranchId: transfer.sourceBranchId,
      });
      response.json({ data: serializeStudentTransfer(updated, currentSchoolId) });
    }),
  );

  router.post(
    "/schools/:schoolId/student-transfers/:id/outgoing-review",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema, body: transferSourceReviewSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const currentSchoolId = schoolId(request);
      const transfer = await service.getStudentTransfer(currentSchoolId, recordId(request));
      if (transfer.type !== "INTER_SCHOOL" || transfer.sourceSchoolId !== currentSchoolId) {
        throw recordNotFound("student transfer");
      }
      await assertTransferBranchPermission(
        authService,
        response,
        currentSchoolId,
        transfer.sourceBranchId,
        permissions.transferOutgoingReview,
      );
      const body = transferSourceReviewSchema.parse(request.body);
      const updated = await service.transitionStudentTransfer({
        ...context(request, response),
        id: transfer.id,
        action: body.action,
        ...(body.decisionReason ? { decisionReason: body.decisionReason } : {}),
        expectedSourceBranchId: transfer.sourceBranchId,
      });
      response.json({ data: serializeStudentTransfer(updated, currentSchoolId) });
    }),
  );

  router.post(
    "/schools/:schoolId/student-transfers/:id/incoming-review",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema, body: incomingTransferReviewSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const currentSchoolId = schoolId(request);
      const transfer = await service.getStudentTransfer(currentSchoolId, recordId(request));
      if (transfer.type !== "INTER_SCHOOL" || transfer.destinationSchoolId !== currentSchoolId) {
        throw recordNotFound("student transfer");
      }
      const body = incomingTransferReviewSchema.parse(request.body);
      const branchId =
        body.action === "accept"
          ? (body.destinationBranchId ?? null)
          : transfer.destinationBranchId;
      if (body.action === "reject" && !branchId) {
        await assertSchoolOrBranchTransferPermission(
          service,
          authService,
          response,
          currentSchoolId,
          permissions.transferIncomingReview,
        );
      } else {
        await assertTransferBranchPermission(
          authService,
          response,
          currentSchoolId,
          branchId,
          permissions.transferIncomingReview,
        );
      }
      const updated = await service.transitionStudentTransfer({
        ...context(request, response),
        id: transfer.id,
        action: body.action,
        ...(body.decisionReason ? { decisionReason: body.decisionReason } : {}),
        ...(body.action === "accept"
          ? {
              destinationBranchId: body.destinationBranchId ?? null,
              destinationAcademicYearId: body.destinationAcademicYearId,
              destinationClassId: body.destinationClassId,
              destinationStreamId: body.destinationStreamId ?? null,
            }
          : {}),
        expectedDestinationBranchId: branchId,
      });
      response.json({ data: serializeStudentTransfer(updated, currentSchoolId) });
    }),
  );

  router.post(
    "/schools/:schoolId/student-transfers/:id/complete",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const currentSchoolId = schoolId(request);
      const transfer = await service.getStudentTransfer(currentSchoolId, recordId(request));
      if (transfer.sourceSchoolId !== currentSchoolId) throw recordNotFound("student transfer");
      await assertTransferBranchPermission(
        authService,
        response,
        currentSchoolId,
        transfer.sourceBranchId,
        permissions.transferComplete,
      );
      if (transfer.type === "INTERNAL") {
        await assertTransferBranchPermission(
          authService,
          response,
          currentSchoolId,
          transfer.destinationBranchId,
          permissions.transferComplete,
        );
      }
      const updated = await service.transitionStudentTransfer({
        ...context(request, response),
        id: transfer.id,
        action: "complete",
        expectedSourceBranchId: transfer.sourceBranchId,
        expectedDestinationBranchId: transfer.destinationBranchId,
      });
      response.json({ data: serializeStudentTransfer(updated, currentSchoolId) });
    }),
  );

  router.post(
    "/schools/:schoolId/student-transfers/:id/cancel",
    authenticate,
    csrf,
    validateRequest({ params: recordParamsSchema, body: transferReasonSchema }),
    requireSchoolMembership(authService),
    route(async (request, response) => {
      const currentSchoolId = schoolId(request);
      const transfer = await service.getStudentTransfer(currentSchoolId, recordId(request));
      if (transfer.sourceSchoolId !== currentSchoolId) throw recordNotFound("student transfer");
      await assertTransferBranchPermission(
        authService,
        response,
        currentSchoolId,
        transfer.sourceBranchId,
        permissions.transferCancel,
      );
      const body = transferReasonSchema.parse(request.body);
      const updated = await service.transitionStudentTransfer({
        ...context(request, response),
        id: transfer.id,
        action: "cancel",
        decisionReason: body.reason,
        expectedSourceBranchId: transfer.sourceBranchId,
      });
      response.json({ data: serializeStudentTransfer(updated, currentSchoolId) });
    }),
  );
}

function registerGuardianRoutes(
  router: Router,
  service: AdmissionsService,
  authService: AuthService,
  authenticate: RequestHandler,
  csrf: RequestHandler,
) {
  router.get(
    "/schools/:schoolId/guardians",
    authenticate,
    validateRequest({ params: schoolParamsSchema, query: guardianListSchema }),
    requireSchoolPermission(authService, permissions.guardianRead),
    route(async (request, response) => {
      const query = guardianListSchema.parse(request.query);
      const result = await service.listGuardians(schoolId(request), {
        limit: query.limit,
        offset: query.offset,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        ...(query.q ? { search: query.q } : {}),
      });
      response.json({
        data: result.items.map(serializeGuardian),
        meta: pageMeta(query, result.total),
      });
    }),
  );

  router.post(
    "/schools/:schoolId/guardians",
    authenticate,
    csrf,
    validateRequest({ params: schoolParamsSchema, body: guardianCreateSchema }),
    requireSchoolPermission(authService, permissions.guardianManage),
    route(async (request, response) => {
      const result = await service.createGuardian({
        ...context(request, response),
        ...guardianCreateSchema.parse(request.body),
      });
      response.status(201).json({ data: serializeGuardian(result) });
    }),
  );

  router.get(
    "/schools/:schoolId/guardians/:guardianId",
    authenticate,
    validateRequest({ params: guardianParamsSchema }),
    requireSchoolPermission(authService, permissions.guardianRead),
    route(async (request, response) => {
      const result = await service.getGuardian(schoolId(request), guardianId(request));
      response.json({ data: serializeGuardian(result) });
    }),
  );

  router.get(
    "/schools/:schoolId/guardians/:guardianId/students",
    authenticate,
    validateRequest({ params: guardianParamsSchema }),
    requireSchoolPermission(authService, permissions.guardianRead),
    requireSchoolPermission(authService, permissions.studentRead),
    route(async (request, response) => {
      const result = await service.listGuardianStudents(schoolId(request), guardianId(request));
      const data = await Promise.all(
        result.map(async (link) => ({
          ...link,
          canManage: (
            await studentGuardianManageAccess(
              service,
              authService,
              response,
              schoolId(request),
              link.studentId,
            )
          ).canManage,
        })),
      );
      response.json({ data });
    }),
  );

  router.patch(
    "/schools/:schoolId/guardians/:guardianId",
    authenticate,
    csrf,
    validateRequest({ params: guardianParamsSchema, body: guardianUpdateSchema }),
    requireSchoolPermission(authService, permissions.guardianManage),
    route(async (request, response) => {
      const result = await service.updateGuardian({
        ...context(request, response),
        id: guardianId(request),
        ...guardianUpdateSchema.parse(request.body),
      });
      response.json({ data: serializeGuardian(result) });
    }),
  );

  router.get(
    "/schools/:schoolId/guardians/:guardianId/profile-history",
    authenticate,
    validateRequest({ params: guardianParamsSchema, query: historyQuerySchema }),
    requireSchoolPermission(authService, permissions.guardianRead),
    route(async (request, response) => {
      const result = await service.listGuardianProfileRevisions(
        schoolId(request),
        guardianId(request),
        historyQuerySchema.parse(request.query),
      );
      response.json({
        data: result.items.map((revision) => ({
          ...revision,
          recordedAt: revision.recordedAt.toISOString(),
        })),
        meta: pageMeta(historyQuerySchema.parse(request.query), result.total),
      });
    }),
  );
}

function serializeApplication<
  T extends {
    createdAt: Date;
    updatedAt: Date;
    submittedAt: Date | null;
    reviewedAt: Date | null;
    acceptedAt: Date | null;
    rejectedAt: Date | null;
    withdrawnAt: Date | null;
    admittedAt: Date | null;
    dateOfBirth: Date | null;
    guardians: Array<{
      guardianId: string | null;
    }>;
  },
>(record: T) {
  return {
    ...record,
    dateOfBirth: record.dateOfBirth?.toISOString().slice(0, 10) ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    submittedAt: record.submittedAt?.toISOString() ?? null,
    reviewedAt: record.reviewedAt?.toISOString() ?? null,
    acceptedAt: record.acceptedAt?.toISOString() ?? null,
    rejectedAt: record.rejectedAt?.toISOString() ?? null,
    withdrawnAt: record.withdrawnAt?.toISOString() ?? null,
    admittedAt: record.admittedAt?.toISOString() ?? null,
  };
}

function serializeStudent<T extends { dateOfBirth: Date | null; createdAt: Date; updatedAt: Date }>(
  record: T,
) {
  return {
    ...record,
    dateOfBirth: record.dateOfBirth?.toISOString().slice(0, 10) ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function serializeStudentTransfer(
  transfer:
    | Awaited<ReturnType<AdmissionsService["getStudentTransfer"]>>
    | NonNullable<Awaited<ReturnType<AdmissionsService["transitionStudentTransfer"]>>>,
  schoolId: string,
  branchId?: string,
) {
  const isSourceSchool = transfer.sourceSchoolId === schoolId;
  const isDestinationSchool = transfer.destinationSchoolId === schoolId;
  const canSeeSource = isSourceSchool && (!branchId || transfer.sourceBranchId === branchId);
  const canSeeDestination =
    isDestinationSchool && (!branchId || transfer.destinationBranchId === branchId);
  return {
    id: transfer.id,
    type: transfer.type,
    status: transfer.status,
    reason: transfer.reason,
    effectiveDate: transfer.effectiveDate.toISOString().slice(0, 10),
    createdAt: transfer.createdAt.toISOString(),
    updatedAt: transfer.updatedAt.toISOString(),
    sourceSchoolName: transfer.sourceSchoolName,
    student: {
      ...(canSeeSource ? { id: transfer.sourceStudentId } : {}),
      givenName: transfer.givenName,
      middleName: transfer.middleName,
      familyName: transfer.familyName,
      dateOfBirth: transfer.dateOfBirth?.toISOString().slice(0, 10) ?? null,
    },
    ...(canSeeSource
      ? {
          sourceSchoolId: transfer.sourceSchoolId,
          sourcePlacementId: transfer.sourcePlacementId,
          sourceBranchId: transfer.sourceBranchId,
          ...(transfer.type === "INTER_SCHOOL"
            ? {
                destinationSchoolId: transfer.destinationSchoolId,
                destinationAccepted: transfer.destinationAcceptedAt !== null,
              }
            : {
                destinationBranchId: transfer.destinationBranchId,
                destinationAcademicYearId: transfer.destinationAcademicYearId,
                destinationClassId: transfer.destinationClassId,
                destinationStreamId: transfer.destinationStreamId,
              }),
        }
      : {}),
    ...(canSeeDestination
      ? {
          destinationBranchId: transfer.destinationBranchId,
          destinationAcademicYearId: transfer.destinationAcademicYearId,
          destinationClassId: transfer.destinationClassId,
          destinationStreamId: transfer.destinationStreamId,
        }
      : {}),
    approvedAt: transfer.approvedAt?.toISOString() ?? null,
    destinationAcceptedAt: transfer.destinationAcceptedAt?.toISOString() ?? null,
    completedAt: transfer.completedAt?.toISOString() ?? null,
    events: transfer.events.map((event) => ({
      id: event.id,
      side: event.side === "SOURCE" ? "source" : "destination",
      actorUserId: event.actorUserId,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      action: event.action,
      reason: event.reason,
      occurredAt: event.occurredAt.toISOString(),
    })),
  };
}

async function assertStudentGuardianManageAccess(
  service: AdmissionsService,
  authService: AuthService,
  response: Response,
  schoolId: string,
  studentId: string,
): Promise<string | null> {
  const access = await studentGuardianManageAccess(
    service,
    authService,
    response,
    schoolId,
    studentId,
  );
  if (!access.canManage) {
    if (!access.branchId) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "A school-wide permission is required for a student without an assigned branch.",
      );
    }
    throw new ApiError(403, "FORBIDDEN", "You are not authorized for the student's branch.");
  }
  return access.branchId;
}

async function studentGuardianManageAccess(
  service: AdmissionsService,
  authService: AuthService,
  response: Response,
  schoolId: string,
  studentId: string,
): Promise<{ branchId: string | null; canManage: boolean }> {
  await service.getStudent(schoolId, studentId);
  const placements = await service.listStudentPlacements(schoolId, studentId);
  const currentPlacement = placements
    .filter((placement) => placement.endedAt === null)
    .sort((left, right) => right.startedAt.getTime() - left.startedAt.getTime())[0];
  const currentBranchId = currentPlacement?.branchId ?? null;

  if (!currentBranchId) {
    return {
      branchId: null,
      canManage: Boolean(
        response.locals.schoolAccess?.permissions.includes(permissions.studentGuardianManage),
      ),
    };
  }

  const access = await authService.getBranchAccess(
    authenticatedUserId(response),
    schoolId,
    currentBranchId,
  );
  return {
    branchId: currentBranchId,
    canManage: Boolean(access?.permissions.includes(permissions.studentGuardianManage)),
  };
}

async function currentStudentPlacement(
  service: AdmissionsService,
  schoolId: string,
  studentId: string,
) {
  await service.getStudent(schoolId, studentId);
  const placements = await service.listStudentPlacements(schoolId, studentId);
  const current = placements
    .filter((placement) => placement.endedAt === null)
    .sort((left, right) => right.startedAt.getTime() - left.startedAt.getTime())[0];
  if (!current) throw recordNotFound("current student placement");
  return current;
}

async function assertTransferBranchPermission(
  authService: AuthService,
  response: Response,
  schoolId: string,
  branchId: string | null,
  permission: string,
): Promise<void> {
  if (!branchId) {
    if (response.locals.schoolAccess?.permissions.includes(permission)) return;
    throw new ApiError(
      403,
      "FORBIDDEN",
      "A school-wide permission is required for an unassigned placement.",
    );
  }
  const userId = authenticatedUserId(response);
  const access = await authService.getBranchAccess(userId, schoolId, branchId);
  if (!access?.permissions.includes(permission)) {
    throw new ApiError(403, "FORBIDDEN", "You are not authorized for the requested branch.");
  }
}

async function assertSchoolOrBranchTransferPermission(
  service: AdmissionsService,
  authService: AuthService,
  response: Response,
  schoolId: string,
  permission: string,
): Promise<void> {
  if (response.locals.schoolAccess?.permissions.includes(permission)) return;
  const userId = authenticatedUserId(response);
  const branches = await service.listStudentTransferBranches(schoolId);
  const grants = await Promise.all(
    branches.map((branch) => authService.getBranchAccess(userId, schoolId, branch.id)),
  );
  if (grants.some((grant) => grant?.permissions.includes(permission))) return;
  throw new ApiError(403, "FORBIDDEN", "A school or branch transfer permission is required.");
}

function serializeGuardian<T extends { createdAt: Date; updatedAt: Date }>(record: T) {
  return {
    ...record,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function serializeStudentGuardian<T extends { guardian: { createdAt: Date; updatedAt: Date } }>(
  record: T,
) {
  return { ...record, guardian: serializeGuardian(record.guardian) };
}

function pageMeta(query: { limit: number; offset: number }, total: number) {
  return { limit: query.limit, offset: query.offset, total };
}

function context(request: Request, response: Response) {
  return {
    schoolId: schoolId(request),
    actorUserId: authenticatedUserId(response),
    requestId: requestId(response),
  };
}

function schoolId(request: Request): string {
  const value = request.params["schoolId"];
  if (typeof value !== "string")
    throw new ApiError(400, "INVALID_SCHOOL", "A school context is required.");
  return value;
}

function branchId(request: Request): string {
  const value = request.params["branchId"];
  if (typeof value !== "string") throw new ApiError(400, "INVALID_BRANCH", "A branch is required.");
  return value;
}

function recordId(request: Request): string {
  const value = request.params["id"];
  if (typeof value !== "string") throw new ApiError(400, "INVALID_ID", "A record ID is required.");
  return value;
}

function guardianId(request: Request): string {
  const value = request.params["guardianId"];
  if (typeof value !== "string")
    throw new ApiError(400, "INVALID_ID", "A guardian ID is required.");
  return value;
}

function authenticatedUserId(response: Response): string {
  const userId = response.locals.auth?.user.id;
  if (!userId) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
  return userId;
}

function requestId(response: Response): string {
  return response.getHeader("x-request-id")?.toString() ?? "unknown";
}

function recordNotFound(label: string): ApiError {
  return new ApiError(404, "RECORD_NOT_FOUND", `The requested ${label} was not found.`);
}

function route(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function transitionPermission(authService: AuthService): RequestHandler {
  return (request, response, next) => {
    const transition = transitionSchema.parse(request.body).transition;
    const permission =
      transition === "submit" || transition === "withdraw"
        ? permissions.applicationCreate
        : permissions.applicationReview;
    requireSchoolPermission(authService, permission)(request, response, next);
  };
}
