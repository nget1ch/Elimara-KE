import type { SchoolAccessRecord } from "@elimara/database";

/**
 * Management Reports v1 authorization and lifecycle rules (TD6-6, TD6-7, TD6-9, TD6-10, TD6-11;
 * see docs/decisions/2026-11-13-management-reports-v1-owner-decisions.md). Pure functions only:
 * no persistence, routes, or permission grants.
 *
 * The permission keys below are PROPOSED and INACTIVE. They are not in the permission catalog
 * and no role holds them, so every check here fails for every real user until a separate
 * permission authorization registers and grants them.
 */
export const MANAGEMENT_REPORT_PERMISSIONS = {
  read: "reports.management.read",
  draftWrite: "reports.management.draft.write",
  submit: "reports.management.submit",
  acknowledge: "reports.management.acknowledge",
} as const;

export type ManagementReportPermission =
  (typeof MANAGEMENT_REPORT_PERMISSIONS)[keyof typeof MANAGEMENT_REPORT_PERMISSIONS];

export type ManagementReportType = "WEEKLY" | "MONTHLY";

/** Drafts are `DRAFT` or `SUPERSEDED`; submitted reports are `SUBMITTED` or `ACKNOWLEDGED`. */
export type ManagementReportStatus = "DRAFT" | "SUPERSEDED" | "SUBMITTED" | "ACKNOWLEDGED";

/**
 * The authenticated actor. `access` must come from the existing school-access resolution, whose
 * `permissions` contain only active school-wide grants (branch-limited grants never appear).
 */
export type ManagementReportActor = {
  userId: string;
  access: SchoolAccessRecord;
};

/** The stored facts the rules need. Content is deliberately absent. */
export type ManagementReportRecord = {
  id: string;
  schoolId: string;
  reportType: ManagementReportType;
  periodKey: string;
  status: ManagementReportStatus;
  createdByUserId: string;
  submittedByUserId: string | null;
  revision: number;
  stateVersion: number;
};

/** Outcomes a rule can return; each maps to one error in `management-reports-errors.ts`. */
export type ManagementReportDenial =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_TRANSITION"
  | "REVISION_CONFLICT"
  | "STATE_CONFLICT"
  | "PERIOD_ALREADY_SUBMITTED"
  | "SELF_ACKNOWLEDGEMENT"
  | "CALENDAR_UNAVAILABLE";

export type ManagementReportDecision =
  | { allowed: true }
  | { allowed: false; reason: ManagementReportDenial };

const allow: ManagementReportDecision = { allowed: true };
const deny = (reason: ManagementReportDenial): ManagementReportDecision => ({
  allowed: false,
  reason,
});

const draftStatuses: readonly ManagementReportStatus[] = ["DRAFT", "SUPERSEDED"];
const submittedStatuses: readonly ManagementReportStatus[] = ["SUBMITTED", "ACKNOWLEDGED"];

export function isDraftStatus(status: ManagementReportStatus) {
  return draftStatuses.includes(status);
}

/**
 * Explicit school-wide authorization: the actor's access is for exactly this school and holds
 * every listed permission. Role names, presentation keys and UI state are never consulted.
 */
export function hasSchoolWidePermissions(
  actor: ManagementReportActor,
  schoolId: string,
  ...permissions: ManagementReportPermission[]
) {
  return (
    permissions.length > 0 &&
    actor.access.id === schoolId &&
    permissions.every((permission) => actor.access.permissions.includes(permission))
  );
}

const { read, draftWrite, submit, acknowledge } = MANAGEMENT_REPORT_PERMISSIONS;

/** Headteacher author capability: read + draft.write, through explicit grants only. */
function hasAuthorCapability(actor: ManagementReportActor, schoolId: string) {
  return hasSchoolWidePermissions(actor, schoolId, read, draftWrite);
}

/**
 * Visibility (TD6-9). Drafts, including superseded ones, are visible only to their original author
 * holding the author capability. Submitted and acknowledged reports need `read`. Anything else is
 * indistinguishable from a missing report.
 */
export function canViewReport(actor: ManagementReportActor, report: ManagementReportRecord) {
  if (actor.access.id !== report.schoolId) return false;
  if (isDraftStatus(report.status)) {
    return hasAuthorCapability(actor, report.schoolId) && report.createdByUserId === actor.userId;
  }
  return (
    submittedStatuses.includes(report.status) &&
    hasSchoolWidePermissions(actor, report.schoolId, read)
  );
}

export type RevisionVisibility = "ALL" | "SUBMITTED_ONLY" | "NONE";

/**
 * Which revisions an actor may see (TD6-9): the author with the author capability sees every
 * revision; other readers of a submitted report see only the frozen submitted revision.
 */
export function revisionVisibility(
  actor: ManagementReportActor,
  report: ManagementReportRecord,
): RevisionVisibility {
  if (!canViewReport(actor, report)) return "NONE";
  if (report.createdByUserId === actor.userId && hasAuthorCapability(actor, report.schoolId)) {
    return "ALL";
  }
  return isDraftStatus(report.status) ? "NONE" : "SUBMITTED_ONLY";
}

/** Listing one's own drafts needs the author capability. */
export function canListOwnDrafts(actor: ManagementReportActor, schoolId: string) {
  return hasAuthorCapability(actor, schoolId);
}

/** Listing submitted reports needs `read`. */
export function canListSubmittedReports(actor: ManagementReportActor, schoolId: string) {
  return hasSchoolWidePermissions(actor, schoolId, read);
}

/**
 * Creating a draft (TD6-2, TD6-8). Drafts never reserve a period, so no conflict can arise here.
 * Period validation is blocked until an approved school-local calendar source exists, so callers
 * must pass `calendarAvailable: false` today and creation fails closed.
 */
export function decideDraftCreation(
  actor: ManagementReportActor,
  schoolId: string,
  calendarAvailable: boolean,
): ManagementReportDecision {
  if (!hasSchoolWidePermissions(actor, schoolId, draftWrite)) return deny("FORBIDDEN");
  if (!calendarAvailable) return deny("CALENDAR_UNAVAILABLE");
  return allow;
}

/** Appending a draft revision (TD6-7, TD6-11). Superseded drafts are read-only. */
export function decideDraftRevision(
  actor: ManagementReportActor,
  report: ManagementReportRecord,
  expectedRevision: number,
): ManagementReportDecision {
  if (!hasSchoolWidePermissions(actor, report.schoolId, draftWrite)) return deny("FORBIDDEN");
  if (
    actor.access.id !== report.schoolId ||
    !isDraftStatus(report.status) ||
    report.createdByUserId !== actor.userId
  ) {
    return deny("NOT_FOUND");
  }
  if (report.status !== "DRAFT") return deny("INVALID_TRANSITION");
  if (report.revision !== expectedRevision) return deny("REVISION_CONFLICT");
  return allow;
}

/**
 * Submitting a draft (TD6-2, TD6-7, TD6-11). `periodAlreadySubmitted` reflects the authoritative
 * submitted-report state for the same school, type and period. The database uniqueness constraint
 * remains the final guard; this rule never replaces it.
 */
export function decideSubmission(
  actor: ManagementReportActor,
  report: ManagementReportRecord,
  expectedRevision: number,
  context: { periodAlreadySubmitted: boolean; calendarAvailable: boolean },
): ManagementReportDecision {
  if (!hasSchoolWidePermissions(actor, report.schoolId, submit, draftWrite))
    return deny("FORBIDDEN");
  if (
    actor.access.id !== report.schoolId ||
    !isDraftStatus(report.status) ||
    report.createdByUserId !== actor.userId
  ) {
    return deny("NOT_FOUND");
  }
  if (!context.calendarAvailable) return deny("CALENDAR_UNAVAILABLE");
  if (report.status === "SUPERSEDED" || context.periodAlreadySubmitted) {
    return deny("PERIOD_ALREADY_SUBMITTED");
  }
  if (report.revision !== expectedRevision) return deny("REVISION_CONFLICT");
  return allow;
}

/**
 * Acknowledging a submitted report (TD6-6, TD6-10). Requires explicit school-wide `read` and
 * `acknowledge`. It is a final read receipt: an acknowledged report cannot be acknowledged again,
 * and the submitter can never acknowledge their own report, even with both grants.
 */
export function decideAcknowledgement(
  actor: ManagementReportActor,
  report: ManagementReportRecord,
  expectedStateVersion: number,
): ManagementReportDecision {
  if (!hasSchoolWidePermissions(actor, report.schoolId, read, acknowledge))
    return deny("FORBIDDEN");
  if (actor.access.id !== report.schoolId || !submittedStatuses.includes(report.status)) {
    return deny("NOT_FOUND");
  }
  if (report.status === "ACKNOWLEDGED") return deny("INVALID_TRANSITION");
  // A submitted report always records its submitter; without one, fail closed.
  if (report.submittedByUserId === null) return deny("INVALID_TRANSITION");
  if (report.submittedByUserId === actor.userId) return deny("SELF_ACKNOWLEDGEMENT");
  if (report.stateVersion !== expectedStateVersion) return deny("STATE_CONFLICT");
  return allow;
}

/** The only lifecycle transitions v1 allows. A revision keeps the `DRAFT` status. */
const allowedTransitions: ReadonlyArray<readonly [ManagementReportStatus, ManagementReportStatus]> =
  [
    ["DRAFT", "DRAFT"],
    ["DRAFT", "SUBMITTED"],
    ["DRAFT", "SUPERSEDED"],
    ["SUBMITTED", "ACKNOWLEDGED"],
  ];

export function isAllowedTransition(from: ManagementReportStatus, to: ManagementReportStatus) {
  return allowedTransitions.some(([source, target]) => source === from && target === to);
}

export type SubmissionPlan =
  | {
      allowed: true;
      submittedReportId: string;
      /** Other drafts for the same school, type and period that become `SUPERSEDED`. */
      supersededReportIds: string[];
    }
  | { allowed: false; reason: ManagementReportDenial };

/**
 * Plans one submission against every report for the same school, report type and period
 * (TD6-7). It checks the rules, then lists the other `DRAFT`s to supersede in the same
 * transaction. Applied one at a time, competing submissions for a period yield exactly one
 * submitted report; in persistence, the uniqueness constraint enforces the same outcome.
 */
export function planSubmission(
  actor: ManagementReportActor,
  periodReports: readonly ManagementReportRecord[],
  submittingReportId: string,
  expectedRevision: number,
  calendarAvailable: boolean,
): SubmissionPlan {
  const report = periodReports.find((candidate) => candidate.id === submittingReportId);
  if (!report) return { allowed: false, reason: "NOT_FOUND" };
  const samePeriod = periodReports.filter(
    (candidate) =>
      candidate.schoolId === report.schoolId &&
      candidate.reportType === report.reportType &&
      candidate.periodKey === report.periodKey,
  );
  const decision = decideSubmission(actor, report, expectedRevision, {
    periodAlreadySubmitted: samePeriod.some((candidate) =>
      submittedStatuses.includes(candidate.status),
    ),
    calendarAvailable,
  });
  if (!decision.allowed) return decision;
  return {
    allowed: true,
    submittedReportId: report.id,
    supersededReportIds: samePeriod
      .filter((candidate) => candidate.id !== report.id && candidate.status === "DRAFT")
      .map((candidate) => candidate.id),
  };
}
