import { type CalendarScope, type CalendarStore, CalendarStoreError } from "@elimara/database";
import { ApiError } from "../../http/errors/api-error.js";

/**
 * TD-9 Stage 4b calendar service: maps store results to API errors. A record that is missing, in
 * another school, or outside the caller's exact scope is always 404 RECORD_NOT_FOUND.
 */
export class CalendarService {
  constructor(private readonly store: CalendarStore) {}

  listBranches(schoolId: string) {
    return this.run(() => this.store.listBranches(schoolId));
  }

  listEvents(scope: CalendarScope, query: Parameters<CalendarStore["listEvents"]>[1]) {
    return this.run(() => this.store.listEvents(scope, query));
  }

  createEvent(scope: CalendarScope, input: Parameters<CalendarStore["createEvent"]>[1]) {
    return this.run(() => this.store.createEvent(scope, input));
  }

  updateEvent(
    scope: CalendarScope,
    id: string,
    patch: Parameters<CalendarStore["updateEvent"]>[2],
  ) {
    return this.found("event", () => this.store.updateEvent(scope, id, patch));
  }

  confirmEvent(scope: CalendarScope, id: string) {
    return this.found("event", () => this.store.confirmEvent(scope, id));
  }

  cancelEvent(scope: CalendarScope, id: string) {
    return this.found("event", () => this.store.cancelEvent(scope, id));
  }

  listChecklist(scope: CalendarScope, eventId: string) {
    return this.found("event", () => this.store.listChecklist(scope, eventId));
  }

  addChecklistItem(
    scope: CalendarScope,
    eventId: string,
    input: Parameters<CalendarStore["addChecklistItem"]>[2],
  ) {
    return this.found("event", () => this.store.addChecklistItem(scope, eventId, input));
  }

  updateChecklistItem(
    scope: CalendarScope,
    eventId: string,
    itemId: string,
    patch: Parameters<CalendarStore["updateChecklistItem"]>[3],
  ) {
    return this.found("checklist item", () =>
      this.store.updateChecklistItem(scope, eventId, itemId, patch),
    );
  }

  private async found<T>(resource: string, operation: () => Promise<T | null>): Promise<T> {
    const result = await this.run(operation);
    if (result === null) {
      throw new ApiError(404, "RECORD_NOT_FOUND", `The requested ${resource} was not found.`);
    }
    return result;
  }

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof CalendarStoreError) throw mapStoreError(error);
      throw error;
    }
  }
}

function mapStoreError(error: CalendarStoreError): ApiError {
  switch (error.code) {
    case "NOT_FOUND":
      return new ApiError(404, "RECORD_NOT_FOUND", error.message);
    case "SCHOOL_NOT_FOUND":
      return new ApiError(404, error.code, error.message);
    case "FORBIDDEN":
      return new ApiError(403, "FORBIDDEN", error.message);
    case "INVALID_STATE":
      return new ApiError(409, error.code, error.message);
    case "INVALID_EVENT":
      return new ApiError(400, error.code, error.message);
  }
}
