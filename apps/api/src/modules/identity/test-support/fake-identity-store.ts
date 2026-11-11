import {
  type BranchAccessRecord,
  type IdentityStore,
  mapSchoolAccessContext,
  type RateLimitResult,
  type SchoolAccessContextRecord,
  type SchoolAccessRecord,
  type SessionRecord,
  type UserRecord,
} from "@elimara/database";

/** A test role grant. Branch-limited and inactive grants are kept so tests can prove exclusion. */
export type FakeRoleGrant = {
  key: string;
  branchId?: string | null;
  active?: boolean;
  permissions?: string[];
};

type FakeSchoolEntry = { userId: string; access: SchoolAccessRecord; grants?: FakeRoleGrant[] };

/** When grants are supplied, derive access and roles with the same mapper as the Prisma store. */
function contextFor(entry: FakeSchoolEntry): SchoolAccessContextRecord {
  if (!entry.grants) return { access: entry.access, leadershipRoleKeys: [] };
  return mapSchoolAccessContext({
    school: { id: entry.access.id, name: entry.access.name },
    roleGrants: entry.grants.map((grant) => ({
      branchId: grant.branchId ?? null,
      role: {
        key: grant.key,
        active: grant.active ?? true,
        permissions: (grant.permissions ?? []).map((permissionKey) => ({ permissionKey })),
      },
    })),
  });
}

export class FakeIdentityStore implements IdentityStore {
  readonly users = new Map<string, UserRecord>();
  readonly sessions = new Map<string, SessionRecord>();
  readonly accountTokens = new Map<string, { userId: string; expiresAt: Date; used: boolean }>();
  readonly auditEvents: Array<{ eventType: string; userId?: string; outcome: string }> = [];
  readonly schools = new Map<string, FakeSchoolEntry>();
  /** Makes `getSchoolAccessContext` fail, to test fail-closed handling. */
  failSchoolAccessContext = false;
  readonly branches = new Map<
    string,
    { userId: string; schoolId: string; access: BranchAccessRecord }
  >();
  readonly platformAdmins = new Set<string>();
  readonly platformRoles = new Map<string, string>();
  readonly rateLimitHits = new Map<string, number>();
  passwordResetCount = 0;

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    return [...this.users.values()].find((user) => user.email === email) ?? null;
  }

  async findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    return this.sessions.get(tokenHash) ?? null;
  }

  async findSessionById(sessionId: string): Promise<SessionRecord | null> {
    return [...this.sessions.values()].find((session) => session.id === sessionId) ?? null;
  }

  async createSession(
    input: {
      userId: string;
      tokenHash: string;
      csrfTokenHash: string;
      expiresAt: Date;
    },
    _requestId: string,
  ): Promise<void> {
    const user = [...this.users.values()].find((record) => record.id === input.userId);
    if (!user) throw new Error("Unknown user");
    const session = {
      ...input,
      id: `session-${this.sessions.size + 1}`,
      revokedAt: null,
      mfaVerifiedAt: null,
      user,
    };
    this.sessions.set(input.tokenHash, session);
    this.auditEvents.push({
      eventType: "AUTH_LOGIN_SUCCEEDED",
      userId: input.userId,
      outcome: "SUCCESS",
    });
  }

  async revokeSession(
    tokenHash: string,
    userId: string,
    now: Date,
    _requestId: string,
  ): Promise<void> {
    const session = this.sessions.get(tokenHash);
    if (session?.userId === userId) session.revokedAt = now;
    this.auditEvents.push({ eventType: "AUTH_LOGOUT", userId, outcome: "SUCCESS" });
  }

  async revokeAllSessions(userId: string, now: Date): Promise<void> {
    for (const session of this.sessions.values()) {
      if (session.userId === userId) session.revokedAt = now;
    }
  }

  async createAccountToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    this.accountTokens.set(input.tokenHash, {
      userId: input.userId,
      expiresAt: input.expiresAt,
      used: false,
    });
  }

  async revokeAccountToken(tokenHash: string, _now: Date): Promise<void> {
    const token = this.accountTokens.get(tokenHash);
    if (token) token.used = true;
  }

  async completePasswordReset(input: {
    tokenHash: string;
    passwordHash: string;
    now: Date;
    requestId: string;
  }): Promise<boolean> {
    const token = this.accountTokens.get(input.tokenHash);
    if (!token || token.used || token.expiresAt <= input.now) return false;
    const user = [...this.users.values()].find((record) => record.id === token.userId);
    if (user?.status !== "ACTIVE") return false;
    token.used = true;
    user.passwordHash = input.passwordHash;
    this.passwordResetCount += 1;
    await this.revokeAllSessions(user.id, input.now);
    this.auditEvents.push({
      eventType: "AUTH_PASSWORD_RESET_COMPLETED",
      userId: user.id,
      outcome: "SUCCESS",
    });
    return true;
  }

  async recordAudit(input: {
    userId?: string;
    schoolId?: string;
    eventType: string;
    outcome: "SUCCESS" | "FAILURE";
    requestId: string;
  }): Promise<void> {
    this.auditEvents.push({
      eventType: input.eventType,
      userId: input.userId,
      outcome: input.outcome,
    });
  }

  async getSchoolAccess(userId: string, schoolId: string): Promise<SchoolAccessRecord | null> {
    const entry = this.schools.get(schoolId);
    return entry?.userId === userId ? contextFor(entry).access : null;
  }

  async getSchoolAccessContext(
    userId: string,
    schoolId: string,
  ): Promise<SchoolAccessContextRecord | null> {
    if (this.failSchoolAccessContext) throw new Error("Simulated role-context lookup failure.");
    const entry = this.schools.get(schoolId);
    return entry?.userId === userId ? contextFor(entry) : null;
  }

  async getBranchAccess(
    userId: string,
    schoolId: string,
    branchId: string,
  ): Promise<BranchAccessRecord | null> {
    const entry = this.branches.get(`${schoolId}:${branchId}`);
    return entry?.userId === userId ? entry.access : null;
  }

  async listSchoolAccess(userId: string): Promise<SchoolAccessRecord[]> {
    return [...this.schools.values()]
      .filter((entry) => entry.userId === userId)
      .map((entry) => contextFor(entry).access)
      .sort(
        (left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
      );
  }

  async isPlatformAdmin(userId: string): Promise<boolean> {
    return this.platformAdmins.has(userId);
  }

  async getPlatformAssignmentRole(userId: string): Promise<string | null> {
    if (!this.platformAdmins.has(userId)) return null;
    return this.platformRoles.get(userId) ?? "PLATFORM_ADMINISTRATOR";
  }

  async incrementLoginLimits(
    emailKey: string,
    addressKey: string,
    _now: Date,
  ): Promise<RateLimitResult> {
    const emailHits = (this.rateLimitHits.get(emailKey) ?? 0) + 1;
    const addressHits = (this.rateLimitHits.get(addressKey) ?? 0) + 1;
    this.rateLimitHits.set(emailKey, emailHits);
    this.rateLimitHits.set(addressKey, addressHits);
    return { emailHits, addressHits };
  }
}
