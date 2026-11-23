import {
  AttendanceRegisterType,
  MembershipStatus,
  Prisma,
  type PrismaClient,
  SchoolStatus,
  UserStatus,
} from "@prisma/client";
import {
  LEADERSHIP_PERMISSIONS as keys,
  LEADERSHIP_REPORT_SECTIONS,
  type LeadershipContext,
  type LeadershipMatterRecord,
  type LeadershipMatterStatus,
  type LeadershipMember,
  type LeadershipOutstandingTask,
  type LeadershipPage,
  type LeadershipPageQuery,
  type LeadershipReportEntryKind,
  type LeadershipReportInput,
  type LeadershipReportRecord,
  type LeadershipReportStatus,
  type LeadershipReportSummary,
  type LeadershipStore,
  LeadershipStoreError,
  type LeadershipTaskAction,
  type LeadershipTaskInput,
  type LeadershipTaskRecord,
  type LeadershipTaskStatus,
  type LeadershipTaskUpdate,
} from "./leadership-contracts.js";
import {
  assertCanEditDraft,
  assertCanEditTask,
  canSeeMatter,
  canSeeReport,
  canSeeTask,
  nextMatterStatus,
  nextReportStatus,
  nextTaskState,
} from "./leadership-rules.js";
import {
  resolveTransactionOptions,
  type TransactionTimeoutOptions,
} from "./transaction-options.js";

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;

/**
 * Prisma store for TD-9 Stage 1. Every query is filtered by `schoolId`, and every reference is a
 * composite (school_id, ...) foreign key, so records never cross schools. Changes lock the record
 * row (`FOR UPDATE`) before applying a rule from `leadership-rules.ts`, so concurrent submits,
 * reviews and task actions are serialized. Audit metadata carries IDs and kinds, never text.
 */
export class PrismaLeadershipStore implements LeadershipStore {
  private readonly txOptions: { maxWait: number; timeout: number };

  constructor(
    private readonly prisma: PrismaClient,
    options?: TransactionTimeoutOptions,
  ) {
    this.txOptions = resolveTransactionOptions(options);
  }

  // -------------------------------------------------------------------------------------------
  // Reports
  // -------------------------------------------------------------------------------------------

  async listReports(
    context: LeadershipContext,
    query: LeadershipPageQuery & { scope: "mine" | "submitted"; status?: LeadershipReportStatus },
  ): Promise<LeadershipPage<LeadershipReportSummary>> {
    requirePermission(context, query.scope === "mine" ? keys.reportsSubmit : keys.reportsReview);
    const me = await actorMembership(this.prisma, context);
    // Reviewers never see drafts, so a draft filter on submitted reports matches nothing.
    if (query.scope === "submitted" && query.status === "DRAFT") return { items: [], total: 0 };
    const where: Prisma.LeadershipReportWhereInput =
      query.scope === "mine"
        ? {
            schoolId: context.schoolId,
            authorMembershipId: me,
            ...(query.status ? { status: query.status } : {}),
          }
        : { schoolId: context.schoolId, status: query.status ?? { not: "DRAFT" } };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.leadershipReport.findMany({
        where,
        select: reportSelect,
        orderBy:
          query.scope === "mine"
            ? [{ updatedAt: "desc" }, { id: "asc" }]
            : [{ submittedAt: "desc" }, { id: "asc" }],
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.leadershipReport.count({ where }),
    ]);
    const names = await memberNames(
      this.prisma,
      context.schoolId,
      rows.map((row) => row.authorMembershipId),
    );
    return { items: rows.map((row) => toReportSummary(row, names, me)), total };
  }

  async getReport(context: LeadershipContext, reportId: string) {
    const me = await actorMembership(this.prisma, context);
    return this.readReport(this.prisma, context, reportId, me);
  }

  createReport(context: LeadershipContext, input: LeadershipReportInput) {
    return this.transaction(async (tx) => {
      await requireActiveSchool(tx, context.schoolId);
      const me = await actorMembership(tx, context);
      if (!context.permissions.includes(keys.reportsSubmit)) {
        throw new LeadershipStoreError(
          "FORBIDDEN",
          "Preparing reports needs the submit permission.",
        );
      }
      await validateReportInput(tx, context.schoolId, me, input);
      const report = await tx.leadershipReport.create({
        data: {
          schoolId: context.schoolId,
          academicYearId: input.academicYearId,
          termId: input.termId,
          periodFrom: dateOnly(input.periodFrom),
          periodTo: dateOnly(input.periodTo),
          supersedesReportId: input.supersedesReportId,
          authorMembershipId: me,
          sections: { create: sectionRows(input) },
        },
        select: { id: true },
      });
      await audit(tx, context, "LEADERSHIP_REPORT_CREATED", report.id);
      return this.requireReport(tx, context, report.id, me);
    });
  }

  updateReport(context: LeadershipContext, reportId: string, input: LeadershipReportInput) {
    return this.transaction(async (tx) => {
      const me = await actorMembership(tx, context);
      const report = await lockReport(tx, context.schoolId, reportId);
      if (!report || !canSeeReport(report, me, context.permissions)) return null;
      assertCanEditDraft(report, me, context.permissions);
      await validateReportInput(tx, context.schoolId, me, input, reportId);
      await tx.leadershipReportSection.deleteMany({
        where: { schoolId: context.schoolId, reportId },
      });
      await tx.leadershipReport.update({
        where: { schoolId_id: { schoolId: context.schoolId, id: reportId } },
        data: {
          academicYearId: input.academicYearId,
          termId: input.termId,
          periodFrom: dateOnly(input.periodFrom),
          periodTo: dateOnly(input.periodTo),
          supersedesReportId: input.supersedesReportId,
          sections: { create: sectionRows(input) },
        },
      });
      await audit(tx, context, "LEADERSHIP_REPORT_UPDATED", reportId);
      return this.requireReport(tx, context, reportId, me);
    });
  }

  submitReport(context: LeadershipContext, reportId: string) {
    return this.transaction(async (tx) => {
      const me = await actorMembership(tx, context);
      const report = await lockReport(tx, context.schoolId, reportId);
      if (!report || !canSeeReport(report, me, context.permissions)) return null;
      assertCanEditDraft(report, me, context.permissions);
      const figures = await buildFigures(tx, context, me, report);
      await tx.leadershipReport.update({
        where: { schoolId_id: { schoolId: context.schoolId, id: reportId } },
        data: { status: "SUBMITTED", submittedAt: new Date(), figures },
      });
      await audit(tx, context, "LEADERSHIP_REPORT_SUBMITTED", reportId);
      return this.requireReport(tx, context, reportId, me);
    });
  }

  addReportEntry(
    context: LeadershipContext,
    reportId: string,
    input: { kind: LeadershipReportEntryKind; body: string | null },
  ) {
    return this.transaction(async (tx) => {
      const me = await actorMembership(tx, context);
      const report = await lockReport(tx, context.schoolId, reportId);
      if (!report || !canSeeReport(report, me, context.permissions)) return null;
      const status = nextReportStatus(report, input.kind, me, context.permissions);
      await tx.leadershipReportEntry.create({
        data: {
          schoolId: context.schoolId,
          reportId,
          kind: input.kind,
          body: input.body,
          authorMembershipId: me,
        },
      });
      if (status !== report.status) {
        await tx.leadershipReport.update({
          where: { schoolId_id: { schoolId: context.schoolId, id: reportId } },
          data: { status },
        });
      }
      await audit(tx, context, "LEADERSHIP_REPORT_ENTRY_ADDED", reportId, {
        kind: input.kind,
        status,
      });
      return this.requireReport(tx, context, reportId, me);
    });
  }

  private async readReport(
    db: Db,
    context: LeadershipContext,
    reportId: string,
    me: string,
  ): Promise<LeadershipReportRecord | null> {
    const row = await db.leadershipReport.findFirst({
      where: { schoolId: context.schoolId, id: reportId },
      select: {
        ...reportSelect,
        figures: true,
        sections: { select: { section: true, body: true } },
        entries: {
          select: { id: true, kind: true, body: true, authorMembershipId: true, createdAt: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
    });
    if (!row || !canSeeReport(row, me, context.permissions)) return null;
    const names = await memberNames(db, context.schoolId, [
      row.authorMembershipId,
      ...row.entries.map((entry) => entry.authorMembershipId),
    ]);
    const outstandingTasks =
      row.status === "DRAFT"
        ? await outstandingTasksFor(db, context.schoolId, row.authorMembershipId)
        : snapshotTasks(row.figures);
    const order = new Map(LEADERSHIP_REPORT_SECTIONS.map((section, index) => [section, index]));
    return {
      ...toReportSummary(row, names, me),
      sections: [...row.sections].sort(
        (left, right) => (order.get(left.section) ?? 0) - (order.get(right.section) ?? 0),
      ),
      entries: row.entries.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        body: entry.body,
        author: member(entry.authorMembershipId, names),
        createdAt: entry.createdAt,
      })),
      figures: row.figures ?? null,
      outstandingTasks,
    };
  }

  private async requireReport(db: Db, context: LeadershipContext, reportId: string, me: string) {
    const report = await this.readReport(db, context, reportId, me);
    if (!report) throw new LeadershipStoreError("NOT_FOUND", "The report was not found.");
    return report;
  }

  // -------------------------------------------------------------------------------------------
  // Tasks
  // -------------------------------------------------------------------------------------------

  async listTasks(
    context: LeadershipContext,
    query: LeadershipPageQuery & { scope: "mine" | "all"; status?: LeadershipTaskStatus },
  ): Promise<LeadershipPage<LeadershipTaskRecord>> {
    requirePermission(context, query.scope === "mine" ? keys.tasksWork : keys.tasksAssign);
    const me = await actorMembership(this.prisma, context);
    const where: Prisma.LeadershipTaskWhereInput = {
      schoolId: context.schoolId,
      ...(query.scope === "mine" ? { assigneeMembershipId: me } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.leadershipTask.findMany({
        where,
        select: taskSelect,
        orderBy: [{ status: "asc" }, { dueOn: { sort: "asc", nulls: "last" } }, { id: "asc" }],
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.leadershipTask.count({ where }),
    ]);
    const names = await memberNames(
      this.prisma,
      context.schoolId,
      rows.flatMap((row) => [row.assignedByMembershipId, row.assigneeMembershipId]),
    );
    return { items: rows.map((row) => toTask(row, names, me)), total };
  }

  async listTaskAssignees(context: LeadershipContext) {
    requirePermission(context, keys.tasksAssign);
    const me = await actorMembership(this.prisma, context);
    const members = await eligibleMembers(this.prisma, context, keys.tasksWork);
    return members.filter((candidate) => candidate.membershipId !== me);
  }

  async getTask(context: LeadershipContext, taskId: string) {
    const me = await actorMembership(this.prisma, context);
    return this.readTask(this.prisma, context, taskId, me);
  }

  createTask(context: LeadershipContext, input: LeadershipTaskInput) {
    return this.transaction(async (tx) => {
      await requireActiveSchool(tx, context.schoolId);
      const me = await actorMembership(tx, context);
      if (!context.permissions.includes(keys.tasksAssign)) {
        throw new LeadershipStoreError("FORBIDDEN", "Assigning tasks needs the assign permission.");
      }
      if (input.assigneeMembershipId === me) {
        throw new LeadershipStoreError("SELF_ASSIGNMENT", "A task cannot be assigned to yourself.");
      }
      await requireEligible(tx, context.schoolId, input.assigneeMembershipId, keys.tasksWork);
      if (input.calendarEventId) {
        await requireLinkableEvent(tx, context.schoolId, input.calendarEventId);
      }
      const task = await tx.leadershipTask.create({
        data: {
          schoolId: context.schoolId,
          title: input.title,
          detail: input.detail,
          dueOn: input.dueOn ? dateOnly(input.dueOn) : null,
          assignedByMembershipId: me,
          assigneeMembershipId: input.assigneeMembershipId,
          calendarEventId: input.calendarEventId ?? null,
          entries: {
            create: { kind: "ASSIGNED", authorMembershipId: me },
          },
        },
        select: { id: true },
      });
      await audit(tx, context, "LEADERSHIP_TASK_CREATED", task.id);
      return this.requireTask(tx, context, task.id, me);
    });
  }

  updateTask(context: LeadershipContext, taskId: string, input: LeadershipTaskUpdate) {
    return this.transaction(async (tx) => {
      const me = await actorMembership(tx, context);
      const task = await lockTask(tx, context.schoolId, taskId);
      if (!task || !canSeeTask(task, me, context.permissions)) return null;
      assertCanEditTask(task, context.permissions);
      if (input.calendarEventId) {
        await requireLinkableEvent(tx, context.schoolId, input.calendarEventId);
      }
      await tx.leadershipTask.update({
        where: { schoolId_id: { schoolId: context.schoolId, id: taskId } },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.detail !== undefined ? { detail: input.detail } : {}),
          ...(input.dueOn !== undefined
            ? { dueOn: input.dueOn ? dateOnly(input.dueOn) : null }
            : {}),
          ...(input.calendarEventId !== undefined
            ? { calendarEventId: input.calendarEventId }
            : {}),
        },
      });
      await tx.leadershipTaskEntry.create({
        data: { schoolId: context.schoolId, taskId, kind: "EDITED", authorMembershipId: me },
      });
      await audit(tx, context, "LEADERSHIP_TASK_UPDATED", taskId);
      return this.requireTask(tx, context, taskId, me);
    });
  }

  addTaskEntry(
    context: LeadershipContext,
    taskId: string,
    input: { action: LeadershipTaskAction; note: string | null },
  ) {
    return this.transaction(async (tx) => {
      const me = await actorMembership(tx, context);
      const task = await lockTask(tx, context.schoolId, taskId);
      if (!task || !canSeeTask(task, me, context.permissions)) return null;
      const next = nextTaskState(task, input.action, me, context.permissions);
      await tx.leadershipTaskEntry.create({
        data: {
          schoolId: context.schoolId,
          taskId,
          kind: next.kind,
          note: input.note,
          authorMembershipId: me,
        },
      });
      if (next.status !== task.status) {
        await tx.leadershipTask.update({
          where: { schoolId_id: { schoolId: context.schoolId, id: taskId } },
          data: { status: next.status },
        });
      }
      await audit(tx, context, "LEADERSHIP_TASK_ENTRY_ADDED", taskId, {
        kind: next.kind,
        status: next.status,
      });
      return this.requireTask(tx, context, taskId, me);
    });
  }

  private async readTask(db: Db, context: LeadershipContext, taskId: string, me: string) {
    const row = await db.leadershipTask.findFirst({
      where: { schoolId: context.schoolId, id: taskId },
      select: {
        ...taskSelect,
        entries: {
          select: { id: true, kind: true, note: true, authorMembershipId: true, createdAt: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
    });
    if (!row || !canSeeTask(row, me, context.permissions)) return null;
    const names = await memberNames(db, context.schoolId, [
      row.assignedByMembershipId,
      row.assigneeMembershipId,
      ...row.entries.map((entry) => entry.authorMembershipId),
    ]);
    return {
      ...toTask(row, names, me),
      entries: row.entries.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        note: entry.note,
        author: member(entry.authorMembershipId, names),
        createdAt: entry.createdAt,
      })),
    };
  }

  private async requireTask(db: Db, context: LeadershipContext, taskId: string, me: string) {
    const task = await this.readTask(db, context, taskId, me);
    if (!task) throw new LeadershipStoreError("NOT_FOUND", "The task was not found.");
    return task;
  }

  // -------------------------------------------------------------------------------------------
  // Matters
  // -------------------------------------------------------------------------------------------

  async listMatters(
    context: LeadershipContext,
    query: LeadershipPageQuery & { status?: LeadershipMatterStatus },
  ): Promise<LeadershipPage<LeadershipMatterRecord>> {
    const me = await actorMembership(this.prisma, context);
    const parties: Prisma.LeadershipMatterWhereInput[] = [];
    if (context.permissions.includes(keys.mattersRaise)) parties.push({ raisedByMembershipId: me });
    if (context.permissions.includes(keys.mattersRespond)) {
      parties.push({ addressedToMembershipId: me });
    }
    if (parties.length === 0) return { items: [], total: 0 };
    const where: Prisma.LeadershipMatterWhereInput = {
      schoolId: context.schoolId,
      OR: parties,
      ...(query.status ? { status: query.status } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.leadershipMatter.findMany({
        where,
        select: matterSelect,
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.leadershipMatter.count({ where }),
    ]);
    const names = await memberNames(
      this.prisma,
      context.schoolId,
      rows.flatMap((row) => [row.raisedByMembershipId, row.addressedToMembershipId]),
    );
    return { items: rows.map((row) => toMatter(row, names, me)), total };
  }

  async listMatterRecipients(context: LeadershipContext) {
    requirePermission(context, keys.mattersRaise);
    const me = await actorMembership(this.prisma, context);
    const members = await eligibleMembers(this.prisma, context, keys.mattersRespond);
    return members.filter((candidate) => candidate.membershipId !== me);
  }

  async getMatter(context: LeadershipContext, matterId: string) {
    const me = await actorMembership(this.prisma, context);
    return this.readMatter(this.prisma, context, matterId, me);
  }

  createMatter(
    context: LeadershipContext,
    input: { subject: string; body: string; addressedToMembershipId: string },
  ) {
    return this.transaction(async (tx) => {
      await requireActiveSchool(tx, context.schoolId);
      const me = await actorMembership(tx, context);
      if (!context.permissions.includes(keys.mattersRaise)) {
        throw new LeadershipStoreError("FORBIDDEN", "Raising matters needs the raise permission.");
      }
      if (input.addressedToMembershipId === me) {
        throw new LeadershipStoreError(
          "SELF_ASSIGNMENT",
          "A matter cannot be addressed to yourself.",
        );
      }
      await requireEligible(
        tx,
        context.schoolId,
        input.addressedToMembershipId,
        keys.mattersRespond,
      );
      const matter = await tx.leadershipMatter.create({
        data: {
          schoolId: context.schoolId,
          subject: input.subject,
          raisedByMembershipId: me,
          addressedToMembershipId: input.addressedToMembershipId,
          entries: {
            create: { body: input.body, authorMembershipId: me },
          },
        },
        select: { id: true },
      });
      await audit(tx, context, "LEADERSHIP_MATTER_CREATED", matter.id);
      return this.requireMatter(tx, context, matter.id, me);
    });
  }

  addMatterEntry(
    context: LeadershipContext,
    matterId: string,
    input: { body: string; close: boolean },
  ) {
    return this.transaction(async (tx) => {
      const me = await actorMembership(tx, context);
      const matter = await lockMatter(tx, context.schoolId, matterId);
      if (!matter || !canSeeMatter(matter, me, context.permissions)) return null;
      const status = nextMatterStatus(matter, input.close, me, context.permissions);
      await tx.leadershipMatterEntry.create({
        data: {
          schoolId: context.schoolId,
          matterId,
          body: input.body,
          closesMatter: status === "CLOSED",
          authorMembershipId: me,
        },
      });
      await tx.leadershipMatter.update({
        where: { schoolId_id: { schoolId: context.schoolId, id: matterId } },
        data: { status },
      });
      await audit(tx, context, "LEADERSHIP_MATTER_ENTRY_ADDED", matterId, { status });
      return this.requireMatter(tx, context, matterId, me);
    });
  }

  private async readMatter(db: Db, context: LeadershipContext, matterId: string, me: string) {
    const row = await db.leadershipMatter.findFirst({
      where: { schoolId: context.schoolId, id: matterId },
      select: {
        ...matterSelect,
        entries: {
          select: {
            id: true,
            body: true,
            closesMatter: true,
            authorMembershipId: true,
            createdAt: true,
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
    });
    if (!row || !canSeeMatter(row, me, context.permissions)) return null;
    const names = await memberNames(db, context.schoolId, [
      row.raisedByMembershipId,
      row.addressedToMembershipId,
      ...row.entries.map((entry) => entry.authorMembershipId),
    ]);
    return {
      ...toMatter(row, names, me),
      entries: row.entries.map((entry) => ({
        id: entry.id,
        body: entry.body,
        closesMatter: entry.closesMatter,
        author: member(entry.authorMembershipId, names),
        createdAt: entry.createdAt,
      })),
    };
  }

  private async requireMatter(db: Db, context: LeadershipContext, matterId: string, me: string) {
    const matter = await this.readMatter(db, context, matterId, me);
    if (!matter) throw new LeadershipStoreError("NOT_FOUND", "The matter was not found.");
    return matter;
  }

  // -------------------------------------------------------------------------------------------

  private transaction<T>(operation: (tx: Tx) => Promise<T>): Promise<T> {
    return this.guard(() =>
      this.prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: this.txOptions.maxWait,
        timeout: this.txOptions.timeout,
      }),
    );
  }

  private async guard<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof LeadershipStoreError) throw error;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2003" || error.code === "P2014")
      ) {
        throw new LeadershipStoreError("INVALID_RELATIONSHIP", "A referenced record is invalid.");
      }
      throw error;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

const reportSelect = {
  id: true,
  status: true,
  academicYearId: true,
  termId: true,
  periodFrom: true,
  periodTo: true,
  authorMembershipId: true,
  supersedesReportId: true,
  submittedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.LeadershipReportSelect;

const taskSelect = {
  id: true,
  title: true,
  detail: true,
  status: true,
  dueOn: true,
  assignedByMembershipId: true,
  assigneeMembershipId: true,
  calendarEventId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.LeadershipTaskSelect;

const matterSelect = {
  id: true,
  subject: true,
  status: true,
  raisedByMembershipId: true,
  addressedToMembershipId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.LeadershipMatterSelect;

type Names = Map<string, string>;

const member = (membershipId: string, names: Names): LeadershipMember => ({
  membershipId,
  name: names.get(membershipId) ?? "School member",
});

function toReportSummary(
  row: Prisma.LeadershipReportGetPayload<{ select: typeof reportSelect }>,
  names: Names,
  me: string,
): LeadershipReportSummary {
  return {
    id: row.id,
    status: row.status,
    academicYearId: row.academicYearId,
    termId: row.termId,
    periodFrom: row.periodFrom,
    periodTo: row.periodTo,
    author: member(row.authorMembershipId, names),
    viewerIsAuthor: row.authorMembershipId === me,
    supersedesReportId: row.supersedesReportId,
    submittedAt: row.submittedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toTask(
  row: Prisma.LeadershipTaskGetPayload<{ select: typeof taskSelect }>,
  names: Names,
  me: string,
): LeadershipTaskRecord {
  return {
    id: row.id,
    title: row.title,
    detail: row.detail,
    status: row.status,
    dueOn: row.dueOn,
    assignedBy: member(row.assignedByMembershipId, names),
    assignee: member(row.assigneeMembershipId, names),
    viewerIsAssignee: row.assigneeMembershipId === me,
    calendarEventId: row.calendarEventId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * TD-9 Stage 4b: a task may link only to a calendar event in the same school that is not
 * cancelled. The task exposes the event identifier only, never its title or location.
 */
async function requireLinkableEvent(tx: Tx, schoolId: string, eventId: string) {
  const event = await tx.schoolCalendarEvent.findFirst({
    where: { schoolId, id: eventId, status: { not: "CANCELLED" } },
    select: { id: true },
  });
  if (!event) {
    throw new LeadershipStoreError(
      "INVALID_RELATIONSHIP",
      "The linked calendar event was not found in this school, or it is cancelled.",
    );
  }
}

function toMatter(
  row: Prisma.LeadershipMatterGetPayload<{ select: typeof matterSelect }>,
  names: Names,
  me: string,
): LeadershipMatterRecord {
  return {
    id: row.id,
    subject: row.subject,
    status: row.status,
    raisedBy: member(row.raisedByMembershipId, names),
    addressedTo: member(row.addressedToMembershipId, names),
    viewerIsRaiser: row.raisedByMembershipId === me,
    viewerIsAddressee: row.addressedToMembershipId === me,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function dateOnly(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

function sectionRows(input: LeadershipReportInput) {
  return LEADERSHIP_REPORT_SECTIONS.flatMap((section) => {
    const body = input.sections[section]?.trim();
    return body ? [{ section, body }] : [];
  });
}

function requirePermission(context: LeadershipContext, permission: string) {
  if (!context.permissions.includes(permission)) {
    throw new LeadershipStoreError("FORBIDDEN", "Your permissions do not allow this.");
  }
}

/** The caller's active membership in the school. Route authorization already proved access. */
async function actorMembership(db: Db, context: LeadershipContext): Promise<string> {
  const membership = await db.schoolMembership.findFirst({
    where: {
      schoolId: context.schoolId,
      userId: context.actorUserId,
      status: MembershipStatus.ACTIVE,
      user: { status: UserStatus.ACTIVE },
      school: { status: SchoolStatus.ACTIVE },
    },
    select: { id: true },
  });
  if (!membership) throw new LeadershipStoreError("FORBIDDEN", "No active school membership.");
  return membership.id;
}

async function requireActiveSchool(tx: Tx, schoolId: string) {
  const school = await tx.school.findFirst({
    where: { id: schoolId, status: SchoolStatus.ACTIVE },
    select: { id: true },
  });
  if (!school)
    throw new LeadershipStoreError("SCHOOL_NOT_FOUND", "The active school was not found.");
}

/**
 * Members who hold `permission` through an active, school-wide grant (branch-only grants are
 * excluded, as for school access). Names come from the member's staff profile when one exists.
 */
async function eligibleMembers(
  db: Db,
  context: LeadershipContext,
  permission: string,
): Promise<LeadershipMember[]> {
  const rows = await db.schoolMembership.findMany({
    where: eligibleWhere(context.schoolId, permission),
    select: { id: true },
    take: 200,
  });
  const names = await memberNames(
    db,
    context.schoolId,
    rows.map((row) => row.id),
  );
  return rows
    .map((row) => member(row.id, names))
    .sort((left, right) => left.name.localeCompare(right.name));
}

function eligibleWhere(schoolId: string, permission: string): Prisma.SchoolMembershipWhereInput {
  return {
    schoolId,
    status: MembershipStatus.ACTIVE,
    user: { status: UserStatus.ACTIVE },
    roleGrants: {
      some: {
        branchId: null,
        role: { active: true, permissions: { some: { permissionKey: permission } } },
      },
    },
  };
}

async function requireEligible(tx: Tx, schoolId: string, membershipId: string, permission: string) {
  const found = await tx.schoolMembership.findFirst({
    where: { ...eligibleWhere(schoolId, permission), id: membershipId },
    select: { id: true },
  });
  if (!found) {
    throw new LeadershipStoreError(
      "INVALID_RELATIONSHIP",
      "The selected person cannot receive this in this school.",
    );
  }
}

async function memberNames(db: Db, schoolId: string, membershipIds: string[]): Promise<Names> {
  const ids = [...new Set(membershipIds)];
  if (ids.length === 0) return new Map();
  const memberships = await db.schoolMembership.findMany({
    where: { schoolId, id: { in: ids } },
    select: {
      id: true,
      user: { select: { email: true } },
      staffProfiles: { select: { givenName: true, familyName: true }, take: 1 },
    },
  });
  return new Map(
    memberships.map((row) => {
      const staff = row.staffProfiles[0];
      return [row.id, staff ? `${staff.givenName} ${staff.familyName}`.trim() : row.user.email];
    }),
  );
}

async function validateReportInput(
  tx: Tx,
  schoolId: string,
  me: string,
  input: LeadershipReportInput,
  reportId?: string,
) {
  if (input.academicYearId) {
    const year = await tx.academicYear.findFirst({
      where: { schoolId, id: input.academicYearId },
      select: { id: true },
    });
    if (!year)
      throw new LeadershipStoreError("INVALID_RELATIONSHIP", "The academic year was not found.");
  }
  if (input.termId) {
    const term = await tx.term.findFirst({
      where: { schoolId, academicYearId: input.academicYearId ?? undefined, id: input.termId },
      select: { id: true },
    });
    if (!term || !input.academicYearId) {
      throw new LeadershipStoreError(
        "INVALID_RELATIONSHIP",
        "The term was not found in that year.",
      );
    }
  }
  if (input.supersedesReportId) {
    const earlier = await tx.leadershipReport.findFirst({
      where: {
        schoolId,
        id: input.supersedesReportId,
        authorMembershipId: me,
        status: { not: "DRAFT" },
      },
      select: { id: true },
    });
    if (!earlier || earlier.id === reportId) {
      throw new LeadershipStoreError(
        "INVALID_RELATIONSHIP",
        "Only your own submitted report can be superseded.",
      );
    }
  }
}

async function lockReport(tx: Tx, schoolId: string, reportId: string) {
  await tx.$queryRaw`SELECT id FROM leadership_reports WHERE school_id = ${schoolId}::uuid AND id = ${reportId}::uuid FOR UPDATE`;
  return tx.leadershipReport.findFirst({
    where: { schoolId, id: reportId },
    select: {
      id: true,
      status: true,
      authorMembershipId: true,
      termId: true,
      periodFrom: true,
      periodTo: true,
    },
  });
}

async function lockTask(tx: Tx, schoolId: string, taskId: string) {
  await tx.$queryRaw`SELECT id FROM leadership_tasks WHERE school_id = ${schoolId}::uuid AND id = ${taskId}::uuid FOR UPDATE`;
  return tx.leadershipTask.findFirst({
    where: { schoolId, id: taskId },
    select: { id: true, status: true, assigneeMembershipId: true },
  });
}

async function lockMatter(tx: Tx, schoolId: string, matterId: string) {
  await tx.$queryRaw`SELECT id FROM leadership_matters WHERE school_id = ${schoolId}::uuid AND id = ${matterId}::uuid FOR UPDATE`;
  return tx.leadershipMatter.findFirst({
    where: { schoolId, id: matterId },
    select: { id: true, status: true, raisedByMembershipId: true, addressedToMembershipId: true },
  });
}

async function outstandingTasksFor(
  db: Db,
  schoolId: string,
  assigneeMembershipId: string,
): Promise<LeadershipOutstandingTask[]> {
  return db.leadershipTask.findMany({
    where: { schoolId, assigneeMembershipId, status: { in: ["OPEN", "IN_PROGRESS"] } },
    select: { id: true, title: true, status: true, dueOn: true },
    orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    take: 100,
  });
}

function snapshotTasks(figures: unknown): LeadershipOutstandingTask[] {
  if (typeof figures !== "object" || figures === null) return [];
  const tasks = (figures as { delegatedTasks?: { items?: unknown } }).delegatedTasks?.items;
  if (!Array.isArray(tasks)) return [];
  return tasks.flatMap((task) => {
    if (typeof task !== "object" || task === null) return [];
    const row = task as { id?: unknown; title?: unknown; status?: unknown; dueOn?: unknown };
    return typeof row.id === "string" &&
      typeof row.title === "string" &&
      typeof row.status === "string"
      ? [
          {
            id: row.id,
            title: row.title,
            status: row.status as LeadershipTaskStatus,
            dueOn: typeof row.dueOn === "string" ? new Date(`${row.dueOn}T00:00:00.000Z`) : null,
          },
        ]
      : [];
  });
}

const isoDate = (value: Date) => value.toISOString().slice(0, 10);

/**
 * The counts captured at submission: only what the author's own permissions already allow them to
 * read, and counts only (no student, staff or record-level detail beyond the author's own tasks).
 */
async function buildFigures(
  tx: Tx,
  context: LeadershipContext,
  me: string,
  report: { termId: string | null; periodFrom: Date; periodTo: Date },
): Promise<Prisma.InputJsonValue> {
  const today = isoDate(new Date());
  const tasks = await outstandingTasksFor(tx, context.schoolId, me);
  const figures: {
    version: number;
    generatedAt: string;
    periodFrom: string;
    periodTo: string;
    delegatedTasks: Prisma.InputJsonObject;
    attendance?: Prisma.InputJsonObject;
    assessments?: Prisma.InputJsonObject;
  } = {
    version: 1,
    generatedAt: new Date().toISOString(),
    periodFrom: isoDate(report.periodFrom),
    periodTo: isoDate(report.periodTo),
    delegatedTasks: {
      open: tasks.filter((task) => task.status === "OPEN").length,
      inProgress: tasks.filter((task) => task.status === "IN_PROGRESS").length,
      overdue: tasks.filter((task) => task.dueOn !== null && isoDate(task.dueOn) < today).length,
      items: tasks.map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        dueOn: task.dueOn ? isoDate(task.dueOn) : null,
      })),
    },
  };
  if (context.permissions.includes("attendance.register.read")) {
    const counts = async (type: AttendanceRegisterType) => {
      const rows = await tx.attendanceRecord.groupBy({
        by: ["status"],
        where: {
          schoolId: context.schoolId,
          register: {
            schoolId: context.schoolId,
            type,
            date: { gte: report.periodFrom, lte: report.periodTo },
          },
        },
        _count: { _all: true },
      });
      return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
    };
    figures.attendance = {
      studentDaily: await counts(AttendanceRegisterType.STUDENT_DAILY),
      staffDaily: await counts(AttendanceRegisterType.STAFF_DAILY),
    };
  }
  if (context.permissions.includes("assessments.read") && report.termId) {
    const rows = await tx.assessment.groupBy({
      by: ["status"],
      where: { schoolId: context.schoolId, termId: report.termId },
      _count: { _all: true },
    });
    figures.assessments = {
      termId: report.termId,
      byStatus: Object.fromEntries(rows.map((row) => [row.status, row._count._all])),
    };
  }
  return figures;
}

async function audit(
  tx: Tx,
  context: LeadershipContext,
  eventType: string,
  resourceId: string,
  details: Record<string, string> = {},
) {
  await tx.securityAuditEvent.create({
    data: {
      schoolId: context.schoolId,
      actorUserId: context.actorUserId,
      eventType,
      outcome: "SUCCESS",
      requestId: context.requestId,
      metadata: { resourceId, ...details },
    },
  });
}
