import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { createMockPrismaForPortalTests } from "../portal-entitlements/test-support/mock-prisma-for-portal-tests.js";
import { ParentService } from "./parent-service.js";
import { FakeParentStore } from "./test-support/fake-parent-store.js";

const config = parseEnvironment({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
});

const schoolId = "f7c03023-6909-4ca9-81d7-b7e9e66b4ca5";
const otherSchoolId = "a0abdb4a-0b26-47a8-9bd7-0dc77b34e300";
const parentUserId = "user-parent-1";
const childId = "c8f39970-1361-419b-a01b-90f75e2db812";

const hasher: PasswordHasher = {
  hash: async (password) => `hash:${password}`,
  verify: async (hash, password) => hash === `hash:${password}`,
};

function setup(permissions: string[], fakeStore: FakeParentStore) {
  const identityStore = new FakeIdentityStore();
  identityStore.users.set(parentUserId, {
    id: parentUserId,
    email: "parent@school.test",
    passwordHash: "hash:Password123!",
    status: "ACTIVE",
  });
  identityStore.schools.set(schoolId, {
    userId: parentUserId,
    access: { id: schoolId, name: "Elimara Academy", permissions },
  });
  identityStore.schools.set(otherSchoolId, {
    userId: parentUserId,
    access: { id: otherSchoolId, name: "Other Academy", permissions },
  });

  const authService = new AuthService(identityStore, hasher, config);
  const parentService = new ParentService(fakeStore);
  const app = createApp(config, {
    authService,
    parentService,
    prisma: createMockPrismaForPortalTests(),
    checkDatabase: async () => {},
  });

  return { app, identityStore };
}

async function login(app: ReturnType<typeof createApp>) {
  const agent = request.agent(app);
  const response = await agent.post("/api/v1/auth/login").send({
    email: "parent@school.test",
    password: "Password123!",
  });
  const csrfCookie = (response.headers["set-cookie"] as string[]).find((cookie) =>
    cookie.startsWith(`${config.CSRF_COOKIE_NAME}=`),
  );
  if (!csrfCookie) throw new Error("Login response did not set a CSRF cookie.");
  const csrfToken = csrfCookie.split(";")[0]?.split("=")[1];
  if (!csrfToken) throw new Error("Login response did not set a CSRF token.");
  return { agent, csrfToken };
}

describe("ParentRouter", () => {
  it("requires authentication for parent endpoints", async () => {
    const fakeStore = new FakeParentStore();
    const { app } = setup(["portal.children.read"], fakeStore);

    expect((await request(app).get(`/api/v1/schools/${schoolId}/me/children`)).status).toBe(401);
    expect(
      (await request(app).get(`/api/v1/schools/${schoolId}/me/children/${childId}/fee-balance`)).status,
    ).toBe(401);
    expect(
      (await request(app).get(`/api/v1/schools/${schoolId}/me/children/${childId}/attendance`)).status,
    ).toBe(401);
  });

  it("forbids access if portal.children.read permission is missing", async () => {
    const fakeStore = new FakeParentStore();
    const { app } = setup([], fakeStore);
    const { agent } = await login(app);

    expect((await agent.get(`/api/v1/schools/${schoolId}/me/children`)).status).toBe(403);
    expect(
      (await agent.get(`/api/v1/schools/${schoolId}/me/children/${childId}/fee-balance`)).status,
    ).toBe(403);
    expect(
      (await agent.get(`/api/v1/schools/${schoolId}/me/children/${childId}/attendance`)).status,
    ).toBe(403);
  });

  it("returns linked children for authenticated parent with permission", async () => {
    const fakeStore = new FakeParentStore();
    const mockChildren = [
      {
        id: childId,
        admissionNumber: "ADM-001",
        givenName: "Brian",
        middleName: null,
        familyName: "Rotich",
        status: "ACTIVE",
      },
    ];
    fakeStore.setLinkedChildren(schoolId, parentUserId, mockChildren);

    const { app } = setup(["portal.children.read"], fakeStore);
    const { agent } = await login(app);

    const response = await agent.get(`/api/v1/schools/${schoolId}/me/children`);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(mockChildren);
  });

  it("returns fee balance for linked child", async () => {
    const fakeStore = new FakeParentStore();
    fakeStore.setLinkedChildren(schoolId, parentUserId, [
      {
        id: childId,
        admissionNumber: "ADM-001",
        givenName: "Brian",
        middleName: null,
        familyName: "Rotich",
        status: "ACTIVE",
      },
    ]);
    fakeStore.setFeeBalance(schoolId, childId, {
      totalCharges: "15000.00",
      totalPayments: "10500.00",
      outstandingCharges: "4500.00",
      unappliedCredit: "0.00",
    });

    const { app } = setup(["portal.children.read"], fakeStore);
    const { agent } = await login(app);

    const response = await agent.get(`/api/v1/schools/${schoolId}/me/children/${childId}/fee-balance`);
    expect(response.status).toBe(200);
    expect(response.body.data.outstandingCharges).toBe("4500.00");
  });

  it("returns attendance for linked child", async () => {
    const fakeStore = new FakeParentStore();
    fakeStore.setLinkedChildren(schoolId, parentUserId, [
      {
        id: childId,
        admissionNumber: "ADM-001",
        givenName: "Brian",
        middleName: null,
        familyName: "Rotich",
        status: "ACTIVE",
      },
    ]);
    fakeStore.setAttendance(schoolId, childId, [
      {
        date: "2026-11-20",
        type: "STUDENT_DAILY",
        status: "PRESENT",
        reasonName: null,
      },
    ]);

    const { app } = setup(["portal.children.read"], fakeStore);
    const { agent } = await login(app);

    const response = await agent.get(`/api/v1/schools/${schoolId}/me/children/${childId}/attendance`);
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].status).toBe("PRESENT");
  });
});
