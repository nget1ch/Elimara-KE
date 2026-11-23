import {
  MembershipStatus,
  Prisma,
  type PrismaClient,
  SchoolStatus,
  UserStatus,
} from "@prisma/client";
import {
  type CalendarChecklistItemRecord,
  type CalendarChecklistPatch,
  type CalendarEventFields,
  type CalendarEventPatch,
  type CalendarEventQuery,
  type CalendarEventRecord,
  type CalendarScope,
  type CalendarStore,
  CalendarStoreError,
  CALENDAR_PERMISSIONS as keys,
} from "./calendar-contracts.js";
import {
  assertCanCancel,
  assertCanChangeChecklist,
  assertCanConfirm,
  assertCanCreate,
  editOutcome,
  inScope,
  validateChecklistTitle,
  validateDueOn,
  validateEventFields,
} from "./calendar-rules.js";
import {
  resolveTransactionOptions,
  type TransactionTimeoutOptions,
} from "./transaction-options.js";

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;
type HistoryAction = Prisma.SchoolCalendarEventHistoryCreateManyInput["action"];

const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const asDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

/**
 * Prisma store for TD-9 Stage 4b. Every query is filtered by `schoolId` and the exact scope
 * (`branchId`, null for school scope). State changes lock the event row (`FOR UPDATE`) before a
 * rule from `calendar-rules.ts` decides them, so concurrent confirmations and cancellations are
 * serialized and history stays consistent. History rows hold identifiers, actions and statuses
 * only (the Stage 4a table has no text column).
 */
export class PrismaCalendarStore implements CalendarStore {
  private readonly txOptions: { maxWait: number; timeout: number };

  constructor(
    private readonly prisma: PrismaClient,
    options?: TransactionTimeoutOptions,
  ) {
    this.txOptions = resolveTransactionOptions(options);
  }

  listBranches(schoolId: string) {
    return this.prisma.branch.findMany({
      where: { schoolId, active: true },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
  }

  async listEvents(scope: CalendarScope, query: CalendarEventQuery) {
    requirePermission(scope, keys.read);
    const where: Prisma.SchoolCalendarEventWhereInput = {
      schoolId: scope.schoolId,
      branchId: scope.branchId,
      ...(query.category ? { category: query.category } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.from ? { endsOn: { gte: asDate(query.from) } } : {}),
      ...(query.to ? { startsOn: { lte: asDate(query.to) } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.schoolCalendarEvent.findMany({
        where,
        select: eventSelect,
        orderBy: [
          { startsOn: "asc" },
          { startsAt: { sort: "asc", nulls: "first" } },
          { id: "asc" },
        ],
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.schoolCalendarEvent.count({ where }),
    ]);
    return { items: rows.map(toEvent), total };
  }

  createEvent(scope: CalendarScope, input: CalendarEventFields) {
    return this.transaction(async (tx) => {
      assertCanCreate(scope.permissions);
      validateEventFields(input);
      await requireActiveSchool(tx, scope.schoolId);
      const me = await actorMembership(tx, scope);
      const created = await tx.schoolCalendarEvent.create({
        data: {
          schoolId: scope.schoolId,
          branchId: scope.branchId,
          ...dbFields(input),
          createdByMembershipId: me,
          updatedByMembershipId: me,
        },
        select: eventSelect,
      });
      await history(tx, scope, created.id, me, "CREATED", null, "DRAFT");
      return toEvent(created);
    });
  }

  updateEvent(scope: CalendarScope, eventId: string, patch: CalendarEventPatch) {
    return this.transaction(async (tx) => {
      const current = await lockEvent(tx, scope, eventId);
      if (!current) return null;
      const outcome = editOutcome(current.status, scope.permissions);
      const merged = { ...fieldsOf(current), ...patch };
      validateEventFields(merged);
      const me = await actorMembership(tx, scope);
      const updated = await tx.schoolCalendarEvent.update({
        where: { schoolId_id: { schoolId: scope.schoolId, id: eventId } },
        data: { ...dbFields(merged), status: outcome.status, updatedByMembershipId: me },
        select: eventSelect,
      });
      await history(tx, scope, eventId, me, "UPDATED", null, null);
      if (outcome.returnedToDraft) {
        await history(tx, scope, eventId, me, "RETURNED_TO_DRAFT", "CONFIRMED", "DRAFT");
      }
      return toEvent(updated);
    });
  }

  confirmEvent(scope: CalendarScope, eventId: string) {
    return this.transaction(async (tx) => {
      const current = await lockEvent(tx, scope, eventId);
      if (!current) return null;
      assertCanConfirm(current.status, scope.permissions);
      return this.changeStatus(tx, scope, eventId, current.status, "CONFIRMED");
    });
  }

  cancelEvent(scope: CalendarScope, eventId: string) {
    return this.transaction(async (tx) => {
      const current = await lockEvent(tx, scope, eventId);
      if (!current) return null;
      assertCanCancel(current.status, scope.permissions);
      return this.changeStatus(tx, scope, eventId, current.status, "CANCELLED");
    });
  }

  async listChecklist(scope: CalendarScope, eventId: string) {
    requirePermission(scope, keys.read);
    const event = await findEvent(this.prisma, scope, eventId);
    if (!event) return null;
    const rows = await this.prisma.schoolCalendarChecklistItem.findMany({
      where: { schoolId: scope.schoolId, eventId },
      select: checklistSelect,
      orderBy: [{ dueOn: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    });
    return rows.map(toChecklistItem);
  }

  addChecklistItem(scope: CalendarScope, eventId: string, input: { title: string; dueOn: string }) {
    return this.transaction(async (tx) => {
      const event = await lockEvent(tx, scope, eventId);
      if (!event) return null;
      assertCanChangeChecklist(event.status, scope.permissions);
      validateChecklistTitle(input.title);
      validateDueOn(input.dueOn);
      const me = await actorMembership(tx, scope);
      const item = await tx.schoolCalendarChecklistItem.create({
        data: {
          schoolId: scope.schoolId,
          eventId,
          title: input.title.trim(),
          dueOn: asDate(input.dueOn),
          createdByMembershipId: me,
        },
        select: checklistSelect,
      });
      await history(tx, scope, eventId, me, "CHECKLIST_ITEM_ADDED", null, null, item.id);
      return toChecklistItem(item);
    });
  }

  updateChecklistItem(
    scope: CalendarScope,
    eventId: string,
    itemId: string,
    patch: CalendarChecklistPatch,
  ) {
    return this.transaction(async (tx) => {
      const event = await lockEvent(tx, scope, eventId);
      if (!event) return null;
      const item = await tx.schoolCalendarChecklistItem.findFirst({
        where: { schoolId: scope.schoolId, eventId, id: itemId },
        select: checklistSelect,
      });
      if (!item) return null;
      assertCanChangeChecklist(event.status, scope.permissions);
      if (patch.title !== undefined) validateChecklistTitle(patch.title);
      if (patch.dueOn !== undefined) validateDueOn(patch.dueOn);
      const me = await actorMembership(tx, scope);
      const detailsChanged =
        (patch.title !== undefined && patch.title.trim() !== item.title) ||
        (patch.dueOn !== undefined && patch.dueOn !== isoDate(item.dueOn));
      const wasDone = item.completedAt !== null;
      const completionChanged = patch.completed !== undefined && patch.completed !== wasDone;
      const updated = await tx.schoolCalendarChecklistItem.update({
        where: { schoolId_id: { schoolId: scope.schoolId, id: itemId } },
        data: {
          ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
          ...(patch.dueOn !== undefined ? { dueOn: asDate(patch.dueOn) } : {}),
          ...(completionChanged
            ? patch.completed
              ? { completedAt: new Date(), completedByMembershipId: me }
              : { completedAt: null, completedByMembershipId: null }
            : {}),
        },
        select: checklistSelect,
      });
      if (detailsChanged) {
        await history(tx, scope, eventId, me, "CHECKLIST_ITEM_UPDATED", null, null, itemId);
      }
      if (completionChanged) {
        const action = patch.completed ? "CHECKLIST_ITEM_COMPLETED" : "CHECKLIST_ITEM_REOPENED";
        await history(tx, scope, eventId, me, action, null, null, itemId);
      }
      return toChecklistItem(updated);
    });
  }

  private async changeStatus(
    tx: Tx,
    scope: CalendarScope,
    eventId: string,
    from: "DRAFT" | "CONFIRMED" | "CANCELLED",
    to: "CONFIRMED" | "CANCELLED",
  ) {
    const me = await actorMembership(tx, scope);
    const updated = await tx.schoolCalendarEvent.update({
      where: { schoolId_id: { schoolId: scope.schoolId, id: eventId } },
      data: { status: to, updatedByMembershipId: me },
      select: eventSelect,
    });
    await history(tx, scope, eventId, me, to, from, to);
    return toEvent(updated);
  }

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
      if (error instanceof CalendarStoreError) throw error;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2003" || error.code === "P2014")
      ) {
        throw new CalendarStoreError("INVALID_EVENT", "A referenced record is invalid.");
      }
      throw error;
    }
  }
}

// ---------------------------------------------------------------------------------------------

const eventSelect = {
  id: true,
  branchId: true,
  category: true,
  title: true,
  startsOn: true,
  endsOn: true,
  startsAt: true,
  endsAt: true,
  location: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SchoolCalendarEventSelect;

const checklistSelect = {
  id: true,
  eventId: true,
  title: true,
  dueOn: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SchoolCalendarChecklistItemSelect;

type EventRow = Prisma.SchoolCalendarEventGetPayload<{ select: typeof eventSelect }>;

function toEvent(row: EventRow): CalendarEventRecord {
  return { ...row, startsOn: isoDate(row.startsOn), endsOn: isoDate(row.endsOn) };
}

function fieldsOf(row: EventRow): CalendarEventFields {
  const event = toEvent(row);
  return {
    category: event.category,
    title: event.title,
    startsOn: event.startsOn,
    endsOn: event.endsOn,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    location: event.location,
  };
}

function dbFields(fields: CalendarEventFields) {
  return {
    category: fields.category,
    title: fields.title.trim(),
    startsOn: asDate(fields.startsOn),
    endsOn: asDate(fields.endsOn),
    startsAt: fields.startsAt,
    endsAt: fields.endsAt,
    location: fields.location === null ? null : fields.location.trim(),
  };
}

function toChecklistItem(
  row: Prisma.SchoolCalendarChecklistItemGetPayload<{ select: typeof checklistSelect }>,
): CalendarChecklistItemRecord {
  return {
    id: row.id,
    eventId: row.eventId,
    title: row.title,
    dueOn: isoDate(row.dueOn),
    completed: row.completedAt !== null,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function requirePermission(scope: CalendarScope, permission: string) {
  if (!scope.permissions.includes(permission)) {
    throw new CalendarStoreError("FORBIDDEN", "Your permissions do not allow this.");
  }
}

async function findEvent(db: Db, scope: CalendarScope, eventId: string) {
  const row = await db.schoolCalendarEvent.findFirst({
    where: { schoolId: scope.schoolId, id: eventId },
    select: eventSelect,
  });
  return row && inScope(row, scope) ? row : null;
}

/** Locks the event row, then returns it only if it is in the caller's exact scope. */
async function lockEvent(tx: Tx, scope: CalendarScope, eventId: string) {
  await tx.$queryRaw`SELECT id FROM school_calendar_events WHERE school_id = ${scope.schoolId}::uuid AND id = ${eventId}::uuid FOR UPDATE`;
  return findEvent(tx, scope, eventId);
}

async function actorMembership(db: Db, scope: CalendarScope): Promise<string> {
  const membership = await db.schoolMembership.findFirst({
    where: {
      schoolId: scope.schoolId,
      userId: scope.actorUserId,
      status: MembershipStatus.ACTIVE,
      user: { status: UserStatus.ACTIVE },
      school: { status: SchoolStatus.ACTIVE },
    },
    select: { id: true },
  });
  if (!membership) throw new CalendarStoreError("FORBIDDEN", "No active school membership.");
  return membership.id;
}

async function requireActiveSchool(tx: Tx, schoolId: string) {
  const school = await tx.school.findFirst({
    where: { id: schoolId, status: SchoolStatus.ACTIVE },
    select: { id: true },
  });
  if (!school) throw new CalendarStoreError("SCHOOL_NOT_FOUND", "The active school was not found.");
}

/** Writes one history row: identifiers, the action and statuses only. */
async function history(
  tx: Tx,
  scope: CalendarScope,
  eventId: string,
  actorMembershipId: string,
  action: HistoryAction,
  fromStatus: "DRAFT" | "CONFIRMED" | "CANCELLED" | null,
  toStatus: "DRAFT" | "CONFIRMED" | "CANCELLED" | null,
  checklistItemId: string | null = null,
) {
  await tx.schoolCalendarEventHistory.create({
    data: {
      schoolId: scope.schoolId,
      eventId,
      action,
      fromStatus,
      toStatus,
      checklistItemId,
      actorMembershipId,
    },
  });
}
