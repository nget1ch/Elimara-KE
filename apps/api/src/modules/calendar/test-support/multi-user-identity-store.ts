import type {
  BranchAccessRecord,
  SchoolAccessContextRecord,
  SchoolAccessRecord,
} from "@elimara/database";
import { FakeIdentityStore } from "../../identity/test-support/fake-identity-store.js";

/**
 * An identity store that serves several users per school and per branch, keyed by school, branch
 * and user. School access holds school-wide grants only (as in the Prisma identity store), so a
 * branch-only user has an empty school permission set.
 */
export class MultiUserIdentityStore extends FakeIdentityStore {
  readonly access = new Map<string, SchoolAccessRecord>();
  readonly branchAccess = new Map<string, BranchAccessRecord>();

  override async getSchoolAccess(userId: string, schoolId: string) {
    return this.access.get(`${schoolId}:${userId}`) ?? null;
  }

  override async getSchoolAccessContext(
    userId: string,
    schoolId: string,
  ): Promise<SchoolAccessContextRecord | null> {
    const access = this.access.get(`${schoolId}:${userId}`);
    return access ? { access, leadershipRoleKeys: [] } : null;
  }

  override async listSchoolAccess(userId: string) {
    return [...this.access.entries()]
      .filter(([key]) => key.endsWith(`:${userId}`))
      .map(([, access]) => access);
  }

  override async getBranchAccess(userId: string, schoolId: string, branchId: string) {
    return this.branchAccess.get(`${schoolId}:${branchId}:${userId}`) ?? null;
  }
}
