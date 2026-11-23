import { randomUUID } from "node:crypto";
import type {
  BranchAccessRecord,
  SchoolAccessContextRecord,
  SchoolAccessRecord,
} from "@elimara/database";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { AdmissionsService } from "./admissions-service.js";
import { FakeAdmissionsStore } from "./test-support/fake-admissions-store.js";

/**
 * TD-9 Stage 2 (system-owner decision, 2026-11-19): a user must not both initiate and approve the
 * same outgoing student transfer. Enforced in the admissions store, so it holds whatever
 * permissions the user has. Branch grants below are test fixtures only.
 */
const config = parseEnvironment({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://user:password@localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
});
const schoolAId = "f7c03023-6909-4ca9-81d7-b7e9e66b4ca5";
const schoolBId = "a0abdb4a-0b26-47a8-9bd7-0dc77b34e300";
const north = randomUUID();
const south = randomUUID();
const password = "Correct Horse Battery Staple";
const hasher: PasswordHasher = {
  hash: async (value) => `hash:${value}`,
  verify: async (hash, value) => hash === `hash:${value}`,
};

/** Serves several users per school and per branch, keyed by school, branch and user. */
class MultiUserIdentityStore extends FakeIdentityStore {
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

function setup() {
  const identity = new MultiUserIdentityStore();
  const store = new FakeAdmissionsStore();
  const addUser = (name: string, branchId: string, branchPermissions: string[]) => {
    const userId = `user-${name}`;
    identity.users.set(userId, {
      id: userId,
      email: `${name}@school-a.test`,
      passwordHash: `hash:${password}`,
      status: "ACTIVE",
    });
    identity.access.set(`${schoolAId}:${userId}`, {
      id: schoolAId,
      name: "Elimara Academy",
      permissions: ["students.profile.read"],
    });
    identity.access.set(`${schoolBId}:${userId}`, {
      id: schoolBId,
      name: "Elimara Academy B",
      permissions: [],
    });
    identity.branchAccess.set(`${schoolAId}:${branchId}:${userId}`, {
      schoolId: schoolAId,
      schoolName: "Elimara Academy",
      branchId,
      branchName: branchId === north ? "North" : "South",
      permissions: branchPermissions,
    });
  };
  const review = ["students.transfer.read", "students.transfer.outgoing.review"];
  // The initiator also holds the review permission: the rule must hold regardless.
  addUser("initiator", north, [...review, "students.transfer.outgoing.initiate"]);
  addUser("approver", north, review);
  addUser("southreviewer", south, review);

  const studentId = randomUUID();
  store.seedStudentForTest(schoolAId, {
    id: studentId,
    admissionNumber: "2020/001",
    admissionYearId: randomUUID(),
    admissionApplicationId: randomUUID(),
    givenName: "Amina",
    middleName: null,
    familyName: "Otieno",
    dateOfBirth: new Date("2014-03-14T00:00:00.000Z"),
    status: "ACTIVE",
    createdAt: new Date("2020-01-01T00:00:00.000Z"),
    updatedAt: new Date("2020-01-01T00:00:00.000Z"),
  });
  store.placements.push({
    id: randomUUID(),
    studentId,
    academicYearId: randomUUID(),
    classId: randomUUID(),
    streamId: null,
    branchId: north,
    startedAt: new Date("2019-01-01T00:00:00.000Z"),
    endedAt: null,
  });
  const app = createApp(config, {
    authService: new AuthService(identity, hasher, config),
    admissionsService: new AdmissionsService(store),
    checkDatabase: async () => {},
  });
  return { app, store, studentId };
}

async function login(app: ReturnType<typeof createApp>, name: string) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/v1/auth/login")
    .send({ email: `${name}@school-a.test`, password });
  const csrf = (response.headers["set-cookie"] as string[])
    .find((cookie) => cookie.startsWith(`${config.CSRF_COOKIE_NAME}=`))
    ?.split(";")[0]
    ?.split("=")[1];
  if (!csrf) throw new Error("Login did not set a CSRF token.");
  return (path: string, body: unknown) =>
    agent
      .post(`/api/v1/schools/${schoolAId}/student-transfers${path}`)
      .set("X-CSRF-Token", csrf)
      .send(body);
}

async function initiate(app: ReturnType<typeof createApp>, studentId: string) {
  const asInitiator = await login(app, "initiator");
  const created = await asInitiator("/outgoing", {
    studentId,
    destinationSchoolId: schoolBId,
    reason: "Family moved to the destination school's area",
    effectiveDate: "2020-01-01",
  });
  expect(created.status).toBe(201);
  return { asInitiator, transferId: created.body.data.id as string };
}

describe("TD-9 Stage 2: outgoing transfer separation of duties", () => {
  it("refuses approval by the person who initiated the transfer", async () => {
    const { app, studentId } = setup();
    const { asInitiator, transferId } = await initiate(app, studentId);

    const selfApproval = await asInitiator(`/${transferId}/outgoing-review`, { action: "approve" });

    expect([selfApproval.status, selfApproval.body.error.code]).toEqual([
      403,
      "SELF_APPROVAL_NOT_ALLOWED",
    ]);
    const still = await asInitiator(`/${transferId}/outgoing-review`, { action: "approve" });
    expect(still.status).toBe(403);
  });

  it("lets a different reviewer at the source branch approve it", async () => {
    const { app, store, studentId } = setup();
    const { transferId } = await initiate(app, studentId);
    const asApprover = await login(app, "approver");

    const approved = await asApprover(`/${transferId}/outgoing-review`, { action: "approve" });

    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe("APPROVED");
    const record = await store.getStudentTransfer(schoolAId, transferId);
    expect(record?.createdByUserId).toBe("user-initiator");
    expect(record?.approvedByUserId).toBe("user-approver");
  });

  it("keeps branch isolation: a reviewer at another branch cannot approve", async () => {
    const { app, studentId } = setup();
    const { transferId } = await initiate(app, studentId);
    const asSouth = await login(app, "southreviewer");

    const crossBranch = await asSouth(`/${transferId}/outgoing-review`, { action: "approve" });

    expect(crossBranch.status).toBe(403);
    expect(crossBranch.body.error.code).not.toBe("SELF_APPROVAL_NOT_ALLOWED");
  });
});
