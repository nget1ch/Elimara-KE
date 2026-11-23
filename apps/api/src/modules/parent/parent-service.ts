import type {
  AttendancePage,
  AttendanceQuery,
  ChildFeeBalance,
  LinkedChild,
  ParentStore,
} from "./parent-store.js";

export type { AttendancePage, AttendanceQuery, ChildFeeBalance, LinkedChild };

/**
 * Parent self-service business layer (TD-3).
 *
 * All methods derive the guardian from the session userId; child IDs supplied
 * by the client only select among the guardian's authorised children and are
 * re-validated server-side on every request.
 */
export class ParentService {
  constructor(private readonly store: ParentStore) {}

  async getLinkedChildren(schoolId: string, userId: string): Promise<LinkedChild[]> {
    return this.store.getLinkedChildren(schoolId, userId);
  }

  async getChildFeeBalance(
    schoolId: string,
    userId: string,
    childId: string,
  ): Promise<ChildFeeBalance> {
    return this.store.getChildFeeBalance(schoolId, userId, childId);
  }

  async getChildAttendance(
    schoolId: string,
    userId: string,
    childId: string,
    query: AttendanceQuery,
  ): Promise<AttendancePage> {
    return this.store.getChildAttendance(schoolId, userId, childId, query);
  }
}
