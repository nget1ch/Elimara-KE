import { randomUUID } from "node:crypto";
import {
  LEADERSHIP_PERMISSIONS as keys,
  LEADERSHIP_REPORT_SECTIONS,
  type LeadershipContext,
  type LeadershipMatterRecord,
  type LeadershipMatterStatus,
  type LeadershipMember,
  type LeadershipReportEntryKind,
  type LeadershipReportInput,
  type LeadershipReportRecord,
  type LeadershipReportSection,
  type LeadershipReportStatus,
  type LeadershipStore,
  LeadershipStoreError,
  type LeadershipTaskAction,
  type LeadershipTaskEntryKind,
  type LeadershipTaskInput,
  type LeadershipTaskRecord,
  type LeadershipTaskStatus,
  type LeadershipTaskUpdate,
  leadershipRules as rules,
} from "@elimara/database";

type Member = {
  membershipId: string;
  schoolId: string;
  userId: string;
  name: string;
  /** School-wide permissions; branch-only grants are modelled by leaving them out. */
  permissions: string[];
  active: boolean;
};

type Report = {
  id: string;
  schoolId: string;
  status: LeadershipReportStatus;
  academicYearId: string | null;
  termId: string | null;
  periodFrom: Date;
  periodTo: Date;
  authorMembershipId: string;
  supersedesReportId: string | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  sections: Partial<Record<LeadershipReportSection, string>>;
  entries: Array<{
    id: string;
    kind: LeadershipReportEntryKind;
    body: string | null;
    authorMembershipId: string;
    createdAt: Date;
  }>;
  figures: unknown;
};

type Task = {
  id: string;
  schoolId: string;
  title: string;
  detail: string | null;
  status: LeadershipTaskStatus;
  dueOn: Date | null;
  assignedByMembershipId: string;
  assigneeMembershipId: string;
  calendarEventId: string | null;
  createdAt: Date;
  updatedAt: Date;
  entries: Array<{
    id: string;
    kind: LeadershipTaskEntryKind;
    note: string | null;
    authorMembershipId: string;
    createdAt: Date;
  }>;
};

type Matter = {
  id: string;
  schoolId: string;
  subject: string;
  status: LeadershipMatterStatus;
  raisedByMembershipId: string;
  addressedToMembershipId: string;
  createdAt: Date;
  updatedAt: Date;
  entries: Array<{
    id: string;
    body: string;
    closesMatter: boolean;
    authorMembershipId: string;
    createdAt: Date;
  }>;
};

/** In-memory LeadershipStore for router tests; applies the same rules as the Prisma store. */
export class FakeLeadershipStore implements LeadershipStore {
  readonly members: Member[] = [];
  readonly reports: Report[] = [];
  readonly tasks: Task[] = [];
  readonly matters: Matter[] = [];
  readonly audit: Array<{ eventType: string; metadata: Record<string, string> }> = [];
  readonly years = new Map<string, string>(); // academicYearId -> schoolId
  /** TD-9 Stage 4b: calendar events a task may link to (id -> school and status). */
  readonly calendarEvents = new Map<string, { schoolId: string; status: string }>();

  addMember(member: Omit<Member, "membershipId" | "active"> & { active?: boolean }) {
    const record: Member = { membershipId: randomUUID(), active: true, ...member };
    this.members.push(record);
    return record;
  }

  // Reports ----------------------------------------------------------------------------------

  async listReports(
    context: LeadershipContext,
    query: {
      limit: number;
      offset: number;
      scope: "mine" | "submitted";
      status?: LeadershipReportStatus;
    },
  ) {
    requirePermission(context, query.scope === "mine" ? keys.reportsSubmit : keys.reportsReview);
    const me = this.me(context);
    const rows = this.reports.filter(
      (report) =>
        report.schoolId === context.schoolId &&
        (query.scope === "mine" ? report.authorMembershipId === me : report.status !== "DRAFT") &&
        (!query.status || report.status === query.status),
    );
    return {
      items: rows.slice(query.offset, query.offset + query.limit).map((row) => this.summary(row)),
      total: rows.length,
    };
  }

  async getReport(context: LeadershipContext, reportId: string) {
    const me = this.me(context);
    const report = this.findReport(context, reportId);
    return report && rules.canSeeReport(report, me, context.permissions) ? this.full(report) : null;
  }

  async createReport(context: LeadershipContext, input: LeadershipReportInput) {
    const me = this.me(context);
    requirePermission(context, keys.reportsSubmit);
    this.validate(context, me, input);
    const now = new Date();
    const report: Report = {
      id: randomUUID(),
      schoolId: context.schoolId,
      status: "DRAFT",
      academicYearId: input.academicYearId,
      termId: input.termId,
      periodFrom: new Date(`${input.periodFrom}T00:00:00Z`),
      periodTo: new Date(`${input.periodTo}T00:00:00Z`),
      authorMembershipId: me,
      supersedesReportId: input.supersedesReportId,
      submittedAt: null,
      createdAt: now,
      updatedAt: now,
      sections: trimSections(input.sections),
      entries: [],
      figures: null,
    };
    this.reports.push(report);
    this.record("LEADERSHIP_REPORT_CREATED", report.id);
    return this.full(report);
  }

  async updateReport(context: LeadershipContext, reportId: string, input: LeadershipReportInput) {
    const me = this.me(context);
    const report = this.findReport(context, reportId);
    if (!report || !rules.canSeeReport(report, me, context.permissions)) return null;
    rules.assertCanEditDraft(report, me, context.permissions);
    this.validate(context, me, input, reportId);
    Object.assign(report, {
      academicYearId: input.academicYearId,
      termId: input.termId,
      periodFrom: new Date(`${input.periodFrom}T00:00:00Z`),
      periodTo: new Date(`${input.periodTo}T00:00:00Z`),
      supersedesReportId: input.supersedesReportId,
      sections: trimSections(input.sections),
      updatedAt: new Date(),
    });
    this.record("LEADERSHIP_REPORT_UPDATED", report.id);
    return this.full(report);
  }

  async submitReport(context: LeadershipContext, reportId: string) {
    const me = this.me(context);
    const report = this.findReport(context, reportId);
    if (!report || !rules.canSeeReport(report, me, context.permissions)) return null;
    rules.assertCanEditDraft(report, me, context.permissions);
    const outstanding = this.tasks.filter(
      (task) =>
        task.schoolId === context.schoolId &&
        task.assigneeMembershipId === me &&
        (task.status === "OPEN" || task.status === "IN_PROGRESS"),
    );
    report.status = "SUBMITTED";
    report.submittedAt = new Date();
    report.figures = {
      version: 1,
      delegatedTasks: {
        open: outstanding.filter((task) => task.status === "OPEN").length,
        inProgress: outstanding.filter((task) => task.status === "IN_PROGRESS").length,
        overdue: 0,
        items: outstanding.map((task) => ({
          id: task.id,
          title: task.title,
          status: task.status,
          dueOn: task.dueOn ? task.dueOn.toISOString().slice(0, 10) : null,
        })),
      },
    };
    this.record("LEADERSHIP_REPORT_SUBMITTED", report.id);
    return this.full(report);
  }

  async addReportEntry(
    context: LeadershipContext,
    reportId: string,
    input: { kind: LeadershipReportEntryKind; body: string | null },
  ) {
    const me = this.me(context);
    const report = this.findReport(context, reportId);
    if (!report || !rules.canSeeReport(report, me, context.permissions)) return null;
    const status = rules.nextReportStatus(report, input.kind, me, context.permissions);
    report.entries.push({
      id: randomUUID(),
      kind: input.kind,
      body: input.body,
      authorMembershipId: me,
      createdAt: new Date(),
    });
    report.status = status;
    this.record("LEADERSHIP_REPORT_ENTRY_ADDED", report.id, { kind: input.kind, status });
    return this.full(report);
  }

  // Tasks ------------------------------------------------------------------------------------

  async listTasks(
    context: LeadershipContext,
    query: { limit: number; offset: number; scope: "mine" | "all"; status?: LeadershipTaskStatus },
  ) {
    requirePermission(context, query.scope === "mine" ? keys.tasksWork : keys.tasksAssign);
    const me = this.me(context);
    const rows = this.tasks.filter(
      (task) =>
        task.schoolId === context.schoolId &&
        (query.scope === "all" || task.assigneeMembershipId === me) &&
        (!query.status || task.status === query.status),
    );
    return {
      items: rows
        .slice(query.offset, query.offset + query.limit)
        .map((row) => this.task(row, false)),
      total: rows.length,
    };
  }

  async listTaskAssignees(context: LeadershipContext) {
    requirePermission(context, keys.tasksAssign);
    const me = this.me(context);
    return this.eligible(context.schoolId, keys.tasksWork).filter((m) => m.membershipId !== me);
  }

  async getTask(context: LeadershipContext, taskId: string) {
    const me = this.me(context);
    const task = this.findTask(context, taskId);
    return task && rules.canSeeTask(task, me, context.permissions) ? this.task(task, true) : null;
  }

  async createTask(context: LeadershipContext, input: LeadershipTaskInput) {
    const me = this.me(context);
    requirePermission(context, keys.tasksAssign);
    if (input.assigneeMembershipId === me) {
      throw new LeadershipStoreError("SELF_ASSIGNMENT", "A task cannot be assigned to yourself.");
    }
    this.requireEligible(context.schoolId, input.assigneeMembershipId, keys.tasksWork);
    if (input.calendarEventId) this.requireLinkableEvent(context.schoolId, input.calendarEventId);
    const now = new Date();
    const task: Task = {
      id: randomUUID(),
      schoolId: context.schoolId,
      title: input.title,
      detail: input.detail,
      status: "OPEN",
      dueOn: input.dueOn ? new Date(`${input.dueOn}T00:00:00Z`) : null,
      assignedByMembershipId: me,
      assigneeMembershipId: input.assigneeMembershipId,
      calendarEventId: input.calendarEventId ?? null,
      createdAt: now,
      updatedAt: now,
      entries: [
        { id: randomUUID(), kind: "ASSIGNED", note: null, authorMembershipId: me, createdAt: now },
      ],
    };
    this.tasks.push(task);
    this.record("LEADERSHIP_TASK_CREATED", task.id);
    return this.task(task, true);
  }

  async updateTask(context: LeadershipContext, taskId: string, input: LeadershipTaskUpdate) {
    const me = this.me(context);
    const task = this.findTask(context, taskId);
    if (!task || !rules.canSeeTask(task, me, context.permissions)) return null;
    rules.assertCanEditTask(task, context.permissions);
    if (input.calendarEventId) this.requireLinkableEvent(context.schoolId, input.calendarEventId);
    if (input.calendarEventId !== undefined) task.calendarEventId = input.calendarEventId;
    if (input.title !== undefined) task.title = input.title;
    if (input.detail !== undefined) task.detail = input.detail;
    if (input.dueOn !== undefined) {
      task.dueOn = input.dueOn ? new Date(`${input.dueOn}T00:00:00Z`) : null;
    }
    task.entries.push({
      id: randomUUID(),
      kind: "EDITED",
      note: null,
      authorMembershipId: me,
      createdAt: new Date(),
    });
    this.record("LEADERSHIP_TASK_UPDATED", task.id);
    return this.task(task, true);
  }

  async addTaskEntry(
    context: LeadershipContext,
    taskId: string,
    input: { action: LeadershipTaskAction; note: string | null },
  ) {
    const me = this.me(context);
    const task = this.findTask(context, taskId);
    if (!task || !rules.canSeeTask(task, me, context.permissions)) return null;
    const next = rules.nextTaskState(task, input.action, me, context.permissions);
    task.entries.push({
      id: randomUUID(),
      kind: next.kind,
      note: input.note,
      authorMembershipId: me,
      createdAt: new Date(),
    });
    task.status = next.status;
    this.record("LEADERSHIP_TASK_ENTRY_ADDED", task.id, { kind: next.kind, status: next.status });
    return this.task(task, true);
  }

  // Matters ----------------------------------------------------------------------------------

  async listMatters(
    context: LeadershipContext,
    query: { limit: number; offset: number; status?: LeadershipMatterStatus },
  ) {
    const me = this.me(context);
    const rows = this.matters.filter(
      (matter) =>
        matter.schoolId === context.schoolId &&
        rules.canSeeMatter(matter, me, context.permissions) &&
        (!query.status || matter.status === query.status),
    );
    return {
      items: rows
        .slice(query.offset, query.offset + query.limit)
        .map((row) => this.matter(row, false)),
      total: rows.length,
    };
  }

  async listMatterRecipients(context: LeadershipContext) {
    requirePermission(context, keys.mattersRaise);
    const me = this.me(context);
    return this.eligible(context.schoolId, keys.mattersRespond).filter(
      (m) => m.membershipId !== me,
    );
  }

  async getMatter(context: LeadershipContext, matterId: string) {
    const me = this.me(context);
    const matter = this.findMatter(context, matterId);
    return matter && rules.canSeeMatter(matter, me, context.permissions)
      ? this.matter(matter, true)
      : null;
  }

  async createMatter(
    context: LeadershipContext,
    input: { subject: string; body: string; addressedToMembershipId: string },
  ) {
    const me = this.me(context);
    requirePermission(context, keys.mattersRaise);
    if (input.addressedToMembershipId === me) {
      throw new LeadershipStoreError(
        "SELF_ASSIGNMENT",
        "A matter cannot be addressed to yourself.",
      );
    }
    this.requireEligible(context.schoolId, input.addressedToMembershipId, keys.mattersRespond);
    const now = new Date();
    const matter: Matter = {
      id: randomUUID(),
      schoolId: context.schoolId,
      subject: input.subject,
      status: "OPEN",
      raisedByMembershipId: me,
      addressedToMembershipId: input.addressedToMembershipId,
      createdAt: now,
      updatedAt: now,
      entries: [
        {
          id: randomUUID(),
          body: input.body,
          closesMatter: false,
          authorMembershipId: me,
          createdAt: now,
        },
      ],
    };
    this.matters.push(matter);
    this.record("LEADERSHIP_MATTER_CREATED", matter.id);
    return this.matter(matter, true);
  }

  async addMatterEntry(
    context: LeadershipContext,
    matterId: string,
    input: { body: string; close: boolean },
  ) {
    const me = this.me(context);
    const matter = this.findMatter(context, matterId);
    if (!matter || !rules.canSeeMatter(matter, me, context.permissions)) return null;
    const status = rules.nextMatterStatus(matter, input.close, me, context.permissions);
    matter.entries.push({
      id: randomUUID(),
      body: input.body,
      closesMatter: status === "CLOSED",
      authorMembershipId: me,
      createdAt: new Date(),
    });
    matter.status = status;
    this.record("LEADERSHIP_MATTER_ENTRY_ADDED", matter.id, { status });
    return this.matter(matter, true);
  }

  // Helpers ----------------------------------------------------------------------------------

  /** The caller of the current operation, for the presentation-only viewer flags. */
  private viewer = "";

  private me(context: LeadershipContext) {
    const member = this.members.find(
      (candidate) =>
        candidate.schoolId === context.schoolId &&
        candidate.userId === context.actorUserId &&
        candidate.active,
    );
    if (!member) throw new LeadershipStoreError("FORBIDDEN", "No active school membership.");
    this.viewer = member.membershipId;
    return member.membershipId;
  }

  private name(membershipId: string): LeadershipMember {
    return {
      membershipId,
      name:
        this.members.find((member) => member.membershipId === membershipId)?.name ??
        "School member",
    };
  }

  private eligible(schoolId: string, permission: string): LeadershipMember[] {
    return this.members
      .filter(
        (member) =>
          member.schoolId === schoolId && member.active && member.permissions.includes(permission),
      )
      .map((member) => ({ membershipId: member.membershipId, name: member.name }));
  }

  private requireLinkableEvent(schoolId: string, eventId: string) {
    const event = this.calendarEvents.get(eventId);
    if (!event || event.schoolId !== schoolId || event.status === "CANCELLED") {
      throw new LeadershipStoreError(
        "INVALID_RELATIONSHIP",
        "The linked calendar event was not found in this school, or it is cancelled.",
      );
    }
  }

  private requireEligible(schoolId: string, membershipId: string, permission: string) {
    if (
      !this.eligible(schoolId, permission).some((member) => member.membershipId === membershipId)
    ) {
      throw new LeadershipStoreError(
        "INVALID_RELATIONSHIP",
        "The selected person cannot receive this in this school.",
      );
    }
  }

  private validate(
    context: LeadershipContext,
    me: string,
    input: LeadershipReportInput,
    reportId?: string,
  ) {
    if (input.academicYearId && this.years.get(input.academicYearId) !== context.schoolId) {
      throw new LeadershipStoreError("INVALID_RELATIONSHIP", "The academic year was not found.");
    }
    if (input.supersedesReportId) {
      const earlier = this.reports.find(
        (report) =>
          report.id === input.supersedesReportId &&
          report.schoolId === context.schoolId &&
          report.authorMembershipId === me &&
          report.status !== "DRAFT",
      );
      if (!earlier || earlier.id === reportId) {
        throw new LeadershipStoreError(
          "INVALID_RELATIONSHIP",
          "Only your own submitted report can be superseded.",
        );
      }
    }
  }

  private findReport(context: LeadershipContext, id: string) {
    return this.reports.find((report) => report.schoolId === context.schoolId && report.id === id);
  }

  private findTask(context: LeadershipContext, id: string) {
    return this.tasks.find((task) => task.schoolId === context.schoolId && task.id === id);
  }

  private findMatter(context: LeadershipContext, id: string) {
    return this.matters.find((matter) => matter.schoolId === context.schoolId && matter.id === id);
  }

  private summary(report: Report) {
    return {
      id: report.id,
      status: report.status,
      academicYearId: report.academicYearId,
      termId: report.termId,
      periodFrom: report.periodFrom,
      periodTo: report.periodTo,
      author: this.name(report.authorMembershipId),
      viewerIsAuthor: report.authorMembershipId === this.viewer,
      supersedesReportId: report.supersedesReportId,
      submittedAt: report.submittedAt,
      createdAt: report.createdAt,
      updatedAt: report.updatedAt,
    };
  }

  private full(report: Report): LeadershipReportRecord {
    return {
      ...this.summary(report),
      sections: LEADERSHIP_REPORT_SECTIONS.flatMap((section) => {
        const body = report.sections[section];
        return body ? [{ section, body }] : [];
      }),
      entries: report.entries.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        body: entry.body,
        author: this.name(entry.authorMembershipId),
        createdAt: entry.createdAt,
      })),
      figures: report.figures,
      outstandingTasks: [],
    };
  }

  private task(task: Task, withEntries: boolean): LeadershipTaskRecord {
    return {
      id: task.id,
      title: task.title,
      detail: task.detail,
      status: task.status,
      dueOn: task.dueOn,
      assignedBy: this.name(task.assignedByMembershipId),
      assignee: this.name(task.assigneeMembershipId),
      viewerIsAssignee: task.assigneeMembershipId === this.viewer,
      calendarEventId: task.calendarEventId,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      ...(withEntries
        ? {
            entries: task.entries.map((entry) => ({
              id: entry.id,
              kind: entry.kind,
              note: entry.note,
              author: this.name(entry.authorMembershipId),
              createdAt: entry.createdAt,
            })),
          }
        : {}),
    };
  }

  private matter(matter: Matter, withEntries: boolean): LeadershipMatterRecord {
    return {
      id: matter.id,
      subject: matter.subject,
      status: matter.status,
      raisedBy: this.name(matter.raisedByMembershipId),
      addressedTo: this.name(matter.addressedToMembershipId),
      viewerIsRaiser: matter.raisedByMembershipId === this.viewer,
      viewerIsAddressee: matter.addressedToMembershipId === this.viewer,
      createdAt: matter.createdAt,
      updatedAt: matter.updatedAt,
      ...(withEntries
        ? {
            entries: matter.entries.map((entry) => ({
              id: entry.id,
              body: entry.body,
              closesMatter: entry.closesMatter,
              author: this.name(entry.authorMembershipId),
              createdAt: entry.createdAt,
            })),
          }
        : {}),
    };
  }

  private record(eventType: string, resourceId: string, details: Record<string, string> = {}) {
    this.audit.push({ eventType, metadata: { resourceId, ...details } });
  }
}

function requirePermission(context: LeadershipContext, permission: string) {
  if (!context.permissions.includes(permission)) {
    throw new LeadershipStoreError("FORBIDDEN", "Your permissions do not allow this.");
  }
}

function trimSections(sections: Partial<Record<LeadershipReportSection, string>>) {
  return Object.fromEntries(
    Object.entries(sections).flatMap(([section, body]) =>
      body?.trim() ? [[section, body.trim()]] : [],
    ),
  ) as Partial<Record<LeadershipReportSection, string>>;
}
