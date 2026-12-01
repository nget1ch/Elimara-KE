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
  PlatformSchoolOperations,
  PlatformSchoolRecord,
  PlatformSummary,
  ReopenClosedPlatformSchoolInput,
  SaasPlanListQuery,
  SaasPlanRecord,
  SchoolSubscriptionRecord,
  UpdatePlatformSchoolInput,
  UpdateSaasPlanInput,
} from "@elimara/database";
import {
  computeSubscriptionTerm,
  DEFAULT_SUBSCRIPTION_POLICY,
  isAllowedPlatformSchoolTransition,
  type PlatformAccountProfileRecord,
  PlatformAdminStoreError,
  type PlatformAuditEventQuery,
  type PlatformPaymentQuery,
  type PlatformPaymentRecordView,
  type PlatformRevenueMonth,
  type PlatformSubscriptionPolicyInput,
  type PlatformSubscriptionPolicyRecord,
  type PlatformSupportContactsInput,
  type PlatformSupportContactsRecord,
  type PlatformThemePreference,
  type RecordPlatformPaymentInput,
  type SubscriptionProcessingRecord,
} from "@elimara/database";

type SchoolRegistrationAggregate = NonNullable<
  Awaited<ReturnType<PlatformAdminStore["getSchoolRegistration"]>>
>;
type SchoolRegistrationProfileRecord = SchoolRegistrationAggregate["registration"];
type SchoolRegistrationWorkflowStatus = SchoolRegistrationProfileRecord["workflowStatus"];
type ReviewSchoolRegistrationInput = Parameters<PlatformAdminStore["reviewSchoolRegistration"]>[0];
type UpdateSchoolRegistrationChecklistInput = Parameters<
  PlatformAdminStore["updateSchoolRegistrationChecklist"]
>[0];
type UpdateSchoolRegistrationDraftInput = Parameters<
  PlatformAdminStore["updateSchoolRegistrationDraft"]
>[0];
type UpdateSchoolRegulatoryVerificationInput = Parameters<
  PlatformAdminStore["updateSchoolRegulatoryVerification"]
>[0];

export class FakePlatformAdminStore implements PlatformAdminStore {
  readonly schools = new Map<string, PlatformSchoolRecord>();
  readonly plans = new Map<string, SaasPlanRecord>();
  readonly subscriptions: SchoolSubscriptionRecord[] = [];
  readonly auditEvents: PlatformAuditRecord[] = [];
  readonly registrations: Map<string, SchoolRegistrationAggregate> = new Map();
  readonly platformAssignments: PlatformAdminDirectoryRecord[] = [];
  readonly mfaRecords = new Map<string, PlatformMfaRecord>();
  failPlanAssignment = false;
  private nextId = 0;

  constructor(
    private readonly onSessionMfaVerified?: (
      userId: string,
      sessionId: string,
      now: Date,
    ) => boolean,
  ) {}

  async listSchools(query: PlatformSchoolListQuery): Promise<PlatformPage<PlatformSchoolRecord>> {
    const search = query.search?.toLowerCase();
    const filtered = [...this.schools.values()]
      .filter((school) => !query.status || school.status === query.status)
      .filter(
        (school) =>
          !search ||
          [school.name, school.contactEmail, school.contactPhone].some((value) =>
            value?.toLowerCase().includes(search),
          ),
      )
      .sort(
        (left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
      );
    return {
      items: filtered.slice(query.offset, query.offset + query.limit),
      total: filtered.length,
    };
  }

  /** Test-only operational facts keyed by school ID; schools not listed have none. */
  readonly schoolOperations = new Map<string, PlatformSchoolOperations>();

  async summarizeSchoolOperations(
    schoolIds: readonly string[],
  ): Promise<Map<string, PlatformSchoolOperations>> {
    return new Map(
      schoolIds.map((id) => [
        id,
        this.schoolOperations.get(id) ?? { activeStaff: 0, activeStudents: 0, administrators: [] },
      ]),
    );
  }

  async getSchool(schoolId: string): Promise<PlatformSchoolRecord | null> {
    return this.schools.get(schoolId) ?? null;
  }

  async createSchool(input: CreatePlatformSchoolInput): Promise<PlatformSchoolRecord> {
    const plan = this.plans.get(input.planId);
    if (!plan?.active) {
      throw new PlatformAdminStoreError("CONFLICT", "An active subscription plan is required.");
    }
    const now = new Date();
    const school: PlatformSchoolRecord = {
      id: this.id(),
      name: input.name,
      contactEmail: input.contactEmail ?? null,
      contactPhone: input.contactPhone ?? null,
      status: "SUSPENDED",
      createdAt: now,
      updatedAt: now,
    };
    const profileId = this.id();
    const profile: SchoolRegistrationProfileRecord = {
      id: profileId,
      schoolId: school.id,
      cycleNumber: 1,
      workflowStatus: "DRAFT",
      ownership: input.registration?.ownership ?? null,
      schoolType: input.registration?.schoolType ?? null,
      county: input.registration?.county ?? null,
      subCounty: input.registration?.subCounty ?? null,
      physicalLocation: input.registration?.physicalLocation ?? null,
      ownerOrSponsor: input.registration?.ownerOrSponsor ?? null,
      headteacherFullName: input.registration?.headteacherFullName ?? null,
      headteacherPhone: input.registration?.headteacherPhone ?? null,
      headteacherEmail: input.registration?.headteacherEmail ?? null,
      educationLevel: "PRIMARY",
      curriculum: input.registration?.curriculum ?? null,
      approximateLearnerCount: input.registration?.approximateLearnerCount ?? null,
      approximateTeacherCount: input.registration?.approximateTeacherCount ?? null,
      approximateNonTeachingCount: input.registration?.approximateNonTeachingCount ?? null,
      primaryContactPerson: input.registration?.primaryContactPerson ?? null,
      primaryContactPhone: input.registration?.primaryContactPhone ?? null,
      submittedAt: null,
      createdAt: now,
      updatedAt: now,
      regulatoryRecord: {
        id: this.id(),
        registrationNumber: input.registration?.regulatory?.registrationNumber ?? null,
        status: input.registration?.regulatory?.status ?? null,
        issuingAuthority: input.registration?.regulatory?.issuingAuthority ?? null,
        certificateType: input.registration?.regulatory?.certificateType ?? null,
        certificateIssueDate:
          parseFakeDate(input.registration?.regulatory?.certificateIssueDate) ?? null,
        certificateExpiryDate:
          parseFakeDate(input.registration?.regulatory?.certificateExpiryDate) ?? null,
        verificationOutcome: "NOT_REVIEWED",
        verificationReviewerUserId: null,
        verificationReviewedAt: null,
        verificationComments: null,
      },
      checklist: [
        {
          id: this.id(),
          key: "SCHOOL_DETAILS_CONFIRMED",
          title: "School details reviewed",
          required: true,
          sourceReference: null,
          ownershipApplies: null,
          outcome: "PENDING",
          reviewerUserId: null,
          reviewedAt: null,
          comments: null,
          reason: null,
        },
        {
          id: this.id(),
          key: "REGULATORY_STATUS_RECORDED",
          title: "Regulatory information reviewed",
          required: true,
          sourceReference: null,
          ownershipApplies: null,
          outcome: "PENDING",
          reviewerUserId: null,
          reviewedAt: null,
          comments: null,
          reason: null,
        },
      ],
      decisions: [
        {
          id: this.id(),
          fromStatus: null,
          toStatus: "DRAFT",
          actorUserId: input.actorUserId,
          occurredAt: now,
          comments: null,
          reason: "Registration draft created.",
        },
      ],
    };
    const subscription: SchoolSubscriptionRecord = {
      id: this.id(),
      schoolId: school.id,
      schoolName: school.name,
      planId: plan.id,
      planCode: plan.code,
      planName: plan.name,
      entitlements: plan.entitlements,
      assignedByUserId: input.actorUserId,
      assignedAt: now,
      endedAt: null,
      ...computeSubscriptionTerm(now, plan.termLengthDays, this.subscriptionPolicy.gracePeriodDays),
    };
    if (this.failPlanAssignment) {
      throw new PlatformAdminStoreError("CONFLICT", "Subscription assignment failed.");
    }
    this.schools.set(school.id, school);
    this.registrations.set(school.id, { school, registration: profile });
    this.subscriptions.push(subscription);
    this.audit(input, "PLATFORM_SCHOOL_CREATED", { schoolId: school.id, status: school.status });
    this.audit(input, "PLATFORM_SUBSCRIPTION_ASSIGNED", {
      schoolId: school.id,
      subscriptionId: subscription.id,
      planId: plan.id,
      replacedSubscriptionId: null,
    });
    this.audit(input, "PLATFORM_SCHOOL_REGISTRATION_DRAFT_CREATED", {
      schoolId: school.id,
      profileId,
      cycleNumber: 1,
    });
    return school;
  }

  async getSchoolRegistration(schoolId: string): Promise<SchoolRegistrationAggregate | null> {
    return this.registrations.get(schoolId) ?? null;
  }

  async updateSchoolRegistrationDraft(
    input: UpdateSchoolRegistrationDraftInput,
  ): Promise<SchoolRegistrationAggregate | null> {
    const aggregate = this.registrations.get(input.schoolId);
    if (
      !aggregate ||
      !["DRAFT", "CHANGES_REQUESTED"].includes(aggregate.registration.workflowStatus)
    ) {
      return null;
    }
    const school = {
      ...aggregate.school,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.contactEmail !== undefined ? { contactEmail: input.contactEmail } : {}),
      ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone } : {}),
      updatedAt: new Date(),
    };
    const { regulatory, ...profileFields } = input.registration;
    let updatedRegulatoryRecord = aggregate.registration.regulatoryRecord;
    if (regulatory !== undefined) {
      const currentRegulatoryRecord = aggregate.registration.regulatoryRecord;
      if (!currentRegulatoryRecord) {
        throw new Error("A registration profile must have a regulatory record.");
      }
      updatedRegulatoryRecord = {
        ...currentRegulatoryRecord,
        registrationNumber: keepIfUndefined(
          regulatory.registrationNumber,
          currentRegulatoryRecord.registrationNumber,
        ),
        status: keepIfUndefined(regulatory.status, currentRegulatoryRecord.status),
        issuingAuthority: keepIfUndefined(
          regulatory.issuingAuthority,
          currentRegulatoryRecord.issuingAuthority,
        ),
        certificateType: keepIfUndefined(
          regulatory.certificateType,
          currentRegulatoryRecord.certificateType,
        ),
        certificateIssueDate: keepIfUndefined(
          parseFakeDate(regulatory.certificateIssueDate),
          currentRegulatoryRecord.certificateIssueDate,
        ),
        certificateExpiryDate: keepIfUndefined(
          parseFakeDate(regulatory.certificateExpiryDate),
          currentRegulatoryRecord.certificateExpiryDate,
        ),
      };
    }
    const registration = {
      ...aggregate.registration,
      ...profileFields,
      updatedAt: new Date(),
      regulatoryRecord: updatedRegulatoryRecord,
    };
    const updated = { school, registration };
    this.schools.set(school.id, school);
    this.registrations.set(school.id, updated);
    this.audit(input, "PLATFORM_SCHOOL_REGISTRATION_DRAFT_UPDATED", {
      schoolId: input.schoolId,
      profileId: registration.id,
    });
    return updated;
  }

  async submitSchoolRegistration(input: {
    actorUserId: string;
    requestId: string;
    schoolId: string;
  }): Promise<SchoolRegistrationAggregate | null> {
    const aggregate = this.registrations.get(input.schoolId);
    if (!aggregate) return null;
    const { school, registration } = aggregate;
    const missing = [
      school.name,
      school.contactPhone,
      registration.ownership,
      registration.schoolType,
      registration.county,
      registration.subCounty,
      registration.physicalLocation,
      registration.ownerOrSponsor,
      registration.headteacherFullName,
      registration.headteacherPhone,
      registration.primaryContactPerson,
      registration.primaryContactPhone,
      registration.regulatoryRecord?.status,
    ].some((value) => !value?.trim());
    if (missing) {
      throw new PlatformAdminStoreError(
        "VALIDATION_FAILED",
        "Required registration fields are missing.",
      );
    }
    if (!["DRAFT", "CHANGES_REQUESTED"].includes(registration.workflowStatus)) {
      throw new PlatformAdminStoreError(
        "INVALID_TRANSITION",
        "Only an open draft can be submitted.",
      );
    }
    const updatedRegistration = {
      ...registration,
      workflowStatus: "SUBMITTED" as const,
      submittedAt: new Date(),
      updatedAt: new Date(),
      decisions: [
        ...registration.decisions,
        this.decision(registration.workflowStatus, "SUBMITTED", input.actorUserId),
      ],
    };
    const updated = { school, registration: updatedRegistration };
    this.registrations.set(input.schoolId, updated);
    this.audit(input, "PLATFORM_SCHOOL_REGISTRATION_SUBMITTED", {
      schoolId: input.schoolId,
      profileId: registration.id,
    });
    return updated;
  }

  async reviewSchoolRegistration(
    input: ReviewSchoolRegistrationInput,
  ): Promise<SchoolRegistrationAggregate | null> {
    const aggregate = this.registrations.get(input.schoolId);
    if (!aggregate) return null;
    const target: Record<
      ReviewSchoolRegistrationInput["action"],
      SchoolRegistrationWorkflowStatus
    > = {
      START_REVIEW: "UNDER_REVIEW",
      REQUEST_CHANGES: "CHANGES_REQUESTED",
      APPROVE: "APPROVED",
      REJECT: "REJECTED",
    };
    const expected: Record<
      ReviewSchoolRegistrationInput["action"],
      SchoolRegistrationWorkflowStatus
    > = {
      START_REVIEW: "SUBMITTED",
      REQUEST_CHANGES: "UNDER_REVIEW",
      APPROVE: "UNDER_REVIEW",
      REJECT: "UNDER_REVIEW",
    };
    const current = aggregate.registration.workflowStatus;
    if (current !== expected[input.action]) {
      throw new PlatformAdminStoreError(
        "INVALID_TRANSITION",
        "Registration transition is not allowed.",
      );
    }
    if (
      (input.action === "REQUEST_CHANGES" || input.action === "REJECT") &&
      !input.reason?.trim()
    ) {
      throw new PlatformAdminStoreError("VALIDATION_FAILED", "A reason is required.");
    }
    if (
      input.action === "APPROVE" &&
      aggregate.registration.checklist.some(
        (item) => item.required && !["VERIFIED", "NOT_APPLICABLE"].includes(item.outcome),
      )
    ) {
      throw new PlatformAdminStoreError(
        "INVALID_TRANSITION",
        "Required checklist items are not verified.",
      );
    }
    if (
      input.action === "APPROVE" &&
      aggregate.registration.regulatoryRecord?.verificationOutcome === "NOT_REVIEWED"
    ) {
      throw new PlatformAdminStoreError(
        "INVALID_TRANSITION",
        "Regulatory information needs an internal verification outcome.",
      );
    }
    const registration = {
      ...aggregate.registration,
      workflowStatus: target[input.action],
      updatedAt: new Date(),
      decisions: [
        ...aggregate.registration.decisions,
        {
          ...this.decision(current, target[input.action], input.actorUserId),
          comments: input.comments ?? null,
          reason: input.reason ?? null,
        },
      ],
    };
    const updated = { school: aggregate.school, registration };
    this.registrations.set(input.schoolId, updated);
    this.audit(input, "PLATFORM_SCHOOL_REGISTRATION_REVIEWED", {
      schoolId: input.schoolId,
      profileId: registration.id,
      action: input.action,
      fromStatus: current,
      toStatus: registration.workflowStatus,
    });
    return updated;
  }

  async updateSchoolRegistrationChecklist(
    input: UpdateSchoolRegistrationChecklistInput,
  ): Promise<SchoolRegistrationAggregate | null> {
    const aggregate = this.registrations.get(input.schoolId);
    if (!aggregate) return null;
    if (aggregate.registration.workflowStatus !== "UNDER_REVIEW") {
      throw new PlatformAdminStoreError(
        "INVALID_TRANSITION",
        "Checklist updates require an active review.",
      );
    }
    const existing = aggregate.registration.checklist.find((item) => item.key === input.itemKey);
    if (!existing) return null;
    const registration = {
      ...aggregate.registration,
      checklist: aggregate.registration.checklist.map((item) =>
        item.id === existing.id
          ? {
              ...item,
              outcome: input.outcome,
              reviewerUserId: input.actorUserId,
              reviewedAt: new Date(),
              comments: input.comments ?? null,
              reason: input.reason ?? null,
            }
          : item,
      ),
    };
    const updated = { school: aggregate.school, registration };
    this.registrations.set(input.schoolId, updated);
    this.audit(input, "PLATFORM_SCHOOL_REGISTRATION_CHECKLIST_REVIEWED", {
      schoolId: input.schoolId,
      profileId: registration.id,
      itemKey: input.itemKey,
      outcome: input.outcome,
    });
    return updated;
  }

  async updateSchoolRegulatoryVerification(
    input: UpdateSchoolRegulatoryVerificationInput,
  ): Promise<SchoolRegistrationAggregate | null> {
    const aggregate = this.registrations.get(input.schoolId);
    if (!aggregate) return null;
    if (aggregate.registration.workflowStatus !== "UNDER_REVIEW") {
      throw new PlatformAdminStoreError(
        "INVALID_TRANSITION",
        "Regulatory verification requires an active review.",
      );
    }
    const record = aggregate.registration.regulatoryRecord;
    if (!record) return null;
    const registration = {
      ...aggregate.registration,
      regulatoryRecord: {
        ...record,
        verificationOutcome: input.outcome,
        verificationReviewerUserId: input.actorUserId,
        verificationReviewedAt: new Date(),
        verificationComments: input.comments ?? null,
      },
    };
    const updated = { school: aggregate.school, registration };
    this.registrations.set(input.schoolId, updated);
    this.audit(input, "PLATFORM_SCHOOL_REGULATORY_INFORMATION_REVIEWED", {
      schoolId: input.schoolId,
      profileId: registration.id,
      outcome: input.outcome,
    });
    return updated;
  }

  async updateSchool(input: UpdatePlatformSchoolInput): Promise<PlatformSchoolRecord | null> {
    const school = this.schools.get(input.schoolId);
    if (!school) return null;
    const updated: PlatformSchoolRecord = {
      ...school,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.contactEmail !== undefined ? { contactEmail: input.contactEmail } : {}),
      ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone } : {}),
      updatedAt: new Date(),
    };
    this.schools.set(school.id, updated);
    this.audit(input, "PLATFORM_SCHOOL_UPDATED", {
      schoolId: school.id,
      changedFields: Object.keys(input).filter(
        (key) => !["actorUserId", "requestId", "schoolId"].includes(key),
      ),
    });
    return updated;
  }

  async changeSchoolStatus(
    input: ChangePlatformSchoolStatusInput,
  ): Promise<PlatformSchoolRecord | null> {
    if (input.status === "CLOSED") {
      throw new PlatformAdminStoreError(
        "INVALID_TRANSITION",
        "School closure and reopening are unavailable in Milestone 1.",
      );
    }
    const school = this.schools.get(input.schoolId);
    if (!school) return null;
    if (school.status === "CLOSED") {
      throw new PlatformAdminStoreError(
        "INVALID_TRANSITION",
        "School closure and reopening are unavailable in Milestone 1.",
      );
    }
    if (school.status === input.status) return school;
    const allowed = isAllowedPlatformSchoolTransition(school.status, input.status);
    if (!allowed) {
      throw new PlatformAdminStoreError(
        "INVALID_TRANSITION",
        `School status cannot transition from ${school.status} to ${input.status}.`,
      );
    }
    const updated = { ...school, status: input.status, updatedAt: new Date() };
    this.schools.set(school.id, updated);
    this.audit(input, "PLATFORM_SCHOOL_STATUS_CHANGED", {
      schoolId: school.id,
      from: school.status,
      to: input.status,
      reason: input.reason,
    });
    return updated;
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
    const filtered = [...this.plans.values()]
      .filter((plan) => query.active === undefined || plan.active === query.active)
      .filter(
        (plan) =>
          !query.search ||
          plan.name.toLowerCase().includes(query.search.toLowerCase()) ||
          plan.code.toLowerCase().includes(query.search.toLowerCase()),
      )
      .sort(
        (left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
      );
    return {
      items: filtered.slice(query.offset, query.offset + query.limit),
      total: filtered.length,
    };
  }

  async getPlan(planId: string): Promise<SaasPlanRecord | null> {
    return this.plans.get(planId) ?? null;
  }

  async createPlan(input: CreateSaasPlanInput): Promise<SaasPlanRecord> {
    if ([...this.plans.values()].some((plan) => plan.code === input.code)) {
      throw new PlatformAdminStoreError("CONFLICT", "A plan with that code already exists.");
    }
    const now = new Date();
    const plan: SaasPlanRecord = {
      id: this.id(),
      code: input.code,
      name: input.name,
      description: input.description ?? null,
      entitlements: input.entitlements,
      termLengthDays: input.termLengthDays ?? null,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    this.plans.set(plan.id, plan);
    this.audit(input, "PLATFORM_PLAN_CREATED", { planId: plan.id, code: plan.code });
    return plan;
  }

  async updatePlan(input: UpdateSaasPlanInput): Promise<SaasPlanRecord | null> {
    const plan = this.plans.get(input.planId);
    if (!plan) return null;
    const updated = { ...plan, ...input, updatedAt: new Date() };
    this.plans.set(plan.id, updated);
    this.audit(input, "PLATFORM_PLAN_UPDATED", {
      planId: plan.id,
      changedFields: Object.keys(input).filter(
        (key) => !["actorUserId", "requestId", "planId"].includes(key),
      ),
    });
    return updated;
  }

  async listSubscriptions(
    schoolId: string,
    query: PlatformAuditQuery,
  ): Promise<PlatformPage<SchoolSubscriptionRecord>> {
    const items = this.subscriptions
      .filter((subscription) => subscription.schoolId === schoolId)
      .sort(
        (left, right) =>
          right.assignedAt.getTime() - left.assignedAt.getTime() || right.id.localeCompare(left.id),
      );
    return { items: items.slice(query.offset, query.offset + query.limit), total: items.length };
  }

  async assignPlan(input: {
    actorUserId: string;
    requestId: string;
    schoolId: string;
    planId: string;
  }): Promise<SchoolSubscriptionRecord> {
    const school = this.schools.get(input.schoolId);
    const plan = this.plans.get(input.planId);
    if (!school || !plan?.active) {
      throw new PlatformAdminStoreError("CONFLICT", "School or active plan not found.");
    }
    const current = this.subscriptions.find(
      (subscription) => subscription.schoolId === school.id && subscription.endedAt === null,
    );
    if (current?.planId === plan.id) return current;
    const now = new Date();
    if (current) current.endedAt = now;
    const subscription: SchoolSubscriptionRecord = {
      id: this.id(),
      schoolId: school.id,
      schoolName: school.name,
      planId: plan.id,
      planCode: plan.code,
      planName: plan.name,
      entitlements: plan.entitlements,
      assignedByUserId: input.actorUserId,
      assignedAt: now,
      endedAt: null,
      ...computeSubscriptionTerm(now, plan.termLengthDays, this.subscriptionPolicy.gracePeriodDays),
    };
    this.subscriptions.push(subscription);
    this.audit(input, "PLATFORM_SUBSCRIPTION_ASSIGNED", {
      schoolId: school.id,
      subscriptionId: subscription.id,
      planId: plan.id,
      replacedSubscriptionId: current?.id ?? null,
    });
    return subscription;
  }

  async endSubscription(input: {
    actorUserId: string;
    requestId: string;
    schoolId: string;
  }): Promise<SchoolSubscriptionRecord | null> {
    const current = this.subscriptions.find(
      (subscription) => subscription.schoolId === input.schoolId && subscription.endedAt === null,
    );
    if (!current) return null;
    current.endedAt = new Date();
    this.audit(input, "PLATFORM_SUBSCRIPTION_ENDED", {
      schoolId: input.schoolId,
      subscriptionId: current.id,
    });
    return current;
  }

  subscriptionPolicy: PlatformSubscriptionPolicyRecord = { ...DEFAULT_SUBSCRIPTION_POLICY };
  /** Test-only recipients per school, standing in for active school_admin grants. */
  readonly schoolAdminRecipients = new Map<string, string[]>();
  readonly expiryRecorded = new Map<string, Date>();

  async renewSubscription(input: {
    actorUserId: string;
    requestId: string;
    schoolId: string;
  }): Promise<SchoolSubscriptionRecord | null> {
    const current = this.subscriptions.find(
      (subscription) => subscription.schoolId === input.schoolId && subscription.endedAt === null,
    );
    if (!current) return null;
    const plan = this.plans.get(current.planId);
    if (!plan?.active) {
      throw new PlatformAdminStoreError(
        "CONFLICT",
        "The current plan is no longer active, so it cannot be renewed. Assign an active plan instead.",
      );
    }
    if (plan.termLengthDays === null) {
      throw new PlatformAdminStoreError(
        "CONFLICT",
        "The current plan has no subscription term, so there is nothing to renew.",
      );
    }
    const now = new Date();
    const start = current.termEndsAt && current.termEndsAt > now ? current.termEndsAt : now;
    current.endedAt = now;
    const subscription: SchoolSubscriptionRecord = {
      ...current,
      id: this.id(),
      planCode: plan.code,
      planName: plan.name,
      entitlements: plan.entitlements,
      assignedByUserId: input.actorUserId,
      assignedAt: now,
      endedAt: null,
      ...computeSubscriptionTerm(
        start,
        plan.termLengthDays,
        this.subscriptionPolicy.gracePeriodDays,
      ),
    };
    this.subscriptions.push(subscription);
    this.audit(input, "PLATFORM_SUBSCRIPTION_RENEWED", {
      schoolId: input.schoolId,
      subscriptionId: subscription.id,
      replacedSubscriptionId: current.id,
      planId: plan.id,
    });
    return subscription;
  }

  async getSubscriptionPolicy(): Promise<PlatformSubscriptionPolicyRecord> {
    return { ...this.subscriptionPolicy };
  }

  async updateSubscriptionPolicy(
    input: { actorUserId: string; requestId: string } & PlatformSubscriptionPolicyInput,
  ): Promise<PlatformSubscriptionPolicyRecord> {
    const previous = this.subscriptionPolicy;
    this.subscriptionPolicy = {
      gracePeriodDays: input.gracePeriodDays,
      reminderDaysBeforeExpiry: [...input.reminderDaysBeforeExpiry].sort((a, b) => b - a),
      remindOnExpiryDay: input.remindOnExpiryDay,
      graceReminderIntervalDays: input.graceReminderIntervalDays,
      reminderDaysBeforeGraceEnd: [...input.reminderDaysBeforeGraceEnd].sort((a, b) => b - a),
      updatedAt: new Date(),
      updatedByUserId: input.actorUserId,
    };
    this.audit(input, "PLATFORM_SUBSCRIPTION_POLICY_UPDATED", {
      changedFields: (
        [
          "gracePeriodDays",
          "reminderDaysBeforeExpiry",
          "remindOnExpiryDay",
          "graceReminderIntervalDays",
          "reminderDaysBeforeGraceEnd",
        ] as const
      ).filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(input[key])),
    });
    return { ...this.subscriptionPolicy };
  }

  async listSubscriptionsForProcessing(limit: number): Promise<SubscriptionProcessingRecord[]> {
    return this.subscriptions
      .filter(
        (subscription) =>
          subscription.endedAt === null &&
          subscription.termEndsAt !== null &&
          subscription.graceEndsAt !== null &&
          !this.expiryRecorded.has(subscription.id),
      )
      .slice(0, limit)
      .map((subscription) => ({
        id: subscription.id,
        schoolId: subscription.schoolId,
        schoolStatus: this.schools.get(subscription.schoolId)?.status ?? "CLOSED",
        planName: subscription.planName,
        termEndsAt: subscription.termEndsAt as Date,
        graceEndsAt: subscription.graceEndsAt as Date,
        expiryRecordedAt: null,
        recipientUserIds: [...(this.schoolAdminRecipients.get(subscription.schoolId) ?? [])],
      }));
  }

  async recordSubscriptionExpiry(subscriptionId: string, now: Date): Promise<boolean> {
    const subscription = this.subscriptions.find((item) => item.id === subscriptionId);
    if (
      !subscription ||
      subscription.endedAt !== null ||
      !subscription.graceEndsAt ||
      subscription.graceEndsAt > now ||
      this.expiryRecorded.has(subscriptionId)
    ) {
      return false;
    }
    this.expiryRecorded.set(subscriptionId, now);
    this.auditEvents.push({
      id: this.id(),
      actorUserId: null,
      eventType: "PLATFORM_SUBSCRIPTION_EXPIRED",
      outcome: "SUCCESS",
      requestId: null,
      occurredAt: now,
      metadata: { schoolId: subscription.schoolId, subscriptionId, planId: subscription.planId },
    });
    return true;
  }

  async getSummary(): Promise<PlatformSummary> {
    const schools = { ACTIVE: 0, PAUSED: 0, SUSPENDED: 0, CLOSED: 0 };
    for (const school of this.schools.values()) schools[school.status] += 1;
    return {
      schools,
      activePlans: [...this.plans.values()].filter((plan) => plan.active).length,
      activeSubscriptions: this.subscriptions.filter(
        (subscription) => subscription.endedAt === null,
      ).length,
    };
  }

  async listPlatformAdmins(
    query: PlatformAdminDirectoryQuery,
  ): Promise<PlatformPage<PlatformAdminDirectoryRecord>> {
    const roleOrder = new Map([
      ["PLATFORM_OWNER", 0],
      ["PLATFORM_ADMINISTRATOR", 1],
      ["PLATFORM_SECURITY_ADMINISTRATOR", 2],
      ["PLATFORM_ANALYST", 3],
      ["PLATFORM_SUPPORT", 4],
    ]);
    const filtered = this.platformAssignments
      .filter(
        (assignment) => !query.analystAssignmentsOnly || assignment.role === "PLATFORM_ANALYST",
      )
      .slice()
      .sort((left, right) => {
        const roleDifference =
          (roleOrder.get(left.role ?? "") ?? 5) - (roleOrder.get(right.role ?? "") ?? 5);
        return (
          roleDifference ||
          left.userId.localeCompare(right.userId) ||
          (right.grantedAt?.getTime() ?? Number.NEGATIVE_INFINITY) -
            (left.grantedAt?.getTime() ?? Number.NEGATIVE_INFINITY) ||
          left.userId.localeCompare(right.userId)
        );
      });
    const items = filtered.slice(query.offset, query.offset + query.limit).map((assignment) => ({
      ...assignment,
      email: query.includeEmail ? assignment.email : null,
      mfaEnrolled: query.includeMfaEnrolled ? assignment.mfaEnrolled : null,
    }));
    return { items, total: filtered.length };
  }

  /** Test-only account settings keyed by user ID; absent means no active assignment. */
  readonly accountProfiles = new Map<string, PlatformAccountProfileRecord>();
  supportContacts: PlatformSupportContactsRecord = {
    supportEmail: null,
    supportPhone: null,
    supportUrl: null,
    supportHours: null,
    updatedAt: null,
    updatedByUserId: null,
  };
  readonly payments: PlatformPaymentRecordView[] = [];

  async getAccountProfile(userId: string): Promise<PlatformAccountProfileRecord | null> {
    const profile = this.accountProfiles.get(userId);
    return profile ? { ...profile } : null;
  }

  async updateAccountProfile(input: {
    actorUserId: string;
    requestId: string;
    contactPhone?: string | null;
    themePreference?: PlatformThemePreference | null;
  }): Promise<PlatformAccountProfileRecord | null> {
    const current = this.accountProfiles.get(input.actorUserId);
    if (!current) return null;
    const changedFields = (["contactPhone", "themePreference"] as const).filter(
      (key) => input[key] !== undefined && input[key] !== current[key],
    );
    const updated = {
      ...current,
      ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone } : {}),
      ...(input.themePreference !== undefined ? { themePreference: input.themePreference } : {}),
    };
    this.accountProfiles.set(input.actorUserId, updated);
    if (changedFields.length > 0) {
      this.audit(input, "PLATFORM_ACCOUNT_PROFILE_UPDATED", { changedFields });
    }
    return { ...updated };
  }

  async getSupportContacts(): Promise<PlatformSupportContactsRecord> {
    return { ...this.supportContacts };
  }

  async updateSupportContacts(
    input: { actorUserId: string; requestId: string } & PlatformSupportContactsInput,
  ): Promise<PlatformSupportContactsRecord> {
    const previous = this.supportContacts;
    this.supportContacts = {
      supportEmail: input.supportEmail,
      supportPhone: input.supportPhone,
      supportUrl: input.supportUrl,
      supportHours: input.supportHours,
      updatedAt: new Date(),
      updatedByUserId: input.actorUserId,
    };
    this.audit(input, "PLATFORM_SUPPORT_CONTACTS_UPDATED", {
      changedFields: (
        ["supportEmail", "supportPhone", "supportUrl", "supportHours"] as const
      ).filter((key) => previous[key] !== input[key]),
    });
    return { ...this.supportContacts };
  }

  async listPayments(
    query: PlatformPaymentQuery,
  ): Promise<PlatformPage<PlatformPaymentRecordView>> {
    const items = this.payments
      .filter((payment) => !query.schoolId || payment.schoolId === query.schoolId)
      .filter((payment) => query.includeVoided || payment.voidedAt === null)
      .sort(
        (left, right) =>
          right.receivedOn.localeCompare(left.receivedOn) ||
          right.recordedAt.getTime() - left.recordedAt.getTime(),
      );
    return { items: items.slice(query.offset, query.offset + query.limit), total: items.length };
  }

  async recordPayment(input: RecordPlatformPaymentInput): Promise<PlatformPaymentRecordView> {
    const school = this.schools.get(input.schoolId);
    if (!school) throw new PlatformAdminStoreError("CONFLICT", "School not found.");
    if (input.subscriptionId) {
      const subscription = this.subscriptions.find((item) => item.id === input.subscriptionId);
      if (subscription?.schoolId !== input.schoolId) {
        throw new PlatformAdminStoreError(
          "CONFLICT",
          "The subscription does not belong to this school.",
        );
      }
    }
    const payment: PlatformPaymentRecordView = {
      id: this.id(),
      schoolId: school.id,
      schoolName: school.name,
      subscriptionId: input.subscriptionId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      receivedOn: input.receivedOn,
      reference: input.reference,
      recordedByUserId: input.actorUserId,
      recordedAt: new Date(),
      voidedAt: null,
      voidedByUserId: null,
      voidReason: null,
    };
    this.payments.push(payment);
    this.audit(input, "PLATFORM_PAYMENT_RECORDED", {
      schoolId: school.id,
      paymentId: payment.id,
      subscriptionId: input.subscriptionId,
    });
    return { ...payment };
  }

  async voidPayment(input: {
    actorUserId: string;
    requestId: string;
    paymentId: string;
    reason: string;
  }): Promise<PlatformPaymentRecordView | null> {
    const payment = this.payments.find((item) => item.id === input.paymentId);
    if (!payment) return null;
    if (payment.voidedAt) {
      throw new PlatformAdminStoreError("CONFLICT", "This payment has already been voided.");
    }
    payment.voidedAt = new Date();
    payment.voidedByUserId = input.actorUserId;
    payment.voidReason = input.reason;
    this.audit(input, "PLATFORM_PAYMENT_VOIDED", {
      schoolId: payment.schoolId,
      paymentId: payment.id,
      reason: input.reason,
    });
    return { ...payment };
  }

  async getRevenueByMonth(fromMonth: string): Promise<PlatformRevenueMonth[]> {
    const totals = new Map<string, PlatformRevenueMonth>();
    for (const payment of this.payments) {
      if (payment.voidedAt || payment.receivedOn < fromMonth) continue;
      const month = payment.receivedOn.slice(0, 7);
      const key = `${month}|${payment.currency}`;
      const row = totals.get(key) ?? {
        month,
        currency: payment.currency,
        amountMinor: 0,
        payments: 0,
      };
      row.amountMinor += payment.amountMinor;
      row.payments += 1;
      totals.set(key, row);
    }
    return [...totals.values()].sort(
      (left, right) =>
        left.month.localeCompare(right.month) || left.currency.localeCompare(right.currency),
    );
  }

  async listAuditEvents(
    query: PlatformAuditEventQuery,
    allowedEventTypes: readonly string[],
  ): Promise<PlatformPage<PlatformAuditRecord>> {
    const search = query.search?.toLowerCase();
    const items = this.auditEvents
      .filter((event) => allowedEventTypes.includes(event.eventType))
      .filter((event) => !query.eventType || event.eventType === query.eventType)
      .filter((event) => !query.outcome || event.outcome === query.outcome)
      .filter((event) => !query.actorUserId || event.actorUserId === query.actorUserId)
      .filter((event) => !query.occurredFrom || event.occurredAt >= query.occurredFrom)
      .filter((event) => !query.occurredBefore || event.occurredAt < query.occurredBefore)
      .filter(
        (event) =>
          !search ||
          event.eventType.toLowerCase().includes(search) ||
          event.eventType.toLowerCase().includes(search.trim().replace(/\s+/g, "_")) ||
          (event.requestId ?? "").toLowerCase().includes(search),
      )
      .slice()
      .sort(
        (left, right) =>
          right.occurredAt.getTime() - left.occurredAt.getTime() || right.id.localeCompare(left.id),
      );
    return { items: items.slice(query.offset, query.offset + query.limit), total: items.length };
  }

  async getPlatformMfa(userId: string): Promise<PlatformMfaRecord | null> {
    return this.mfaRecords.get(userId) ?? null;
  }

  async savePendingTotpSecret(input: {
    actorUserId: string;
    requestId: string;
    userId: string;
    secret: string;
    expiresAt: Date;
  }): Promise<boolean> {
    const record = this.mfaRecords.get(input.userId);
    if (!record?.active || record.revokedAt || record.totpEnabledAt) return false;
    record.pendingTotpSecretEncrypted = input.secret;
    record.pendingTotpSecretExpiresAt = input.expiresAt;
    this.audit(input, "PLATFORM_MFA_ENROLLMENT_STARTED", {});
    return true;
  }

  async completeTotpEnrollment(input: {
    actorUserId: string;
    sessionId: string;
    encryptedSecret: string;
    step: number;
    now: Date;
    requestId: string;
  }): Promise<boolean> {
    const record = this.mfaRecords.get(input.actorUserId);
    if (
      !record?.active ||
      record.revokedAt ||
      record.totpEnabledAt ||
      record.pendingTotpSecretEncrypted !== input.encryptedSecret ||
      !record.pendingTotpSecretExpiresAt ||
      record.pendingTotpSecretExpiresAt <= input.now
    ) {
      return false;
    }
    if (
      this.onSessionMfaVerified &&
      !this.onSessionMfaVerified(input.actorUserId, input.sessionId, input.now)
    ) {
      return false;
    }
    record.pendingTotpSecretEncrypted = null;
    record.pendingTotpSecretExpiresAt = null;
    record.totpSecretEncrypted = input.encryptedSecret;
    record.totpEnabledAt = input.now;
    record.totpLastUsedStep = input.step;
    this.audit(input, "PLATFORM_MFA_ENROLLMENT_COMPLETED", {});
    return true;
  }

  async markTotpVerified(input: {
    actorUserId: string;
    sessionId: string;
    step: number;
    now: Date;
    requestId: string;
  }): Promise<boolean> {
    const record = this.mfaRecords.get(input.actorUserId);
    if (
      !record?.active ||
      record.revokedAt ||
      !record.totpEnabledAt ||
      !record.totpSecretEncrypted ||
      (record.totpLastUsedStep !== null && input.step <= record.totpLastUsedStep)
    ) {
      return false;
    }
    if (
      this.onSessionMfaVerified &&
      !this.onSessionMfaVerified(input.actorUserId, input.sessionId, input.now)
    ) {
      return false;
    }
    record.totpLastUsedStep = input.step;
    this.audit(input, "PLATFORM_MFA_VERIFIED", {});
    return true;
  }

  private id(): string {
    this.nextId += 1;
    return `00000000-0000-4000-8000-${String(this.nextId).padStart(12, "0")}`;
  }

  private decision(
    fromStatus: SchoolRegistrationWorkflowStatus,
    toStatus: SchoolRegistrationWorkflowStatus,
    actorUserId: string,
  ) {
    return {
      id: this.id(),
      fromStatus,
      toStatus,
      actorUserId,
      occurredAt: new Date(),
      comments: null,
      reason: null,
    };
  }

  private audit(
    input: { actorUserId: string; requestId: string },
    eventType: string,
    metadata: Record<string, unknown>,
  ): void {
    this.auditEvents.push({
      id: this.id(),
      actorUserId: input.actorUserId,
      eventType,
      outcome: "SUCCESS",
      requestId: input.requestId,
      occurredAt: new Date(),
      metadata,
    });
  }
}

function parseFakeDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined || value === null) return value;
  return new Date(`${value}T00:00:00.000Z`);
}

function keepIfUndefined<T>(value: T | undefined, current: T): T {
  return value === undefined ? current : value;
}
