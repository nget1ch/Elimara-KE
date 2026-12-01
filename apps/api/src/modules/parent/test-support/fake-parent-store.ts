import type {
  AttendancePage,
  AttendanceQuery,
  ChildAttendanceRecord,
  ChildFeeBalance,
  LinkedChild,
  ParentStore,
} from "../parent-store.js";

export class FakeParentStore implements ParentStore {
  private children = new Map<string, LinkedChild[]>();
  private feeBalances = new Map<string, ChildFeeBalance>();
  private attendance = new Map<string, ChildAttendanceRecord[]>();

  setLinkedChildren(schoolId: string, userId: string, children: LinkedChild[]) {
    this.children.set(`${schoolId}:${userId}`, children);
  }

  setFeeBalance(schoolId: string, childId: string, balance: ChildFeeBalance) {
    this.feeBalances.set(`${schoolId}:${childId}`, balance);
  }

  setAttendance(schoolId: string, childId: string, records: ChildAttendanceRecord[]) {
    this.attendance.set(`${schoolId}:${childId}`, records);
  }

  async getLinkedChildren(schoolId: string, userId: string): Promise<LinkedChild[]> {
    return this.children.get(`${schoolId}:${userId}`) ?? [];
  }

  async getChildFeeBalance(
    schoolId: string,
    guardianUserId: string,
    childId: string,
  ): Promise<ChildFeeBalance> {
    const children = await this.getLinkedChildren(schoolId, guardianUserId);
    if (!children.some((c) => c.id === childId)) {
      throw new Error("RECORD_NOT_FOUND");
    }
    return (
      this.feeBalances.get(`${schoolId}:${childId}`) ?? {
        totalCharges: "0.00",
        totalPayments: "0.00",
        outstandingCharges: "0.00",
        unappliedCredit: "0.00",
      }
    );
  }

  async getChildAttendance(
    schoolId: string,
    guardianUserId: string,
    childId: string,
    query: AttendanceQuery,
  ): Promise<AttendancePage> {
    const children = await this.getLinkedChildren(schoolId, guardianUserId);
    if (!children.some((c) => c.id === childId)) {
      throw new Error("RECORD_NOT_FOUND");
    }
    const all = this.attendance.get(`${schoolId}:${childId}`) ?? [];
    return {
      data: all.slice(query.offset, query.offset + query.limit),
      meta: { limit: query.limit, offset: query.offset, total: all.length },
    };
  }
}
