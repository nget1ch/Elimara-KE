export type PlatformSchoolStatus = "ACTIVE" | "SUSPENDED" | "CLOSED";

export type PlatformSchoolRecord = {
  id: string;
  name: string;
  contactEmail: string | null;
  contactPhone: string | null;
  status: PlatformSchoolStatus;
  createdAt: Date;
  updatedAt: Date;
};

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
};

export type UpdateSaasPlanInput = PlatformSchoolWrite & {
  planId: string;
  code?: string;
  name?: string;
  description?: string | null;
  entitlements?: SaasPlanEntitlements;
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
  getSummary(): Promise<PlatformSummary>;
  listPlatformAdmins(
    query: PlatformAdminDirectoryQuery,
  ): Promise<PlatformPage<PlatformAdminDirectoryRecord>>;
  listAuditEvents(
    query: PlatformAuditQuery,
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
