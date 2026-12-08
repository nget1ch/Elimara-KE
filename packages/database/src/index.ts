import { Prisma, PrismaClient } from "@prisma/client";
export { Prisma, PrismaClient };

export type {
  AdmissionApplicationPageQuery,
  AdmissionApplicationRecord,
  AdmissionApplicationStatus,
  AdmissionsStore,
  AdmitApplicationInput,
  AdmitApplicationResult,
  ApplicationGuardianInput,
  ApplicationPersonData,
  ApplicationTransitionInput,
  ChangeStudentStatusInput,
  CreateAdmissionApplicationInput,
  CreateGuardianInput,
  CreateStudentGuardianInput,
  EntityPage,
  GuardianStudentRecord,
  GuardianPageQuery,
  GuardianProfileRevisionRecord,
  GuardianRecord,
  ProfileHistoryQuery,
  RemoveStudentGuardianInput,
  StudentGuardianRecord,
  StudentPageQuery,
  StudentPlacementRecord,
  StudentProfileRevisionRecord,
  StudentRecord,
  StudentStatus,
  StudentTransferBranchRecord,
  StudentTransferEventRecord,
  StudentTransferPageQuery,
  StudentTransferRecord,
  StudentTransferStatus,
  StudentTransferType,
  CreateStudentTransferInput,
  TransitionStudentTransferInput,
  UpdateAdmissionApplicationInput,
  UpdateGuardianInput,
  UpdateStudentGuardianInput,
  UpdateStudentProfileInput,
} from "./admissions-contracts.js";
export { AdmissionsStoreError, PrismaAdmissionsStore } from "./admissions-store.js";
export type {
  AcademicSummary,
  AssessmentContext,
  AssessmentPageQuery,
  AssessmentRecord,
  AssessmentResultInput,
  AssessmentResultRecord,
  AssessmentStatus,
  AssessmentStore,
  CorrectAssessmentResultInput,
  CreateAssessmentInput,
  CreateGradingScaleInput,
  EnterResultsInput,
  GradeBandRecord,
  GradingScaleRecord,
  ReportCardItem,
  ResultPage,
  UpdateDraftAssessmentInput,
} from "./assessment-contracts.js";
export {
  AssessmentRuleError,
  assessmentCanEdit,
  assessmentCanEnterMarks,
  assessmentCanTransition,
  calculateGrade,
  normalizeGradeBands,
} from "./assessment-rules.js";
export { AssessmentStoreError, PrismaAssessmentStore } from "./assessment-store.js";
export type {
  AcademicClassRecord,
  AcademicRecordStatus,
  AcademicYearRecord,
  BranchAccessRecord,
  ClassStreamRecord,
  ClassSubjectRecord,
  ConfigurationListQuery,
  ConfigurationPage,
  ConfigurationRecord,
  ConfigurationResource,
  CreateConfigurationInput,
  DeactivateConfigurationInput,
  DeactivationOutcome,
  IdentityStore,
  RateLimitResult,
  SchoolAccessContextRecord,
  SchoolAccessRecord,
  SchoolConfigurationStore,
  SchoolLeadershipRoleKey,
  SchoolProfileRecord,
  SchoolProfileUpdate,
  SessionRecord,
  TermRecord,
  UpdateConfigurationInput,
  UserRecord,
} from "./contracts.js";
export type {
  AllocatePaymentInput,
  BulkPostChargeResult,
  CreateFeeStructureInput,
  UpdateFeeStructureInput,
  CreateFinancialAdjustmentInput,
  CreatePaymentRefundInput,
  FeeStructureItemRecord,
  FeeStructureRecord,
  FinanceContext,
  FinancePageQuery,
  FinanceReport,
  FinanceStore,
  FinancialAccountSummary,
  FinancialChargeRecord,
  FinancialPaymentRecord,
  PaymentAllocationRecord,
  PaymentReconciliationRecord,
  PostBulkChargesInput,
  ReceiptRecord,
  PostStudentChargeInput,
  ReconcilePaymentInput,
  RecordFinancialPaymentInput,
  ReverseAllocationInput,
  ReverseChargeInput,
} from "./finance-contracts.js";
export {
  amountToMinorUnits,
  calculateAccountBalance,
  calculateCollectionRate,
  ensureNotExceeding,
  FinanceRuleError,
  formatMinorUnits,
  getSchoolTodayRange,
} from "./finance-rules.js";
export { FinanceStoreError, PrismaFinanceStore } from "./finance-store.js";
export { SCHOOL_LEADERSHIP_ROLE_KEYS } from "./contracts.js";
export { mapSchoolAccessContext, PrismaIdentityStore } from "./identity-store.js";
export {
  type LibraryBorrowerInput,
  type LibraryCategoryRecord,
  type LibraryContext,
  type LibraryCopyRecord,
  type LibraryItemRecord,
  type LibraryLoanFilter,
  type LibraryLoanRecord,
  type LibraryLoanReport,
  type LibraryPage,
  type LibraryPageQuery,
  type LibraryPolicyRecord,
  type LibraryReservationRecord,
  type LibraryReservationStatus,
  type LibraryStore,
  LibraryStoreError,
  type LibraryStoreErrorCode,
} from "./library-contracts.js";
export { PrismaLibraryStore } from "./library-store.js";
export type {
  ClaimedNotification,
  NotificationChannel,
  NotificationDeliveryResult,
  NotificationDeliveryStatus,
  NotificationPageQuery,
  NotificationRecord,
  NotificationStore,
  QueueNotificationInput,
} from "./notification-contracts.js";
export { NotificationStoreError, PrismaNotificationStore } from "./notification-store.js";
export type {
  AbsenceReasonRecord,
  AttendanceRecordData,
  AttendanceRegisterRecord,
  AttendanceRegisterStatus,
  AttendanceStatus,
  AttendanceSummaryRow,
  AttendanceType,
  AvailabilityRecord,
  CreateAttendanceRegisterInput,
  CreateTimetableLessonInput,
  OperationsContext,
  OperationsPage,
  OperationsPageQuery,
  RecordAttendanceInput,
  RoomRecord,
  SchoolOperationsStore,
  TimetableLessonRecord,
  TimetablePeriodRecord,
  TimetableRecord,
  UpdateTimetableLessonInput,
  Weekday,
} from "./operations-contracts.js";
export type { TimetableConflict, TimetableSlot } from "./operations-rules.js";
export { isWithinAvailability, timetableConflict } from "./operations-rules.js";
export { OperationsStoreError, PrismaSchoolOperationsStore } from "./operations-store.js";
export type {
  ChangePlatformSchoolStatusInput,
  CreatePlatformSchoolInput,
  CreateSaasPlanInput,
  PlatformAdminStore,
  PlatformAdminDirectoryQuery,
  PlatformAdminDirectoryRecord,
  PlatformAuditQuery,
  PlatformAuditRecord,
  PlatformMfaRecord,
  PlatformPage,
  PlatformSchoolListQuery,
  PlatformSchoolRecord,
  PlatformAccountProfileRecord,
  PlatformAuditEventQuery,
  PlatformPaymentQuery,
  PlatformPaymentRecordView,
  PlatformRevenueMonth,
  PlatformSchoolOperations,
  PlatformSupportContactsInput,
  PlatformSupportContactsRecord,
  PlatformThemePreference,
  RecordPlatformPaymentInput,
  PlatformSchoolStatus,
  SubscriptionProcessingRecord,
  PlatformSummary,
  ReopenClosedPlatformSchoolInput,
  SaasPlanEntitlements,
  SaasPlanListQuery,
  SaasPlanRecord,
  SchoolSubscriptionRecord,
  UpdatePlatformSchoolInput,
  UpdateSaasPlanInput,
} from "./platform-contracts.js";
export {
  isAllowedPlatformSchoolTransition,
  PlatformAdminStoreError,
  platformSchoolTransitions,
  SCHOOL_ADMIN_ROLE_KEY,
} from "./platform-contracts.js";
export { PrismaPlatformAdminStore } from "./platform-store.js";
export {
  PrismaSchoolConfigurationStore,
  SchoolConfigurationStoreError,
} from "./school-configuration-store.js";
export type {
  ChangeStaffStatusInput,
  CreateStaffClassAssignmentInput,
  CreateStaffDepartmentInput,
  CreateStaffEmploymentInput,
  CreateStaffInput,
  CreateStaffSubjectAssignmentInput,
  DeactivateStaffDepartmentInput,
  DepartmentPageQuery,
  EndStaffAssignmentInput,
  EndStaffEmploymentInput,
  StaffAssignmentRecord,
  StaffDepartmentRecord,
  StaffEmploymentRecord,
  StaffEntityPage,
  StaffHistoryPageQuery,
  StaffPageQuery,
  StaffRecord,
  StaffStatus,
  StaffStore,
  UpdateStaffDepartmentInput,
  UpdateStaffInput,
} from "./staff-contracts.js";
export { PrismaStaffStore, StaffStoreError } from "./staff-store.js";

export function createDatabaseClient(databaseUrl: string): PrismaClient {
  return new PrismaClient({
    datasources: {
      db: {
        url: databaseUrl,
      },
    },
  });
}

export type { SystemPermissionDefinition, SystemPermissionKey } from "./permissions-catalog.js";
export { SYSTEM_PERMISSIONS, seedSystemPermissions } from "./permissions-catalog.js";

export {
  FINANCE_OFFICER_ROLE_KEY,
  FINANCE_OFFICER_BASELINE_PERMISSIONS,
  type FinanceOfficerBaselinePermission,
  TEACHER_ROLE_KEY,
  TEACHER_BASELINE_PERMISSIONS,
  type TeacherBaselinePermission,
  type FinanceOfficerSyncResult,
  syncFinanceOfficerAcademicReadPermission,
  HEADTEACHER_ROLE_KEY,
  HEADTEACHER_OPERATIONAL_PERMISSIONS,
  type HeadteacherOperationalPermission,
  type HeadteacherAssignmentSyncResult,
  syncHeadteacherAssignmentPermission,
} from "./role-baselines.js";

export type { TransactionTimeoutOptions } from "./transaction-options.js";
export {
  DEFAULT_TRANSACTION_TIMEOUT_MS,
  DEFAULT_TRANSACTION_MAX_WAIT_MS,
  BATCH_TRANSACTION_TIMEOUT_MS,
  resolveTransactionOptions,
} from "./transaction-options.js";

export * from "./backup/crypto.js";
export * from "./backup/storage.js";
export * from "./backup/dump-engine.js";
export * from "./backup/backup-service.js";
export * from "./subscription-terms.js";

export {
  LEADERSHIP_PERMISSIONS,
  LEADERSHIP_REPORT_SECTIONS,
  type LeadershipContext,
  type LeadershipMatterEntryRecord,
  type LeadershipMatterRecord,
  type LeadershipMatterStatus,
  type LeadershipMember,
  type LeadershipOutstandingTask,
  type LeadershipPage,
  type LeadershipPageQuery,
  type LeadershipReportEntryKind,
  type LeadershipReportEntryRecord,
  type LeadershipReportInput,
  type LeadershipReportRecord,
  type LeadershipReportSection,
  type LeadershipReportStatus,
  type LeadershipReportSummary,
  type LeadershipStore,
  LeadershipStoreError,
  type LeadershipStoreErrorCode,
  type LeadershipTaskAction,
  type LeadershipTaskEntryKind,
  type LeadershipTaskEntryRecord,
  type LeadershipTaskInput,
  type LeadershipTaskRecord,
  type LeadershipTaskStatus,
  type LeadershipTaskUpdate,
} from "./leadership-contracts.js";
export * as leadershipRules from "./leadership-rules.js";
export { PrismaLeadershipStore } from "./leadership-store.js";

export {
  ATTENDANCE_FOLLOW_UP_LIMITS,
  type AttendanceFollowUpSetting,
  type AttendanceFollowUpStore,
  AttendanceFollowUpStoreError,
  type AttendanceFollowUpStoreErrorCode,
  DEFAULT_ATTENDANCE_FOLLOW_UP,
  type RepeatedAbsenceQuery,
  type RepeatedAbsenceReport,
  type RepeatedAbsenceRow,
} from "./attendance-follow-up-contracts.js";
export * as attendanceFollowUpRules from "./attendance-follow-up-rules.js";
export { PrismaAttendanceFollowUpStore } from "./attendance-follow-up-store.js";

export {
  CALENDAR_EVENT_CATEGORIES,
  CALENDAR_PERMISSIONS,
  type CalendarBranchRecord,
  type CalendarChecklistItemRecord,
  type CalendarChecklistPatch,
  type CalendarEventCategory,
  type CalendarEventFields,
  type CalendarEventPatch,
  type CalendarEventQuery,
  type CalendarEventRecord,
  type CalendarEventStatus,
  type CalendarScope,
  type CalendarStore,
  CalendarStoreError,
  type CalendarStoreErrorCode,
} from "./calendar-contracts.js";
export * as calendarRules from "./calendar-rules.js";
export { PrismaCalendarStore } from "./calendar-store.js";

export {
  SCHOOL_PORTAL_CATALOGUE,
  PORTAL_KEYS,
  SCHOOL_PORTALS,
  isValidPortalKey,
  OPTIONAL_PORTAL_KEYS,
  isOptionalPortalKey,
  type PortalKey,
  type ProductStatus,
  type ImplementationStatus,
} from "./portal-catalog.js";
