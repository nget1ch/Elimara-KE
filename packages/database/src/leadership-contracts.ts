/**
 * TD-9 Stage 1: Deputy-to-Headteacher reporting, delegated tasks and matters.
 * Source: docs/architecture/deputy-headteacher-reporting-proposal.md.
 *
 * Authorization is by permission key, never by role key. The route checks that the caller holds
 * at least one key for the route; the store applies the record-level rules in
 * `leadership-rules.ts` with the caller's school-wide permissions, so a branch-only grant never
 * reaches it (school access is built from school-wide grants only).
 */

export const LEADERSHIP_PERMISSIONS = {
  reportsSubmit: "leadership.reports.submit",
  reportsReview: "leadership.reports.review",
  tasksAssign: "leadership.tasks.assign",
  tasksWork: "leadership.tasks.work",
  mattersRaise: "leadership.matters.raise",
  mattersRespond: "leadership.matters.respond",
} as const;

export const LEADERSHIP_REPORT_SECTIONS = [
  "ACADEMIC",
  "STAFF",
  "ATTENDANCE_WELFARE",
  "DISCIPLINE",
  "TIMETABLE_ACTIVITIES",
  "DELEGATED_TASKS",
  "CONCERNS_RECOMMENDATIONS",
] as const;
export type LeadershipReportSection = (typeof LEADERSHIP_REPORT_SECTIONS)[number];

export type LeadershipReportStatus = "DRAFT" | "SUBMITTED" | "FOLLOW_UP_REQUESTED" | "CLOSED";
export type LeadershipReportEntryKind =
  | "RESPONSE"
  | "FOLLOW_UP_REQUESTED"
  | "FOLLOW_UP_PROVIDED"
  | "CLOSED";
export type LeadershipTaskStatus = "OPEN" | "IN_PROGRESS" | "DONE" | "CANCELLED";
export type LeadershipTaskEntryKind =
  | "ASSIGNED"
  | "EDITED"
  | "STARTED"
  | "NOTE"
  | "COMPLETED"
  | "CANCELLED";
/** Actions a caller may request on a task; ASSIGNED and EDITED are written by the store itself. */
export type LeadershipTaskAction = "START" | "NOTE" | "COMPLETE" | "CANCEL";
export type LeadershipMatterStatus = "OPEN" | "RESPONDED" | "CLOSED";

/** The caller, with the school-wide permissions the route resolved. */
export type LeadershipContext = {
  schoolId: string;
  actorUserId: string;
  requestId: string;
  permissions: readonly string[];
};

export type LeadershipPageQuery = { limit: number; offset: number };
export type LeadershipPage<T> = { items: T[]; total: number };

export type LeadershipMember = { membershipId: string; name: string };

export type LeadershipReportSummary = {
  id: string;
  status: LeadershipReportStatus;
  academicYearId: string | null;
  termId: string | null;
  periodFrom: Date;
  periodTo: Date;
  author: LeadershipMember;
  /** Presentation only: whether the caller wrote this report. The server enforces every rule. */
  viewerIsAuthor: boolean;
  supersedesReportId: string | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type LeadershipReportEntryRecord = {
  id: string;
  kind: LeadershipReportEntryKind;
  body: string | null;
  author: LeadershipMember;
  createdAt: Date;
};

export type LeadershipOutstandingTask = {
  id: string;
  title: string;
  status: LeadershipTaskStatus;
  dueOn: Date | null;
};

export type LeadershipReportRecord = LeadershipReportSummary & {
  sections: Array<{ section: LeadershipReportSection; body: string }>;
  entries: LeadershipReportEntryRecord[];
  /** Server-built counts captured at submission; null for drafts. */
  figures: unknown;
  /** The author's open delegated tasks: live for drafts, the submission snapshot afterwards. */
  outstandingTasks: LeadershipOutstandingTask[];
};

export type LeadershipReportInput = {
  academicYearId: string | null;
  termId: string | null;
  periodFrom: string;
  periodTo: string;
  supersedesReportId: string | null;
  sections: Partial<Record<LeadershipReportSection, string>>;
};

export type LeadershipTaskEntryRecord = {
  id: string;
  kind: LeadershipTaskEntryKind;
  note: string | null;
  author: LeadershipMember;
  createdAt: Date;
};

export type LeadershipTaskRecord = {
  id: string;
  title: string;
  detail: string | null;
  status: LeadershipTaskStatus;
  dueOn: Date | null;
  assignedBy: LeadershipMember;
  assignee: LeadershipMember;
  /** Presentation only: whether the caller is the assignee. */
  viewerIsAssignee: boolean;
  /** TD-9 Stage 4b: optional link to a calendar event in the same school (identifier only). */
  calendarEventId: string | null;
  createdAt: Date;
  updatedAt: Date;
  entries?: LeadershipTaskEntryRecord[];
};

export type LeadershipTaskInput = {
  title: string;
  detail: string | null;
  assigneeMembershipId: string;
  dueOn: string | null;
  /** Optional link to a non-cancelled calendar event in the same school. */
  calendarEventId?: string | null;
};

export type LeadershipTaskUpdate = {
  title?: string;
  detail?: string | null;
  dueOn?: string | null;
  /** Set to an event identifier to link, or null to unlink. */
  calendarEventId?: string | null;
};

export type LeadershipMatterEntryRecord = {
  id: string;
  body: string;
  closesMatter: boolean;
  author: LeadershipMember;
  createdAt: Date;
};

export type LeadershipMatterRecord = {
  id: string;
  subject: string;
  status: LeadershipMatterStatus;
  raisedBy: LeadershipMember;
  addressedTo: LeadershipMember;
  /** Presentation only: the caller's side of the matter. */
  viewerIsRaiser: boolean;
  viewerIsAddressee: boolean;
  createdAt: Date;
  updatedAt: Date;
  entries?: LeadershipMatterEntryRecord[];
};

export type LeadershipStoreErrorCode =
  | "NOT_FOUND"
  | "SCHOOL_NOT_FOUND"
  | "FORBIDDEN"
  | "INVALID_STATE"
  | "INVALID_RELATIONSHIP"
  | "SELF_ASSIGNMENT";

export class LeadershipStoreError extends Error {
  constructor(
    readonly code: LeadershipStoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LeadershipStoreError";
  }
}

export interface LeadershipStore {
  listReports(
    context: LeadershipContext,
    query: LeadershipPageQuery & { scope: "mine" | "submitted"; status?: LeadershipReportStatus },
  ): Promise<LeadershipPage<LeadershipReportSummary>>;
  getReport(context: LeadershipContext, reportId: string): Promise<LeadershipReportRecord | null>;
  createReport(
    context: LeadershipContext,
    input: LeadershipReportInput,
  ): Promise<LeadershipReportRecord>;
  updateReport(
    context: LeadershipContext,
    reportId: string,
    input: LeadershipReportInput,
  ): Promise<LeadershipReportRecord | null>;
  submitReport(
    context: LeadershipContext,
    reportId: string,
  ): Promise<LeadershipReportRecord | null>;
  addReportEntry(
    context: LeadershipContext,
    reportId: string,
    input: { kind: LeadershipReportEntryKind; body: string | null },
  ): Promise<LeadershipReportRecord | null>;

  listTasks(
    context: LeadershipContext,
    query: LeadershipPageQuery & { scope: "mine" | "all"; status?: LeadershipTaskStatus },
  ): Promise<LeadershipPage<LeadershipTaskRecord>>;
  listTaskAssignees(context: LeadershipContext): Promise<LeadershipMember[]>;
  getTask(context: LeadershipContext, taskId: string): Promise<LeadershipTaskRecord | null>;
  createTask(context: LeadershipContext, input: LeadershipTaskInput): Promise<LeadershipTaskRecord>;
  updateTask(
    context: LeadershipContext,
    taskId: string,
    input: LeadershipTaskUpdate,
  ): Promise<LeadershipTaskRecord | null>;
  addTaskEntry(
    context: LeadershipContext,
    taskId: string,
    input: { action: LeadershipTaskAction; note: string | null },
  ): Promise<LeadershipTaskRecord | null>;

  listMatters(
    context: LeadershipContext,
    query: LeadershipPageQuery & { status?: LeadershipMatterStatus },
  ): Promise<LeadershipPage<LeadershipMatterRecord>>;
  listMatterRecipients(context: LeadershipContext): Promise<LeadershipMember[]>;
  getMatter(context: LeadershipContext, matterId: string): Promise<LeadershipMatterRecord | null>;
  createMatter(
    context: LeadershipContext,
    input: { subject: string; body: string; addressedToMembershipId: string },
  ): Promise<LeadershipMatterRecord>;
  addMatterEntry(
    context: LeadershipContext,
    matterId: string,
    input: { body: string; close: boolean },
  ): Promise<LeadershipMatterRecord | null>;
}
