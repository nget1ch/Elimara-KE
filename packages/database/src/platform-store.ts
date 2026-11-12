import { Prisma, type PrismaClient, SchoolStatus, UserStatus } from "@prisma/client";
import type {
  ChangePlatformSchoolStatusInput,
  CreatePlatformSchoolInput,
  CreateSaasPlanInput,
  PlatformAdminDirectoryQuery,
  PlatformAdminDirectoryRecord,
  PlatformAdminStore,
  PlatformAuditQuery,
  PlatformAuditRecord,
  PlatformMfaRecord,
  PlatformPage,
  PlatformSchoolListQuery,
  PlatformSchoolRecord,
  PlatformSummary,
  ReopenClosedPlatformSchoolInput,
  ReviewSchoolRegistrationInput,
  SaasPlanEntitlements,
  SaasPlanListQuery,
  SaasPlanRecord,
  SchoolRegistrationAggregate,
  SchoolRegistrationDraftFields,
  SchoolRegistrationProfileRecord,
  SchoolSubscriptionRecord,
  UpdatePlatformSchoolInput,
  UpdateSaasPlanInput,
  UpdateSchoolRegistrationChecklistInput,
  UpdateSchoolRegistrationDraftInput,
  UpdateSchoolRegulatoryVerificationInput,
} from "./platform-contracts.js";
import { PlatformAdminStoreError } from "./platform-contracts.js";
import {
  resolveTransactionOptions,
  type TransactionTimeoutOptions,
} from "./transaction-options.js";

export class PrismaPlatformAdminStore implements PlatformAdminStore {
  private readonly txOptions: { maxWait: number; timeout: number };

  constructor(
    private readonly prisma: PrismaClient,
    options?: TransactionTimeoutOptions,
  ) {
    this.txOptions = resolveTransactionOptions(options);
  }

  private transaction<T>(operation: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(operation, {
      maxWait: this.txOptions.maxWait,
      timeout: this.txOptions.timeout,
    });
  }

  async listSchools(query: PlatformSchoolListQuery): Promise<PlatformPage<PlatformSchoolRecord>> {
    const where: Prisma.SchoolWhereInput = {
      status: query.status,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" } },
              { contactEmail: { contains: query.search, mode: "insensitive" } },
              { contactPhone: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.school.findMany({
        where,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.school.count({ where }),
    ]);
    return { items, total };
  }

  getSchool(schoolId: string): Promise<PlatformSchoolRecord | null> {
    return this.prisma.school.findUnique({ where: { id: schoolId } });
  }

  async createSchool(input: CreatePlatformSchoolInput): Promise<PlatformSchoolRecord> {
    try {
      return await this.transaction(async (transaction) => {
        const plan = await findAndLockActivePlan(transaction, input.planId);
        if (!plan) {
          throw new PlatformAdminStoreError("CONFLICT", "An active subscription plan is required.");
        }
        const template = await latestPrimaryChecklist(transaction);
        const school = await transaction.school.create({
          data: {
            name: input.name,
            contactEmail: input.contactEmail,
            contactPhone: input.contactPhone,
            status: SchoolStatus.SUSPENDED,
          },
        });
        const profile = await transaction.schoolRegistrationProfile.create({
          data: {
            schoolId: school.id,
            cycleNumber: 1,
            educationLevel: "PRIMARY",
            ...registrationProfileData(input.registration),
          },
        });
        await createRegulatoryRecord(
          transaction,
          school.id,
          profile.id,
          input.registration?.regulatory,
        );
        await createChecklistResults(transaction, school.id, profile.id, template);
        await transaction.schoolRegistrationDecision.create({
          data: {
            schoolId: school.id,
            profileId: profile.id,
            fromStatus: null,
            toStatus: "DRAFT",
            actorUserId: input.actorUserId,
            reason: "Registration draft created.",
          },
        });
        await assignPlanInTransaction(transaction, input, school, plan);
        await writeAudit(transaction, input, "PLATFORM_SCHOOL_CREATED", {
          schoolId: school.id,
          status: school.status,
          registrationStatus: profile.workflowStatus,
          planId: plan.id,
        });
        await writeAudit(transaction, input, "PLATFORM_SCHOOL_REGISTRATION_DRAFT_CREATED", {
          schoolId: school.id,
          profileId: profile.id,
          cycleNumber: profile.cycleNumber,
        });
        return school;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new PlatformAdminStoreError(
          "CONFLICT",
          "A registration cycle is already open for this school.",
        );
      }
      throw error;
    }
  }

  async getSchoolRegistration(schoolId: string): Promise<SchoolRegistrationAggregate | null> {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      include: {
        registrationProfiles: {
          orderBy: [{ cycleNumber: "desc" }],
          take: 1,
          include: registrationInclude,
        },
      },
    });
    const profile = school?.registrationProfiles[0];
    return school && profile ? { school, registration: mapRegistration(profile) } : null;
  }

  async updateSchoolRegistrationDraft(
    input: UpdateSchoolRegistrationDraftInput,
  ): Promise<SchoolRegistrationAggregate | null> {
    return this.transaction(async (transaction) => {
      if (!(await lockSchool(transaction, input.schoolId))) return null;
      const current = await transaction.schoolRegistrationProfile.findFirst({
        where: { schoolId: input.schoolId, workflowStatus: { in: ["DRAFT", "CHANGES_REQUESTED"] } },
      });
      if (!current) return null;
      await transaction.school.update({
        where: { id: input.schoolId },
        data: {
          name: input.name,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
        },
      });
      await transaction.schoolRegistrationProfile.update({
        where: { id: current.id },
        data: registrationProfileData(input.registration),
      });
      if (input.registration.ownership !== undefined) {
        const checklistResults = await transaction.schoolRegistrationChecklistResult.findMany({
          where: { schoolId: input.schoolId, profileId: current.id },
          include: { checklistItem: true },
        });
        for (const result of checklistResults) {
          if (result.checklistItem.ownershipApplies === null) continue;
          const applies =
            input.registration.ownership === null ||
            result.checklistItem.ownershipApplies === input.registration.ownership;
          if (
            (applies && result.outcome === "NOT_APPLICABLE") ||
            (!applies && result.outcome !== "NOT_APPLICABLE")
          ) {
            await transaction.schoolRegistrationChecklistResult.update({
              where: { id: result.id },
              data: {
                outcome: applies ? "PENDING" : "NOT_APPLICABLE",
                reviewerUserId: null,
                reviewedAt: null,
                comments: null,
                reason: null,
              },
            });
          }
        }
      }
      if (input.registration.regulatory !== undefined) {
        await upsertRegulatoryRecord(
          transaction,
          input.schoolId,
          current.id,
          input.registration.regulatory,
        );
      }
      await writeAudit(transaction, input, "PLATFORM_SCHOOL_REGISTRATION_DRAFT_UPDATED", {
        schoolId: input.schoolId,
        profileId: current.id,
      });
      return getRegistrationInTransaction(transaction, input.schoolId);
    });
  }

  async submitSchoolRegistration(input: {
    actorUserId: string;
    requestId: string;
    schoolId: string;
  }): Promise<SchoolRegistrationAggregate | null> {
    return this.transaction(async (transaction) => {
      if (!(await lockSchool(transaction, input.schoolId))) return null;
      const current = await transaction.schoolRegistrationProfile.findFirst({
        where: { schoolId: input.schoolId, workflowStatus: { in: ["DRAFT", "CHANGES_REQUESTED"] } },
        include: { school: true, regulatoryRecord: true },
      });
      if (!current) {
        throw new PlatformAdminStoreError(
          "INVALID_TRANSITION",
          "Only an open draft can be submitted.",
        );
      }
      const missing = validateSubmission(current.school, current, current.regulatoryRecord);
      if (missing.length) {
        throw new PlatformAdminStoreError(
          "VALIDATION_FAILED",
          `Complete required registration fields: ${missing.join(", ")}.`,
        );
      }
      const updated = await transaction.schoolRegistrationProfile.update({
        where: { id: current.id },
        data: { workflowStatus: "SUBMITTED", submittedAt: new Date() },
      });
      await transaction.schoolRegistrationDecision.create({
        data: {
          schoolId: input.schoolId,
          profileId: current.id,
          fromStatus: current.workflowStatus,
          toStatus: updated.workflowStatus,
          actorUserId: input.actorUserId,
        },
      });
      await writeAudit(transaction, input, "PLATFORM_SCHOOL_REGISTRATION_SUBMITTED", {
        schoolId: input.schoolId,
        profileId: current.id,
      });
      return getRegistrationInTransaction(transaction, input.schoolId);
    });
  }

  async reviewSchoolRegistration(
    input: ReviewSchoolRegistrationInput,
  ): Promise<SchoolRegistrationAggregate | null> {
    return this.transaction(async (transaction) => {
      if (!(await lockSchool(transaction, input.schoolId))) return null;
      const current = await transaction.schoolRegistrationProfile.findFirst({
        where: { schoolId: input.schoolId },
      });
      if (!current) return null;
      const transition = registrationTransition(current.workflowStatus, input);
      if (input.action === "APPROVE") {
        const pendingRequired = await transaction.schoolRegistrationChecklistResult.findMany({
          where: {
            schoolId: input.schoolId,
            profileId: current.id,
            checklistItem: {
              required: true,
              ...(current.ownership
                ? { OR: [{ ownershipApplies: null }, { ownershipApplies: current.ownership }] }
                : {}),
            },
            outcome: { notIn: ["VERIFIED", "NOT_APPLICABLE"] },
          },
          select: { id: true },
        });
        if (pendingRequired.length) {
          throw new PlatformAdminStoreError(
            "INVALID_TRANSITION",
            "All required checklist items must be verified before approval.",
          );
        }
        const regulatoryRecord = await transaction.schoolRegulatoryRecord.findUnique({
          where: { schoolId_profileId: { schoolId: input.schoolId, profileId: current.id } },
          select: { verificationOutcome: true },
        });
        if (!regulatoryRecord || regulatoryRecord.verificationOutcome === "NOT_REVIEWED") {
          throw new PlatformAdminStoreError(
            "INVALID_TRANSITION",
            "Regulatory information must receive an internal verification outcome before approval.",
          );
        }
      }
      const updated = await transaction.schoolRegistrationProfile.update({
        where: { id: current.id },
        data: { workflowStatus: transition.to },
      });
      await transaction.schoolRegistrationDecision.create({
        data: {
          schoolId: input.schoolId,
          profileId: current.id,
          fromStatus: current.workflowStatus,
          toStatus: transition.to,
          actorUserId: input.actorUserId,
          comments: input.comments,
          reason: input.reason,
        },
      });
      await writeAudit(transaction, input, "PLATFORM_SCHOOL_REGISTRATION_REVIEWED", {
        schoolId: input.schoolId,
        profileId: current.id,
        action: input.action,
        fromStatus: current.workflowStatus,
        toStatus: updated.workflowStatus,
      });
      return getRegistrationInTransaction(transaction, input.schoolId);
    });
  }

  async updateSchoolRegistrationChecklist(
    input: UpdateSchoolRegistrationChecklistInput,
  ): Promise<SchoolRegistrationAggregate | null> {
    return this.transaction(async (transaction) => {
      if (!(await lockSchool(transaction, input.schoolId))) return null;
      const profile = await transaction.schoolRegistrationProfile.findFirst({
        where: { schoolId: input.schoolId, workflowStatus: "UNDER_REVIEW" },
      });
      if (!profile) {
        throw new PlatformAdminStoreError(
          "INVALID_TRANSITION",
          "Checklist outcomes can only be recorded during review.",
        );
      }
      const result = await transaction.schoolRegistrationChecklistResult.findFirst({
        where: {
          schoolId: input.schoolId,
          profileId: profile.id,
          checklistItem: { key: input.itemKey },
        },
      });
      if (!result) return null;
      await transaction.schoolRegistrationChecklistResult.update({
        where: { id: result.id },
        data: {
          outcome: input.outcome,
          reviewerUserId: input.actorUserId,
          reviewedAt: new Date(),
          comments: input.comments,
          reason: input.reason,
        },
      });
      await writeAudit(transaction, input, "PLATFORM_SCHOOL_REGISTRATION_CHECKLIST_REVIEWED", {
        schoolId: input.schoolId,
        profileId: profile.id,
        itemKey: input.itemKey,
        outcome: input.outcome,
      });
      return getRegistrationInTransaction(transaction, input.schoolId);
    });
  }

  async updateSchoolRegulatoryVerification(
    input: UpdateSchoolRegulatoryVerificationInput,
  ): Promise<SchoolRegistrationAggregate | null> {
    return this.transaction(async (transaction) => {
      if (!(await lockSchool(transaction, input.schoolId))) return null;
      const profile = await transaction.schoolRegistrationProfile.findFirst({
        where: { schoolId: input.schoolId, workflowStatus: "UNDER_REVIEW" },
      });
      if (!profile) {
        throw new PlatformAdminStoreError(
          "INVALID_TRANSITION",
          "Regulatory information can only be verified during review.",
        );
      }
      const regulatoryRecord = await transaction.schoolRegulatoryRecord.findUnique({
        where: { schoolId_profileId: { schoolId: input.schoolId, profileId: profile.id } },
      });
      if (!regulatoryRecord) return null;
      await transaction.schoolRegulatoryRecord.update({
        where: { id: regulatoryRecord.id },
        data: {
          verificationOutcome: input.outcome,
          verificationReviewerUserId: input.actorUserId,
          verificationReviewedAt: new Date(),
          verificationComments: input.comments,
        },
      });
      await writeAudit(transaction, input, "PLATFORM_SCHOOL_REGULATORY_INFORMATION_REVIEWED", {
        schoolId: input.schoolId,
        profileId: profile.id,
        outcome: input.outcome,
      });
      return getRegistrationInTransaction(transaction, input.schoolId);
    });
  }

  async updateSchool(input: UpdatePlatformSchoolInput): Promise<PlatformSchoolRecord | null> {
    return this.transaction(async (transaction) => {
      const school = await transaction.school.updateMany({
        where: { id: input.schoolId },
        data: {
          name: input.name,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
        },
      });
      if (school.count !== 1) return null;
      const updated = await transaction.school.findUnique({ where: { id: input.schoolId } });
      if (!updated) return null;
      await writeAudit(transaction, input, "PLATFORM_SCHOOL_UPDATED", {
        schoolId: updated.id,
        changedFields: Object.keys(input).filter(
          (key) => !["actorUserId", "requestId", "schoolId"].includes(key),
        ),
      });
      return updated;
    });
  }

  async changeSchoolStatus(
    input: ChangePlatformSchoolStatusInput,
  ): Promise<PlatformSchoolRecord | null> {
    if (input.status === SchoolStatus.CLOSED) {
      throw new PlatformAdminStoreError(
        "INVALID_TRANSITION",
        "School closure and reopening are unavailable in Milestone 1.",
      );
    }
    return this.transaction(async (transaction) => {
      const locked = await lockSchool(transaction, input.schoolId);
      if (!locked) return null;
      const current = await transaction.school.findUnique({
        where: { id: input.schoolId },
      });
      if (!current) return null;
      if (current.status === SchoolStatus.CLOSED) {
        throw new PlatformAdminStoreError(
          "INVALID_TRANSITION",
          "School closure and reopening are unavailable in Milestone 1.",
        );
      }
      if (current.status === input.status) return current;
      if (!isAllowedSchoolTransition(current.status, input.status)) {
        throw new PlatformAdminStoreError(
          "INVALID_TRANSITION",
          `School status cannot transition from ${current.status} to ${input.status}.`,
        );
      }
      const school = await transaction.school.update({
        where: { id: input.schoolId },
        data: { status: input.status },
      });
      await writeAudit(transaction, input, "PLATFORM_SCHOOL_STATUS_CHANGED", {
        schoolId: school.id,
        from: current.status,
        to: school.status,
        reason: input.reason,
      });
      return school;
    });
  }

  async reopenClosedSchool(
    _input: ReopenClosedPlatformSchoolInput,
  ): Promise<PlatformSchoolRecord | null> {
    throw new PlatformAdminStoreError(
      "INVALID_TRANSITION",
      "School closure and reopening are unavailable in Milestone 1.",
    );
  }

  async listPlans(query: SaasPlanListQuery): Promise<PlatformPage<SaasPlanRecord>> {
    const where: Prisma.SaasPlanWhereInput = {
      active: query.active,
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search, mode: "insensitive" } },
              { name: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.saasPlan.findMany({
        where,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.saasPlan.count({ where }),
    ]);
    return { items: items.map(mapPlan), total };
  }

  async getPlan(planId: string): Promise<SaasPlanRecord | null> {
    const plan = await this.prisma.saasPlan.findUnique({ where: { id: planId } });
    return plan ? mapPlan(plan) : null;
  }

  async createPlan(input: CreateSaasPlanInput): Promise<SaasPlanRecord> {
    try {
      return await this.transaction(async (transaction) => {
        const plan = await transaction.saasPlan.create({
          data: {
            code: input.code,
            name: input.name,
            description: input.description,
            entitlements: input.entitlements,
          },
        });
        await writeAudit(transaction, input, "PLATFORM_PLAN_CREATED", {
          planId: plan.id,
          code: plan.code,
        });
        return mapPlan(plan);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new PlatformAdminStoreError("CONFLICT", "A plan with that code already exists.");
      }
      throw error;
    }
  }

  async updatePlan(input: UpdateSaasPlanInput): Promise<SaasPlanRecord | null> {
    try {
      return await this.transaction(async (transaction) => {
        const current = await transaction.saasPlan.findUnique({
          where: { id: input.planId },
        });
        if (!current) return null;
        const plan = await transaction.saasPlan.update({
          where: { id: input.planId },
          data: {
            code: input.code,
            name: input.name,
            description: input.description,
            entitlements: input.entitlements,
            active: input.active,
          },
        });
        await writeAudit(transaction, input, "PLATFORM_PLAN_UPDATED", {
          planId: plan.id,
          changedFields: Object.keys(input).filter(
            (key) => !["actorUserId", "requestId", "planId"].includes(key),
          ),
        });
        return mapPlan(plan);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new PlatformAdminStoreError("CONFLICT", "A plan with that code already exists.");
      }
      throw error;
    }
  }

  async listSubscriptions(
    schoolId: string,
    query: PlatformAuditQuery,
  ): Promise<PlatformPage<SchoolSubscriptionRecord>> {
    const where: Prisma.SchoolSubscriptionWhereInput = { schoolId };
    const [items, total] = await Promise.all([
      this.prisma.schoolSubscription.findMany({
        where,
        include: { school: { select: { name: true } }, plan: true },
        orderBy: [{ assignedAt: "desc" }, { id: "desc" }],
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.schoolSubscription.count({ where }),
    ]);
    return { items: items.map((item) => mapSubscription(item, item.school.name)), total };
  }

  async assignPlan(input: {
    actorUserId: string;
    requestId: string;
    schoolId: string;
    planId: string;
  }): Promise<SchoolSubscriptionRecord> {
    return serializable(
      this.prisma,
      async (transaction) => {
        const locked = await lockSchool(transaction, input.schoolId);
        if (!locked) throw new PlatformAdminStoreError("CONFLICT", "School not found.");
        const plan = await findAndLockActivePlan(transaction, input.planId);
        if (!plan) throw new PlatformAdminStoreError("CONFLICT", "Active plan not found.");
        const school = await transaction.school.findUnique({ where: { id: input.schoolId } });
        if (!school) throw new PlatformAdminStoreError("CONFLICT", "School not found.");
        return assignPlanInTransaction(transaction, input, school, plan);
      },
      this.txOptions,
    );
  }

  async endSubscription(input: {
    actorUserId: string;
    requestId: string;
    schoolId: string;
  }): Promise<SchoolSubscriptionRecord | null> {
    return this.transaction(async (transaction) => {
      const locked = await lockSchool(transaction, input.schoolId);
      if (!locked) return null;
      const current = await transaction.schoolSubscription.findFirst({
        where: { schoolId: input.schoolId, endedAt: null },
        include: { school: { select: { name: true } }, plan: true },
      });
      if (!current) return null;
      const endedAt = new Date();
      const subscription = await transaction.schoolSubscription.update({
        where: { id: current.id },
        data: { endedAt },
        include: { school: { select: { name: true } }, plan: true },
      });
      await writeAudit(transaction, input, "PLATFORM_SUBSCRIPTION_ENDED", {
        schoolId: input.schoolId,
        subscriptionId: current.id,
      });
      return mapSubscription(subscription, current.school.name);
    });
  }

  async getSummary(): Promise<PlatformSummary> {
    const [active, suspended, closed, activePlans, activeSubscriptions] = await Promise.all([
      this.prisma.school.count({ where: { status: SchoolStatus.ACTIVE } }),
      this.prisma.school.count({ where: { status: SchoolStatus.SUSPENDED } }),
      this.prisma.school.count({ where: { status: SchoolStatus.CLOSED } }),
      this.prisma.saasPlan.count({ where: { active: true } }),
      this.prisma.schoolSubscription.count({ where: { endedAt: null } }),
    ]);
    return {
      schools: { ACTIVE: active, SUSPENDED: suspended, CLOSED: closed },
      activePlans,
      activeSubscriptions,
    };
  }

  async listPlatformAdmins(
    query: PlatformAdminDirectoryQuery,
  ): Promise<PlatformPage<PlatformAdminDirectoryRecord>> {
    const filterAnalysts = query.analystAssignmentsOnly;
    const where = filterAnalysts
      ? Prisma.sql`paa."platform_role" = ${"PLATFORM_ANALYST"}`
      : Prisma.sql`TRUE`;
    const email = query.includeEmail ? Prisma.sql`u."email"` : Prisma.sql`NULL::text`;
    const mfaEnrolled = query.includeMfaEnrolled
      ? Prisma.sql`(
          paa."totp_enabled_at" IS NOT NULL
          AND paa."totp_secret_encrypted" IS NOT NULL
        )`
      : Prisma.sql`NULL::boolean`;
    const [items, total] = await Promise.all([
      this.prisma.$queryRaw<PlatformAdminDirectoryRecord[]>(Prisma.sql`
        SELECT
          paa."user_id"::text AS "userId",
          paa."platform_role" AS "role",
          paa."active" AS "active",
          u."status"::text AS "accountStatus",
          paa."granted_at" AS "grantedAt",
          paa."revoked_at" AS "revokedAt",
          ${email} AS "email",
          ${mfaEnrolled} AS "mfaEnrolled"
        FROM "platform_admin_assignments" paa
        INNER JOIN "users" u ON u."id" = paa."user_id"
        WHERE ${where}
        ORDER BY
          CASE paa."platform_role"
            WHEN 'PLATFORM_OWNER' THEN 0
            WHEN 'PLATFORM_ADMINISTRATOR' THEN 1
            WHEN 'PLATFORM_SECURITY_ADMINISTRATOR' THEN 2
            WHEN 'PLATFORM_ANALYST' THEN 3
            WHEN 'PLATFORM_SUPPORT' THEN 4
            ELSE 5
          END ASC,
          paa."user_id" ASC,
          paa."granted_at" DESC NULLS LAST,
          paa."user_id" ASC
        LIMIT ${query.limit}
        OFFSET ${query.offset}
      `),
      this.prisma.platformAdminAssignment.count({
        where: filterAnalysts ? { platformRole: "PLATFORM_ANALYST" } : {},
      }),
    ]);
    return { items, total };
  }

  async listAuditEvents(
    query: PlatformAuditQuery,
    allowedEventTypes: readonly string[],
  ): Promise<PlatformPage<PlatformAuditRecord>> {
    const where: Prisma.SecurityAuditEventWhereInput = {
      schoolId: null,
      eventType: { in: [...allowedEventTypes] },
    };
    const [items, total] = await Promise.all([
      this.prisma.securityAuditEvent.findMany({
        where,
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        skip: query.offset,
        take: query.limit,
        select: {
          id: true,
          actorUserId: true,
          eventType: true,
          outcome: true,
          requestId: true,
          occurredAt: true,
          metadata: true,
        },
      }),
      this.prisma.securityAuditEvent.count({ where }),
    ]);
    return {
      items: items.map((item) => ({
        ...item,
        metadata: asRecord(item.metadata),
      })),
      total,
    };
  }

  async getPlatformMfa(userId: string): Promise<PlatformMfaRecord | null> {
    const assignment = await this.prisma.platformAdminAssignment.findUnique({
      where: { userId },
      select: {
        active: true,
        revokedAt: true,
        pendingTotpSecretEncrypted: true,
        pendingTotpSecretExpiresAt: true,
        totpSecretEncrypted: true,
        totpEnabledAt: true,
        totpLastUsedStep: true,
        user: { select: { passwordHash: true, status: true } },
      },
    });
    if (!assignment) return null;
    return {
      passwordHash: assignment.user.passwordHash,
      active: assignment.active && assignment.user.status === UserStatus.ACTIVE,
      revokedAt: assignment.revokedAt,
      pendingTotpSecretEncrypted: assignment.pendingTotpSecretEncrypted,
      pendingTotpSecretExpiresAt: assignment.pendingTotpSecretExpiresAt,
      totpSecretEncrypted: assignment.totpSecretEncrypted,
      totpEnabledAt: assignment.totpEnabledAt,
      totpLastUsedStep: assignment.totpLastUsedStep,
    };
  }

  async savePendingTotpSecret(input: {
    actorUserId: string;
    requestId: string;
    userId: string;
    secret: string;
    expiresAt: Date;
  }): Promise<boolean> {
    return this.transaction(async (transaction) => {
      const result = await transaction.platformAdminAssignment.updateMany({
        where: {
          userId: input.userId,
          active: true,
          revokedAt: null,
          totpEnabledAt: null,
          user: { status: UserStatus.ACTIVE },
        },
        data: {
          pendingTotpSecretEncrypted: input.secret,
          pendingTotpSecretExpiresAt: input.expiresAt,
        },
      });
      if (result.count !== 1) return false;
      await writeAudit(transaction, input, "PLATFORM_MFA_ENROLLMENT_STARTED", {});
      return true;
    });
  }

  async completeTotpEnrollment(input: {
    actorUserId: string;
    sessionId: string;
    encryptedSecret: string;
    step: number;
    now: Date;
    requestId: string;
  }): Promise<boolean> {
    return this.transaction(async (transaction) => {
      const result = await transaction.platformAdminAssignment.updateMany({
        where: {
          userId: input.actorUserId,
          active: true,
          revokedAt: null,
          totpEnabledAt: null,
          pendingTotpSecretEncrypted: input.encryptedSecret,
          pendingTotpSecretExpiresAt: { gt: input.now },
          user: { status: UserStatus.ACTIVE },
        },
        data: {
          pendingTotpSecretEncrypted: null,
          pendingTotpSecretExpiresAt: null,
          totpSecretEncrypted: input.encryptedSecret,
          totpEnabledAt: input.now,
          totpLastUsedStep: input.step,
        },
      });
      if (result.count !== 1) return false;
      const session = await transaction.userSession.updateMany({
        where: {
          id: input.sessionId,
          userId: input.actorUserId,
          revokedAt: null,
          expiresAt: { gt: input.now },
        },
        data: { mfaVerifiedAt: input.now },
      });
      if (session.count !== 1) throw new Error("The authenticated session is no longer active.");
      await writeAudit(transaction, input, "PLATFORM_MFA_ENROLLMENT_COMPLETED", {});
      return true;
    });
  }

  async markTotpVerified(input: {
    actorUserId: string;
    sessionId: string;
    step: number;
    now: Date;
    requestId: string;
  }): Promise<boolean> {
    return this.transaction(async (transaction) => {
      const result = await transaction.platformAdminAssignment.updateMany({
        where: {
          userId: input.actorUserId,
          active: true,
          revokedAt: null,
          totpEnabledAt: { not: null },
          user: { status: UserStatus.ACTIVE },
          OR: [{ totpLastUsedStep: null }, { totpLastUsedStep: { lt: input.step } }],
        },
        data: { totpLastUsedStep: input.step },
      });
      if (result.count !== 1) return false;
      const session = await transaction.userSession.updateMany({
        where: {
          id: input.sessionId,
          userId: input.actorUserId,
          revokedAt: null,
          expiresAt: { gt: input.now },
        },
        data: { mfaVerifiedAt: input.now },
      });
      if (session.count !== 1) throw new Error("The authenticated session is no longer active.");
      await writeAudit(transaction, input, "PLATFORM_MFA_VERIFIED", {});
      return true;
    });
  }
}

type Transaction = Prisma.TransactionClient;

const registrationInclude = {
  regulatoryRecord: true,
  checklistResults: { include: { checklistItem: true } },
  decisions: { orderBy: [{ occurredAt: "asc" as const }, { id: "asc" as const }] },
} satisfies Prisma.SchoolRegistrationProfileInclude;

type RegistrationProfileWithRelations = Prisma.SchoolRegistrationProfileGetPayload<{
  include: typeof registrationInclude;
}>;

async function findAndLockActivePlan(transaction: Transaction, planId: string) {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "saas_plans"
    WHERE "id" = ${planId}::uuid AND "active" = TRUE
    FOR SHARE
  `;
  if (!rows[0]) return null;
  return transaction.saasPlan.findUnique({ where: { id: rows[0].id } });
}

async function latestPrimaryChecklist(transaction: Transaction) {
  const template = await transaction.schoolRegistrationChecklistTemplate.findFirst({
    where: { educationLevel: "PRIMARY" },
    orderBy: { version: "desc" },
    include: { items: true },
  });
  if (!template || template.items.length === 0) {
    throw new PlatformAdminStoreError(
      "CONFLICT",
      "The primary-school registration checklist is not configured.",
    );
  }
  return template;
}

function registrationProfileData(input: CreatePlatformSchoolInput["registration"]) {
  const fields = input ?? {};
  return {
    ownership: fields.ownership,
    schoolType: fields.schoolType,
    county: fields.county,
    subCounty: fields.subCounty,
    physicalLocation: fields.physicalLocation,
    ownerOrSponsor: fields.ownerOrSponsor,
    headteacherFullName: fields.headteacherFullName,
    headteacherPhone: fields.headteacherPhone,
    headteacherEmail: fields.headteacherEmail,
    curriculum: fields.curriculum,
    approximateLearnerCount: fields.approximateLearnerCount,
    approximateTeacherCount: fields.approximateTeacherCount,
    approximateNonTeachingCount: fields.approximateNonTeachingCount,
    primaryContactPerson: fields.primaryContactPerson,
    primaryContactPhone: fields.primaryContactPhone,
  };
}

async function createRegulatoryRecord(
  transaction: Transaction,
  schoolId: string,
  profileId: string,
  input: SchoolRegistrationDraftFields["regulatory"],
): Promise<void> {
  const fields = input ?? {};
  await transaction.schoolRegulatoryRecord.create({
    data: {
      schoolId,
      profileId,
      registrationNumber: fields.registrationNumber,
      status: fields.status,
      issuingAuthority: fields.issuingAuthority,
      certificateType: fields.certificateType,
      certificateIssueDate: parseDate(fields.certificateIssueDate),
      certificateExpiryDate: parseDate(fields.certificateExpiryDate),
    },
  });
}

async function upsertRegulatoryRecord(
  transaction: Transaction,
  schoolId: string,
  profileId: string,
  input: NonNullable<CreatePlatformSchoolInput["registration"]>["regulatory"],
): Promise<void> {
  const fields = input ?? {};
  const data = {
    registrationNumber: fields.registrationNumber,
    status: fields.status,
    issuingAuthority: fields.issuingAuthority,
    certificateType: fields.certificateType,
    certificateIssueDate: parseDate(fields.certificateIssueDate),
    certificateExpiryDate: parseDate(fields.certificateExpiryDate),
  };
  await transaction.schoolRegulatoryRecord.upsert({
    where: { schoolId_profileId: { schoolId, profileId } },
    create: { schoolId, profileId, ...data },
    update: data,
  });
}

async function createChecklistResults(
  transaction: Transaction,
  schoolId: string,
  profileId: string,
  template: Awaited<ReturnType<typeof latestPrimaryChecklist>>,
): Promise<void> {
  const now = new Date();
  await transaction.schoolRegistrationChecklistResult.createMany({
    data: template.items.map((item) => ({
      schoolId,
      profileId,
      checklistItemId: item.id,
      updatedAt: now,
    })),
  });
}

async function getRegistrationInTransaction(
  transaction: Transaction,
  schoolId: string,
): Promise<SchoolRegistrationAggregate | null> {
  const school = await transaction.school.findUnique({
    where: { id: schoolId },
    include: {
      registrationProfiles: {
        orderBy: [{ cycleNumber: "desc" }],
        take: 1,
        include: registrationInclude,
      },
    },
  });
  const profile = school?.registrationProfiles[0];
  return school && profile ? { school, registration: mapRegistration(profile) } : null;
}

function mapRegistration(
  profile: RegistrationProfileWithRelations,
): SchoolRegistrationProfileRecord {
  return {
    id: profile.id,
    schoolId: profile.schoolId,
    cycleNumber: profile.cycleNumber,
    workflowStatus: profile.workflowStatus,
    ownership: profile.ownership,
    schoolType: profile.schoolType,
    county: profile.county,
    subCounty: profile.subCounty,
    physicalLocation: profile.physicalLocation,
    ownerOrSponsor: profile.ownerOrSponsor,
    headteacherFullName: profile.headteacherFullName,
    headteacherPhone: profile.headteacherPhone,
    headteacherEmail: profile.headteacherEmail,
    educationLevel: "PRIMARY",
    curriculum: profile.curriculum,
    approximateLearnerCount: profile.approximateLearnerCount,
    approximateTeacherCount: profile.approximateTeacherCount,
    approximateNonTeachingCount: profile.approximateNonTeachingCount,
    primaryContactPerson: profile.primaryContactPerson,
    primaryContactPhone: profile.primaryContactPhone,
    submittedAt: profile.submittedAt,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
    regulatoryRecord: profile.regulatoryRecord
      ? {
          ...profile.regulatoryRecord,
        }
      : null,
    checklist: profile.checklistResults.map((result) => ({
      id: result.id,
      key: result.checklistItem.key,
      title: result.checklistItem.title,
      required: result.checklistItem.required,
      sourceReference: result.checklistItem.sourceReference,
      ownershipApplies: result.checklistItem.ownershipApplies,
      outcome: result.outcome,
      reviewerUserId: result.reviewerUserId,
      reviewedAt: result.reviewedAt,
      comments: result.comments,
      reason: result.reason,
    })),
    decisions: profile.decisions.map((decision) => ({
      id: decision.id,
      fromStatus: decision.fromStatus,
      toStatus: decision.toStatus,
      actorUserId: decision.actorUserId,
      occurredAt: decision.occurredAt,
      comments: decision.comments,
      reason: decision.reason,
    })),
  };
}

function parseDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined || value === null) return value;
  return new Date(`${value}T00:00:00.000Z`);
}

function validateSubmission(
  school: { name: string; contactPhone: string | null },
  profile: {
    ownership: string | null;
    schoolType: string | null;
    county: string | null;
    subCounty: string | null;
    physicalLocation: string | null;
    ownerOrSponsor: string | null;
    headteacherFullName: string | null;
    headteacherPhone: string | null;
    primaryContactPerson: string | null;
    primaryContactPhone: string | null;
  },
  regulatoryRecord: { status: string | null } | null,
): string[] {
  const required: Array<[string, string | null]> = [
    ["official school name", school.name],
    ["school phone", school.contactPhone],
    ["ownership", profile.ownership],
    ["school type", profile.schoolType],
    ["county", profile.county],
    ["sub-county", profile.subCounty],
    ["physical location", profile.physicalLocation],
    ["owner or sponsoring body", profile.ownerOrSponsor],
    ["headteacher name", profile.headteacherFullName],
    ["headteacher phone", profile.headteacherPhone],
    ["primary contact person", profile.primaryContactPerson],
    ["primary contact phone", profile.primaryContactPhone],
    ["regulatory status", regulatoryRecord?.status ?? null],
  ];
  return required.filter(([, value]) => !value?.trim()).map(([label]) => label);
}

function registrationTransition(
  from: SchoolRegistrationProfileWithStatus["workflowStatus"],
  input: ReviewSchoolRegistrationInput,
): { to: SchoolRegistrationProfileWithStatus["workflowStatus"] } {
  const targetByAction = {
    START_REVIEW: ["SUBMITTED", "UNDER_REVIEW"],
    REQUEST_CHANGES: ["UNDER_REVIEW", "CHANGES_REQUESTED"],
    APPROVE: ["UNDER_REVIEW", "APPROVED"],
    REJECT: ["UNDER_REVIEW", "REJECTED"],
  } as const;
  const [expected, to] = targetByAction[input.action];
  if (from !== expected) {
    throw new PlatformAdminStoreError(
      "INVALID_TRANSITION",
      `Registration cannot ${input.action.toLowerCase().replace("_", " ")} from ${from}.`,
    );
  }
  if ((input.action === "REQUEST_CHANGES" || input.action === "REJECT") && !input.reason?.trim()) {
    throw new PlatformAdminStoreError(
      "VALIDATION_FAILED",
      "A reason is required for this registration decision.",
    );
  }
  return { to };
}

type SchoolRegistrationProfileWithStatus = {
  workflowStatus:
    | "DRAFT"
    | "SUBMITTED"
    | "UNDER_REVIEW"
    | "CHANGES_REQUESTED"
    | "APPROVED"
    | "REJECTED";
};

async function assignPlanInTransaction(
  transaction: Transaction,
  input: { actorUserId: string; requestId: string; planId: string },
  school: { id: string; name: string },
  plan: {
    id: string;
    code: string;
    name: string;
    entitlements: Prisma.JsonValue;
  },
): Promise<SchoolSubscriptionRecord> {
  const current = await transaction.schoolSubscription.findFirst({
    where: { schoolId: school.id, endedAt: null },
  });
  if (current?.planId === plan.id) {
    return {
      id: current.id,
      schoolId: school.id,
      schoolName: school.name,
      planId: plan.id,
      planCode: current.planCode,
      planName: current.planName,
      entitlements: asEntitlements(current.entitlements),
      assignedByUserId: current.assignedByUserId,
      assignedAt: current.assignedAt,
      endedAt: current.endedAt,
    };
  }
  const now = new Date();
  if (current) {
    await transaction.schoolSubscription.update({
      where: { id: current.id },
      data: { endedAt: now },
    });
  }
  const subscription = await transaction.schoolSubscription.create({
    data: {
      schoolId: school.id,
      planId: plan.id,
      planCode: plan.code,
      planName: plan.name,
      entitlements: toPrismaJsonObject(asEntitlements(plan.entitlements)),
      assignedByUserId: input.actorUserId,
      assignedAt: now,
    },
  });
  await writeAudit(transaction, input, "PLATFORM_SUBSCRIPTION_ASSIGNED", {
    schoolId: school.id,
    subscriptionId: subscription.id,
    planId: plan.id,
    replacedSubscriptionId: current?.id ?? null,
  });
  return mapSubscription(subscription, school.name);
}

function toPrismaJsonObject(value: SaasPlanEntitlements): Prisma.InputJsonObject {
  return value;
}

async function lockSchool(
  transaction: Transaction,
  schoolId: string,
): Promise<{ id: string; name: string } | null> {
  const result = await transaction.$queryRaw<Array<{ id: string; name: string }>>`
    SELECT "id", "name" FROM "schools" WHERE "id" = ${schoolId}::uuid FOR UPDATE
  `;
  return result[0] ?? null;
}

function isAllowedSchoolTransition(from: SchoolStatus, to: SchoolStatus): boolean {
  return (
    (from === SchoolStatus.ACTIVE && to === SchoolStatus.SUSPENDED) ||
    (from === SchoolStatus.SUSPENDED && to === SchoolStatus.ACTIVE)
  );
}

function mapPlan(plan: {
  id: string;
  code: string;
  name: string;
  description: string | null;
  entitlements: Prisma.JsonValue;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}): SaasPlanRecord {
  return { ...plan, entitlements: asEntitlements(plan.entitlements) };
}

function mapSubscription(
  subscription: {
    id: string;
    schoolId: string;
    planId: string;
    planCode: string;
    planName: string;
    entitlements: Prisma.JsonValue;
    assignedByUserId: string;
    assignedAt: Date;
    endedAt: Date | null;
  },
  schoolName: string,
): SchoolSubscriptionRecord {
  return {
    id: subscription.id,
    schoolId: subscription.schoolId,
    schoolName,
    planId: subscription.planId,
    planCode: subscription.planCode,
    planName: subscription.planName,
    entitlements: asEntitlements(subscription.entitlements),
    assignedByUserId: subscription.assignedByUserId,
    assignedAt: subscription.assignedAt,
    endedAt: subscription.endedAt,
  };
}

function asEntitlements(value: Prisma.JsonValue): SaasPlanEntitlements {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Stored plan entitlements must be a JSON object.");
  }
  const entitlements: SaasPlanEntitlements = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== "boolean" && typeof item !== "number" && typeof item !== "string") {
      throw new Error("Stored plan entitlements contain an unsupported value.");
    }
    entitlements[key] = item;
  }
  return entitlements;
}

function asRecord(value: Prisma.JsonValue): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  return value;
}

async function writeAudit(
  transaction: Transaction,
  input: { actorUserId: string; requestId: string },
  eventType: string,
  metadata: Prisma.InputJsonObject,
): Promise<void> {
  await transaction.securityAuditEvent.create({
    data: {
      actorUserId: input.actorUserId,
      eventType,
      outcome: "SUCCESS",
      requestId: input.requestId,
      metadata,
    },
  });
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function serializable<T>(
  prisma: PrismaClient,
  operation: (transaction: Transaction) => Promise<T>,
  options?: { maxWait: number; timeout: number },
): Promise<T> {
  const txOptions = resolveTransactionOptions(options);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: txOptions.maxWait,
        timeout: txOptions.timeout,
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034") {
        throw error;
      }
      if (attempt === 2) {
        throw new PlatformAdminStoreError(
          "CONCURRENT_CHANGE",
          "The subscription changed concurrently. Retry the request.",
        );
      }
    }
  }
  throw new Error("The platform subscription retry limit was exceeded.");
}
