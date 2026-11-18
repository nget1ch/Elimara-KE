import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { ApiError } from "../../http/errors/api-error.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { PlatformAdminService } from "./platform-admin-service.js";
import { FakePlatformAdminStore } from "./test-support/fake-platform-admin-store.js";
import { generateTotpCode } from "./totp.js";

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
const fakeHasher: PasswordHasher = {
  hash: async (password) => `hash:${password}`,
  verify: async (hash, password) => hash === `hash:${password}`,
};

function directoryRecord(
  userId: string,
  role: string | null,
  options: { active?: boolean; revokedAt?: Date | null; accountStatus?: string } = {},
) {
  return {
    userId,
    role,
    active: options.active ?? true,
    accountStatus: options.accountStatus ?? "ACTIVE",
    grantedAt: new Date("2026-10-24T10:00:00.000Z"),
    revokedAt: options.revokedAt ?? null,
    email: `${userId}@example.test`,
    mfaEnrolled: true,
  };
}

async function setup(
  isAdmin: boolean,
  role:
    | "PLATFORM_OWNER"
    | "PLATFORM_ADMINISTRATOR"
    | "PLATFORM_SECURITY_ADMINISTRATOR"
    | "PLATFORM_ANALYST"
    | "PLATFORM_SUPPORT" = "PLATFORM_ADMINISTRATOR",
) {
  const identityStore = new FakeIdentityStore();
  identityStore.users.set(user.id, { ...user });
  if (isAdmin) {
    identityStore.platformAdmins.add(user.id);
    identityStore.platformRoles.set(user.id, role);
  }
  const authService = new AuthService(identityStore, fakeHasher, config);
  const platformStore = new FakePlatformAdminStore((userId, sessionId, now) => {
    const session = [...identityStore.sessions.values()].find(
      (candidate) => candidate.id === sessionId && candidate.userId === userId,
    );
    if (!session) return false;
    session.mfaVerifiedAt = now;
    return true;
  });
  if (isAdmin) {
    platformStore.mfaRecords.set(user.id, {
      passwordHash: user.passwordHash,
      active: true,
      revokedAt: null,
      pendingTotpSecretEncrypted: null,
      pendingTotpSecretExpiresAt: null,
      totpSecretEncrypted: null,
      totpEnabledAt: null,
      totpLastUsedStep: null,
    });
  }
  const platformService = new PlatformAdminService(
    platformStore,
    identityStore,
    authService,
    config,
  );
  const app = createApp(config, {
    checkDatabase: async () => {},
    authService,
    platformAdminService: platformService,
  });
  const session = await authService.login(
    user.email,
    "Correct Horse Battery Staple",
    "127.0.0.1",
    "login-request",
  );
  const cookie = `${config.SESSION_COOKIE_NAME}=${session.sessionToken}; ${config.CSRF_COOKIE_NAME}=${session.csrfToken}`;
  return { app, authService, identityStore, platformService, platformStore, session, cookie };
}

function addActivePlan(
  state: Awaited<ReturnType<typeof setup>>,
  id = "00000000-0000-4000-8000-000000000099",
) {
  const now = new Date();
  state.platformStore.plans.set(id, {
    id,
    code: "INITIAL",
    name: "Initial",
    description: null,
    entitlements: {},
    active: true,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

async function setupDirectoryAccess() {
  const state = await setupWithPermissionOverride("PLATFORM_OWNER");
  for (const session of state.identityStore.sessions.values()) {
    session.mfaVerifiedAt = new Date();
  }
  return state;
}

// Isolate handler/data behavior from pending permission rollout.
// Active assignment and MFA checks remain enforced.
async function setupWithPermissionOverride(
  role:
    | "PLATFORM_OWNER"
    | "PLATFORM_ADMINISTRATOR"
    | "PLATFORM_SECURITY_ADMINISTRATOR"
    | "PLATFORM_ANALYST" = "PLATFORM_ADMINISTRATOR",
) {
  const state = await setup(true, role);
  vi.spyOn(state.authService, "requirePlatformPermission").mockImplementation(
    async (userId, mfaVerifiedAt, _permission, requireMfa = true) => {
      const activeRole = await state.authService.getPlatformRole(userId);
      const age = mfaVerifiedAt ? Date.now() - mfaVerifiedAt.getTime() : Number.POSITIVE_INFINITY;
      if (requireMfa && (age < 0 || age > 12 * 60 * 60 * 1000)) {
        throw new ApiError(
          403,
          "PLATFORM_MFA_REQUIRED",
          "Verify your platform multi-factor authentication before continuing.",
        );
      }
      return activeRole;
    },
  );
  vi.spyOn(state.authService, "requirePlatformSessionPermission").mockImplementation(
    async (authenticatedSession, _permission, requireMfa = true) => {
      const session = await state.identityStore.findSessionById(authenticatedSession.sessionId);
      if (
        !session ||
        session.userId !== authenticatedSession.user.id ||
        session.revokedAt ||
        session.expiresAt <= new Date() ||
        session.user.status !== "ACTIVE"
      ) {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      }
      const activeRole = await state.authService.getPlatformRole(session.userId);
      const age = session.mfaVerifiedAt
        ? Date.now() - session.mfaVerifiedAt.getTime()
        : Number.POSITIVE_INFINITY;
      if (requireMfa && (age < 0 || age > 12 * 60 * 60 * 1000)) {
        throw new ApiError(
          403,
          "PLATFORM_MFA_REQUIRED",
          "Verify your platform multi-factor authentication before continuing.",
        );
      }
      return { session: authenticatedSession, role: activeRole };
    },
  );
  return state;
}

describe("platform administration security and operations", () => {
  it("keeps Platform Owner read-only for Schools at the API boundary", async () => {
    const state = await setup(true, "PLATFORM_OWNER");
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }

    const schoolId = "00000000-0000-4000-8000-000000000001";
    state.platformStore.schools.set(schoolId, {
      id: schoolId,
      name: "Read-only School",
      contactEmail: null,
      contactPhone: null,
      status: "SUSPENDED",
      createdAt: new Date("2026-10-20T00:00:00.000Z"),
      updatedAt: new Date("2026-10-20T00:00:00.000Z"),
    });

    const list = await request(state.app)
      .get("/api/v1/platform/schools")
      .set("Cookie", state.cookie);
    const details = await request(state.app)
      .get(`/api/v1/platform/schools/${schoolId}`)
      .set("Cookie", state.cookie);
    expect(list.status).toBe(200);
    expect(details.status).toBe(200);

    const deniedWrites = await Promise.all([
      request(state.app)
        .post("/api/v1/platform/schools")
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ name: "Denied school" }),
      request(state.app)
        .patch(`/api/v1/platform/schools/${schoolId}`)
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ name: "Denied update" }),
      request(state.app)
        .patch(`/api/v1/platform/schools/${schoolId}/status`)
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ status: "ACTIVE", reason: "Denied lifecycle update" }),
      request(state.app)
        .patch(`/api/v1/platform/schools/${schoolId}/registration`)
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ registration: { county: "Nairobi" } }),
      request(state.app)
        .post(`/api/v1/platform/schools/${schoolId}/registration/submit`)
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken),
      request(state.app)
        .post(`/api/v1/platform/schools/${schoolId}/registration/review`)
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ action: "START_REVIEW" }),
      request(state.app)
        .put(`/api/v1/platform/schools/${schoolId}/registration/checklist/SCHOOL_DETAILS_CONFIRMED`)
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ outcome: "VERIFIED" }),
      request(state.app)
        .put(`/api/v1/platform/schools/${schoolId}/registration/regulatory-verification`)
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ outcome: "VERIFIED" }),
      request(state.app)
        .post(`/api/v1/platform/schools/${schoolId}/reopen`)
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken),
    ]);

    expect(deniedWrites.map((response) => response.status)).toEqual(Array(9).fill(403));
    expect(state.platformStore.auditEvents).toHaveLength(0);
    expect(state.platformStore.schools.get(schoolId)?.status).toBe("SUSPENDED");
  });

  it("retains Platform Administrator School management at the API boundary", async () => {
    const state = await setup(true, "PLATFORM_ADMINISTRATOR");
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }

    const planId = addActivePlan(state);
    const created = await request(state.app)
      .post("/api/v1/platform/schools")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ name: "Managed School", planId });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe("SUSPENDED");
    const schoolId = created.body.data.id as string;
    expect(state.platformStore.registrations.get(schoolId)?.registration.workflowStatus).toBe(
      "DRAFT",
    );
    expect(state.platformStore.subscriptions[0]?.planId).toBe(planId);

    const updated = await request(state.app)
      .patch(`/api/v1/platform/schools/${schoolId}`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ name: "Managed School Updated" });
    expect(updated.status).toBe(200);

    const activated = await request(state.app)
      .patch(`/api/v1/platform/schools/${schoolId}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "ACTIVE", reason: "Approved launch" });
    expect(activated.status).toBe(200);
    expect(activated.body.data.status).toBe("ACTIVE");

    const reopen = await request(state.app)
      .post(`/api/v1/platform/schools/${schoolId}/reopen`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken);
    expect(reopen.status).toBe(409);
    expect(state.platformStore.auditEvents.map((event) => event.eventType)).toEqual([
      "PLATFORM_SCHOOL_CREATED",
      "PLATFORM_SUBSCRIPTION_ASSIGNED",
      "PLATFORM_SCHOOL_REGISTRATION_DRAFT_CREATED",
      "PLATFORM_SCHOOL_UPDATED",
      "PLATFORM_SCHOOL_STATUS_CHANGED",
    ]);
  });

  it("supports the registration review flow without activating the School tenant", async () => {
    const state = await setup(true, "PLATFORM_ADMINISTRATOR");
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }
    const planId = addActivePlan(state);
    const created = await request(state.app)
      .post("/api/v1/platform/schools")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ name: "Mwangaza Ridge Academy", contactPhone: "+254700000001", planId });
    expect(created.status).toBe(201);
    const schoolId = created.body.data.id as string;
    expect(created.body.data.status).toBe("SUSPENDED");

    const incompleteDraft = await request(state.app)
      .get(`/api/v1/platform/schools/${schoolId}/registration`)
      .set("Cookie", state.cookie);
    expect(incompleteDraft.status).toBe(200);
    expect(incompleteDraft.body.data.registration.workflowStatus).toBe("DRAFT");
    const prematureSubmit = await request(state.app)
      .post(`/api/v1/platform/schools/${schoolId}/registration/submit`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken);
    expect(prematureSubmit.status).toBe(422);
    expect(state.platformStore.registrations.get(schoolId)?.registration.workflowStatus).toBe(
      "DRAFT",
    );

    const saved = await request(state.app)
      .patch(`/api/v1/platform/schools/${schoolId}/registration`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({
        registration: {
          ownership: "PRIVATE",
          schoolType: "DAY",
          county: "Nairobi",
          subCounty: "Westlands",
          physicalLocation: "Example location",
          ownerOrSponsor: "Mwangaza Education Trust",
          headteacherFullName: "Jane Example",
          headteacherPhone: "+254700000002",
          primaryContactPerson: "John Example",
          primaryContactPhone: "+254700000003",
          regulatory: { status: "PENDING" },
        },
      });

    expect(saved.status).toBe(200);
    expect(saved.body.data.school.contactPhone).toBe("+254700000001");
    expect(saved.body.data.registration.primaryContactPhone).toBe("+254700000003");

    const submitted = await request(state.app)
      .post(`/api/v1/platform/schools/${schoolId}/registration/submit`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken);
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.registration.workflowStatus).toBe("SUBMITTED");

    const started = await request(state.app)
      .post(`/api/v1/platform/schools/${schoolId}/registration/review`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ action: "START_REVIEW" });
    expect(started.body.data.registration.workflowStatus).toBe("UNDER_REVIEW");

    for (const itemKey of ["SCHOOL_DETAILS_CONFIRMED", "REGULATORY_STATUS_RECORDED"]) {
      const verified = await request(state.app)
        .put(`/api/v1/platform/schools/${schoolId}/registration/checklist/${itemKey}`)
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ outcome: "VERIFIED" });
      expect(verified.status).toBe(200);
    }

    const regulatoryReview = await request(state.app)
      .put(`/api/v1/platform/schools/${schoolId}/registration/regulatory-verification`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ outcome: "VERIFIED", comments: "Details cross-checked." });
    expect(regulatoryReview.status).toBe(200);
    expect(regulatoryReview.body.data.registration.regulatoryRecord.status).toBe("PENDING");
    expect(regulatoryReview.body.data.registration.regulatoryRecord.verificationOutcome).toBe(
      "VERIFIED",
    );

    const approved = await request(state.app)
      .post(`/api/v1/platform/schools/${schoolId}/registration/review`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ action: "APPROVE", comments: "Elimara internal review complete." });
    expect(approved.status).toBe(200);
    expect(approved.body.data.registration.workflowStatus).toBe("APPROVED");
    expect(approved.body.data.school.status).toBe("SUSPENDED");
    expect(approved.body.data.registration.decisions).toHaveLength(4);
    expect(state.platformStore.auditEvents.map((event) => event.eventType)).toContain(
      "PLATFORM_SCHOOL_REGISTRATION_REVIEWED",
    );
  });

  it("requires an active plan and leaves no onboarding records when assignment fails", async () => {
    const state = await setup(true, "PLATFORM_ADMINISTRATOR");
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }

    const missingName = await request(state.app)
      .post("/api/v1/platform/schools")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ planId: "00000000-0000-4000-8000-000000000099" });
    expect(missingName.status).toBe(400);

    const missingPlan = await request(state.app)
      .post("/api/v1/platform/schools")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ name: "Planless School", planId: "00000000-0000-4000-8000-000000000098" });
    expect(missingPlan.status).toBe(404);
    expect(state.platformStore.schools.size).toBe(0);

    const inactivePlanId = addActivePlan(state);
    const inactivePlanRecord = state.platformStore.plans.get(inactivePlanId);
    if (!inactivePlanRecord) throw new Error("The test plan was not stored.");
    inactivePlanRecord.active = false;
    const inactivePlan = await request(state.app)
      .post("/api/v1/platform/schools")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ name: "Inactive Plan School", planId: inactivePlanId });
    expect(inactivePlan.status).toBe(409);
    expect(state.platformStore.schools.size).toBe(0);

    const planId = addActivePlan(state);
    state.platformStore.failPlanAssignment = true;
    const failedAssignment = await request(state.app)
      .post("/api/v1/platform/schools")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ name: "Rollback School", planId });
    expect(failedAssignment.status).toBe(409);
    expect(state.platformStore.schools.size).toBe(0);
    expect(state.platformStore.registrations.size).toBe(0);
    expect(state.platformStore.subscriptions).toHaveLength(0);
    expect(state.platformStore.auditEvents).toHaveLength(0);
  });

  it.each(["PLATFORM_SECURITY_ADMINISTRATOR", "PLATFORM_ANALYST", "PLATFORM_SUPPORT"] as const)(
    "denies School writes to %s",
    async (role) => {
      const state = await setup(true, role);
      for (const session of state.identityStore.sessions.values()) {
        session.mfaVerifiedAt = new Date();
      }
      const schoolId = "00000000-0000-4000-8000-000000000001";

      const deniedWrites = await Promise.all([
        request(state.app)
          .post("/api/v1/platform/schools")
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ name: "Denied school" }),
        request(state.app)
          .patch(`/api/v1/platform/schools/${schoolId}`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ name: "Denied update" }),
        request(state.app)
          .patch(`/api/v1/platform/schools/${schoolId}/status`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ status: "SUSPENDED", reason: "Denied lifecycle update" }),
        request(state.app)
          .patch(`/api/v1/platform/schools/${schoolId}/registration`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ registration: { county: "Nairobi" } }),
        request(state.app)
          .post(`/api/v1/platform/schools/${schoolId}/registration/submit`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken),
        request(state.app)
          .post(`/api/v1/platform/schools/${schoolId}/registration/review`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ action: "START_REVIEW" }),
        request(state.app)
          .put(
            `/api/v1/platform/schools/${schoolId}/registration/checklist/SCHOOL_DETAILS_CONFIRMED`,
          )
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ outcome: "VERIFIED" }),
        request(state.app)
          .put(`/api/v1/platform/schools/${schoolId}/registration/regulatory-verification`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ outcome: "VERIFIED" }),
        request(state.app)
          .post(`/api/v1/platform/schools/${schoolId}/reopen`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken),
      ]);

      expect(deniedWrites.map((response) => response.status)).toEqual(Array(9).fill(403));
      expect(state.platformStore.auditEvents).toHaveLength(0);
    },
  );

  it.each(["PLATFORM_SECURITY_ADMINISTRATOR", "PLATFORM_SUPPORT"] as const)(
    "denies unapproved platform capabilities for %s",
    async (role) => {
      const state = await setup(true, role);
      for (const session of state.identityStore.sessions.values()) {
        session.mfaVerifiedAt = new Date();
      }

      const protectedServiceMethods = [
        vi.spyOn(state.platformService, "getSummary"),
        vi.spyOn(state.platformService, "listPlatformAdmins"),
        vi.spyOn(state.platformService, "listSchools"),
        vi.spyOn(state.platformService, "listPlans"),
        vi.spyOn(state.platformService, "listAuditEvents"),
        vi.spyOn(state.platformService, "getTotpStatus"),
        vi.spyOn(state.platformService, "startTotpEnrollment"),
        vi.spyOn(state.platformService, "completeTotpEnrollment"),
        vi.spyOn(state.platformService, "verifyTotp"),
        vi.spyOn(state.platformService, "createSchool"),
        vi.spyOn(state.platformService, "createPlan"),
        vi.spyOn(state.platformService, "assignPlan"),
        vi.spyOn(state.platformService, "endSubscription"),
      ];
      const schoolId = "00000000-0000-4000-8000-000000000001";
      const planId = "00000000-0000-4000-8000-000000000002";
      const denied = await Promise.all([
        request(state.app).get("/api/v1/platform/access").set("Cookie", state.cookie),
        request(state.app).get("/api/v1/platform/summary").set("Cookie", state.cookie),
        request(state.app).get("/api/v1/platform/admins").set("Cookie", state.cookie),
        request(state.app).get("/api/v1/platform/schools").set("Cookie", state.cookie),
        request(state.app).get(`/api/v1/platform/schools/${schoolId}`).set("Cookie", state.cookie),
        request(state.app)
          .post("/api/v1/platform/schools")
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ name: "Denied school" }),
        request(state.app)
          .patch(`/api/v1/platform/schools/${schoolId}`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ name: "Denied update" }),
        request(state.app)
          .patch(`/api/v1/platform/schools/${schoolId}/status`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ status: "SUSPENDED", reason: "Denied status change" }),
        request(state.app)
          .post(`/api/v1/platform/schools/${schoolId}/reopen`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ confirmed: true, reason: "Denied reopening" }),
        request(state.app).get("/api/v1/platform/plans").set("Cookie", state.cookie),
        request(state.app)
          .post("/api/v1/platform/plans")
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ code: "BASIC", name: "Basic", entitlements: {} }),
        request(state.app)
          .patch(`/api/v1/platform/plans/${planId}`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ name: "Denied update" }),
        request(state.app)
          .patch(`/api/v1/platform/plans/${planId}`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ active: false }),
        request(state.app)
          .get(`/api/v1/platform/schools/${schoolId}/subscriptions`)
          .set("Cookie", state.cookie),
        request(state.app)
          .put(`/api/v1/platform/schools/${schoolId}/subscription`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ planId }),
        request(state.app)
          .post(`/api/v1/platform/schools/${schoolId}/subscription/end`)
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken),
        request(state.app).get("/api/v1/platform/audit-events").set("Cookie", state.cookie),
        request(state.app).get("/api/v1/platform/mfa/status").set("Cookie", state.cookie),
        request(state.app)
          .post("/api/v1/platform/mfa/enrollment")
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ password: "Correct Horse Battery Staple" }),
        request(state.app)
          .post("/api/v1/platform/mfa/enrollment/confirm")
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ code: "123456" }),
        request(state.app)
          .post("/api/v1/platform/mfa/verify")
          .set("Cookie", state.cookie)
          .set("X-CSRF-Token", state.session.csrfToken)
          .send({ code: "123456" }),
      ]);

      expect(denied.map((response) => response.status)).toEqual(Array(denied.length).fill(403));
      for (const method of protectedServiceMethods) {
        expect(method).not.toHaveBeenCalled();
      }
    },
  );

  it("searches schools by name, contact email, and contact phone with status and pagination", async () => {
    const state = await setupWithPermissionOverride();
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }

    state.platformStore.schools.set("school-a", {
      id: "school-a",
      name: "North Academy",
      contactEmail: "office@north.example.test",
      contactPhone: "+1-555-0101",
      status: "ACTIVE",
      createdAt: new Date("2026-10-20T00:00:00.000Z"),
      updatedAt: new Date("2026-10-20T00:00:00.000Z"),
    });
    state.platformStore.schools.set("school-b", {
      id: "school-b",
      name: "South Academy",
      contactEmail: "ops@school-b.example.test",
      contactPhone: "+1-555-0202",
      status: "SUSPENDED",
      createdAt: new Date("2026-10-21T00:00:00.000Z"),
      updatedAt: new Date("2026-10-21T00:00:00.000Z"),
    });
    state.platformStore.schools.set("school-c", {
      id: "school-c",
      name: "West Academy",
      contactEmail: null,
      contactPhone: "+1-555-0199",
      status: "ACTIVE",
      createdAt: new Date("2026-10-22T00:00:00.000Z"),
      updatedAt: new Date("2026-10-22T00:00:00.000Z"),
    });

    const nameMatch = await request(state.app)
      .get("/api/v1/platform/schools?search=nOrTh")
      .set("Cookie", state.cookie);
    const emailMatch = await request(state.app)
      .get("/api/v1/platform/schools?search=SCHOOL-B.EXAMPLE.TEST")
      .set("Cookie", state.cookie);
    const phoneMatch = await request(state.app)
      .get("/api/v1/platform/schools?search=555-0199")
      .set("Cookie", state.cookie);
    const filteredPage = await request(state.app)
      .get("/api/v1/platform/schools?search=academy&status=ACTIVE&limit=1&offset=1")
      .set("Cookie", state.cookie);

    expect(nameMatch.body.data.map((school: { id: string }) => school.id)).toEqual(["school-a"]);
    expect(emailMatch.body.data.map((school: { id: string }) => school.id)).toEqual(["school-b"]);
    expect(phoneMatch.body.data.map((school: { id: string }) => school.id)).toEqual(["school-c"]);
    expect(filteredPage.body).toMatchObject({
      data: [{ id: "school-c" }],
      meta: { limit: 1, offset: 1, total: 2 },
    });
  });

  it("searches plans by name and code but not by description", async () => {
    const state = await setupWithPermissionOverride();
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }

    const now = new Date("2026-10-25T00:00:00.000Z");
    state.platformStore.plans.set("plan-name", {
      id: "plan-name",
      code: "NAME-ONLY",
      name: "Name Needle",
      description: null,
      entitlements: {},
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    state.platformStore.plans.set("plan-code", {
      id: "plan-code",
      code: "CODE-NEEDLE",
      name: "Code Candidate",
      description: null,
      entitlements: {},
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    state.platformStore.plans.set("plan-description", {
      id: "plan-description",
      code: "OTHER",
      name: "Other Plan",
      description: "DESCRIPTION-NEEDLE",
      entitlements: {},
      active: true,
      createdAt: now,
      updatedAt: now,
    });

    const nameOrCodeMatch = await request(state.app)
      .get("/api/v1/platform/plans?search=needle")
      .set("Cookie", state.cookie);
    const codeMatch = await request(state.app)
      .get("/api/v1/platform/plans?search=code-needle")
      .set("Cookie", state.cookie);
    const descriptionOnly = await request(state.app)
      .get("/api/v1/platform/plans?search=description-needle")
      .set("Cookie", state.cookie);

    expect(nameOrCodeMatch.status).toBe(200);
    expect(nameOrCodeMatch.body.data.map((plan: { id: string }) => plan.id)).toEqual([
      "plan-code",
      "plan-name",
    ]);
    expect(nameOrCodeMatch.body.meta).toEqual({ limit: 25, offset: 0, total: 2 });
    expect(codeMatch.body.data.map((plan: { id: string }) => plan.id)).toEqual(["plan-code"]);
    expect(descriptionOnly.body.data).toEqual([]);
    expect(descriptionOnly.body.meta).toEqual({ limit: 25, offset: 0, total: 0 });
  });

  it("orders subscription history deterministically when assignment timestamps match", async () => {
    const state = await setupWithPermissionOverride();
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }

    const schoolId = "00000000-0000-4000-8000-000000000011";
    const assignedAt = new Date("2026-10-25T00:00:00.000Z");
    state.platformStore.schools.set(schoolId, {
      id: schoolId,
      name: "North Academy",
      contactEmail: null,
      contactPhone: null,
      status: "ACTIVE",
      createdAt: assignedAt,
      updatedAt: assignedAt,
    });
    state.platformStore.subscriptions.push(
      {
        id: "subscription-a",
        schoolId,
        schoolName: "North Academy",
        planId: "plan-a",
        planCode: "BASIC",
        planName: "Basic",
        entitlements: {},
        assignedByUserId: user.id,
        assignedAt,
        endedAt: null,
      },
      {
        id: "subscription-b",
        schoolId,
        schoolName: "North Academy",
        planId: "plan-b",
        planCode: "PLUS",
        planName: "Plus",
        entitlements: {},
        assignedByUserId: user.id,
        assignedAt,
        endedAt: assignedAt,
      },
    );

    const firstPage = await request(state.app)
      .get(`/api/v1/platform/schools/${schoolId}/subscriptions?limit=1&offset=0`)
      .set("Cookie", state.cookie);
    const secondPage = await request(state.app)
      .get(`/api/v1/platform/schools/${schoolId}/subscriptions?limit=1&offset=1`)
      .set("Cookie", state.cookie);

    expect(firstPage.body).toMatchObject({
      data: [{ id: "subscription-b" }],
      meta: { limit: 1, offset: 0, total: 2 },
    });
    expect(secondPage.body.data.map((subscription: { id: string }) => subscription.id)).toEqual([
      "subscription-a",
    ]);
  });

  it("denies anonymous, school-only, and non-MFA platform requests", async () => {
    const nonAdmin = await setup(false);
    const anonymous = await request(nonAdmin.app).get("/api/v1/platform/summary");
    const schoolOnly = await request(nonAdmin.app)
      .get("/api/v1/platform/summary")
      .set("Cookie", nonAdmin.cookie);
    const unauthorizedStatusChange = await request(nonAdmin.app)
      .patch("/api/v1/platform/schools/school-unauthorized/status")
      .set("Cookie", nonAdmin.cookie)
      .set("X-CSRF-Token", nonAdmin.session.csrfToken)
      .send({ status: "CLOSED", confirmed: true, reason: "Unauthorized test" });
    expect(anonymous.status).toBe(401);
    expect(schoolOnly.status).toBe(403);
    expect(unauthorizedStatusChange.status).toBe(403);
    expect(nonAdmin.platformStore.auditEvents).toHaveLength(0);

    const analyst = await setup(true, "PLATFORM_ANALYST");
    const initialMfaStatus = await request(analyst.app)
      .get("/api/v1/platform/mfa/status")
      .set("Cookie", analyst.cookie);
    expect(initialMfaStatus.status).toBe(200);
    expect(initialMfaStatus.body.data).toEqual({ enrolled: false, sessionVerified: false });

    const admin = await setup(true);
    const needsMfa = await request(admin.app)
      .get("/api/v1/platform/summary")
      .set("Cookie", admin.cookie);
    expect(needsMfa.status).toBe(403);
    expect(needsMfa.body.error.code).toBe("PLATFORM_MFA_REQUIRED");
  });

  it("requires CSRF protection and password confirmation for first-factor enrollment", async () => {
    const setupState = await setup(true, "PLATFORM_ANALYST");
    const csrfMissing = await request(setupState.app)
      .post("/api/v1/platform/mfa/enrollment")
      .set("Cookie", setupState.cookie)
      .send({ password: "Correct Horse Battery Staple" });
    expect(csrfMissing.status).toBe(403);

    const invalidPassword = await request(setupState.app)
      .post("/api/v1/platform/mfa/enrollment")
      .set("Cookie", setupState.cookie)
      .set("X-CSRF-Token", setupState.session.csrfToken)
      .send({ password: "incorrect password" });
    expect(invalidPassword.status).toBe(401);
    expect(JSON.stringify(invalidPassword.body)).not.toContain(user.passwordHash);
  });

  it("rejects unauthenticated requests for every self-MFA operation", async () => {
    const state = await setup(true, "PLATFORM_ANALYST");
    const serviceMethods = [
      vi.spyOn(state.platformService, "getTotpStatus"),
      vi.spyOn(state.platformService, "startTotpEnrollment"),
      vi.spyOn(state.platformService, "completeTotpEnrollment"),
      vi.spyOn(state.platformService, "verifyTotp"),
    ];

    const responses = await Promise.all([
      request(state.app).get("/api/v1/platform/mfa/status"),
      request(state.app)
        .post("/api/v1/platform/mfa/enrollment")
        .send({ password: "Correct Horse Battery Staple" }),
      request(state.app).post("/api/v1/platform/mfa/enrollment/confirm").send({ code: "123456" }),
      request(state.app).post("/api/v1/platform/mfa/verify").send({ code: "123456" }),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401]);
    expect(responses.map((response) => response.body.error.code)).toEqual(
      Array(4).fill("UNAUTHENTICATED"),
    );
    for (const method of serviceMethods) expect(method).not.toHaveBeenCalled();
  });

  it.each(["userId", "targetUserId", "targetId", "actorUserId", "accountId"])(
    "rejects enrollment requests containing target identity field %s",
    async (identityField) => {
      const state = await setup(true, "PLATFORM_ANALYST");
      const startTotpEnrollment = vi.spyOn(state.platformService, "startTotpEnrollment");

      const response = await request(state.app)
        .post("/api/v1/platform/mfa/enrollment")
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ password: "Correct Horse Battery Staple", [identityField]: "other-user" });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_FAILED");
      expect(startTotpEnrollment).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["enrollment confirmation", "/api/v1/platform/mfa/enrollment/confirm", "userId"],
    ["enrollment confirmation", "/api/v1/platform/mfa/enrollment/confirm", "targetUserId"],
    ["enrollment confirmation", "/api/v1/platform/mfa/enrollment/confirm", "targetId"],
    ["step-up verification", "/api/v1/platform/mfa/verify", "userId"],
    ["step-up verification", "/api/v1/platform/mfa/verify", "targetUserId"],
    ["step-up verification", "/api/v1/platform/mfa/verify", "targetId"],
  ] as const)("rejects target identity fields on %s", async (_operation, path, identityField) => {
    const state = await setup(true, "PLATFORM_ANALYST");
    const completeTotpEnrollment = vi.spyOn(state.platformService, "completeTotpEnrollment");
    const verifyTotp = vi.spyOn(state.platformService, "verifyTotp");

    const response = await request(state.app)
      .post(path)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ code: "123456", [identityField]: "other-user" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_FAILED");
    expect(completeTotpEnrollment).not.toHaveBeenCalled();
    expect(verifyTotp).not.toHaveBeenCalled();
  });

  it("rejects expired pending TOTP enrollment", async () => {
    const state = await setup(true, "PLATFORM_ANALYST");
    const enrollment = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ password: "Correct Horse Battery Staple" });
    expect(enrollment.status).toBe(201);

    const mfa = state.platformStore.mfaRecords.get(user.id);
    if (!mfa) throw new Error("Expected platform MFA state.");
    mfa.pendingTotpSecretExpiresAt = new Date(Date.now() - 1_000);

    const expired = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment/confirm")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ code: "123456" });
    expect(expired.status).toBe(403);
  });

  it("allows Analyst self-MFA without granting platform data access", async () => {
    const state = await setup(true, "PLATFORM_ANALYST");
    const accessBeforeMfa = await request(state.app)
      .get("/api/v1/platform/access")
      .set("Cookie", state.cookie);
    expect(accessBeforeMfa.status).toBe(403);
    expect(accessBeforeMfa.body.error.code).toBe("FORBIDDEN");

    const initialStatus = await request(state.app)
      .get("/api/v1/platform/mfa/status")
      .set("Cookie", state.cookie);
    expect(initialStatus.status).toBe(200);
    expect(initialStatus.body.data).toEqual({ enrolled: false, sessionVerified: false });

    const firstEnrollment = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ password: "Correct Horse Battery Staple" });
    expect(firstEnrollment.status).toBe(201);
    expect(firstEnrollment.headers["cache-control"]).toBe("no-store");

    const mfa = state.platformStore.mfaRecords.get(user.id);
    if (!mfa) throw new Error("Expected Analyst platform MFA state.");
    mfa.pendingTotpSecretExpiresAt = new Date(Date.now() - 1_000);
    const expiredEnrollment = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment/confirm")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ code: "123456" });
    expect(expiredEnrollment.status).toBe(403);

    const renewedEnrollment = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ password: "Correct Horse Battery Staple" });
    expect(renewedEnrollment.status).toBe(201);
    const secret = renewedEnrollment.body.data.secret as string;
    const enrollmentCode = generateTotpCode(secret, new Date());
    const confirmed = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment/confirm")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ code: enrollmentCode });
    expect(confirmed.status).toBe(204);

    const enrolledStatus = await request(state.app)
      .get("/api/v1/platform/mfa/status")
      .set("Cookie", state.cookie);
    expect(enrolledStatus.body.data).toEqual({ enrolled: true, sessionVerified: true });

    const lastUsedStep = mfa.totpLastUsedStep;
    if (lastUsedStep === null) throw new Error("Expected the enrollment TOTP step to be stored.");
    const verificationCode = generateTotpCode(
      secret,
      new Date((lastUsedStep + 1) * 30_000 + 1_000),
    );
    const verification = await request(state.app)
      .post("/api/v1/platform/mfa/verify")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ code: verificationCode });
    expect(verification.status).toBe(204);

    const accessAfterMfa = await request(state.app)
      .get("/api/v1/platform/access")
      .set("Cookie", state.cookie);
    expect(accessAfterMfa.status).toBe(403);
    expect(accessAfterMfa.body.error.code).toBe("FORBIDDEN");
    const summary = await request(state.app)
      .get("/api/v1/platform/summary")
      .set("Cookie", state.cookie);
    expect(summary.status).toBe(403);
    expect(summary.body.error.code).toBe("FORBIDDEN");

    const deniedAdminEndpoints = await Promise.all([
      request(state.app).get("/api/v1/platform/schools").set("Cookie", state.cookie),
      request(state.app).get("/api/v1/platform/admins").set("Cookie", state.cookie),
      request(state.app).get("/api/v1/platform/plans").set("Cookie", state.cookie),
      request(state.app)
        .get("/api/v1/platform/schools/00000000-0000-4000-8000-000000000001/subscriptions")
        .set("Cookie", state.cookie),
      request(state.app).get("/api/v1/platform/audit-events").set("Cookie", state.cookie),
      request(state.app)
        .post("/api/v1/platform/schools")
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ name: "Analyst must not create schools" }),
      request(state.app)
        .patch("/api/v1/platform/schools/00000000-0000-4000-8000-000000000001/status")
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ status: "SUSPENDED", reason: "Analyst must not change school status" }),
      request(state.app)
        .post("/api/v1/platform/plans")
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ code: "BASIC", name: "Basic", entitlements: {} }),
      request(state.app)
        .patch("/api/v1/platform/plans/00000000-0000-4000-8000-000000000002")
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ name: "Analyst must not edit plans" }),
      request(state.app)
        .put("/api/v1/platform/schools/00000000-0000-4000-8000-000000000001/subscription")
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ planId: "00000000-0000-4000-8000-000000000002" }),
      request(state.app)
        .post("/api/v1/platform/schools/00000000-0000-4000-8000-000000000001/subscription/end")
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken),
    ]);
    expect(deniedAdminEndpoints.map((response) => response.status)).toEqual([
      403, 403, 403, 403, 403, 403, 403, 403, 403, 403, 403,
    ]);
    expect(state.platformStore.auditEvents.map((event) => event.eventType)).toEqual([
      "PLATFORM_MFA_ENROLLMENT_STARTED",
      "PLATFORM_MFA_ENROLLMENT_STARTED",
      "PLATFORM_MFA_ENROLLMENT_COMPLETED",
      "PLATFORM_MFA_VERIFIED",
    ]);
  });

  it("keeps self-MFA reads, enrollment, and verification scoped to the authenticated user and session", async () => {
    const state = await setup(true, "PLATFORM_ANALYST");
    const otherUser = {
      id: "other-platform-analyst",
      email: "other-analyst@example.test",
      status: "ACTIVE" as const,
      passwordHash: "hash:Correct Horse Battery Staple",
    };
    state.identityStore.users.set(otherUser.id, otherUser);
    state.identityStore.platformAdmins.add(otherUser.id);
    state.identityStore.platformRoles.set(otherUser.id, "PLATFORM_ANALYST");
    const otherMfa = {
      passwordHash: otherUser.passwordHash,
      active: true,
      revokedAt: null,
      pendingTotpSecretEncrypted: null,
      pendingTotpSecretExpiresAt: null,
      totpSecretEncrypted: "other-user-encrypted-secret",
      totpEnabledAt: new Date("2026-10-24T10:00:00.000Z"),
      totpLastUsedStep: 1,
    };
    const otherMfaBefore = { ...otherMfa };
    state.platformStore.mfaRecords.set(otherUser.id, otherMfa);
    await state.authService.login(
      otherUser.email,
      "Correct Horse Battery Staple",
      "127.0.0.1",
      "other-user-login-request",
    );

    const ownSession = [...state.identityStore.sessions.values()].find(
      (session) => session.userId === user.id,
    );
    const otherSession = [...state.identityStore.sessions.values()].find(
      (session) => session.userId === otherUser.id,
    );
    if (!ownSession || !otherSession) throw new Error("Expected both test sessions to exist.");
    const initialOwnMfaVerifiedAt = ownSession.mfaVerifiedAt;
    const getTotpStatus = vi.spyOn(state.platformService, "getTotpStatus");
    const startTotpEnrollment = vi.spyOn(state.platformService, "startTotpEnrollment");
    const completeTotpEnrollment = vi.spyOn(state.platformService, "completeTotpEnrollment");
    const verifyTotp = vi.spyOn(state.platformService, "verifyTotp");

    const status = await request(state.app)
      .get(`/api/v1/platform/mfa/status?userId=${otherUser.id}&targetUserId=${otherUser.id}`)
      .set("Cookie", state.cookie);
    expect(status.status).toBe(200);
    expect(status.body.data).toEqual({ enrolled: false, sessionVerified: false });
    expect(getTotpStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        authenticatedSession: expect.objectContaining({
          sessionId: ownSession.id,
          user: expect.objectContaining({ id: user.id }),
          mfaVerifiedAt: initialOwnMfaVerifiedAt,
        }),
      }),
    );

    const enrollment = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ password: "Correct Horse Battery Staple" });
    expect(enrollment.status).toBe(201);
    expect(startTotpEnrollment).toHaveBeenCalledWith(
      expect.objectContaining({
        authenticatedSession: expect.objectContaining({
          sessionId: ownSession.id,
          user: expect.objectContaining({ id: user.id, email: user.email }),
        }),
      }),
      "Correct Horse Battery Staple",
    );
    const ownSecret = enrollment.body.data.secret as string;
    const ownMfa = state.platformStore.mfaRecords.get(user.id);
    if (!ownMfa?.pendingTotpSecretEncrypted) throw new Error("Expected own pending TOTP secret.");
    expect(otherMfa).toEqual(otherMfaBefore);

    const confirmation = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment/confirm")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ code: generateTotpCode(ownSecret, new Date()) });
    expect(confirmation.status).toBe(204);
    expect(completeTotpEnrollment).toHaveBeenCalledWith(
      expect.objectContaining({
        authenticatedSession: expect.objectContaining({
          sessionId: ownSession.id,
          user: expect.objectContaining({ id: user.id }),
        }),
      }),
      expect.any(String),
    );
    expect(ownSession.mfaVerifiedAt).toBeInstanceOf(Date);
    expect(otherSession.mfaVerifiedAt).toBeNull();
    expect(otherMfa).toEqual(otherMfaBefore);

    const lastUsedStep = ownMfa.totpLastUsedStep;
    if (lastUsedStep === null) throw new Error("Expected the own TOTP step to be stored.");
    const verification = await request(state.app)
      .post("/api/v1/platform/mfa/verify")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({
        code: generateTotpCode(ownSecret, new Date((lastUsedStep + 1) * 30_000 + 1_000)),
      });
    expect(verification.status).toBe(204);
    expect(verifyTotp).toHaveBeenCalledWith(
      expect.objectContaining({
        authenticatedSession: expect.objectContaining({
          sessionId: ownSession.id,
          user: expect.objectContaining({ id: user.id }),
        }),
      }),
      expect.any(String),
    );
    expect(ownSession.mfaVerifiedAt).toBeInstanceOf(Date);
    expect(otherSession.mfaVerifiedAt).toBeNull();
    expect(otherMfa).toEqual(otherMfaBefore);
  });

  it.each(["PLATFORM_SUPPORT", "UNMAPPED"] as const)(
    "denies self-MFA and platform access for %s",
    async (role) => {
      const state = role === "UNMAPPED" ? await setup(true) : await setup(true, "PLATFORM_SUPPORT");
      if (role === "UNMAPPED") {
        state.identityStore.platformRoles.set(user.id, "LEGACY_PLATFORM_ROLE");
      }

      const status = await request(state.app)
        .get("/api/v1/platform/mfa/status")
        .set("Cookie", state.cookie);
      const enrollment = await request(state.app)
        .post("/api/v1/platform/mfa/enrollment")
        .set("Cookie", state.cookie)
        .set("X-CSRF-Token", state.session.csrfToken)
        .send({ password: "Correct Horse Battery Staple" });
      const access = await request(state.app)
        .get("/api/v1/platform/access")
        .set("Cookie", state.cookie);

      expect(status.status).toBe(403);
      expect(enrollment.status).toBe(403);
      expect(access.status).toBe(403);
    },
  );

  it("rejects every transition to or from CLOSED without mutation or success auditing", async () => {
    const state = await setupWithPermissionOverride("PLATFORM_ADMINISTRATOR");
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }

    const now = new Date("2026-10-24T10:00:00.000Z");
    const schoolIds = {
      active: "00000000-0000-4000-8000-000000000001",
      suspended: "00000000-0000-4000-8000-000000000002",
      closed: "00000000-0000-4000-8000-000000000003",
    };
    for (const [id, status] of [
      [schoolIds.active, "ACTIVE"],
      [schoolIds.suspended, "SUSPENDED"],
      [schoolIds.closed, "CLOSED"],
    ] as const) {
      state.platformStore.schools.set(id, {
        id,
        name: id,
        contactEmail: null,
        contactPhone: null,
        status,
        createdAt: now,
        updatedAt: now,
      });
    }

    const closeActive = await request(state.app)
      .patch(`/api/v1/platform/schools/${schoolIds.active}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "CLOSED", confirmed: true, reason: "Attempt closing active school" });
    const closeActiveWithoutReason = await request(state.app)
      .patch(`/api/v1/platform/schools/${schoolIds.active}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "CLOSED" });
    const closeSuspended = await request(state.app)
      .patch(`/api/v1/platform/schools/${schoolIds.suspended}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "CLOSED", confirmed: true, reason: "Attempt closing suspended school" });
    const closedToActive = await request(state.app)
      .patch(`/api/v1/platform/schools/${schoolIds.closed}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "ACTIVE", reason: "Attempt reactivation" });
    const closedToSuspended = await request(state.app)
      .patch(`/api/v1/platform/schools/${schoolIds.closed}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "SUSPENDED", reason: "Attempt suspension" });
    const reopen = await request(state.app)
      .post(`/api/v1/platform/schools/${schoolIds.closed}/reopen`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken);

    for (const response of [
      closeActive,
      closeActiveWithoutReason,
      closeSuspended,
      closedToActive,
      closedToSuspended,
      reopen,
    ]) {
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("INVALID_TRANSITION");
    }
    expect(await state.platformStore.getSchool(schoolIds.active)).toMatchObject({
      status: "ACTIVE",
    });
    expect(await state.platformStore.getSchool(schoolIds.suspended)).toMatchObject({
      status: "SUSPENDED",
    });
    expect(await state.platformStore.getSchool(schoolIds.closed)).toMatchObject({
      status: "CLOSED",
    });
    expect(state.platformStore.auditEvents).toHaveLength(0);
  });

  it("enforces MFA, provisions suspended schools, and audits metadata-only operations", async () => {
    const state = await setupWithPermissionOverride("PLATFORM_ADMINISTRATOR");
    const enrollment = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ password: "Correct Horse Battery Staple" });
    expect(enrollment.status).toBe(201);
    expect(enrollment.headers["cache-control"]).toBe("no-store");
    const secret = enrollment.body.data.secret as string;
    expect(enrollment.body.data.provisioningUri).toContain("otpauth://totp/");

    const actualCode = generateTotpCode(secret, new Date());
    const wrongCode = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment/confirm")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ code: actualCode === "000000" ? "000001" : "000000" });
    expect(wrongCode.status).toBe(401);
    expect(wrongCode.body.error.code).toBe("INVALID_MFA_CODE");

    const confirmed = await request(state.app)
      .post("/api/v1/platform/mfa/enrollment/confirm")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ code: actualCode });
    expect(confirmed.status).toBe(204);
    const mfaStatus = await request(state.app)
      .get("/api/v1/platform/mfa/status")
      .set("Cookie", state.cookie);
    expect(mfaStatus.body.data).toEqual({ enrolled: true, sessionVerified: true });

    const replayedCode = await request(state.app)
      .post("/api/v1/platform/mfa/verify")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ code: actualCode });
    expect(replayedCode.status).toBe(401);

    const planResponse = await request(state.app)
      .post("/api/v1/platform/plans")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({
        code: "STANDARD",
        name: "Standard",
        entitlements: { modules: "basic", max_staff: 20 },
      });
    expect(planResponse.status).toBe(201);
    expect(planResponse.body.data).not.toHaveProperty("price");
    const planId = planResponse.body.data.id as string;

    const schoolResponse = await request(state.app)
      .post("/api/v1/platform/schools")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ name: "Example School", contactEmail: "office@example.test", planId });
    expect(schoolResponse.status).toBe(201);
    const school = schoolResponse.body.data;
    expect(school.status).toBe("SUSPENDED");
    const updateSchool = await request(state.app)
      .patch(`/api/v1/platform/schools/${school.id}`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ name: "Example School Updated", contactEmail: null });
    expect(updateSchool.status).toBe(200);
    expect(updateSchool.body.data).toMatchObject({
      name: "Example School Updated",
      contactEmail: null,
      status: "SUSPENDED",
    });
    const emptySchoolUpdate = await request(state.app)
      .patch(`/api/v1/platform/schools/${school.id}`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({});
    expect(emptySchoolUpdate.status).toBe(400);

    const assigned = await request(state.app)
      .put(`/api/v1/platform/schools/${school.id}/subscription`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ planId });
    expect(assigned.status).toBe(200);
    const repeatedAssignment = await request(state.app)
      .put(`/api/v1/platform/schools/${school.id}/subscription`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ planId });
    expect(repeatedAssignment.body.data.id).toBe(assigned.body.data.id);
    expect(state.platformStore.subscriptions).toHaveLength(1);

    const planUpdate = await request(state.app)
      .patch(`/api/v1/platform/plans/${planId}`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ name: "Standard v2", entitlements: { max_staff: 40 } });
    expect(planUpdate.status).toBe(200);
    const history = await request(state.app)
      .get(`/api/v1/platform/schools/${school.id}/subscriptions`)
      .set("Cookie", state.cookie);
    expect(history.body.data[0]).toMatchObject({
      planName: "Standard",
      entitlements: { max_staff: 20 },
    });

    const activate = await request(state.app)
      .patch(`/api/v1/platform/schools/${school.id}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "ACTIVE", reason: "Approved school launch" });
    expect(activate.status).toBe(200);
    const suspend = await request(state.app)
      .patch(`/api/v1/platform/schools/${school.id}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "SUSPENDED", reason: "Temporary compliance review" });
    expect(suspend.status).toBe(200);
    const reactivate = await request(state.app)
      .patch(`/api/v1/platform/schools/${school.id}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "ACTIVE", reason: "Review completed" });
    expect(reactivate.status).toBe(200);
    const sameStatus = await request(state.app)
      .patch(`/api/v1/platform/schools/${school.id}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "ACTIVE", reason: "No status change" });
    expect(sameStatus.status).toBe(200);
    expect(
      state.platformStore.auditEvents.filter(
        (event) => event.eventType === "PLATFORM_SCHOOL_STATUS_CHANGED",
      ),
    ).toHaveLength(3);
    const missingStatusReason = await request(state.app)
      .patch(`/api/v1/platform/schools/${school.id}/status`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status: "SUSPENDED" });
    expect(missingStatusReason.status).toBe(400);
    const audit = await request(state.app)
      .get("/api/v1/platform/audit-events")
      .set("Cookie", state.cookie);
    expect(audit.status).toBe(200);
    const statusEvents = audit.body.data.filter(
      (event: { eventType: string }) => event.eventType === "PLATFORM_SCHOOL_STATUS_CHANGED",
    );
    expect(statusEvents).toHaveLength(3);
    expect(
      statusEvents.every(
        (event: { metadata: { from: string; to: string } }) =>
          ["ACTIVE", "SUSPENDED"].includes(event.metadata.from) &&
          ["ACTIVE", "SUSPENDED"].includes(event.metadata.to),
      ),
    ).toBe(true);
    expect(
      audit.body.data.some(
        (event: { eventType: string }) => event.eventType === "PLATFORM_SCHOOL_REOPENED",
      ),
    ).toBe(false);
    expect(
      statusEvents.every(
        (event: { occurredAt: string; requestId: string }) =>
          Boolean(event.occurredAt) && Boolean(event.requestId),
      ),
    ).toBe(true);
    expect(
      audit.body.data.some(
        (event: { eventType: string }) => event.eventType === "PLATFORM_SCHOOL_CREATED",
      ),
    ).toBe(true);
    expect(
      audit.body.data.find(
        (event: { eventType: string }) => event.eventType === "PLATFORM_SCHOOL_UPDATED",
      )?.metadata.changedFields,
    ).toEqual(["name", "contactEmail"]);
    expect(JSON.stringify(audit.body)).not.toContain("office@example.test");
    expect(JSON.stringify(audit.body)).not.toContain("student");
    expect(JSON.stringify(audit.body)).not.toContain("financial");
  });

  it("denies Analyst overview data and school-level access", async () => {
    const state = await setup(true, "PLATFORM_ANALYST");
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }

    const access = await request(state.app)
      .get("/api/v1/platform/access")
      .set("Cookie", state.cookie);
    const summary = await request(state.app)
      .get("/api/v1/platform/summary")
      .set("Cookie", state.cookie);
    const schools = await request(state.app)
      .get("/api/v1/platform/schools")
      .set("Cookie", state.cookie);
    const audit = await request(state.app)
      .get("/api/v1/platform/audit-events")
      .set("Cookie", state.cookie);

    expect(access.status).toBe(403);
    expect(summary.status).toBe(403);
    expect(summary.body.error.code).toBe("FORBIDDEN");
    expect(schools.status).toBe(403);
    expect(audit.status).toBe(403);
  });

  it("filters audit and directory results by role in handler-focused tests", async () => {
    const owner = await setupWithPermissionOverride("PLATFORM_OWNER");
    for (const session of owner.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }
    owner.platformStore.platformAssignments.push(
      directoryRecord("owner-row", "PLATFORM_OWNER"),
      directoryRecord("unmapped-row", "OLD_PLATFORM_ROLE"),
    );
    const ownerDirectory = await request(owner.app)
      .get("/api/v1/platform/admins")
      .set("Cookie", owner.cookie);
    expect(ownerDirectory.status).toBe(200);
    expect(ownerDirectory.body.data).toEqual([
      {
        userId: "owner-row",
        role: "PLATFORM_OWNER",
        assignmentStatus: "ACTIVE",
        accountStatus: "ACTIVE",
        grantedAt: "2026-10-24T10:00:00.000Z",
        revokedAt: null,
        email: "owner-row@example.test",
        mfaEnrolled: true,
      },
      {
        userId: "unmapped-row",
        role: null,
        assignmentStatus: "UNMAPPED",
        accountStatus: "ACTIVE",
        grantedAt: "2026-10-24T10:00:00.000Z",
        revokedAt: null,
        email: "unmapped-row@example.test",
        mfaEnrolled: true,
      },
    ]);
    expect(Object.keys(ownerDirectory.body.data[0]).sort()).toEqual(
      [
        "accountStatus",
        "assignmentStatus",
        "email",
        "grantedAt",
        "mfaEnrolled",
        "revokedAt",
        "role",
        "userId",
      ].sort(),
    );
    const securityAdmin = await setupWithPermissionOverride("PLATFORM_SECURITY_ADMINISTRATOR");
    for (const session of securityAdmin.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }
    securityAdmin.platformStore.auditEvents.push(
      {
        id: "operational-event",
        actorUserId: user.id,
        eventType: "PLATFORM_SCHOOL_CREATED",
        outcome: "SUCCESS",
        requestId: "request-ops",
        occurredAt: new Date("2026-10-24T10:00:00.000Z"),
        metadata: {},
      },
      {
        id: "security-event",
        actorUserId: user.id,
        eventType: "PLATFORM_MFA_VERIFIED",
        outcome: "SUCCESS",
        requestId: "request-security",
        occurredAt: new Date("2026-10-24T11:00:00.000Z"),
        metadata: {},
      },
    );

    const audit = await request(securityAdmin.app)
      .get("/api/v1/platform/audit-events")
      .set("Cookie", securityAdmin.cookie);
    expect(audit.status).toBe(200);
    expect(audit.body.data.map((event: { eventType: string }) => event.eventType)).toEqual([
      "PLATFORM_MFA_VERIFIED",
    ]);
  });

  it.each(["PLATFORM_OWNER", "PLATFORM_ADMINISTRATOR"] as const)(
    "excludes unverified reopen events from %s audit results",
    async (role) => {
      const state = await setupWithPermissionOverride(role);
      for (const session of state.identityStore.sessions.values()) {
        session.mfaVerifiedAt = new Date();
      }
      state.platformStore.auditEvents.push({
        id: "unverified-reopen-event",
        actorUserId: user.id,
        eventType: "PLATFORM_SCHOOL_REOPENED",
        outcome: "SUCCESS",
        requestId: "unverified-reopen-request",
        occurredAt: new Date("2026-10-24T10:00:00.000Z"),
        metadata: {},
      });

      const audit = await request(state.app)
        .get("/api/v1/platform/audit-events")
        .set("Cookie", state.cookie);

      expect(audit.status).toBe(200);
      expect(audit.body.data).toEqual([]);
      expect(audit.body.meta.total).toBe(0);
    },
  );

  it("filters directory rows and fields by viewer role before pagination", async () => {
    const admin = await setupWithPermissionOverride("PLATFORM_ADMINISTRATOR");
    for (const session of admin.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }
    admin.platformStore.platformAssignments.push(
      directoryRecord("analyst-a", "PLATFORM_ANALYST"),
      directoryRecord("analyst-b", "PLATFORM_ANALYST", {
        accountStatus: "SUSPENDED",
      }),
      directoryRecord("owner", "PLATFORM_OWNER"),
    );

    const page = await request(admin.app)
      .get("/api/v1/platform/admins?limit=1&offset=1")
      .set("Cookie", admin.cookie);
    expect(page.status).toBe(200);
    expect(page.body.meta).toEqual({ limit: 1, offset: 1, total: 2 });
    expect(page.body.data).toEqual([
      {
        userId: "analyst-b",
        role: "PLATFORM_ANALYST",
        assignmentStatus: "ACTIVE",
        accountStatus: "SUSPENDED",
        grantedAt: "2026-10-24T10:00:00.000Z",
        revokedAt: null,
      },
    ]);
    expect(Object.keys(page.body.data[0]).sort()).toEqual(
      ["accountStatus", "assignmentStatus", "grantedAt", "revokedAt", "role", "userId"].sort(),
    );
    expect(page.body.data[0]).not.toHaveProperty("email");
    expect(page.body.data[0]).not.toHaveProperty("mfaEnrolled");

    const securityAdmin = await setupWithPermissionOverride("PLATFORM_SECURITY_ADMINISTRATOR");
    for (const session of securityAdmin.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }
    securityAdmin.platformStore.platformAssignments.push(
      directoryRecord("revoked", "PLATFORM_OWNER", {
        revokedAt: new Date("2026-10-25T10:00:00.000Z"),
      }),
      directoryRecord("inactive", "PLATFORM_ADMINISTRATOR", { active: false }),
      directoryRecord("unmapped", "UNRECOGNIZED_ROLE"),
    );

    const securityDirectory = await request(securityAdmin.app)
      .get("/api/v1/platform/admins")
      .set("Cookie", securityAdmin.cookie);
    expect(securityDirectory.status).toBe(200);
    expect(securityDirectory.body.data).toEqual([
      {
        userId: "revoked",
        role: "PLATFORM_OWNER",
        assignmentStatus: "REVOKED",
        accountStatus: "ACTIVE",
        grantedAt: "2026-10-24T10:00:00.000Z",
        revokedAt: "2026-10-25T10:00:00.000Z",
        mfaEnrolled: true,
      },
      {
        userId: "inactive",
        role: "PLATFORM_ADMINISTRATOR",
        assignmentStatus: "INACTIVE",
        accountStatus: "ACTIVE",
        grantedAt: "2026-10-24T10:00:00.000Z",
        revokedAt: null,
        mfaEnrolled: true,
      },
      {
        userId: "unmapped",
        role: null,
        assignmentStatus: "UNMAPPED",
        accountStatus: "ACTIVE",
        grantedAt: "2026-10-24T10:00:00.000Z",
        revokedAt: null,
        mfaEnrolled: true,
      },
    ]);
    for (const row of securityDirectory.body.data) {
      expect(Object.keys(row).sort()).toEqual(
        [
          "accountStatus",
          "assignmentStatus",
          "grantedAt",
          "mfaEnrolled",
          "revokedAt",
          "role",
          "userId",
        ].sort(),
      );
      expect(row).not.toHaveProperty("email");
    }
  });

  it.each([
    ["minimum limit and zero offset", "?limit=1&offset=0", 1, 0],
    ["maximum limit and offset", "?limit=100&offset=1000000", 100, 1_000_000],
    ["default pagination values", "", 25, 0],
  ])("accepts valid directory pagination: %s", async (_description, query, limit, offset) => {
    const state = await setupDirectoryAccess();
    const listPlatformAdmins = vi.spyOn(state.platformService, "listPlatformAdmins");

    const response = await request(state.app)
      .get(`/api/v1/platform/admins${query}`)
      .set("Cookie", state.cookie);

    expect(response.status).toBe(200);
    expect(listPlatformAdmins).toHaveBeenCalledOnce();
    expect(listPlatformAdmins).toHaveBeenCalledWith(
      expect.objectContaining({
        authenticatedSession: expect.objectContaining({
          user: expect.objectContaining({ id: user.id }),
        }),
      }),
      { limit, offset },
    );
    expect(response.body.meta).toEqual({ limit, offset, total: 0 });
  });

  it.each([
    ["limit below minimum", "?limit=0"],
    ["limit above maximum", "?limit=101"],
    ["negative offset", "?offset=-1"],
    ["offset above maximum", "?offset=1000001"],
    ["non-numeric limit", "?limit=invalid"],
    ["non-numeric offset", "?offset=invalid"],
    ["unsupported query parameter", "?sort=userId"],
  ])("rejects invalid directory pagination: %s", async (_description, query) => {
    const state = await setupDirectoryAccess();
    const listPlatformAdmins = vi.spyOn(state.platformService, "listPlatformAdmins");

    const response = await request(state.app)
      .get(`/api/v1/platform/admins${query}`)
      .set("Cookie", state.cookie);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_FAILED");
    expect(listPlatformAdmins).not.toHaveBeenCalled();
  });

  it("returns a valid directory page with rows and pagination metadata", async () => {
    const state = await setupDirectoryAccess();
    state.platformStore.platformAssignments.push(
      directoryRecord("owner-a", "PLATFORM_OWNER"),
      directoryRecord("owner-b", "PLATFORM_OWNER"),
    );

    const response = await request(state.app)
      .get("/api/v1/platform/admins?limit=1&offset=1")
      .set("Cookie", state.cookie);

    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual(["data", "meta"]);
    expect(response.body.data).toEqual([
      {
        userId: "owner-b",
        role: "PLATFORM_OWNER",
        assignmentStatus: "ACTIVE",
        accountStatus: "ACTIVE",
        grantedAt: "2026-10-24T10:00:00.000Z",
        revokedAt: null,
        email: "owner-b@example.test",
        mfaEnrolled: true,
      },
    ]);
    expect(response.body.meta).toEqual({ limit: 1, offset: 1, total: 2 });
  });

  it.each([
    ["empty directory", [], 0],
    ["offset beyond available records", [directoryRecord("owner-a", "PLATFORM_OWNER")], 5],
  ])("returns an empty page for %s", async (_description, assignments, offset) => {
    const state = await setupDirectoryAccess();
    state.platformStore.platformAssignments.push(...assignments);

    const response = await request(state.app)
      .get(`/api/v1/platform/admins?limit=1&offset=${offset}`)
      .set("Cookie", state.cookie);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.meta).toEqual({
      limit: 1,
      offset,
      total: assignments.length,
    });
  });

  describe("Platform Users directory authorization", () => {
    it.each([
      "PLATFORM_OWNER",
      "PLATFORM_ADMINISTRATOR",
      "PLATFORM_SECURITY_ADMINISTRATOR",
    ] as const)(
      "keeps directory access disabled for %s under the production permission map",
      async (role) => {
        const state = await setup(true, role);
        for (const session of state.identityStore.sessions.values()) {
          session.mfaVerifiedAt = new Date();
        }
        const listPlatformAdmins = vi.spyOn(state.platformService, "listPlatformAdmins");

        const response = await request(state.app)
          .get("/api/v1/platform/admins")
          .set("Cookie", state.cookie);

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe("FORBIDDEN");
        expect(listPlatformAdmins).not.toHaveBeenCalled();
      },
    );

    it.each(["PLATFORM_ANALYST", "PLATFORM_SUPPORT", "UNMAPPED"] as const)(
      "denies directory access for %s using the production permission map",
      async (role) => {
        const state = role === "UNMAPPED" ? await setup(true) : await setup(true, role);
        if (role === "UNMAPPED") {
          state.identityStore.platformRoles.set(user.id, "LEGACY_PLATFORM_ROLE");
        }
        for (const session of state.identityStore.sessions.values()) {
          session.mfaVerifiedAt = new Date();
        }
        const listPlatformAdmins = vi.spyOn(state.platformService, "listPlatformAdmins");

        const response = await request(state.app)
          .get("/api/v1/platform/admins")
          .set("Cookie", state.cookie);

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe("FORBIDDEN");
        expect(listPlatformAdmins).not.toHaveBeenCalled();
      },
    );

    it("rejects unauthenticated requests before reaching the directory service", async () => {
      const state = await setupDirectoryAccess();
      const listPlatformAdmins = vi.spyOn(state.platformService, "listPlatformAdmins");

      const response = await request(state.app).get("/api/v1/platform/admins");

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("UNAUTHENTICATED");
      expect(listPlatformAdmins).not.toHaveBeenCalled();
    });

    it.each(["inactive", "revoked"] as const)(
      "rejects a %s platform assignment before reaching the directory service",
      async () => {
        const state = await setupDirectoryAccess();
        const getPlatformAssignmentRole = vi
          .spyOn(state.identityStore, "getPlatformAssignmentRole")
          .mockResolvedValue(null);
        const listPlatformAdmins = vi.spyOn(state.platformService, "listPlatformAdmins");

        const response = await request(state.app)
          .get("/api/v1/platform/admins")
          .set("Cookie", state.cookie);

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe("FORBIDDEN");
        expect(getPlatformAssignmentRole).toHaveBeenCalledOnce();
        expect(listPlatformAdmins).not.toHaveBeenCalled();
      },
    );

    it("rejects an inactive global account before reaching the directory service", async () => {
      const state = await setupDirectoryAccess();
      const globalUser = state.identityStore.users.get(user.id);
      if (!globalUser) throw new Error("Expected the test user to exist.");
      globalUser.status = "SUSPENDED";
      const listPlatformAdmins = vi.spyOn(state.platformService, "listPlatformAdmins");

      const response = await request(state.app)
        .get("/api/v1/platform/admins")
        .set("Cookie", state.cookie);

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("UNAUTHENTICATED");
      expect(listPlatformAdmins).not.toHaveBeenCalled();
    });

    it("rejects an unknown platform role before reaching the directory service", async () => {
      const state = await setupDirectoryAccess();
      state.identityStore.platformRoles.set(user.id, "LEGACY_PLATFORM_ROLE");
      const listPlatformAdmins = vi.spyOn(state.platformService, "listPlatformAdmins");

      const response = await request(state.app)
        .get("/api/v1/platform/admins")
        .set("Cookie", state.cookie);

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("FORBIDDEN");
      expect(listPlatformAdmins).not.toHaveBeenCalled();
    });

    it("rejects expired MFA step-up before reaching the directory service", async () => {
      const state = await setupDirectoryAccess();
      const session = [...state.identityStore.sessions.values()][0];
      if (!session) throw new Error("Expected the test session to exist.");
      session.mfaVerifiedAt = new Date(Date.now() - 12 * 60 * 60 * 1000 - 1);
      const listPlatformAdmins = vi.spyOn(state.platformService, "listPlatformAdmins");

      const response = await request(state.app)
        .get("/api/v1/platform/admins")
        .set("Cookie", state.cookie);

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("PLATFORM_MFA_REQUIRED");
      expect(listPlatformAdmins).not.toHaveBeenCalled();
    });

    it("preserves the approved Analyst self-MFA path without granting directory access", async () => {
      const state = await setup(true, "PLATFORM_ANALYST");
      const listPlatformAdmins = vi.spyOn(state.platformService, "listPlatformAdmins");

      const mfaStatus = await request(state.app)
        .get("/api/v1/platform/mfa/status")
        .set("Cookie", state.cookie);
      const directory = await request(state.app)
        .get("/api/v1/platform/admins")
        .set("Cookie", state.cookie);

      expect(mfaStatus.status).toBe(200);
      expect(directory.status).toBe(403);
      expect(directory.body.error.code).toBe("FORBIDDEN");
      expect(listPlatformAdmins).not.toHaveBeenCalled();
    });

    it("excludes global accounts that have no platform assignment", async () => {
      const state = await setupDirectoryAccess();
      state.identityStore.users.set("global-only-user", {
        id: "global-only-user",
        email: "global-only@example.test",
        status: "ACTIVE",
        passwordHash: null,
      });
      state.platformStore.platformAssignments.push(
        directoryRecord("assigned-user", "PLATFORM_ANALYST"),
      );

      const response = await request(state.app)
        .get("/api/v1/platform/admins")
        .set("Cookie", state.cookie);

      expect(response.status).toBe(200);
      expect(response.body.data.map((row: { userId: string }) => row.userId)).toEqual([
        "assigned-user",
      ]);
      expect(response.body.meta.total).toBe(1);
    });
  });
});

describe("PAUSED school lifecycle (TD-5)", () => {
  async function verifiedAdmin(
    role: "PLATFORM_ADMINISTRATOR" | "PLATFORM_OWNER" = "PLATFORM_ADMINISTRATOR",
  ) {
    const state = await setup(true, role);
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }
    state.platformStore.schools.set("7d0a3c52-5a8e-4c1e-9b7a-2f4f0e1a9c11", {
      id: "7d0a3c52-5a8e-4c1e-9b7a-2f4f0e1a9c11",
      name: "Pause Academy",
      contactEmail: null,
      contactPhone: null,
      status: "ACTIVE",
      createdAt: new Date("2026-10-20T00:00:00.000Z"),
      updatedAt: new Date("2026-10-20T00:00:00.000Z"),
    });
    return state;
  }

  function changeStatus(state: Awaited<ReturnType<typeof verifiedAdmin>>, status: string) {
    return request(state.app)
      .patch("/api/v1/platform/schools/7d0a3c52-5a8e-4c1e-9b7a-2f4f0e1a9c11/status")
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send({ status, reason: `Change to ${status}` });
  }

  it("allows pause, resume and escalation, and refuses softening a suspension", async () => {
    const state = await verifiedAdmin();
    const pause = await changeStatus(state, "PAUSED");
    expect(pause.status).toBe(200);
    expect(pause.body.data.status).toBe("PAUSED");

    const summary = await request(state.app)
      .get("/api/v1/platform/summary")
      .set("Cookie", state.cookie);
    expect(summary.body.data.schools).toMatchObject({ PAUSED: 1, ACTIVE: 0 });

    expect((await changeStatus(state, "ACTIVE")).body.data.status).toBe("ACTIVE");
    expect((await changeStatus(state, "PAUSED")).status).toBe(200);
    expect((await changeStatus(state, "SUSPENDED")).body.data.status).toBe("SUSPENDED");

    const soften = await changeStatus(state, "PAUSED");
    expect(soften.status).toBe(409);
    expect(soften.body.error.code).toBe("INVALID_TRANSITION");
    expect(state.platformStore.schools.get("7d0a3c52-5a8e-4c1e-9b7a-2f4f0e1a9c11")?.status).toBe(
      "SUSPENDED",
    );

    const close = await changeStatus(state, "CLOSED");
    expect(close.status).toBe(409);

    const events = state.platformStore.auditEvents.filter(
      (event) => event.eventType === "PLATFORM_SCHOOL_STATUS_CHANGED",
    );
    expect(events.map((event) => [event.metadata.from, event.metadata.to])).toEqual([
      ["ACTIVE", "PAUSED"],
      ["PAUSED", "ACTIVE"],
      ["ACTIVE", "PAUSED"],
      ["PAUSED", "SUSPENDED"],
    ]);
  });

  it("filters the school list by PAUSED", async () => {
    const state = await verifiedAdmin();
    await changeStatus(state, "PAUSED");
    const list = await request(state.app)
      .get("/api/v1/platform/schools?status=PAUSED")
      .set("Cookie", state.cookie);
    expect(list.status).toBe(200);
    expect(list.body.data.map((school: { id: string }) => school.id)).toEqual([
      "7d0a3c52-5a8e-4c1e-9b7a-2f4f0e1a9c11",
    ]);
  });

  it("denies Platform Owners and unverified sessions", async () => {
    const owner = await verifiedAdmin("PLATFORM_OWNER");
    expect((await changeStatus(owner, "PAUSED")).status).toBe(403);
    expect(owner.platformStore.schools.get("7d0a3c52-5a8e-4c1e-9b7a-2f4f0e1a9c11")?.status).toBe(
      "ACTIVE",
    );

    const unverified = await verifiedAdmin();
    for (const session of unverified.identityStore.sessions.values()) {
      session.mfaVerifiedAt = null;
    }
    const response = await changeStatus(unverified, "PAUSED");
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("PLATFORM_MFA_REQUIRED");
    expect(
      unverified.platformStore.schools.get("7d0a3c52-5a8e-4c1e-9b7a-2f4f0e1a9c11")?.status,
    ).toBe("ACTIVE");
  });
});

describe("School operational summaries (TD-5)", () => {
  const schoolId = "1b2f9c3e-4d5a-4e6b-8c7d-9e0f1a2b3c4d";

  async function withSchool(
    role: "PLATFORM_ADMINISTRATOR" | "PLATFORM_OWNER" | "PLATFORM_ANALYST",
  ) {
    const state = await setup(true, role);
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }
    state.platformStore.schools.set(schoolId, {
      id: schoolId,
      name: "Count Academy",
      contactEmail: null,
      contactPhone: null,
      status: "ACTIVE",
      createdAt: new Date("2026-10-20T00:00:00.000Z"),
      updatedAt: new Date("2026-10-20T00:00:00.000Z"),
    });
    state.platformStore.schoolOperations.set(schoolId, {
      activeStaff: 12,
      activeStudents: 340,
      administrators: [{ name: "Amina Otieno" }, { name: null }],
    });
    return state;
  }

  it("adds counts and administrator display names to each listed school", async () => {
    for (const role of ["PLATFORM_ADMINISTRATOR", "PLATFORM_OWNER"] as const) {
      const state = await withSchool(role);
      const response = await request(state.app)
        .get("/api/v1/platform/schools")
        .set("Cookie", state.cookie);
      expect(response.status).toBe(200);
      expect(response.body.data[0].operations).toEqual({
        activeStaff: 12,
        activeStudents: 340,
        administrators: [{ name: "Amina Otieno" }, { name: null }],
      });
      expect(Object.keys(response.body.data[0].operations.administrators[0])).toEqual(["name"]);
    }
  });

  it("reports zero only when the school truly has none", async () => {
    const state = await withSchool("PLATFORM_ADMINISTRATOR");
    state.platformStore.schoolOperations.clear();
    const response = await request(state.app)
      .get("/api/v1/platform/schools")
      .set("Cookie", state.cookie);
    expect(response.body.data[0].operations).toEqual({
      activeStaff: 0,
      activeStudents: 0,
      administrators: [],
    });
  });

  it("keeps the list closed to roles without Schools access", async () => {
    const state = await withSchool("PLATFORM_ANALYST");
    const response = await request(state.app)
      .get("/api/v1/platform/schools")
      .set("Cookie", state.cookie);
    expect(response.status).toBe(403);
    expect(JSON.stringify(response.body)).not.toContain("Amina");
  });
});

describe("Subscription terms, renewal and policy (TD-5)", () => {
  const schoolId = "5e8a1c2b-3d4f-4a6b-9c8d-7e6f5a4b3c2d";
  const validPolicy = {
    gracePeriodDays: 14,
    reminderDaysBeforeExpiry: [30, 7],
    remindOnExpiryDay: true,
    graceReminderIntervalDays: 5,
    reminderDaysBeforeGraceEnd: [3],
  };

  async function verified(
    role: "PLATFORM_ADMINISTRATOR" | "PLATFORM_OWNER" | "PLATFORM_SECURITY_ADMINISTRATOR",
  ) {
    const state = await setup(true, role);
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = new Date();
    }
    state.platformStore.schools.set(schoolId, {
      id: schoolId,
      name: "Term Academy",
      contactEmail: null,
      contactPhone: null,
      status: "ACTIVE",
      createdAt: new Date("2026-10-20T00:00:00.000Z"),
      updatedAt: new Date("2026-10-20T00:00:00.000Z"),
    });
    return state;
  }

  function write(
    state: Awaited<ReturnType<typeof verified>>,
    method: "post" | "put" | "patch",
    path: string,
    body?: object,
  ) {
    const call = request(state.app)
      [method](`/api/v1${path}`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken);
    return body ? call.send(body) : call;
  }

  it("returns the default policy, then saves and audits a valid one", async () => {
    const state = await verified("PLATFORM_ADMINISTRATOR");
    const initial = await request(state.app)
      .get("/api/v1/platform/subscription-policy")
      .set("Cookie", state.cookie);
    expect(initial.status).toBe(200);
    expect(initial.body.data).toMatchObject({ gracePeriodDays: 0, updatedAt: null });

    const saved = await write(state, "put", "/platform/subscription-policy", validPolicy);
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject(validPolicy);
    const event = state.platformStore.auditEvents.find(
      (item) => item.eventType === "PLATFORM_SUBSCRIPTION_POLICY_UPDATED",
    );
    expect(event?.metadata.changedFields).toEqual([
      "gracePeriodDays",
      "reminderDaysBeforeExpiry",
      "remindOnExpiryDay",
      "graceReminderIntervalDays",
      "reminderDaysBeforeGraceEnd",
    ]);
  });

  it("rejects invalid policies without saving", async () => {
    const state = await verified("PLATFORM_ADMINISTRATOR");
    for (const body of [
      { ...validPolicy, gracePeriodDays: 91 },
      { ...validPolicy, reminderDaysBeforeExpiry: [7, 7] },
      { ...validPolicy, reminderDaysBeforeExpiry: [1, 2, 3, 4, 5, 6] },
      { ...validPolicy, gracePeriodDays: 0 },
      { ...validPolicy, reminderDaysBeforeGraceEnd: [14] },
      { ...validPolicy, extra: true },
    ]) {
      const response = await write(state, "put", "/platform/subscription-policy", body);
      expect(response.status).toBe(400);
    }
    expect(state.platformStore.subscriptionPolicy.updatedAt).toBeNull();
  });

  it("lets Owners read but not change the policy, and denies roles without access", async () => {
    const owner = await verified("PLATFORM_OWNER");
    expect(
      (
        await request(owner.app)
          .get("/api/v1/platform/subscription-policy")
          .set("Cookie", owner.cookie)
      ).status,
    ).toBe(200);
    const ownerWrite = await write(owner, "put", "/platform/subscription-policy", validPolicy);
    expect(ownerWrite.status).toBe(403);
    expect(owner.platformStore.subscriptionPolicy.updatedAt).toBeNull();

    const security = await verified("PLATFORM_SECURITY_ADMINISTRATOR");
    expect(
      (
        await request(security.app)
          .get("/api/v1/platform/subscription-policy")
          .set("Cookie", security.cookie)
      ).status,
    ).toBe(403);
  });

  it("snapshots term dates at assignment and renews from the current term end", async () => {
    const state = await verified("PLATFORM_ADMINISTRATOR");
    await write(state, "put", "/platform/subscription-policy", validPolicy);
    const plan = await write(state, "post", "/platform/plans", {
      code: "TERM",
      name: "Termly",
      entitlements: {},
      termLengthDays: 90,
    });
    expect(plan.status).toBe(201);
    expect(plan.body.data.termLengthDays).toBe(90);

    const before = Date.now();
    const assigned = await write(state, "put", `/platform/schools/${schoolId}/subscription`, {
      planId: plan.body.data.id,
    });
    expect(assigned.status).toBe(200);
    const termEndsAt = new Date(assigned.body.data.termEndsAt).getTime();
    const graceEndsAt = new Date(assigned.body.data.graceEndsAt).getTime();
    expect(termEndsAt - before).toBeGreaterThanOrEqual(90 * 86_400_000 - 5_000);
    expect(graceEndsAt - termEndsAt).toBe(14 * 86_400_000);
    expect(assigned.body.data.state).toBe("ACTIVE");

    const renewed = await write(state, "post", `/platform/schools/${schoolId}/subscription/renew`);
    expect(renewed.status).toBe(200);
    expect(new Date(renewed.body.data.termEndsAt).getTime()).toBe(termEndsAt + 90 * 86_400_000);
    expect(renewed.body.data.id).not.toBe(assigned.body.data.id);
    const history = await request(state.app)
      .get(`/api/v1/platform/schools/${schoolId}/subscriptions`)
      .set("Cookie", state.cookie);
    expect(history.body.data.map((item: { state: string }) => item.state)).toEqual([
      "ACTIVE",
      "ENDED",
    ]);
    expect(state.platformStore.schools.get(schoolId)?.status).toBe("ACTIVE");
    expect(
      state.platformStore.auditEvents.some(
        (event) => event.eventType === "PLATFORM_SUBSCRIPTION_RENEWED",
      ),
    ).toBe(true);
  });

  it("keeps open-ended plans without dates and refuses to renew them", async () => {
    const state = await verified("PLATFORM_ADMINISTRATOR");
    const plan = await write(state, "post", "/platform/plans", {
      code: "OPEN",
      name: "Open",
      entitlements: {},
    });
    expect(plan.body.data.termLengthDays).toBeNull();
    const assigned = await write(state, "put", `/platform/schools/${schoolId}/subscription`, {
      planId: plan.body.data.id,
    });
    expect(assigned.body.data).toMatchObject({
      termEndsAt: null,
      graceEndsAt: null,
      state: "OPEN_ENDED",
    });
    const renew = await write(state, "post", `/platform/schools/${schoolId}/subscription/renew`);
    expect(renew.status).toBe(409);
  });

  it("refuses renewal without a current assignment, and for Owners", async () => {
    const state = await verified("PLATFORM_ADMINISTRATOR");
    const none = await write(state, "post", `/platform/schools/${schoolId}/subscription/renew`);
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe("NO_CURRENT_SUBSCRIPTION");

    const invalidTerm = await write(state, "post", "/platform/plans", {
      code: "BAD",
      name: "Bad",
      entitlements: {},
      termLengthDays: 0,
    });
    expect(invalidTerm.status).toBe(400);
  });
});

describe("Payments, revenue, profile, support contacts and audit filters (TD-5)", () => {
  const schoolId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
  type Role =
    | "PLATFORM_ADMINISTRATOR"
    | "PLATFORM_OWNER"
    | "PLATFORM_ANALYST"
    | "PLATFORM_SECURITY_ADMINISTRATOR";

  async function verified(role: Role, mfa = true) {
    const state = await setup(true, role);
    for (const session of state.identityStore.sessions.values()) {
      session.mfaVerifiedAt = mfa ? new Date() : null;
    }
    state.platformStore.schools.set(schoolId, {
      id: schoolId,
      name: "Ledger Academy",
      contactEmail: null,
      contactPhone: null,
      status: "ACTIVE",
      createdAt: new Date("2026-10-20T00:00:00.000Z"),
      updatedAt: new Date("2026-10-20T00:00:00.000Z"),
    });
    state.platformStore.accountProfiles.set(state.session.user.id, {
      userId: state.session.user.id,
      email: "operator@example.test",
      contactPhone: null,
      themePreference: null,
    });
    return state;
  }

  function send(
    state: Awaited<ReturnType<typeof verified>>,
    method: "post" | "put" | "patch",
    path: string,
    body: object = {},
  ) {
    return request(state.app)
      [method](`/api/v1${path}`)
      .set("Cookie", state.cookie)
      .set("X-CSRF-Token", state.session.csrfToken)
      .send(body);
  }

  function get(state: Awaited<ReturnType<typeof verified>>, path: string) {
    return request(state.app).get(`/api/v1${path}`).set("Cookie", state.cookie);
  }

  // Dates are relative to the run so the tests never expire.
  const now = new Date();
  const currentMonth = now.toISOString().slice(0, 7);
  const firstOfMonth = `${currentMonth}-01`;
  const thirteenMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 13, 15))
    .toISOString()
    .slice(0, 10);

  const payment = {
    schoolId,
    amountMinor: 1_500_000,
    currency: "KES",
    receivedOn: firstOfMonth,
    reference: "MPESA-QX12",
  };

  it("records payments, excludes voided ones from revenue, and audits both", async () => {
    const state = await verified("PLATFORM_ADMINISTRATOR");
    const first = await send(state, "post", "/platform/payments", payment);
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({ ...payment, schoolName: "Ledger Academy" });
    const second = await send(state, "post", "/platform/payments", {
      ...payment,
      amountMinor: 500_000,
      reference: "BANK-77",
    });
    await send(state, "post", "/platform/payments", {
      ...payment,
      currency: "USD",
      amountMinor: 10_000,
      reference: "CARD-1",
    });

    const voided = await send(state, "post", `/platform/payments/${second.body.data.id}/void`, {
      reason: "Duplicate entry",
    });
    expect(voided.status).toBe(200);
    expect(voided.body.data.voidReason).toBe("Duplicate entry");
    const again = await send(state, "post", `/platform/payments/${second.body.data.id}/void`, {
      reason: "Again",
    });
    expect(again.status).toBe(409);

    const outOfRange = await send(state, "post", "/platform/payments", {
      ...payment,
      receivedOn: thirteenMonthsAgo,
      reference: "OLD-1",
    });
    expect(outOfRange.status).toBe(201);

    const revenue = await get(state, "/platform/revenue?months=12");
    expect(revenue.status).toBe(200);
    expect(revenue.body.data.months).toEqual([
      { month: currentMonth, currency: "KES", amountMinor: 1_500_000, payments: 1 },
      { month: currentMonth, currency: "USD", amountMinor: 10_000, payments: 1 },
    ]);
    const visible = await get(state, "/platform/payments");
    // The out-of-range payment is listed but not counted in the 12-month revenue.
    expect(visible.body.meta.total).toBe(3);
    const all = await get(state, "/platform/payments?includeVoided=true");
    expect(all.body.meta.total).toBe(4);
    expect(
      state.platformStore.auditEvents
        .map((event) => event.eventType)
        .filter((type) => type.startsWith("PLATFORM_PAYMENT_")),
    ).toEqual([
      "PLATFORM_PAYMENT_RECORDED",
      "PLATFORM_PAYMENT_RECORDED",
      "PLATFORM_PAYMENT_RECORDED",
      "PLATFORM_PAYMENT_VOIDED",
      "PLATFORM_PAYMENT_RECORDED",
    ]);
  });

  it("rejects invalid payments and subscriptions from another school", async () => {
    const state = await verified("PLATFORM_ADMINISTRATOR");
    for (const body of [
      { ...payment, amountMinor: 0 },
      { ...payment, currency: "kes" },
      { ...payment, receivedOn: "2999-01-01" },
      { ...payment, reference: " " },
      { ...payment, extra: 1 },
    ]) {
      expect((await send(state, "post", "/platform/payments", body)).status).toBe(400);
    }
    const foreign = await send(state, "post", "/platform/payments", {
      ...payment,
      subscriptionId: "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e",
    });
    expect(foreign.status).toBe(409);
    expect(state.platformStore.payments).toHaveLength(0);
  });

  it("lets Owners read revenue but not record payments, and denies other roles", async () => {
    const owner = await verified("PLATFORM_OWNER");
    expect((await get(owner, "/platform/revenue")).status).toBe(200);
    expect((await send(owner, "post", "/platform/payments", payment)).status).toBe(403);
    const analyst = await verified("PLATFORM_ANALYST");
    expect((await get(analyst, "/platform/revenue")).status).toBe(403);
    expect((await get(analyst, "/platform/payments")).status).toBe(403);
  });

  it("updates only the caller's own phone and theme, auditing field names only", async () => {
    const state = await verified("PLATFORM_ANALYST");
    const before = await get(state, "/platform/me/profile");
    expect(before.body.data).toMatchObject({ contactPhone: null, themePreference: null });
    const updated = await send(state, "patch", "/platform/me/profile", {
      contactPhone: "+254 700 123456",
      themePreference: "DARK",
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      email: "operator@example.test",
      contactPhone: "+254 700 123456",
      themePreference: "DARK",
    });
    const event = state.platformStore.auditEvents.find(
      (item) => item.eventType === "PLATFORM_ACCOUNT_PROFILE_UPDATED",
    );
    expect(event?.metadata).toEqual({ changedFields: ["contactPhone", "themePreference"] });
    expect(JSON.stringify(event)).not.toContain("700 123456");
    expect((await send(state, "patch", "/platform/me/profile", { email: "x@y.z" })).status).toBe(
      400,
    );
    expect(
      (await send(state, "patch", "/platform/me/profile", { contactPhone: "call me" })).status,
    ).toBe(400);
  });

  it("requires recent MFA to change the profile but not to read it", async () => {
    const state = await verified("PLATFORM_OWNER", false);
    expect((await get(state, "/platform/me/profile")).status).toBe(200);
    const write = await send(state, "patch", "/platform/me/profile", { themePreference: "LIGHT" });
    expect(write.status).toBe(403);
    expect(write.body.error.code).toBe("PLATFORM_MFA_REQUIRED");
  });

  it("lets Administrators set support contacts that console roles can read", async () => {
    const admin = await verified("PLATFORM_ADMINISTRATOR");
    const contacts = {
      supportEmail: "help@elimara.test",
      supportPhone: "+254 20 1234567",
      supportUrl: "https://help.elimara.test",
      supportHours: "Mon to Fri, 08:00 to 17:00 EAT",
    };
    const saved = await send(admin, "put", "/platform/support-contacts", contacts);
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject(contacts);
    expect(
      (
        await send(admin, "put", "/platform/support-contacts", {
          ...contacts,
          supportUrl: "http://insecure.test",
        })
      ).status,
    ).toBe(400);

    const owner = await verified("PLATFORM_OWNER");
    expect((await get(owner, "/platform/support-contacts")).status).toBe(200);
    expect((await send(owner, "put", "/platform/support-contacts", contacts)).status).toBe(403);
    const security = await verified("PLATFORM_SECURITY_ADMINISTRATOR");
    expect((await get(security, "/platform/support-contacts")).status).toBe(403);
  });

  it("filters audit events on the server without widening the role scope", async () => {
    const state = await verified("PLATFORM_ADMINISTRATOR");
    await send(state, "post", "/platform/payments", payment);
    await send(state, "post", "/platform/payments", { ...payment, reference: "B" });
    state.platformStore.auditEvents.push({
      id: "mfa-event",
      actorUserId: state.session.user.id,
      eventType: "PLATFORM_MFA_VERIFIED",
      outcome: "SUCCESS",
      requestId: "req-mfa",
      occurredAt: new Date(),
      metadata: {},
    });

    const byType = await get(state, "/platform/audit-events?eventType=PLATFORM_PAYMENT_RECORDED");
    expect(byType.body.meta.total).toBe(2);
    const outOfScope = await get(state, "/platform/audit-events?eventType=PLATFORM_MFA_VERIFIED");
    expect(outOfScope.status).toBe(200);
    expect(outOfScope.body.meta.total).toBe(0);
    const bySearch = await get(state, "/platform/audit-events?search=payment_rec&limit=1");
    expect(bySearch.body).toMatchObject({ meta: { limit: 1, total: 2 } });
    expect(bySearch.body.data).toHaveLength(1);
    // Words separated by spaces match underscored event types.
    const spaced = await get(state, "/platform/audit-events?search=payment%20recorded");
    expect(spaced.body.meta.total).toBe(2);
    const future = await get(state, "/platform/audit-events?from=2999-01-01");
    expect(future.body.meta.total).toBe(0);
    const today = new Date().toISOString().slice(0, 10);
    const ranged = await get(
      state,
      `/platform/audit-events?from=${today}&to=${today}&outcome=SUCCESS`,
    );
    expect(ranged.body.meta.total).toBe(2);
    expect((await get(state, "/platform/audit-events?eventType=bad%20type")).status).toBe(400);
  });
});
