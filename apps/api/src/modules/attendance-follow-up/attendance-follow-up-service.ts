import {
  type AttendanceFollowUpStore,
  AttendanceFollowUpStoreError,
  type RepeatedAbsenceQuery,
} from "@elimara/database";
import { ApiError } from "../../http/errors/api-error.js";

/** TD-9 Stage 3a: maps store errors for repeated-absence follow-up to API errors. */
export class AttendanceFollowUpService {
  constructor(private readonly store: AttendanceFollowUpStore) {}

  getSetting(schoolId: string) {
    return this.run(() => this.store.getSetting(schoolId));
  }

  saveSetting(input: Parameters<AttendanceFollowUpStore["saveSetting"]>[0]) {
    return this.run(() => this.store.saveSetting(input));
  }

  repeatedAbsence(schoolId: string, query: RepeatedAbsenceQuery) {
    return this.run(() => this.store.repeatedAbsence(schoolId, query));
  }

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof AttendanceFollowUpStoreError) {
        throw error.code === "SCHOOL_NOT_FOUND"
          ? new ApiError(404, error.code, error.message)
          : new ApiError(400, error.code, error.message);
      }
      throw error;
    }
  }
}
