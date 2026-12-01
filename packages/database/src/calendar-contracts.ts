/**
 * TD-9 Stage 4b: school calendar backend contracts (system-owner approved scope, 2026-11-19).
 * Schema: migration 20261119190000_school_calendar_foundation (Stage 4a).
 *
 * Scope is exact: a school-scope request (school-wide grants) reaches only events with no
 * branch; a branch-scope request (grants on that exact branch) reaches only that branch's events.
 * Records outside the caller's scope behave as not found. Nothing here deletes an event:
 * cancellation retires it.
 */

export const CALENDAR_PERMISSIONS = {
  read: "calendar.read",
  manage: "calendar.manage",
  confirm: "calendar.confirm",
} as const;

export const CALENDAR_EVENT_CATEGORIES = [
  "ACADEMIC",
  "EXAMINATION",
  "SPORTS",
  "CULTURAL",
  "MEETING",
  "HOLIDAY",
  "OTHER",
] as const;
export type CalendarEventCategory = (typeof CALENDAR_EVENT_CATEGORIES)[number];
export type CalendarEventStatus = "DRAFT" | "CONFIRMED" | "CANCELLED";

/** The caller and the exact scope the route resolved: `branchId` null means school scope. */
export type CalendarScope = {
  schoolId: string;
  branchId: string | null;
  actorUserId: string;
  requestId: string;
  permissions: readonly string[];
};

export type CalendarEventFields = {
  category: CalendarEventCategory;
  title: string;
  /** `YYYY-MM-DD`. */
  startsOn: string;
  endsOn: string;
  /** Local wall-clock `HH:mm`, or null. */
  startsAt: string | null;
  endsAt: string | null;
  location: string | null;
};

export type CalendarEventRecord = CalendarEventFields & {
  id: string;
  branchId: string | null;
  status: CalendarEventStatus;
  createdAt: Date;
  updatedAt: Date;
};

export type CalendarEventPatch = Partial<CalendarEventFields>;

export type CalendarEventQuery = {
  from?: string;
  to?: string;
  category?: CalendarEventCategory;
  status?: CalendarEventStatus;
  limit: number;
  offset: number;
};

export type CalendarChecklistItemRecord = {
  id: string;
  eventId: string;
  title: string;
  dueOn: string;
  completed: boolean;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CalendarChecklistPatch = { title?: string; dueOn?: string; completed?: boolean };

/** An active branch of the school, as offered to the calendar scope selector (Stage 4d). */
export type CalendarBranchRecord = { id: string; name: string };

export type CalendarStoreErrorCode =
  | "NOT_FOUND"
  | "SCHOOL_NOT_FOUND"
  | "FORBIDDEN"
  | "INVALID_STATE"
  | "INVALID_EVENT";

export class CalendarStoreError extends Error {
  constructor(
    readonly code: CalendarStoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CalendarStoreError";
  }
}

export interface CalendarStore {
  /**
   * Active branches of the school. Not filtered by access: the route keeps only the branches on
   * which the caller holds an exact branch-level `calendar.read` grant.
   */
  listBranches(schoolId: string): Promise<CalendarBranchRecord[]>;
  listEvents(
    scope: CalendarScope,
    query: CalendarEventQuery,
  ): Promise<{ items: CalendarEventRecord[]; total: number }>;
  createEvent(scope: CalendarScope, input: CalendarEventFields): Promise<CalendarEventRecord>;
  updateEvent(
    scope: CalendarScope,
    eventId: string,
    patch: CalendarEventPatch,
  ): Promise<CalendarEventRecord | null>;
  confirmEvent(scope: CalendarScope, eventId: string): Promise<CalendarEventRecord | null>;
  cancelEvent(scope: CalendarScope, eventId: string): Promise<CalendarEventRecord | null>;
  listChecklist(
    scope: CalendarScope,
    eventId: string,
  ): Promise<CalendarChecklistItemRecord[] | null>;
  addChecklistItem(
    scope: CalendarScope,
    eventId: string,
    input: { title: string; dueOn: string },
  ): Promise<CalendarChecklistItemRecord | null>;
  updateChecklistItem(
    scope: CalendarScope,
    eventId: string,
    itemId: string,
    patch: CalendarChecklistPatch,
  ): Promise<CalendarChecklistItemRecord | null>;
}
