import {
  CALENDAR_EVENT_CATEGORIES,
  type CalendarEventFields,
  type CalendarEventStatus,
  CalendarStoreError,
  CALENDAR_PERMISSIONS as keys,
} from "./calendar-contracts.js";

/**
 * Pure calendar rules for TD-9 Stage 4b, shared by the Prisma store and the test fake. They
 * mirror the Stage 4a CHECK constraints so invalid input is refused before it reaches the
 * database, and they decide every lifecycle transition.
 */

export const HH_MM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const has = (permissions: readonly string[], key: string) => permissions.includes(key);
const invalid = (message: string) => new CalendarStoreError("INVALID_EVENT", message);

/** Exact scope: school scope sees only events with no branch; branch scope only its branch. */
export function inScope(event: { branchId: string | null }, scope: { branchId: string | null }) {
  return event.branchId === scope.branchId;
}

export function validateEventFields(fields: CalendarEventFields): void {
  if (!CALENDAR_EVENT_CATEGORIES.includes(fields.category)) throw invalid("Unknown category.");
  const title = fields.title.trim();
  if (title.length === 0 || title.length > 120) {
    throw invalid("A title of 1 to 120 characters is required.");
  }
  if (fields.location !== null) {
    const location = fields.location.trim();
    if (location.length === 0 || location.length > 120) {
      throw invalid("A location must be 1 to 120 characters, or empty.");
    }
  }
  if (!DATE.test(fields.startsOn) || !DATE.test(fields.endsOn)) {
    throw invalid("Dates must be YYYY-MM-DD.");
  }
  if (fields.endsOn < fields.startsOn)
    throw invalid("The end date cannot be before the start date.");
  for (const time of [fields.startsAt, fields.endsAt]) {
    if (time !== null && !HH_MM.test(time)) throw invalid("Times must be HH:mm (00:00 to 23:59).");
  }
  if (fields.endsAt !== null && fields.startsAt === null) {
    throw invalid("An end time needs a start time.");
  }
  if (
    fields.startsOn === fields.endsOn &&
    fields.startsAt !== null &&
    fields.endsAt !== null &&
    fields.endsAt <= fields.startsAt
  ) {
    throw invalid("On a single-day event the end time must be after the start time.");
  }
}

export function assertCanCreate(permissions: readonly string[]): void {
  if (!has(permissions, keys.manage)) {
    throw new CalendarStoreError("FORBIDDEN", "Creating events needs calendar.manage.");
  }
}

/**
 * The status after an edit. Cancelled events are final. A holder of `calendar.confirm` keeps the
 * current status; a `calendar.manage` holder editing a confirmed event returns it to draft.
 */
export function editOutcome(
  status: CalendarEventStatus,
  permissions: readonly string[],
): { status: CalendarEventStatus; returnedToDraft: boolean } {
  if (status === "CANCELLED") {
    throw new CalendarStoreError("INVALID_STATE", "Cancelled events are final and cannot change.");
  }
  if (has(permissions, keys.confirm)) return { status, returnedToDraft: false };
  if (!has(permissions, keys.manage)) {
    throw new CalendarStoreError("FORBIDDEN", "Editing events needs calendar.manage.");
  }
  return status === "CONFIRMED"
    ? { status: "DRAFT", returnedToDraft: true }
    : { status, returnedToDraft: false };
}

export function assertCanConfirm(status: CalendarEventStatus, permissions: readonly string[]) {
  if (!has(permissions, keys.confirm)) {
    throw new CalendarStoreError("FORBIDDEN", "Confirming events needs calendar.confirm.");
  }
  if (status !== "DRAFT") {
    throw new CalendarStoreError("INVALID_STATE", "Only a draft event can be confirmed.");
  }
}

export function assertCanCancel(status: CalendarEventStatus, permissions: readonly string[]) {
  if (!has(permissions, keys.confirm)) {
    throw new CalendarStoreError("FORBIDDEN", "Cancelling events needs calendar.confirm.");
  }
  if (status === "CANCELLED") {
    throw new CalendarStoreError("INVALID_STATE", "This event is already cancelled.");
  }
}

/** Checklists change only with `calendar.manage`, and never on a cancelled event. */
export function assertCanChangeChecklist(
  status: CalendarEventStatus,
  permissions: readonly string[],
): void {
  if (!has(permissions, keys.manage)) {
    throw new CalendarStoreError("FORBIDDEN", "Checklists need calendar.manage.");
  }
  if (status === "CANCELLED") {
    throw new CalendarStoreError("INVALID_STATE", "A cancelled event's checklist cannot change.");
  }
}

export function validateChecklistTitle(title: string): void {
  const trimmed = title.trim();
  if (trimmed.length === 0 || trimmed.length > 120) {
    throw invalid("A checklist item needs a title of 1 to 120 characters.");
  }
}

export function validateDueOn(dueOn: string): void {
  if (!DATE.test(dueOn)) throw invalid("The due date must be YYYY-MM-DD.");
}
