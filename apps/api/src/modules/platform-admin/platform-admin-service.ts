import { createHmac } from "node:crypto";
import type {
  ChangePlatformSchoolStatusInput,
  CreatePlatformSchoolInput,
  CreateSaasPlanInput,
  IdentityStore,
  PlatformAdminDirectoryRecord,
  PlatformAdminStore,
  PlatformAuditQuery,
  PlatformSchoolListQuery,
  ReopenClosedPlatformSchoolInput,
  SaasPlanListQuery,
  UpdatePlatformSchoolInput,
  UpdateSaasPlanInput,
} from "@elimara/database";
import {
  PlatformAdminStoreError,
  type PlatformAuditEventQuery,
  type PlatformSubscriptionPolicyInput,
  type PlatformSupportContactsInput,
  type PlatformThemePreference,
  type RecordPlatformPaymentInput,
  type SchoolSubscriptionRecord,
  subscriptionTermState,
} from "@elimara/database";
import type { AppConfig } from "../../config/env.js";
import { ApiError } from "../../http/errors/api-error.js";
import {
  isPlatformRole,
  type PlatformPermission,
  type PlatformRole,
  platformAuditEventAllowlist,
} from "../authorization/platform-permissions.js";
import type {
  AuthenticatedSession,
  AuthService,
  PlatformSessionAuthorization,
} from "../identity/auth-service.js";
import {
  createTotpSecret,
  decryptTotpSecret,
  encryptTotpSecret,
  matchingTotpStep,
  totpProvisioningUri,
} from "./totp.js";

type RegistrationDraftStoreInput = Parameters<
  PlatformAdminStore["updateSchoolRegistrationDraft"]
>[0];
type RegistrationReviewStoreInput = Parameters<PlatformAdminStore["reviewSchoolRegistration"]>[0];
type RegistrationChecklistStoreInput = Parameters<
  PlatformAdminStore["updateSchoolRegistrationChecklist"]
>[0];
type RegulatoryVerificationStoreInput = Parameters<
  PlatformAdminStore["updateSchoolRegulatoryVerification"]
>[0];
type RegistrationStoreResult = Awaited<ReturnType<PlatformAdminStore["getSchoolRegistration"]>>;

const mfaAttemptLimitByIdentity = 10;
const mfaAttemptLimitByAddress = 60;

export type PlatformAdminDirectoryEntry = {
  userId: string;
  role: PlatformRole | null;
  assignmentStatus: "ACTIVE" | "INACTIVE" | "REVOKED" | "UNMAPPED";
  accountStatus: string;
  grantedAt: Date | null;
  revokedAt: Date | null;
  email?: string;
  mfaEnrolled?: boolean;
};

export type PlatformAdminRequestContext = {
  authenticatedSession: AuthenticatedSession;
  requestId: string;
  address: string;
};

export class PlatformAdminService {
  constructor(
    private readonly store: PlatformAdminStore,
    private readonly identityStore: IdentityStore,
    private readonly authService: AuthService,
    private readonly config: AppConfig,
  ) {}

  async listSchools(context: PlatformAdminRequestContext, query: PlatformSchoolListQuery) {
    await this.requirePermission(context, "platform.schools.read");
    const page = await this.store.listSchools(query);
    const operations = await this.store.summarizeSchoolOperations(
      page.items.map((school) => school.id),
    );
    return {
      ...page,
      items: page.items.map((school) => ({
        ...school,
        operations: operations.get(school.id) ?? {
          activeStaff: 0,
          activeStudents: 0,
          administrators: [],
        },
      })),
    };
  }

  async getSchool(context: PlatformAdminRequestContext, schoolId: string) {
    await this.requirePermission(context, "platform.schools.read");
    const school = await this.store.getSchool(schoolId);
    if (!school) throw notFound("SCHOOL_NOT_FOUND", "The school was not found.");
    return school;
  }

  async createSchool(
    context: PlatformAdminRequestContext,
    input: Omit<CreatePlatformSchoolInput, "actorUserId" | "requestId">,
  ) {
    const { session } = await this.requirePermission(context, "platform.schools.create");
    await this.requirePermission(context, "platform.subscriptions.assign");
    const plan = await this.store.getPlan(input.planId);
    if (!plan) throw notFound("PLAN_NOT_FOUND", "The subscription plan was not found.");
    if (!plan.active) {
      throw new ApiError(409, "PLAN_INACTIVE", "An inactive plan cannot be assigned.");
    }
    return this.run(() =>
      this.store.createSchool({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      }),
    );
  }

  async getSchoolRegistration(
    context: PlatformAdminRequestContext,
    schoolId: string,
  ): Promise<NonNullable<RegistrationStoreResult>> {
    await this.requirePermission(context, "platform.schools.read");
    const registration = await this.store.getSchoolRegistration(schoolId);
    if (!registration)
      throw notFound("SCHOOL_REGISTRATION_NOT_FOUND", "The registration was not found.");
    return registration;
  }

  async updateSchoolRegistrationDraft(
    context: PlatformAdminRequestContext,
    input: Omit<RegistrationDraftStoreInput, "actorUserId" | "requestId">,
  ): Promise<NonNullable<RegistrationStoreResult>> {
    const { session } = await this.requirePermission(context, "platform.schools.update");
    return this.run(async () => {
      const registration = await this.store.updateSchoolRegistrationDraft({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      });
      if (!registration)
        throw notFound("SCHOOL_REGISTRATION_NOT_FOUND", "An editable draft was not found.");
      return registration;
    });
  }

  async submitSchoolRegistration(
    context: PlatformAdminRequestContext,
    schoolId: string,
  ): Promise<NonNullable<RegistrationStoreResult>> {
    return this.run(async (): Promise<NonNullable<RegistrationStoreResult>> => {
      const { session } = await this.requirePermission(context, "platform.schools.update");
      const registration = await this.store.submitSchoolRegistration({
        schoolId,
        actorUserId: session.user.id,
        requestId: context.requestId,
      });
      if (!registration)
        throw notFound("SCHOOL_REGISTRATION_NOT_FOUND", "The registration was not found.");
      return registration;
    });
  }

  async reviewSchoolRegistration(
    context: PlatformAdminRequestContext,
    input: Omit<RegistrationReviewStoreInput, "actorUserId" | "requestId">,
  ): Promise<NonNullable<RegistrationStoreResult>> {
    const { session } = await this.requirePermission(context, "platform.schools.update");
    return this.run(async () => {
      const registration = await this.store.reviewSchoolRegistration({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      });
      if (!registration)
        throw notFound("SCHOOL_REGISTRATION_NOT_FOUND", "The registration was not found.");
      return registration;
    });
  }

  async updateSchoolRegistrationChecklist(
    context: PlatformAdminRequestContext,
    input: Omit<RegistrationChecklistStoreInput, "actorUserId" | "requestId">,
  ): Promise<NonNullable<RegistrationStoreResult>> {
    const { session } = await this.requirePermission(context, "platform.schools.update");
    return this.run(async () => {
      const registration = await this.store.updateSchoolRegistrationChecklist({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      });
      if (!registration)
        throw notFound("CHECKLIST_ITEM_NOT_FOUND", "The checklist item was not found.");
      return registration;
    });
  }

  async updateSchoolRegulatoryVerification(
    context: PlatformAdminRequestContext,
    input: Omit<RegulatoryVerificationStoreInput, "actorUserId" | "requestId">,
  ): Promise<NonNullable<RegistrationStoreResult>> {
    const { session } = await this.requirePermission(context, "platform.schools.update");
    return this.run(async () => {
      const registration = await this.store.updateSchoolRegulatoryVerification({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      });
      if (!registration) {
        throw notFound("REGULATORY_RECORD_NOT_FOUND", "The regulatory record was not found.");
      }
      return registration;
    });
  }

  async updateSchool(
    context: PlatformAdminRequestContext,
    input: Omit<UpdatePlatformSchoolInput, "actorUserId" | "requestId">,
  ) {
    const { session } = await this.requirePermission(context, "platform.schools.update");
    return this.run(async () => {
      const school = await this.store.updateSchool({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      });
      if (!school) throw notFound("SCHOOL_NOT_FOUND", "The school was not found.");
      return school;
    });
  }

  async changeSchoolStatus(
    context: PlatformAdminRequestContext,
    input: Omit<ChangePlatformSchoolStatusInput, "actorUserId" | "requestId">,
  ) {
    const { session } = await this.requirePermission(context, "platform.schools.status.change");
    if (input.status === "CLOSED") {
      throw new ApiError(
        409,
        "INVALID_TRANSITION",
        "School closure and reopening are unavailable in Milestone 1.",
      );
    }
    return this.run(async () => {
      const school = await this.store.changeSchoolStatus({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      });
      if (!school) throw notFound("SCHOOL_NOT_FOUND", "The school was not found.");
      return school;
    });
  }

  async reopenClosedSchool(
    context: PlatformAdminRequestContext,
    _input: Omit<ReopenClosedPlatformSchoolInput, "actorUserId" | "requestId">,
  ): Promise<never> {
    await this.requirePermission(context, "platform.schools.status.change");
    throw new ApiError(
      409,
      "INVALID_TRANSITION",
      "School closure and reopening are unavailable in Milestone 1.",
    );
  }

  async listPlans(context: PlatformAdminRequestContext, query: SaasPlanListQuery) {
    await this.requirePermission(context, "platform.plans.read");
    return this.store.listPlans(query);
  }

  async getPlan(context: PlatformAdminRequestContext, planId: string) {
    await this.requirePermission(context, "platform.plans.read");
    const plan = await this.store.getPlan(planId);
    if (!plan) throw notFound("PLAN_NOT_FOUND", "The subscription plan was not found.");
    return plan;
  }

  async createPlan(
    context: PlatformAdminRequestContext,
    input: Omit<CreateSaasPlanInput, "actorUserId" | "requestId">,
  ) {
    const { session } = await this.requirePermission(context, "platform.plans.create");
    return this.run(() =>
      this.store.createPlan({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      }),
    );
  }

  async updatePlan(
    context: PlatformAdminRequestContext,
    input: Omit<UpdateSaasPlanInput, "actorUserId" | "requestId">,
  ) {
    const permission =
      input.active === false ? "platform.plans.deactivate" : "platform.plans.update";
    const { session } = await this.requirePermission(context, permission);
    return this.run(async () => {
      const plan = await this.store.updatePlan({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      });
      if (!plan) throw notFound("PLAN_NOT_FOUND", "The subscription plan was not found.");
      return plan;
    });
  }

  async listSubscriptions(
    context: PlatformAdminRequestContext,
    schoolId: string,
    query: PlatformAuditQuery,
  ) {
    await this.requirePermission(context, "platform.subscriptions.read");
    if (!(await this.store.getSchool(schoolId))) {
      throw notFound("SCHOOL_NOT_FOUND", "The school was not found.");
    }
    const page = await this.store.listSubscriptions(schoolId, query);
    return { ...page, items: page.items.map((item) => withTermState(item)) };
  }

  async assignPlan(
    context: PlatformAdminRequestContext,
    input: {
      schoolId: string;
      planId: string;
    },
  ) {
    const { session } = await this.requirePermission(context, "platform.subscriptions.assign");
    if (!(await this.store.getSchool(input.schoolId))) {
      throw notFound("SCHOOL_NOT_FOUND", "The school was not found.");
    }
    const plan = await this.store.getPlan(input.planId);
    if (!plan) throw notFound("PLAN_NOT_FOUND", "The subscription plan was not found.");
    if (!plan.active) {
      throw new ApiError(409, "PLAN_INACTIVE", "An inactive plan cannot be assigned.");
    }
    return withTermState(
      await this.run(() =>
        this.store.assignPlan({
          ...input,
          actorUserId: session.user.id,
          requestId: context.requestId,
        }),
      ),
    );
  }

  async endSubscription(context: PlatformAdminRequestContext, input: { schoolId: string }) {
    const { session } = await this.requirePermission(context, "platform.subscriptions.end");
    const storeInput = {
      ...input,
      actorUserId: session.user.id,
      requestId: context.requestId,
    };
    const subscription = await this.store.endSubscription(storeInput);
    if (!subscription) {
      const school = await this.store.getSchool(input.schoolId);
      if (!school) throw notFound("SCHOOL_NOT_FOUND", "The school was not found.");
    }
    return subscription;
  }

  /** TD-5: starts a new term of the school's current plan. Uses the assignment permission. */
  async renewSubscription(context: PlatformAdminRequestContext, input: { schoolId: string }) {
    const { session } = await this.requirePermission(context, "platform.subscriptions.assign");
    if (!(await this.store.getSchool(input.schoolId))) {
      throw notFound("SCHOOL_NOT_FOUND", "The school was not found.");
    }
    const subscription = await this.run(() =>
      this.store.renewSubscription({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      }),
    );
    if (!subscription) {
      throw new ApiError(
        409,
        "NO_CURRENT_SUBSCRIPTION",
        "The school has no current plan assignment to renew.",
      );
    }
    return withTermState(subscription);
  }

  /** TD-5: read with Subscriptions read access (Owner and Administrator). */
  async getSubscriptionPolicy(context: PlatformAdminRequestContext) {
    await this.requirePermission(context, "platform.subscriptions.read");
    return this.store.getSubscriptionPolicy();
  }

  /** TD-5: changing the policy uses the plan-management permission (Administrator). */
  async updateSubscriptionPolicy(
    context: PlatformAdminRequestContext,
    input: PlatformSubscriptionPolicyInput,
  ) {
    const { session } = await this.requirePermission(context, "platform.plans.update");
    return this.run(() =>
      this.store.updateSubscriptionPolicy({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      }),
    );
  }

  async getSummary(context: PlatformAdminRequestContext) {
    await this.requirePermission(context, "platform.overview.read");
    return this.store.getSummary();
  }

  async listPlatformAdmins(context: PlatformAdminRequestContext, query: PlatformAuditQuery) {
    const role = await this.requireRolePermission(context, {
      PLATFORM_OWNER: "platform.admins.read",
      PLATFORM_ADMINISTRATOR: "platform.admins.read",
      PLATFORM_SECURITY_ADMINISTRATOR: "platform.admins.security.read",
      PLATFORM_ANALYST: null,
      PLATFORM_SUPPORT: null,
    });
    const visibility = {
      PLATFORM_OWNER: {
        analystAssignmentsOnly: false,
        includeEmail: true,
        includeMfaEnrolled: true,
      },
      PLATFORM_ADMINISTRATOR: {
        analystAssignmentsOnly: true,
        includeEmail: false,
        includeMfaEnrolled: false,
      },
      PLATFORM_SECURITY_ADMINISTRATOR: {
        analystAssignmentsOnly: false,
        includeEmail: false,
        includeMfaEnrolled: true,
      },
      PLATFORM_ANALYST: null,
      PLATFORM_SUPPORT: null,
    } as const;
    const roleVisibility = visibility[role];
    if (!roleVisibility) throw forbidden();
    const page = await this.store.listPlatformAdmins({ ...query, ...roleVisibility });
    return {
      items: page.items.map((record) => mapPlatformAdminDirectoryRecord(record, role)),
      total: page.total,
    };
  }

  /** TD-5: the caller's own account settings; read without recent MFA, like MFA status. */
  async getAccountProfile(context: PlatformAdminRequestContext) {
    const { session } = await this.requirePermission(context, "platform.profile.self.read", false);
    const profile = await this.store.getAccountProfile(session.user.id);
    if (!profile) throw forbidden();
    return profile;
  }

  async updateAccountProfile(
    context: PlatformAdminRequestContext,
    input: { contactPhone?: string | null; themePreference?: PlatformThemePreference | null },
  ) {
    const { session } = await this.requirePermission(context, "platform.profile.self.update");
    const profile = await this.run(() =>
      this.store.updateAccountProfile({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      }),
    );
    if (!profile) throw forbidden();
    return profile;
  }

  async getSupportContacts(context: PlatformAdminRequestContext) {
    await this.requirePermission(context, "platform.settings.support.read");
    return this.store.getSupportContacts();
  }

  async updateSupportContacts(
    context: PlatformAdminRequestContext,
    input: PlatformSupportContactsInput,
  ) {
    const { session } = await this.requirePermission(context, "platform.settings.support.update");
    return this.run(() =>
      this.store.updateSupportContacts({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      }),
    );
  }

  async listPayments(
    context: PlatformAdminRequestContext,
    query: { limit: number; offset: number; schoolId?: string; includeVoided: boolean },
  ) {
    await this.requirePermission(context, "platform.payments.read");
    return this.store.listPayments(query);
  }

  async recordPayment(
    context: PlatformAdminRequestContext,
    input: Omit<RecordPlatformPaymentInput, "actorUserId" | "requestId" | "subscriptionId"> & {
      subscriptionId?: string | null;
    },
  ) {
    const { session } = await this.requirePermission(context, "platform.payments.record");
    return this.run(() =>
      this.store.recordPayment({
        ...input,
        subscriptionId: input.subscriptionId ?? null,
        actorUserId: session.user.id,
        requestId: context.requestId,
      }),
    );
  }

  async voidPayment(
    context: PlatformAdminRequestContext,
    input: { paymentId: string; reason: string },
  ) {
    const { session } = await this.requirePermission(context, "platform.payments.record");
    const payment = await this.run(() =>
      this.store.voidPayment({
        ...input,
        actorUserId: session.user.id,
        requestId: context.requestId,
      }),
    );
    if (!payment) throw notFound("PAYMENT_NOT_FOUND", "The payment record was not found.");
    return payment;
  }

  /** Revenue = non-voided recorded payments, grouped by received month and currency (UTC). */
  async getRevenueByMonth(context: PlatformAdminRequestContext, months: number) {
    await this.requirePermission(context, "platform.payments.read");
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
    const fromMonth = start.toISOString().slice(0, 10);
    return { fromMonth, months: await this.store.getRevenueByMonth(fromMonth) };
  }

  async listAuditEvents(context: PlatformAdminRequestContext, query: PlatformAuditEventQuery) {
    const role = await this.requireRolePermission(context, {
      PLATFORM_OWNER: "platform.audit.read",
      PLATFORM_ADMINISTRATOR: "platform.audit.read.operations",
      PLATFORM_SECURITY_ADMINISTRATOR: "platform.audit.read.security",
      PLATFORM_ANALYST: null,
      PLATFORM_SUPPORT: null,
    });
    return this.store.listAuditEvents(query, platformAuditEventAllowlist[role]);
  }

  async getTotpStatus(context: PlatformAdminRequestContext) {
    const { session } = await this.requirePermission(context, "platform.mfa.self.read", false);
    const admin = await this.store.getPlatformMfa(session.user.id);
    if (!admin?.active || admin.revokedAt) throw forbidden();
    const age = session.mfaVerifiedAt
      ? Date.now() - session.mfaVerifiedAt.getTime()
      : Number.POSITIVE_INFINITY;
    return {
      enrolled: admin.totpEnabledAt !== null && admin.totpSecretEncrypted !== null,
      sessionVerified: age >= 0 && age <= 12 * 60 * 60 * 1000,
    };
  }

  async startTotpEnrollment(
    context: PlatformAdminRequestContext,
    password: string,
  ): Promise<{ secret: string; provisioningUri: string }> {
    const { session } = await this.requirePermission(context, "platform.mfa.self.enroll", false);
    const userId = session.user.id;
    const email = session.user.email;
    const admin = await this.store.getPlatformMfa(userId);
    if (!admin?.active || admin.revokedAt) {
      throw forbidden();
    }
    if (admin.totpEnabledAt) {
      throw new ApiError(
        409,
        "PLATFORM_MFA_ALREADY_ENABLED",
        "Platform multi-factor authentication is already enabled.",
      );
    }
    if (!(await this.authService.verifyCurrentPassword(userId, email, password))) {
      await this.auditMfaFailure(userId, context.requestId);
      throw new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }
    const secret = createTotpSecret();
    const encryptedSecret = encryptTotpSecret(secret, this.config.PLATFORM_MFA_ENCRYPTION_KEY);
    const saved = await this.store.savePendingTotpSecret({
      actorUserId: userId,
      userId,
      requestId: context.requestId,
      secret: encryptedSecret,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });
    if (!saved) throw forbidden();
    return {
      secret,
      provisioningUri: totpProvisioningUri(secret, email),
    };
  }

  async completeTotpEnrollment(context: PlatformAdminRequestContext, code: string): Promise<void> {
    const { session } = await this.requirePermission(context, "platform.mfa.self.verify", false);
    const userId = session.user.id;
    const record = await this.prepareMfaAttempt(userId, context.address, context.requestId);
    if (
      !record.active ||
      record.revokedAt ||
      record.totpEnabledAt ||
      !record.pendingTotpSecretEncrypted ||
      !record.pendingTotpSecretExpiresAt ||
      record.pendingTotpSecretExpiresAt <= new Date()
    ) {
      throw forbidden();
    }
    const secret = decryptTotpSecret(
      record.pendingTotpSecretEncrypted,
      this.config.PLATFORM_MFA_ENCRYPTION_KEY,
    );
    const now = new Date();
    const step = matchingTotpStep(secret, code, now);
    if (step === null) {
      await this.auditMfaFailure(userId, context.requestId);
      throw invalidTotp();
    }
    const enabled = await this.store.completeTotpEnrollment({
      actorUserId: userId,
      sessionId: session.sessionId,
      encryptedSecret: record.pendingTotpSecretEncrypted,
      step,
      now,
      requestId: context.requestId,
    });
    if (!enabled) throw invalidTotp();
  }

  async verifyTotp(context: PlatformAdminRequestContext, code: string): Promise<void> {
    const { session } = await this.requirePermission(context, "platform.mfa.self.verify", false);
    const userId = session.user.id;
    const record = await this.prepareMfaAttempt(userId, context.address, context.requestId);
    if (
      !record.active ||
      record.revokedAt ||
      !record.totpEnabledAt ||
      !record.totpSecretEncrypted
    ) {
      throw forbidden();
    }
    const secret = decryptTotpSecret(
      record.totpSecretEncrypted,
      this.config.PLATFORM_MFA_ENCRYPTION_KEY,
    );
    const now = new Date();
    const step = matchingTotpStep(secret, code, now);
    if (step === null || (record.totpLastUsedStep !== null && step <= record.totpLastUsedStep)) {
      await this.auditMfaFailure(userId, context.requestId);
      throw invalidTotp();
    }
    const verified = await this.store.markTotpVerified({
      actorUserId: userId,
      sessionId: session.sessionId,
      step,
      now,
      requestId: context.requestId,
    });
    if (!verified) {
      await this.auditMfaFailure(userId, context.requestId);
      throw invalidTotp();
    }
  }

  private requirePermission(
    context: PlatformAdminRequestContext | undefined,
    permission: PlatformPermission | Readonly<Record<PlatformRole, PlatformPermission | null>>,
    requireMfa = true,
  ): Promise<PlatformSessionAuthorization> {
    if (!context?.requestId) throw forbidden();
    return this.authService.requirePlatformSessionPermission(
      context.authenticatedSession,
      permission,
      requireMfa,
    );
  }

  private async requireRolePermission(
    context: PlatformAdminRequestContext,
    permissionByRole: Record<PlatformRole, PlatformPermission | null>,
  ): Promise<PlatformRole> {
    const authorization = await this.requirePermission(context, permissionByRole);
    return authorization.role;
  }

  private async prepareMfaAttempt(userId: string, address: string, requestId: string) {
    const [identityKey, addressKey] = [
      hmac(this.config.RATE_LIMIT_HMAC_KEY, `platform-mfa-user:${userId}`),
      hmac(this.config.RATE_LIMIT_HMAC_KEY, `platform-mfa-address:${address}`),
    ];
    const limits = await this.identityStore.incrementLoginLimits(
      identityKey,
      addressKey,
      new Date(),
    );
    if (
      limits.emailHits > mfaAttemptLimitByIdentity ||
      limits.addressHits > mfaAttemptLimitByAddress
    ) {
      await this.auditMfaFailure(userId, requestId);
      throw new ApiError(429, "TOO_MANY_ATTEMPTS", "Too many verification attempts.");
    }
    const record = await this.store.getPlatformMfa(userId);
    if (!record) throw forbidden();
    return record;
  }

  private async auditMfaFailure(userId: string, requestId: string): Promise<void> {
    await this.identityStore.recordAudit({
      userId,
      eventType: "PLATFORM_MFA_REJECTED",
      outcome: "FAILURE",
      requestId,
    });
  }

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof PlatformAdminStoreError) {
        switch (error.code) {
          case "CONFLICT":
            throw new ApiError(409, error.code, error.message);
          case "INVALID_TRANSITION":
            throw new ApiError(409, error.code, error.message);
          case "PLATFORM_ADMIN_REQUIRED":
            throw forbidden();
          case "CONCURRENT_CHANGE":
            throw new ApiError(409, error.code, error.message);
          case "VALIDATION_FAILED":
            throw new ApiError(422, error.code, error.message);
        }
      }
      throw error;
    }
  }
}

function hmac(key: string, value: string): string {
  return createHmac("sha256", key).update(value).digest("hex");
}

function invalidTotp(): ApiError {
  return new ApiError(401, "INVALID_MFA_CODE", "The multi-factor code is invalid or expired.");
}

function forbidden(): ApiError {
  return new ApiError(403, "FORBIDDEN", "You are not authorized to perform this action.");
}

function mapPlatformAdminDirectoryRecord(
  record: PlatformAdminDirectoryRecord,
  viewerRole: PlatformRole,
): PlatformAdminDirectoryEntry {
  const mappedRole = record.role && isPlatformRole(record.role) ? record.role : null;
  const assignmentStatus = record.revokedAt
    ? "REVOKED"
    : !record.active
      ? "INACTIVE"
      : mappedRole === null
        ? "UNMAPPED"
        : "ACTIVE";
  const entry: PlatformAdminDirectoryEntry = {
    userId: record.userId,
    role: mappedRole,
    assignmentStatus,
    accountStatus: record.accountStatus,
    grantedAt: record.grantedAt,
    revokedAt: record.revokedAt,
  };
  if (viewerRole === "PLATFORM_OWNER") {
    if (record.email === null || record.mfaEnrolled === null) {
      throw new Error("Owner directory fields were not selected by the platform store.");
    }
    entry.email = record.email;
    entry.mfaEnrolled = record.mfaEnrolled;
  } else if (viewerRole === "PLATFORM_SECURITY_ADMINISTRATOR") {
    if (record.mfaEnrolled === null) {
      throw new Error("Security directory MFA metadata was not selected by the platform store.");
    }
    entry.mfaEnrolled = record.mfaEnrolled;
  }
  return entry;
}

function notFound(code: string, message: string): ApiError {
  return new ApiError(404, code, message);
}

/** Adds the server-authoritative term state (TD-5) to a subscription record. */
function withTermState<T extends SchoolSubscriptionRecord>(subscription: T) {
  return { ...subscription, state: subscriptionTermState(subscription, new Date()) };
}
