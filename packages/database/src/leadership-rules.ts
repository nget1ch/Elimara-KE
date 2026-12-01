import {
  LEADERSHIP_PERMISSIONS as keys,
  type LeadershipMatterStatus,
  type LeadershipReportEntryKind,
  type LeadershipReportStatus,
  LeadershipStoreError,
  type LeadershipTaskAction,
  type LeadershipTaskEntryKind,
  type LeadershipTaskStatus,
} from "./leadership-contracts.js";

/**
 * Record-level rules for TD-9 Stage 1, shared by the Prisma store and the test fake so both
 * enforce exactly the same visibility and transitions. Pure functions: no I/O.
 *
 * Visibility failures are reported as "not visible" (the caller returns 404, so a record's
 * existence is never disclosed). Permitted-but-wrong-state requests are INVALID_STATE (409).
 */

const has = (permissions: readonly string[], key: string) => permissions.includes(key);

// ---------------------------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------------------------

/** The author sees their own reports (drafts included); reviewers see every non-draft report. */
export function canSeeReport(
  report: { status: LeadershipReportStatus; authorMembershipId: string },
  actorMembershipId: string,
  permissions: readonly string[],
): boolean {
  if (report.authorMembershipId === actorMembershipId && has(permissions, keys.reportsSubmit)) {
    return true;
  }
  return report.status !== "DRAFT" && has(permissions, keys.reportsReview);
}

export function assertCanEditDraft(
  report: { status: LeadershipReportStatus; authorMembershipId: string },
  actorMembershipId: string,
  permissions: readonly string[],
): void {
  if (report.authorMembershipId !== actorMembershipId || !has(permissions, keys.reportsSubmit)) {
    throw new LeadershipStoreError("FORBIDDEN", "Only the author can change or submit a report.");
  }
  if (report.status !== "DRAFT") {
    throw new LeadershipStoreError(
      "INVALID_STATE",
      "A submitted report cannot be changed. Submit a new report that supersedes it.",
    );
  }
}

/**
 * The status after a review entry. Reviewers respond, request follow-up and close; only the author
 * provides follow-up. Nobody reviews their own report.
 */
export function nextReportStatus(
  report: { status: LeadershipReportStatus; authorMembershipId: string },
  kind: LeadershipReportEntryKind,
  actorMembershipId: string,
  permissions: readonly string[],
): LeadershipReportStatus {
  const isAuthor = report.authorMembershipId === actorMembershipId;
  if (kind === "FOLLOW_UP_PROVIDED") {
    if (!isAuthor || !has(permissions, keys.reportsSubmit)) {
      throw new LeadershipStoreError("FORBIDDEN", "Only the author can provide follow-up.");
    }
    if (report.status !== "FOLLOW_UP_REQUESTED") {
      throw new LeadershipStoreError("INVALID_STATE", "No follow-up has been requested.");
    }
    return "SUBMITTED";
  }
  if (!has(permissions, keys.reportsReview)) {
    throw new LeadershipStoreError("FORBIDDEN", "Reviewing reports needs the review permission.");
  }
  if (isAuthor) {
    throw new LeadershipStoreError("FORBIDDEN", "Authors cannot review their own reports.");
  }
  if (report.status === "DRAFT" || report.status === "CLOSED") {
    throw new LeadershipStoreError("INVALID_STATE", "This report is not open for review.");
  }
  switch (kind) {
    case "RESPONSE":
      return report.status;
    case "FOLLOW_UP_REQUESTED":
      if (report.status === "FOLLOW_UP_REQUESTED") {
        throw new LeadershipStoreError("INVALID_STATE", "Follow-up has already been requested.");
      }
      return "FOLLOW_UP_REQUESTED";
    case "CLOSED":
      return "CLOSED";
  }
}

// ---------------------------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------------------------

/** Task assigners see every task in the school; workers see tasks assigned to them. */
export function canSeeTask(
  task: { assigneeMembershipId: string },
  actorMembershipId: string,
  permissions: readonly string[],
): boolean {
  if (has(permissions, keys.tasksAssign)) return true;
  return task.assigneeMembershipId === actorMembershipId && has(permissions, keys.tasksWork);
}

const openTask = (status: LeadershipTaskStatus) => status === "OPEN" || status === "IN_PROGRESS";

export function assertCanEditTask(
  task: { status: LeadershipTaskStatus },
  permissions: readonly string[],
): void {
  if (!has(permissions, keys.tasksAssign)) {
    throw new LeadershipStoreError("FORBIDDEN", "Editing tasks needs the assign permission.");
  }
  if (!openTask(task.status)) {
    throw new LeadershipStoreError("INVALID_STATE", "A finished or cancelled task cannot change.");
  }
}

/** The entry kind and status after a task action. */
export function nextTaskState(
  task: { status: LeadershipTaskStatus; assigneeMembershipId: string },
  action: LeadershipTaskAction,
  actorMembershipId: string,
  permissions: readonly string[],
): { kind: LeadershipTaskEntryKind; status: LeadershipTaskStatus } {
  const isWorker =
    task.assigneeMembershipId === actorMembershipId && has(permissions, keys.tasksWork);
  const isAssigner = has(permissions, keys.tasksAssign);
  const allowed =
    action === "CANCEL" ? isAssigner : action === "NOTE" ? isWorker || isAssigner : isWorker;
  if (!allowed) {
    throw new LeadershipStoreError(
      "FORBIDDEN",
      action === "CANCEL"
        ? "Cancelling a task needs the assign permission."
        : "Only the assignee can start or complete a task.",
    );
  }
  if (!openTask(task.status)) {
    throw new LeadershipStoreError("INVALID_STATE", "This task is already finished or cancelled.");
  }
  switch (action) {
    case "START":
      if (task.status !== "OPEN") {
        throw new LeadershipStoreError("INVALID_STATE", "This task has already been started.");
      }
      return { kind: "STARTED", status: "IN_PROGRESS" };
    case "NOTE":
      return { kind: "NOTE", status: task.status };
    case "COMPLETE":
      return { kind: "COMPLETED", status: "DONE" };
    case "CANCEL":
      return { kind: "CANCELLED", status: "CANCELLED" };
  }
}

// ---------------------------------------------------------------------------------------------
// Matters
// ---------------------------------------------------------------------------------------------

/** Only the two parties to a matter see it, each through their own permission. */
export function canSeeMatter(
  matter: { raisedByMembershipId: string; addressedToMembershipId: string },
  actorMembershipId: string,
  permissions: readonly string[],
): boolean {
  return (
    (matter.raisedByMembershipId === actorMembershipId && has(permissions, keys.mattersRaise)) ||
    (matter.addressedToMembershipId === actorMembershipId && has(permissions, keys.mattersRespond))
  );
}

/** The addressee responds and may close; the raiser may add to the matter but not close it. */
export function nextMatterStatus(
  matter: {
    status: LeadershipMatterStatus;
    raisedByMembershipId: string;
    addressedToMembershipId: string;
  },
  close: boolean,
  actorMembershipId: string,
  permissions: readonly string[],
): LeadershipMatterStatus {
  if (matter.status === "CLOSED") {
    throw new LeadershipStoreError("INVALID_STATE", "This matter is closed.");
  }
  const isAddressee =
    matter.addressedToMembershipId === actorMembershipId && has(permissions, keys.mattersRespond);
  if (isAddressee) return close ? "CLOSED" : "RESPONDED";
  const isRaiser =
    matter.raisedByMembershipId === actorMembershipId && has(permissions, keys.mattersRaise);
  if (!isRaiser) {
    throw new LeadershipStoreError("FORBIDDEN", "Only the parties to a matter can add to it.");
  }
  if (close) {
    throw new LeadershipStoreError("FORBIDDEN", "Only the person it is addressed to can close it.");
  }
  return "OPEN";
}
