export type PlatformSchoolStatus = "ACTIVE" | "SUSPENDED" | "CLOSED";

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

export type PlatformSchool = {
  id: string;
  name: string;
  contactEmail: string | null;
  contactPhone: string | null;
  status: PlatformSchoolStatus;
  createdAt: string;
  updatedAt: string;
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
