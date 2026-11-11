import type { NextFunction, Request, Response } from "express";
import { describe, expect, it } from "vitest";
import { parseEnvironment } from "../../config/env.js";
import { ApiError } from "../../http/errors/api-error.js";
import { requireBranchPermission } from "./auth-middleware.js";
import { type AuthenticatedSession, AuthService } from "./auth-service.js";
import type { PasswordHasher } from "./identity-store.js";
import { FakeIdentityStore } from "./test-support/fake-identity-store.js";

const userId = "user-1";
const schoolId = "school-1";
const branchId = "branch-1";
const permission = "attendance.register.read";
const config = parseEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
});
const auth: AuthenticatedSession = {
  sessionId: "session-1",
  user: { id: userId, email: "user@example.test" },
  csrfTokenHash: "csrf-hash",
  mfaVerifiedAt: null,
};
const hasher: PasswordHasher = {
  hash: async (value) => value,
  verify: async (hash, value) => hash === value,
};

function setup() {
  const store = new FakeIdentityStore();
  const service = new AuthService(store, hasher, config);
  const request = {
    params: { schoolId, branchId },
  } as Request;
  const response = {
    locals: { auth },
  } as Response;
  let nextError: unknown;
  let nextCalled = false;
  const next: NextFunction = (error) => {
    nextCalled = true;
    nextError = error;
  };
  return {
    store,
    service,
    request,
    response,
    next,
    wasNextCalled: () => nextCalled,
    getNextError: () => nextError,
  };
}

describe("requireBranchPermission", () => {
  it("allows a matching branch-specific grant and exposes branch context separately", async () => {
    const state = setup();
    const branchAccess = {
      schoolId,
      schoolName: "School",
      branchId,
      branchName: "Branch",
      permissions: [permission],
    };
    state.store.branches.set(`${schoolId}:${branchId}`, {
      userId,
      schoolId,
      access: branchAccess,
    });

    await requireBranchPermission(state.service, permission)(
      state.request,
      state.response,
      state.next,
    );

    expect(state.wasNextCalled()).toBe(true);
    expect(state.getNextError()).toBeUndefined();
    expect(state.response.locals.branchAccess).toEqual(branchAccess);
    expect(state.response.locals.schoolAccess).toBeUndefined();
  });

  it("denies a grant for another branch", async () => {
    const state = setup();
    state.store.branches.set(`${schoolId}:branch-2`, {
      userId,
      schoolId,
      access: {
        schoolId,
        schoolName: "School",
        branchId: "branch-2",
        branchName: "Other branch",
        permissions: [permission],
      },
    });

    await requireBranchPermission(state.service, permission)(
      state.request,
      state.response,
      state.next,
    );

    expect(state.getNextError()).toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
    expect(state.response.locals.branchAccess).toBeUndefined();
  });

  it("does not treat a school-wide permission grant as branch access", async () => {
    const state = setup();
    state.store.schools.set(schoolId, {
      userId,
      access: { id: schoolId, name: "School", permissions: [permission] },
    });

    await requireBranchPermission(state.service, permission)(
      state.request,
      state.response,
      state.next,
    );

    expect(state.getNextError()).toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
  });

  it("denies a matching branch grant without the required permission", async () => {
    const state = setup();
    state.store.branches.set(`${schoolId}:${branchId}`, {
      userId,
      schoolId,
      access: {
        schoolId,
        schoolName: "School",
        branchId,
        branchName: "Branch",
        permissions: [],
      },
    });

    await requireBranchPermission(state.service, permission)(
      state.request,
      state.response,
      state.next,
    );

    expect(state.getNextError()).toBeInstanceOf(ApiError);
    expect(state.getNextError()).toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });
  });
});
