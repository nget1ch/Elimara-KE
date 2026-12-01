import { randomUUID } from "node:crypto";
import {
  type CalendarChecklistItemRecord,
  type CalendarChecklistPatch,
  type CalendarEventFields,
  type CalendarEventPatch,
  type CalendarEventQuery,
  type CalendarEventRecord,
  type CalendarEventStatus,
  type CalendarScope,
  type CalendarStore,
  CalendarStoreError,
  CALENDAR_PERMISSIONS as keys,
  calendarRules as rules,
} from "@elimara/database";

type Event = CalendarEventRecord & { schoolId: string };
type Item = CalendarChecklistItemRecord & { schoolId: string };
export type HistoryRow = {
  schoolId: string;
  eventId: string;
  action: string;
  fromStatus: CalendarEventStatus | null;
  toStatus: CalendarEventStatus | null;
  checklistItemId: string | null;
  actorMembershipId: string;
};

/**
 * In-memory CalendarStore for router tests. It applies the same rules as the Prisma store and
 * records history with the same shape (identifiers, actions and statuses only). It does not
 * prove database behaviour (constraints, locking); Stage 4c covers that against PostgreSQL.
 */
export class FakeCalendarStore implements CalendarStore {
  readonly events: Event[] = [];
  readonly items: Item[] = [];
  readonly history: HistoryRow[] = [];
  /** `${schoolId}:${userId}` -> membership id. */
  readonly memberships = new Map<string, string>();
  /** Branches of every school; `listBranches` returns the active ones of one school. */
  readonly branches: Array<{ schoolId: string; id: string; name: string; active: boolean }> = [];

  async listBranches(schoolId: string) {
    return this.branches
      .filter((branch) => branch.schoolId === schoolId && branch.active)
      .map(({ id, name }) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }

  async listEvents(scope: CalendarScope, query: CalendarEventQuery) {
    requirePermission(scope, keys.read);
    const rows = this.events
      .filter(
        (event) =>
          event.schoolId === scope.schoolId &&
          rules.inScope(event, scope) &&
          (!query.category || event.category === query.category) &&
          (!query.status || event.status === query.status) &&
          (!query.from || event.endsOn >= query.from) &&
          (!query.to || event.startsOn <= query.to),
      )
      .sort((left, right) => left.startsOn.localeCompare(right.startsOn));
    return {
      items: rows.slice(query.offset, query.offset + query.limit).map(strip),
      total: rows.length,
    };
  }

  async createEvent(scope: CalendarScope, input: CalendarEventFields) {
    rules.assertCanCreate(scope.permissions);
    rules.validateEventFields(input);
    const me = this.me(scope);
    const now = new Date();
    const event: Event = {
      ...clean(input),
      id: randomUUID(),
      schoolId: scope.schoolId,
      branchId: scope.branchId,
      status: "DRAFT",
      createdAt: now,
      updatedAt: now,
    };
    this.events.push(event);
    this.record(scope, event.id, me, "CREATED", null, "DRAFT");
    return strip(event);
  }

  async updateEvent(scope: CalendarScope, eventId: string, patch: CalendarEventPatch) {
    const event = this.find(scope, eventId);
    if (!event) return null;
    const outcome = rules.editOutcome(event.status, scope.permissions);
    const merged = { ...fieldsOf(event), ...patch };
    rules.validateEventFields(merged);
    const me = this.me(scope);
    Object.assign(event, clean(merged), { status: outcome.status, updatedAt: new Date() });
    this.record(scope, eventId, me, "UPDATED", null, null);
    if (outcome.returnedToDraft) {
      this.record(scope, eventId, me, "RETURNED_TO_DRAFT", "CONFIRMED", "DRAFT");
    }
    return strip(event);
  }

  async confirmEvent(scope: CalendarScope, eventId: string) {
    const event = this.find(scope, eventId);
    if (!event) return null;
    rules.assertCanConfirm(event.status, scope.permissions);
    return this.changeStatus(scope, event, "CONFIRMED");
  }

  async cancelEvent(scope: CalendarScope, eventId: string) {
    const event = this.find(scope, eventId);
    if (!event) return null;
    rules.assertCanCancel(event.status, scope.permissions);
    return this.changeStatus(scope, event, "CANCELLED");
  }

  async listChecklist(scope: CalendarScope, eventId: string) {
    requirePermission(scope, keys.read);
    if (!this.find(scope, eventId)) return null;
    return this.items
      .filter((item) => item.schoolId === scope.schoolId && item.eventId === eventId)
      .map(stripItem);
  }

  async addChecklistItem(
    scope: CalendarScope,
    eventId: string,
    input: { title: string; dueOn: string },
  ) {
    const event = this.find(scope, eventId);
    if (!event) return null;
    rules.assertCanChangeChecklist(event.status, scope.permissions);
    rules.validateChecklistTitle(input.title);
    rules.validateDueOn(input.dueOn);
    const me = this.me(scope);
    const now = new Date();
    const item: Item = {
      id: randomUUID(),
      schoolId: scope.schoolId,
      eventId,
      title: input.title.trim(),
      dueOn: input.dueOn,
      completed: false,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.items.push(item);
    this.record(scope, eventId, me, "CHECKLIST_ITEM_ADDED", null, null, item.id);
    return stripItem(item);
  }

  async updateChecklistItem(
    scope: CalendarScope,
    eventId: string,
    itemId: string,
    patch: CalendarChecklistPatch,
  ) {
    const event = this.find(scope, eventId);
    if (!event) return null;
    const item = this.items.find(
      (candidate) =>
        candidate.schoolId === scope.schoolId &&
        candidate.eventId === eventId &&
        candidate.id === itemId,
    );
    if (!item) return null;
    rules.assertCanChangeChecklist(event.status, scope.permissions);
    if (patch.title !== undefined) rules.validateChecklistTitle(patch.title);
    if (patch.dueOn !== undefined) rules.validateDueOn(patch.dueOn);
    const me = this.me(scope);
    const detailsChanged =
      (patch.title !== undefined && patch.title.trim() !== item.title) ||
      (patch.dueOn !== undefined && patch.dueOn !== item.dueOn);
    const completionChanged = patch.completed !== undefined && patch.completed !== item.completed;
    if (patch.title !== undefined) item.title = patch.title.trim();
    if (patch.dueOn !== undefined) item.dueOn = patch.dueOn;
    if (completionChanged) {
      item.completed = Boolean(patch.completed);
      item.completedAt = patch.completed ? new Date() : null;
    }
    if (detailsChanged)
      this.record(scope, eventId, me, "CHECKLIST_ITEM_UPDATED", null, null, itemId);
    if (completionChanged) {
      this.record(
        scope,
        eventId,
        me,
        patch.completed ? "CHECKLIST_ITEM_COMPLETED" : "CHECKLIST_ITEM_REOPENED",
        null,
        null,
        itemId,
      );
    }
    return stripItem(item);
  }

  private changeStatus(scope: CalendarScope, event: Event, to: "CONFIRMED" | "CANCELLED") {
    const from = event.status;
    event.status = to;
    event.updatedAt = new Date();
    this.record(scope, event.id, this.me(scope), to, from, to);
    return strip(event);
  }

  private find(scope: CalendarScope, eventId: string) {
    const event = this.events.find(
      (candidate) => candidate.schoolId === scope.schoolId && candidate.id === eventId,
    );
    return event && rules.inScope(event, scope) ? event : null;
  }

  private me(scope: CalendarScope) {
    const id = this.memberships.get(`${scope.schoolId}:${scope.actorUserId}`);
    if (!id) throw new CalendarStoreError("FORBIDDEN", "No active school membership.");
    return id;
  }

  private record(
    scope: CalendarScope,
    eventId: string,
    actorMembershipId: string,
    action: string,
    fromStatus: CalendarEventStatus | null,
    toStatus: CalendarEventStatus | null,
    checklistItemId: string | null = null,
  ) {
    this.history.push({
      schoolId: scope.schoolId,
      eventId,
      action,
      fromStatus,
      toStatus,
      checklistItemId,
      actorMembershipId,
    });
  }
}

function requirePermission(scope: CalendarScope, permission: string) {
  if (!scope.permissions.includes(permission)) {
    throw new CalendarStoreError("FORBIDDEN", "Your permissions do not allow this.");
  }
}

function clean(fields: CalendarEventFields): CalendarEventFields {
  return {
    ...fields,
    title: fields.title.trim(),
    location: fields.location === null ? null : fields.location.trim(),
  };
}

function fieldsOf(event: Event): CalendarEventFields {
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

function strip({ schoolId: _school, ...event }: Event): CalendarEventRecord {
  return { ...event };
}

function stripItem({ schoolId: _school, ...item }: Item): CalendarChecklistItemRecord {
  return { ...item };
}
