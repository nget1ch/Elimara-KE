import type {
  PlatformSubscriptionPolicyInput,
  PlatformSubscriptionPolicyRecord,
} from "./subscription-terms.js";

export type PlatformSchoolStatus = "ACTIVE" | "PAUSED" | "SUSPENDED" | "CLOSED";

/**
 * Supported school lifecycle transitions (TD-5, project-owner delegated decision). PAUSED is a
 * temporary hold and SUSPENDED is platform enforcement; both deny school access because tenant
 * checks require ACTIVE. A pause may be escalated to a suspension, but a suspension is never
 * softened to a pause. Closing and reopening remain unavailable.
 */
export const platformSchoolTransitions: ReadonlyArray<
  readonly [PlatformSchoolStatus, PlatformSchoolStatus]
> = [
  ["ACTIVE", "PAUSED"],
  ["PAUSED", "ACTIVE"],
  ["ACTIVE", "SUSPENDED"],
  ["SUSPENDED", "ACTIVE"],
  ["PAUSED", "SUSPENDED"],
];

export function isAllowedPlatformSchoolTransition(
  from: PlatformSchoolStatus,
  to: PlatformSchoolStatus,
): boolean {
  return platformSchoolTransitions.some(([source, target]) => source === from && target === to);
}

export type PlatformSchoolRecord = {
  id: string;
  name: string;
  contactEmail: string | null;
  contactPhone: string | null;
  status: PlatformSchoolStatus;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Aggregate operational facts for one school (TD-5, project-owner delegated decision). Only
 * counts and administrator display names leave the tenant: no emails, identifiers or records.
 * - activeStaff: Staff rows with status ACTIVE.
 * - activeStudents: Student rows with status ACTIVE.
 * - administrators: members with an ACTIVE membership and an active school-wide grant of the
 *   reserved `school_admin` role; `name` comes from their ACTIVE staff profile, or is null when
 *   none is linked.
 */
export type PlatformSchoolOperations = {
  activeStaff: number;
  activeStudents: number;
  administrators: Array<{ name: string | null }>;
};

export const SCHOOL_ADMIN_ROLE_KEY = "school_admin";

export type PlatformSchoolListQuery = {
  limit: number;
  offset: number;
  status?: PlatformSchoolStatus;
  search?: string;
};

export type PlatformPage<T> = {
  items: T[];
  total: number;
};

export type PlatformSchoolWrite = {
  actorUserId: string;
  requestId: string;
};

export type SchoolRegistrationWorkflowStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "CHANGES_REQUESTED"
  | "APPROVED"
  | "REJECTED";

export type SchoolRegistrationOwnership = "PUBLIC" | "PRIVATE";
export type SchoolRegistrationType = "DAY" | "BOARDING" | "MIXED";
export type SchoolRegulatoryStatus = "REGISTERED" | "PENDING" | "NOT_REGISTERED";
export type SchoolRegulatoryVerificationOutcome = "NOT_REVIEWED" | "VERIFIED" | "DISCREPANCY";
export type SchoolRegistrationChecklistOutcome =
  | "PENDING"
  | "VERIFIED"
  | "NOT_VERIFIED"
  | "NOT_APPLICABLE";

export type SchoolRegistrationDraftFields = {
  ownership?: SchoolRegistrationOwnership | null;
  schoolType?: SchoolRegistrationType | null;
  county?: string | null;
  subCounty?: string | null;
  physicalLocation?: string | null;
  ownerOrSponsor?: string | null;
  headteacherFullName?: string | null;
  headteacherPhone?: string | null;
  headteacherEmail?: string | null;
  curriculum?: string | null;
  approximateLearnerCount?: number | null;
  approximateTeacherCount?: number | null;
  approximateNonTeachingCount?: number | null;
  primaryContactPerson?: string | null;
  primaryContactPhone?: string | null;
  regulatory?: {
    registrationNumber?: string | null;
    status?: SchoolRegulatoryStatus | null;
    issuingAuthority?: string | null;
    certificateType?: string | null;
    certificateIssueDate?: string | null;
    certificateExpiryDate?: string | null;
  };
};

export type SchoolRegistrationDecision = {
  id: string;
  fromStatus: SchoolRegistrationWorkflowStatus | null;
  toStatus: SchoolRegistrationWorkflowStatus;
  actorUserId: string;
  occurredAt: Date;
  comments: string | null;
  reason: string | null;
};

export type SchoolRegistrationChecklistEntry = {
  id: string;
  key: string;
  title: string;
  required: boolean;
  sourceReference: string | null;
  ownershipApplies: SchoolRegistrationOwnership | null;
  outcome: SchoolRegistrationChecklistOutcome;
  reviewerUserId: string | null;
  reviewedAt: Date | null;
  comments: string | null;
  reason: string | null;
};

export type SchoolRegistrationRegulatoryRecord = {
  id: string;
  registrationNumber: string | null;
  status: SchoolRegulatoryStatus | null;
  issuingAuthority: string | null;
  certificateType: string | null;
  certificateIssueDate: Date | null;
  certificateExpiryDate: Date | null;
  verificationOutcome: SchoolRegulatoryVerificationOutcome;
  verificationReviewerUserId: string | null;
  verificationReviewedAt: Date | null;
  verificationComments: string | null;
};

export type SchoolRegistrationProfileRecord = {
  id: string;
  schoolId: string;
  cycleNumber: number;
  workflowStatus: SchoolRegistrationWorkflowStatus;
  ownership: SchoolRegistrationOwnership | null;
  schoolType: SchoolRegistrationType | null;
  county: string | null;
  subCounty: string | null;
  physicalLocation: string | null;
  ownerOrSponsor: string | null;
  headteacherFullName: string | null;
  headteacherPhone: string | null;
  headteacherEmail: string | null;
  educationLevel: "PRIMARY";
  curriculum: string | null;
  approximateLearnerCount: number | null;
  approximateTeacherCount: number | null;
  approximateNonTeachingCount: number | null;
  primaryContactPerson: string | null;
  primaryContactPhone: string | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  regulatoryRecord: SchoolRegistrationRegulatoryRecord | null;
  checklist: SchoolRegistrationChecklistEntry[];
  decisions: SchoolRegistrationDecision[];
};

export type SchoolRegistrationAggregate = {
  school: PlatformSchoolRecord;
  registration: SchoolRegistrationProfileRecord;
};

export type CreatePlatformSchoolInput = PlatformSchoolWrite & {
  name: string;
  contactEmail?: string;
  contactPhone?: string;
  planId: string;
  registration?: SchoolRegistrationDraftFields;
};

export type UpdatePlatformSchoolInput = PlatformSchoolWrite & {
  schoolId: string;
  name?: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
};

export type UpdateSchoolRegistrationDraftInput = PlatformSchoolWrite & {
  schoolId: string;
  name?: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  registration: SchoolRegistrationDraftFields;
};

export type SchoolRegistrationAction = "START_REVIEW" | "REQUEST_CHANGES" | "APPROVE" | "REJECT";

export type ReviewSchoolRegistrationInput = PlatformSchoolWrite & {
  schoolId: string;
  action: SchoolRegistrationAction;
  comments?: string;
  reason?: string;
};

export type UpdateSchoolRegistrationChecklistInput = PlatformSchoolWrite & {
  schoolId: string;
  itemKey: string;
  outcome: SchoolRegistrationChecklistOutcome;
  comments?: string;
  reason?: string;
};

export type UpdateSchoolRegulatoryVerificationInput = PlatformSchoolWrite & {
  schoolId: string;
  outcome: Exclude<SchoolRegulatoryVerificationOutcome, "NOT_REVIEWED">;
  comments?: string | null;
};

export type ChangePlatformSchoolStatusInput = PlatformSchoolWrite & {
  schoolId: string;
  status: PlatformSchoolStatus;
  reason: string;
};

export type ReopenClosedPlatformSchoolInput = PlatformSchoolWrite & {
  schoolId: string;
  reason: string;
};

export type SaasPlanEntitlements = Record<string, boolean | number | string>;

export type SaasPlanRecord = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  entitlements: SaasPlanEntitlements;
  /** TD-5: term in days, or null for an open-ended plan. */
  termLengthDays: number | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type SaasPlanListQuery = {
  limit: number;
  offset: number;
  active?: boolean;
  search?: string;
};

export type CreateSaasPlanInput = PlatformSchoolWrite & {
  code: string;
  name: string;
  description?: string;
  entitlements: SaasPlanEntitlements;
  termLengthDays?: number | null;
};

export type UpdateSaasPlanInput = PlatformSchoolWrite & {
  planId: string;
  code?: string;
  name?: string;
  description?: string | null;
  entitlements?: SaasPlanEntitlements;
  termLengthDays?: number | null;
  active?: boolean;
};

export type SchoolSubscriptionRecord = {
  id: string;
  schoolId: string;
  schoolName: string;
  planId: string;
  planCode: string;
  planName: string;
  entitlements: SaasPlanEntitlements;
  assignedByUserId: string;
  assignedAt: Date;
  endedAt: Date | null;
  /** TD-5: null for open-ended assignments. */
  termEndsAt: Date | null;
  graceEndsAt: Date | null;
};

/** A current subscription with a term, as read by the subscription processor (TD-5). */
export type SubscriptionProcessingRecord = {
  id: string;
  schoolId: string;
  schoolStatus: PlatformSchoolStatus;
  planName: string;
  termEndsAt: Date;
  graceEndsAt: Date;
  expiryRecordedAt: Date | null;
  /** Active members holding an active school-wide school_admin grant, with active accounts. */
  recipientUserIds: string[];
};

export type PlatformAuditRecord = {
  id: string;
  actorUserId: string | null;
  eventType: string;
  outcome: string;
  requestId: string | null;
  occurredAt: Date;
  metadata: Record<string, unknown>;
};

export type PlatformSummary = {
  schools: Record<PlatformSchoolStatus, number>;
  activePlans: number;
  activeSubscriptions: number;
};

export type PlatformMfaRecord = {
  passwordHash: string | null;
  active: boolean;
  revokedAt: Date | null;
  pendingTotpSecretEncrypted: string | null;
  pendingTotpSecretExpiresAt: Date | null;
  totpSecretEncrypted: string | null;
  totpEnabledAt: Date | null;
  totpLastUsedStep: number | null;
};

export type PlatformAuditQuery = {
  limit: number;
  offset: number;
};

/** TD-5: server-side audit search and filters. Always intersected with the role's allowlist. */
export type PlatformAuditEventQuery = PlatformAuditQuery & {
  /** Case-insensitive match on event type or request ID. */
  search?: string;
  eventType?: string;
  outcome?: string;
  actorUserId?: string;
  occurredFrom?: Date;
  /** Exclusive upper bound. */
  occurredBefore?: Date;
};

export type PlatformThemePreference = "LIGHT" | "DARK" | "SYSTEM";

/** TD-5: a platform user's own account settings. Personal, not platform-wide. */
export type PlatformAccountProfileRecord = {
  userId: string;
  email: string;
  contactPhone: string | null;
  themePreference: PlatformThemePreference | null;
};

/** TD-5: platform-wide customer support contacts shown to schools. */
export type PlatformSupportContactsRecord = {
  supportEmail: string | null;
  supportPhone: string | null;
  supportUrl: string | null;
  supportHours: string | null;
  updatedAt: Date | null;
  updatedByUserId: string | null;
};

export type PlatformSupportContactsInput = Omit<
  PlatformSupportContactsRecord,
  "updatedAt" | "updatedByUserId"
>;

/** TD-5: a payment actually received from a school, recorded by a platform administrator. */
export type PlatformPaymentRecordView = {
  id: string;
  schoolId: string;
  schoolName: string;
  subscriptionId: string | null;
  amountMinor: number;
  currency: string;
  /** Calendar date the payment was received, YYYY-MM-DD. */
  receivedOn: string;
  reference: string;
  recordedByUserId: string;
  recordedAt: Date;
  voidedAt: Date | null;
  voidedByUserId: string | null;
  voidReason: string | null;
};

export type PlatformPaymentQuery = PlatformAuditQuery & {
  schoolId?: string;
  includeVoided: boolean;
};

export type RecordPlatformPaymentInput = PlatformSchoolWrite & {
  schoolId: string;
  subscriptionId: string | null;
  amountMinor: number;
  currency: string;
  receivedOn: string;
  reference: string;
};

/** Revenue for one calendar month and currency, from non-voided recorded payments. */
export type PlatformRevenueMonth = {
  month: string;
  currency: string;
  amountMinor: number;
  payments: number;
};

export type PlatformAdminDirectoryQuery = {
  limit: number;
  offset: number;
  analystAssignmentsOnly: boolean;
  includeEmail: boolean;
  includeMfaEnrolled: boolean;
};

export type PlatformAdminDirectoryRecord = {
  userId: string;
  role: string | null;
  active: boolean;
  accountStatus: string;
  grantedAt: Date | null;
  revokedAt: Date | null;
  email: string | null;
  mfaEnrolled: boolean | null;
};

export interface PlatformAdminStore {
  listSchools(query: PlatformSchoolListQuery): Promise<PlatformPage<PlatformSchoolRecord>>;
  summarizeSchoolOperations(
    schoolIds: readonly string[],
  ): Promise<Map<string, PlatformSchoolOperations>>;
  getSchool(schoolId: string): Promise<PlatformSchoolRecord | null>;
  createSchool(input: CreatePlatformSchoolInput): Promise<PlatformSchoolRecord>;
  updateSchool(input: UpdatePlatformSchoolInput): Promise<PlatformSchoolRecord | null>;
  getSchoolRegistration(schoolId: string): Promise<SchoolRegistrationAggregate | null>;
  updateSchoolRegistrationDraft(
    input: UpdateSchoolRegistrationDraftInput,
  ): Promise<SchoolRegistrationAggregate | null>;
  submitSchoolRegistration(
    input: PlatformSchoolWrite & { schoolId: string },
  ): Promise<SchoolRegistrationAggregate | null>;
  reviewSchoolRegistration(
    input: ReviewSchoolRegistrationInput,
  ): Promise<SchoolRegistrationAggregate | null>;
  updateSchoolRegistrationChecklist(
    input: UpdateSchoolRegistrationChecklistInput,
  ): Promise<SchoolRegistrationAggregate | null>;
  updateSchoolRegulatoryVerification(
    input: UpdateSchoolRegulatoryVerificationInput,
  ): Promise<SchoolRegistrationAggregate | null>;
  changeSchoolStatus(input: ChangePlatformSchoolStatusInput): Promise<PlatformSchoolRecord | null>;
  reopenClosedSchool(input: ReopenClosedPlatformSchoolInput): Promise<PlatformSchoolRecord | null>;
  listPlans(query: SaasPlanListQuery): Promise<PlatformPage<SaasPlanRecord>>;
  getPlan(planId: string): Promise<SaasPlanRecord | null>;
  createPlan(input: CreateSaasPlanInput): Promise<SaasPlanRecord>;
  updatePlan(input: UpdateSaasPlanInput): Promise<SaasPlanRecord | null>;
  listSubscriptions(
    schoolId: string,
    query: PlatformAuditQuery,
  ): Promise<PlatformPage<SchoolSubscriptionRecord>>;
  assignPlan(
    input: PlatformSchoolWrite & { schoolId: string; planId: string },
  ): Promise<SchoolSubscriptionRecord>;
  endSubscription(
    input: PlatformSchoolWrite & { schoolId: string },
  ): Promise<SchoolSubscriptionRecord | null>;
  /** Starts a new term of the current plan; null when the school has no current assignment. */
  renewSubscription(
    input: PlatformSchoolWrite & { schoolId: string },
  ): Promise<SchoolSubscriptionRecord | null>;
  getSubscriptionPolicy(): Promise<PlatformSubscriptionPolicyRecord>;
  updateSubscriptionPolicy(
    input: PlatformSchoolWrite & PlatformSubscriptionPolicyInput,
  ): Promise<PlatformSubscriptionPolicyRecord>;
  /** Current subscriptions with a term whose expiry has not yet been recorded. */
  listSubscriptionsForProcessing(limit: number): Promise<SubscriptionProcessingRecord[]>;
  /** Records expiry once, with a system audit event; false if already recorded or not due. */
  recordSubscriptionExpiry(subscriptionId: string, now: Date): Promise<boolean>;
  getSummary(): Promise<PlatformSummary>;
  listPlatformAdmins(
    query: PlatformAdminDirectoryQuery,
  ): Promise<PlatformPage<PlatformAdminDirectoryRecord>>;
  getAccountProfile(userId: string): Promise<PlatformAccountProfileRecord | null>;
  updateAccountProfile(
    input: PlatformSchoolWrite & {
      contactPhone?: string | null;
      themePreference?: PlatformThemePreference | null;
    },
  ): Promise<PlatformAccountProfileRecord | null>;
  getSupportContacts(): Promise<PlatformSupportContactsRecord>;
  updateSupportContacts(
    input: PlatformSchoolWrite & PlatformSupportContactsInput,
  ): Promise<PlatformSupportContactsRecord>;
  listPayments(query: PlatformPaymentQuery): Promise<PlatformPage<PlatformPaymentRecordView>>;
  recordPayment(input: RecordPlatformPaymentInput): Promise<PlatformPaymentRecordView>;
  /** Null when the payment does not exist; CONFLICT when it is already voided. */
  voidPayment(
    input: PlatformSchoolWrite & { paymentId: string; reason: string },
  ): Promise<PlatformPaymentRecordView | null>;
  /** Monthly totals of non-voided payments received on or after `fromMonth` (YYYY-MM-01). */
  getRevenueByMonth(fromMonth: string): Promise<PlatformRevenueMonth[]>;
  listAuditEvents(
    query: PlatformAuditEventQuery,
    allowedEventTypes: readonly string[],
  ): Promise<PlatformPage<PlatformAuditRecord>>;
  getPlatformMfa(userId: string): Promise<PlatformMfaRecord | null>;
  savePendingTotpSecret(
    input: PlatformSchoolWrite & {
      userId: string;
      secret: string;
      expiresAt: Date;
    },
  ): Promise<boolean>;
  completeTotpEnrollment(input: {
    actorUserId: string;
    sessionId: string;
    encryptedSecret: string;
    step: number;
    now: Date;
    requestId: string;
  }): Promise<boolean>;
  markTotpVerified(input: {
    actorUserId: string;
    sessionId: string;
    step: number;
    now: Date;
    requestId: string;
  }): Promise<boolean>;
}

export class PlatformAdminStoreError extends Error {
  constructor(
    readonly code:
      | "CONFLICT"
      | "INVALID_TRANSITION"
      | "PLATFORM_ADMIN_REQUIRED"
      | "CONCURRENT_CHANGE"
      | "VALIDATION_FAILED",
    message: string,
  ) {
    super(message);
    this.name = "PlatformAdminStoreError";
  }
}
