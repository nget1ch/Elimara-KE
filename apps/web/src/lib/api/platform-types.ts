export type PlatformSchoolStatus = "ACTIVE" | "PAUSED" | "SUSPENDED" | "CLOSED";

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

/** Aggregate facts returned with each school in the platform list (TD-5). */
export type PlatformSchoolOperations = {
  activeStaff: number;
  activeStudents: number;
  administrators: Array<{ name: string | null }>;
};

export type PlatformSchool = {
  id: string;
  name: string;
  contactEmail: string | null;
  contactPhone: string | null;
  status: PlatformSchoolStatus;
  createdAt: string;
  updatedAt: string;
  /** Present on list responses only. */
  operations?: PlatformSchoolOperations;
};

export type PlatformSchoolRegistrationDecision = {
  id: string;
  fromStatus: SchoolRegistrationWorkflowStatus | null;
  toStatus: SchoolRegistrationWorkflowStatus;
  actorUserId: string;
  occurredAt: string;
  comments: string | null;
  reason: string | null;
};

export type PlatformSchoolRegistrationChecklistItem = {
  id: string;
  key: string;
  title: string;
  required: boolean;
  sourceReference: string | null;
  ownershipApplies: SchoolRegistrationOwnership | null;
  outcome: SchoolRegistrationChecklistOutcome;
  reviewerUserId: string | null;
  reviewedAt: string | null;
  comments: string | null;
  reason: string | null;
};

export type PlatformSchoolRegulatoryRecord = {
  id: string;
  schoolId: string;
  profileId: string;
  registrationNumber: string | null;
  status: SchoolRegulatoryStatus | null;
  issuingAuthority: string | null;
  certificateType: string | null;
  certificateIssueDate: string | null;
  certificateExpiryDate: string | null;
  verificationOutcome: SchoolRegulatoryVerificationOutcome;
  verificationReviewerUserId: string | null;
  verificationReviewedAt: string | null;
  verificationComments: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PlatformSchoolRegistrationProfile = {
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
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  regulatoryRecord: PlatformSchoolRegulatoryRecord | null;
  checklist: PlatformSchoolRegistrationChecklistItem[];
  decisions: PlatformSchoolRegistrationDecision[];
};

export type PlatformSchoolRegistration = {
  school: PlatformSchool;
  registration: PlatformSchoolRegistrationProfile;
};

export type PlatformPlan = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  entitlements: Record<string, boolean | number | string>;
  /** TD-5: subscription term in days, or null for an open-ended plan. */
  termLengthDays: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PlatformSubscription = {
  id: string;
  schoolId: string;
  schoolName: string;
  planId: string;
  planCode: string;
  planName: string;
  entitlements: Record<string, boolean | number | string>;
  assignedByUserId: string;
  assignedAt: string;
  endedAt: string | null;
  /** TD-5: server-recorded term dates; null for open-ended assignments. */
  termEndsAt: string | null;
  graceEndsAt: string | null;
  /** TD-5: computed by the server when the record was returned. */
  state: PlatformSubscriptionState;
};

export type PlatformSubscriptionState = "OPEN_ENDED" | "ACTIVE" | "GRACE" | "EXPIRED" | "ENDED";

/** TD-5: the platform-wide subscription policy. */
export type PlatformSubscriptionPolicy = {
  gracePeriodDays: number;
  reminderDaysBeforeExpiry: number[];
  remindOnExpiryDay: boolean;
  graceReminderIntervalDays: number | null;
  reminderDaysBeforeGraceEnd: number[];
  updatedAt: string | null;
  updatedByUserId: string | null;
};

export type PlatformAuditEvent = {
  id: string;
  actorUserId: string | null;
  eventType: string;
  outcome: string;
  requestId: string | null;
  occurredAt: string;
  metadata: Record<string, unknown>;
};

export type PlatformPage<T> = {
  data: T[];
  meta: { limit: number; offset: number; total: number };
};

export type PlatformSummary = {
  schools: Record<PlatformSchoolStatus, number>;
  activePlans: number;
  activeSubscriptions: number;
};

export type PlatformMfaStatus = {
  enrolled: boolean;
  sessionVerified: boolean;
};

export type PlatformRole =
  | "PLATFORM_OWNER"
  | "PLATFORM_ADMINISTRATOR"
  | "PLATFORM_SECURITY_ADMINISTRATOR"
  | "PLATFORM_ANALYST"
  | "PLATFORM_SUPPORT";

export type PlatformAccess = {
  access: "platform";
  role: PlatformRole;
};

export type PlatformAssignmentStatus = "ACTIVE" | "INACTIVE" | "REVOKED" | "UNMAPPED";

export type PlatformAdminDirectoryEntry = {
  userId: string;
  role: PlatformRole | null;
  assignmentStatus: PlatformAssignmentStatus;
  accountStatus: string;
  grantedAt: string | null;
  revokedAt: string | null;
  email?: string;
  mfaEnrolled?: boolean;
};

/** TD-5: a payment actually received from a school, recorded by a platform administrator. */
export type PlatformPayment = {
  id: string;
  schoolId: string;
  schoolName: string;
  subscriptionId: string | null;
  amountMinor: number;
  currency: string;
  receivedOn: string;
  reference: string;
  recordedByUserId: string;
  recordedAt: string;
  voidedAt: string | null;
  voidedByUserId: string | null;
  voidReason: string | null;
};

/** TD-5: revenue from non-voided recorded payments, per received month and currency. */
export type PlatformRevenue = {
  fromMonth: string;
  months: Array<{ month: string; currency: string; amountMinor: number; payments: number }>;
};

export type PlatformThemePreference = "LIGHT" | "DARK" | "SYSTEM";

/** TD-5: the signed-in platform user's own settings (personal). */
export type PlatformAccountProfile = {
  userId: string;
  email: string;
  contactPhone: string | null;
  themePreference: PlatformThemePreference | null;
};

/** TD-5: platform-wide customer support contacts (not personal details). */
export type PlatformSupportContacts = {
  supportEmail: string | null;
  supportPhone: string | null;
  supportUrl: string | null;
  supportHours: string | null;
  updatedAt: string | null;
  updatedByUserId: string | null;
};
