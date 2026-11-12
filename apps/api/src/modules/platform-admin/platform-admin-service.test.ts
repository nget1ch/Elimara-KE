import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEnvironment } from "../../config/env.js";
import { ApiError } from "../../http/errors/api-error.js";
import {
  hasPlatformPermission,
  type PlatformPermission,
  type PlatformRole,
  platformAuditEventAllowlist,
} from "../authorization/platform-permissions.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { PlatformAdminService } from "./platform-admin-service.js";
import { FakePlatformAdminStore } from "./test-support/fake-platform-admin-store.js";

// The real permission map stays in effect by default. Individual tests may grant one
// extra permission (test-only) to exercise the MFA-recency check, which no role can
// currently reach under the pending runtime rollout. The override is reset after each test.
vi.mock("../authorization/platform-permissions.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../authorization/platform-permissions.js")>();
  return { ...actual, hasPlatformPermission: vi.fn(actual.hasPlatformPermission) };
});

const { hasPlatformPermission: actualHasPlatformPermission } = await vi.importActual<
  typeof import("../authorization/platform-permissions.js")
>("../authorization/platform-permissions.js");

afterEach(() => {
  vi.mocked(hasPlatformPermission).mockImplementation(actualHasPlatformPermission);
});

function grantTestOnlyPermission(granted: PlatformPermission) {
  vi.mocked(hasPlatformPermission).mockImplementation(
    (role, permission) => permission === granted || actualHasPlatformPermission(role, permission),
  );
}

const config = parseEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
});

const user = {
  id: "user-platform-admin",
  email: "platform-admin@example.test",
  status: "ACTIVE" as const,
  passwordHash: "hash:Correct Horse Battery Staple",
};
const hasher: PasswordHasher = {
  hash: async (password) => `hash:${password}`,
  verify: async (hash, password) => hash === `hash:${password}`,
};

function activeMfaRecord() {
  return {
    passwordHash: user.passwordHash,
    active: true,
    revokedAt: null,
    pendingTotpSecretEncrypted: null,
    pendingTotpSecretExpiresAt: null,
    totpSecretEncrypted: null,
    totpEnabledAt: null,
    totpLastUsedStep: null,
  };
}

async function setup(role: PlatformRole = "PLATFORM_ADMINISTRATOR") {
  const identityStore = new FakeIdentityStore();
  identityStore.users.set(user.id, { ...user });
  identityStore.platformAdmins.add(user.id);
  identityStore.platformRoles.set(user.id, role);
  const authService = new AuthService(identityStore, hasher, config);
  const store = new FakePlatformAdminStore();
  const service = new PlatformAdminService(store, identityStore, authService, config);
  const login = await authService.login(
    user.email,
    "Correct Horse Battery Staple",
    "127.0.0.1",
    "login-request",
  );
  const authenticatedSession = await authService.authenticate(login.sessionToken);
  if (!authenticatedSession) throw new Error("Expected the test session to authenticate.");
  return {
    authService,
    context: { authenticatedSession, requestId: "service-request", address: "127.0.0.1" },
    identityStore,
    service,
    sessionToken: login.sessionToken,
    store,
  };
}

function storedSession(identityStore: FakeIdentityStore) {
  const record = [...identityStore.sessions.values()][0];
  if (!record) throw new Error("Expected a stored test session.");
  return record;
}

async function reauthenticateWithMfa(
  state: Awaited<ReturnType<typeof setup>>,
  mfaVerifiedAt: Date | null,
) {
  storedSession(state.identityStore).mfaVerifiedAt = mfaVerifiedAt;
  const authenticatedSession = await state.authService.authenticate(state.sessionToken);
  if (!authenticatedSession) throw new Error("Expected the test session to authenticate.");
  return { ...state.context, authenticatedSession };
}

const twelveHours = 12 * 60 * 60 * 1000;

describe("platform administration service authorization", () => {
  it("fails closed when a direct call has no authenticated context", async () => {
    const state = await setup();
    const permissionCheck = vi.spyOn(state.authService, "requirePlatformSessionPermission");

    await expect(state.service.getSummary(undefined as never)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(permissionCheck).not.toHaveBeenCalled();
  });

  it("checks the exact permission for each operation", async () => {
    const state = await setup();
    const permissionCheck = vi
      .spyOn(state.authService, "requirePlatformSessionPermission")
      .mockImplementation(async (session, permission) => {
        if (permission !== "platform.schools.read") {
          throw new ApiError(403, "FORBIDDEN", "Permission denied.");
        }
        return { session, role: "PLATFORM_ADMINISTRATOR" };
      });

    await expect(state.service.getSummary(state.context)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(permissionCheck).toHaveBeenCalledWith(
      state.context.authenticatedSession,
      "platform.overview.read",
      true,
    );

    await expect(
      state.service.listSchools(state.context, { limit: 10, offset: 0 }),
    ).resolves.toEqual({
      items: [],
      total: 0,
    });
    expect(permissionCheck).toHaveBeenLastCalledWith(
      state.context.authenticatedSession,
      "platform.schools.read",
      true,
    );
  });

  it("requires both School creation and subscription assignment permissions", async () => {
    const state = await setup();
    const permissionCheck = vi
      .spyOn(state.authService, "requirePlatformSessionPermission")
      .mockImplementation(async (session, permission) => {
        if (permission === "platform.schools.create") {
          return { session, role: "PLATFORM_ADMINISTRATOR" };
        }
        throw new ApiError(403, "FORBIDDEN", "Permission denied.");
      });

    await expect(
      state.service.createSchool(state.context, {
        name: "School",
        planId: "00000000-0000-4000-8000-000000000001",
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(permissionCheck.mock.calls.map((call) => call[1])).toEqual([
      "platform.schools.create",
      "platform.subscriptions.assign",
    ]);
  });

  it("requests the exact permission for every protected service operation", async () => {
    const state = await setup();
    const directoryPermissionByRole = {
      PLATFORM_OWNER: "platform.admins.read",
      PLATFORM_ADMINISTRATOR: "platform.admins.read",
      PLATFORM_SECURITY_ADMINISTRATOR: "platform.admins.security.read",
      PLATFORM_ANALYST: null,
      PLATFORM_SUPPORT: null,
    } satisfies Record<PlatformRole, PlatformPermission | null>;
    const auditPermissionByRole = {
      PLATFORM_OWNER: "platform.audit.read",
      PLATFORM_ADMINISTRATOR: "platform.audit.read.operations",
      PLATFORM_SECURITY_ADMINISTRATOR: "platform.audit.read.security",
      PLATFORM_ANALYST: null,
      PLATFORM_SUPPORT: null,
    } satisfies Record<PlatformRole, PlatformPermission | null>;
    const calls: Array<{
      permission: PlatformPermission | Readonly<Record<PlatformRole, PlatformPermission | null>>;
      requireMfa?: boolean;
      invoke: () => Promise<unknown>;
    }> = [
      {
        permission: "platform.schools.read",
        invoke: () => state.service.listSchools(state.context, { limit: 1, offset: 0 }),
      },
      {
        permission: "platform.schools.read",
        invoke: () => state.service.getSchool(state.context, "school"),
      },
      {
        permission: "platform.schools.create",
        invoke: () =>
          state.service.createSchool(state.context, {
            name: "School",
            planId: "00000000-0000-4000-8000-000000000001",
          }),
      },
      {
        permission: "platform.schools.update",
        invoke: () =>
          state.service.updateSchool(state.context, { schoolId: "school", name: "Updated" }),
      },
      {
        permission: "platform.schools.status.change",
        invoke: () =>
          state.service.changeSchoolStatus(state.context, {
            schoolId: "school",
            status: "ACTIVE",
            reason: "Reason",
          }),
      },
      {
        permission: "platform.schools.status.change",
        invoke: () =>
          state.service.reopenClosedSchool(state.context, { schoolId: "school", reason: "Reason" }),
      },
      {
        permission: "platform.plans.read",
        invoke: () => state.service.listPlans(state.context, { limit: 1, offset: 0 }),
      },
      {
        permission: "platform.plans.read",
        invoke: () => state.service.getPlan(state.context, "plan"),
      },
      {
        permission: "platform.plans.create",
        invoke: () =>
          state.service.createPlan(state.context, {
            code: "BASIC",
            name: "Basic",
            entitlements: {},
          }),
      },
      {
        permission: "platform.plans.update",
        invoke: () => state.service.updatePlan(state.context, { planId: "plan", name: "Updated" }),
      },
      {
        permission: "platform.plans.deactivate",
        invoke: () => state.service.updatePlan(state.context, { planId: "plan", active: false }),
      },
      {
        permission: "platform.subscriptions.read",
        invoke: () =>
          state.service.listSubscriptions(state.context, "school", { limit: 1, offset: 0 }),
      },
      {
        permission: "platform.subscriptions.assign",
        invoke: () =>
          state.service.assignPlan(state.context, { schoolId: "school", planId: "plan" }),
      },
      {
        permission: "platform.subscriptions.end",
        invoke: () => state.service.endSubscription(state.context, { schoolId: "school" }),
      },
      {
        permission: "platform.overview.read",
        invoke: () => state.service.getSummary(state.context),
      },
      {
        permission: directoryPermissionByRole,
        invoke: () => state.service.listPlatformAdmins(state.context, { limit: 1, offset: 0 }),
      },
      {
        permission: auditPermissionByRole,
        invoke: () => state.service.listAuditEvents(state.context, { limit: 1, offset: 0 }),
      },
      {
        permission: "platform.mfa.self.read",
        requireMfa: false,
        invoke: () => state.service.getTotpStatus(state.context),
      },
      {
        permission: "platform.mfa.self.enroll",
        requireMfa: false,
        invoke: () => state.service.startTotpEnrollment(state.context, "password"),
      },
      {
        permission: "platform.mfa.self.verify",
        requireMfa: false,
        invoke: () => state.service.completeTotpEnrollment(state.context, "123456"),
      },
      {
        permission: "platform.mfa.self.verify",
        requireMfa: false,
        invoke: () => state.service.verifyTotp(state.context, "123456"),
      },
    ];
    const permissionCheck = vi
      .spyOn(state.authService, "requirePlatformSessionPermission")
      .mockImplementation(async () => {
        throw new ApiError(403, "FORBIDDEN", "Permission denied.");
      });

    for (const [index, call] of calls.entries()) {
      await expect(call.invoke()).rejects.toMatchObject({ statusCode: 403 });
      expect(permissionCheck).toHaveBeenNthCalledWith(
        index + 1,
        state.context.authenticatedSession,
        call.permission,
        call.requireMfa ?? true,
      );
    }
  });

  it("rejects a fabricated authenticated-session object", async () => {
    const state = await setup("PLATFORM_ANALYST");
    state.store.mfaRecords.set(user.id, activeMfaRecord());
    const forgedContext = {
      ...state.context,
      authenticatedSession: { ...state.context.authenticatedSession },
    };

    await expect(state.service.getTotpStatus(forgedContext)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it.each(["expired", "revoked"] as const)(
    "rejects a %s session on a direct service call",
    async (state) => {
      const setupState = await setup("PLATFORM_ANALYST");
      setupState.store.mfaRecords.set(user.id, activeMfaRecord());
      const record = [...setupState.identityStore.sessions.values()][0];
      if (!record) throw new Error("Expected a stored test session.");
      if (state === "expired") record.expiresAt = new Date(Date.now() - 1);
      else record.revokedAt = new Date();

      await expect(setupState.service.getTotpStatus(setupState.context)).rejects.toMatchObject({
        statusCode: 401,
      });
    },
  );

  it.each(["user", "session"] as const)(
    "rejects a context with a mismatched %s identity",
    async (field) => {
      const state = await setup("PLATFORM_ANALYST");
      state.store.mfaRecords.set(user.id, activeMfaRecord());
      if (field === "user") {
        state.context.authenticatedSession.user.id = "another-user";
      } else {
        state.context.authenticatedSession.sessionId = "another-session";
      }

      await expect(state.service.getTotpStatus(state.context)).rejects.toMatchObject({
        statusCode: 401,
      });
    },
  );

  it("rejects an MFA timestamp that differs from trusted session state", async () => {
    const state = await setup();
    state.context.authenticatedSession.mfaVerifiedAt = new Date();

    await expect(
      state.service.listSchools(state.context, { limit: 1, offset: 0 }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("allows a valid issued session to use its granted self-MFA permission", async () => {
    const state = await setup("PLATFORM_ANALYST");
    state.store.mfaRecords.set(user.id, activeMfaRecord());
    const roleLookup = vi.spyOn(state.authService, "getPlatformRole");

    await expect(state.service.getTotpStatus(state.context)).resolves.toEqual({
      enrolled: false,
      sessionVerified: false,
    });
    expect(roleLookup).toHaveBeenCalledOnce();
  });

  it("derives directory projection and audit allowlist from the authenticated role", async () => {
    const state = await setup("PLATFORM_SECURITY_ADMINISTRATOR");
    const permissionCheck = vi
      .spyOn(state.authService, "requirePlatformSessionPermission")
      .mockResolvedValue({
        session: state.context.authenticatedSession,
        role: "PLATFORM_SECURITY_ADMINISTRATOR",
      });
    const directoryQuery = { limit: 10, offset: 5 };
    const auditQuery = { limit: 20, offset: 0 };
    const listAdmins = vi.spyOn(state.store, "listPlatformAdmins");
    const listAuditEvents = vi.spyOn(state.store, "listAuditEvents");

    await state.service.listPlatformAdmins(state.context, directoryQuery);
    await state.service.listAuditEvents(state.context, auditQuery);

    expect(listAdmins).toHaveBeenCalledWith({
      ...directoryQuery,
      analystAssignmentsOnly: false,
      includeEmail: false,
      includeMfaEnrolled: true,
    });
    expect(listAuditEvents).toHaveBeenCalledWith(
      auditQuery,
      platformAuditEventAllowlist.PLATFORM_SECURITY_ADMINISTRATOR,
    );
    expect(permissionCheck.mock.calls).toEqual([
      [
        state.context.authenticatedSession,
        {
          PLATFORM_OWNER: "platform.admins.read",
          PLATFORM_ADMINISTRATOR: "platform.admins.read",
          PLATFORM_SECURITY_ADMINISTRATOR: "platform.admins.security.read",
          PLATFORM_ANALYST: null,
          PLATFORM_SUPPORT: null,
        },
        true,
      ],
      [
        state.context.authenticatedSession,
        {
          PLATFORM_OWNER: "platform.audit.read",
          PLATFORM_ADMINISTRATOR: "platform.audit.read.operations",
          PLATFORM_SECURITY_ADMINISTRATOR: "platform.audit.read.security",
          PLATFORM_ANALYST: null,
          PLATFORM_SUPPORT: null,
        },
        true,
      ],
    ]);
  });

  it("restricts direct Administrator directory calls to Analyst rows and base fields", async () => {
    const state = await setup("PLATFORM_ADMINISTRATOR");
    vi.spyOn(state.authService, "requirePlatformSessionPermission").mockResolvedValue({
      session: state.context.authenticatedSession,
      role: "PLATFORM_ADMINISTRATOR",
    });
    const listAdmins = vi.spyOn(state.store, "listPlatformAdmins");

    await state.service.listPlatformAdmins(state.context, { limit: 10, offset: 0 });

    expect(listAdmins).toHaveBeenCalledWith({
      limit: 10,
      offset: 0,
      analystAssignmentsOnly: true,
      includeEmail: false,
      includeMfaEnrolled: false,
    });
  });

  it.each(["PLATFORM_ANALYST", "PLATFORM_SUPPORT"] as const)(
    "denies direct directory and audit calls for %s",
    async (role) => {
      const state = await setup(role);

      await expect(
        state.service.listPlatformAdmins(state.context, { limit: 1, offset: 0 }),
      ).rejects.toMatchObject({ statusCode: 403 });
      await expect(
        state.service.listAuditEvents(state.context, { limit: 1, offset: 0 }),
      ).rejects.toMatchObject({ statusCode: 403 });
    },
  );

  it("uses the same role snapshot for directory permission and projection", async () => {
    const state = await setup("PLATFORM_OWNER");
    const permissionCheck = vi
      .spyOn(state.authService, "requirePlatformSessionPermission")
      .mockResolvedValue({ session: state.context.authenticatedSession, role: "PLATFORM_OWNER" });
    const secondRoleLookup = vi
      .spyOn(state.authService, "getPlatformRole")
      .mockResolvedValue("PLATFORM_ADMINISTRATOR");
    const listAdmins = vi.spyOn(state.store, "listPlatformAdmins");

    await state.service.listPlatformAdmins(state.context, { limit: 1, offset: 0 });

    expect(permissionCheck).toHaveBeenCalledWith(
      state.context.authenticatedSession,
      {
        PLATFORM_OWNER: "platform.admins.read",
        PLATFORM_ADMINISTRATOR: "platform.admins.read",
        PLATFORM_SECURITY_ADMINISTRATOR: "platform.admins.security.read",
        PLATFORM_ANALYST: null,
        PLATFORM_SUPPORT: null,
      },
      true,
    );
    expect(secondRoleLookup).not.toHaveBeenCalled();
    expect(listAdmins).toHaveBeenCalledWith({
      limit: 1,
      offset: 0,
      analystAssignmentsOnly: false,
      includeEmail: true,
      includeMfaEnrolled: true,
    });
  });
});

describe("platform administration service live-session hardening", () => {
  it.each(["SUSPENDED", "DEACTIVATED", "PENDING"] as const)(
    "denies a direct call with 401 when the account becomes %s after session issuance",
    async (status) => {
      const state = await setup("PLATFORM_ANALYST");
      state.store.mfaRecords.set(user.id, activeMfaRecord());
      await expect(state.service.getTotpStatus(state.context)).resolves.toBeDefined();
      const account = state.identityStore.users.get(user.id);
      if (!account) throw new Error("Expected the test account.");
      account.status = status;
      const mfaLookup = vi.spyOn(state.store, "getPlatformMfa");

      await expect(state.service.getTotpStatus(state.context)).rejects.toMatchObject({
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
      expect(mfaLookup).not.toHaveBeenCalled();
    },
  );

  it.each(["LEGACY_PLATFORM_ADMIN", "platform_analyst", "PLATFORM_SUPER_ADMIN", ""])(
    "denies an unmapped or legacy platform role %j with 403",
    async (storedRole) => {
      const state = await setup("PLATFORM_ANALYST");
      state.store.mfaRecords.set(user.id, activeMfaRecord());
      state.identityStore.platformRoles.set(user.id, storedRole);
      const mfaLookup = vi.spyOn(state.store, "getPlatformMfa");
      const summary = vi.spyOn(state.store, "getSummary");

      await expect(state.service.getTotpStatus(state.context)).rejects.toMatchObject({
        statusCode: 403,
        code: "FORBIDDEN",
      });
      await expect(state.service.getSummary(state.context)).rejects.toMatchObject({
        statusCode: 403,
        code: "FORBIDDEN",
      });
      expect(mfaLookup).not.toHaveBeenCalled();
      expect(summary).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["missing", () => null],
    ["older than 12 hours", () => new Date(Date.now() - twelveHours - 1_000)],
    ["timestamped in the future", () => new Date(Date.now() + 60_000)],
  ] as const)(
    "rejects %s MFA for an operation requiring recent MFA",
    async (_label, mfaVerifiedAt) => {
      const state = await setup("PLATFORM_ADMINISTRATOR");
      grantTestOnlyPermission("platform.overview.read");
      const context = await reauthenticateWithMfa(state, mfaVerifiedAt());
      const summary = vi.spyOn(state.store, "getSummary");

      await expect(state.service.getSummary(context)).rejects.toMatchObject({
        statusCode: 403,
        code: "PLATFORM_MFA_REQUIRED",
      });
      expect(summary).not.toHaveBeenCalled();
    },
  );

  it("accepts MFA verified within 12 hours once the permission is granted", async () => {
    const state = await setup("PLATFORM_ADMINISTRATOR");
    grantTestOnlyPermission("platform.overview.read");
    const context = await reauthenticateWithMfa(state, new Date(Date.now() - twelveHours + 60_000));
    const summary = vi.spyOn(state.store, "getSummary");

    await expect(state.service.getSummary(context)).resolves.toBeDefined();
    expect(summary).toHaveBeenCalledOnce();
  });

  it("keeps the real permission check ahead of MFA so recent MFA grants nothing extra", async () => {
    const state = await setup("PLATFORM_ANALYST");
    const context = await reauthenticateWithMfa(state, new Date());

    await expect(state.service.getSummary(context)).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
  });

  it.each([
    ["missing", () => null],
    ["older than 12 hours", () => new Date(Date.now() - twelveHours - 1_000)],
  ] as const)(
    "allows Analyst self-MFA status and enrollment with %s MFA",
    async (_label, mfaVerifiedAt) => {
      const state = await setup("PLATFORM_ANALYST");
      state.store.mfaRecords.set(user.id, activeMfaRecord());
      const context = await reauthenticateWithMfa(state, mfaVerifiedAt());

      await expect(state.service.getTotpStatus(context)).resolves.toEqual({
        enrolled: false,
        sessionVerified: false,
      });
      await expect(
        state.service.startTotpEnrollment(context, "Correct Horse Battery Staple"),
      ).resolves.toMatchObject({ secret: expect.any(String) });
    },
  );

  it("denies a revoked or deactivated assignment even after middleware authorization succeeded", async () => {
    const state = await setup("PLATFORM_ANALYST");
    state.store.mfaRecords.set(user.id, activeMfaRecord());
    await expect(
      state.authService.requirePlatformPermission(user.id, null, "platform.mfa.self.read", false),
    ).resolves.toBe("PLATFORM_ANALYST");

    // The Prisma store filters on active = true and revokedAt = null, so a revoked or
    // deactivated assignment resolves to no current assignment.
    state.identityStore.platformAdmins.delete(user.id);
    const mfaLookup = vi.spyOn(state.store, "getPlatformMfa");

    await expect(state.service.getTotpStatus(state.context)).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
    expect(mfaLookup).not.toHaveBeenCalled();
  });

  it("fails closed when multiple current assignments make role resolution return null", async () => {
    const state = await setup("PLATFORM_ANALYST");
    state.store.mfaRecords.set(user.id, activeMfaRecord());
    // PrismaIdentityStore.getPlatformAssignmentRole reads up to two current assignments
    // and returns null unless exactly one exists.
    const roleResolution = vi
      .spyOn(state.identityStore, "getPlatformAssignmentRole")
      .mockResolvedValue(null);
    const mfaLookup = vi.spyOn(state.store, "getPlatformMfa");

    await expect(state.service.getTotpStatus(state.context)).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
    expect(roleResolution).toHaveBeenCalledWith(user.id);
    expect(mfaLookup).not.toHaveBeenCalled();
  });
});
