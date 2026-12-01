import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { AdmissionsService } from "./admissions-service.js";
import { FakeAdmissionsStore } from "./test-support/fake-admissions-store.js";

const config = parseEnvironment({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://user:password@localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
});
const schoolAId = "f7c03023-6909-4ca9-81d7-b7e9e66b4ca5";
const schoolBId = "a0abdb4a-0b26-47a8-9bd7-0dc77b34e300";
const userId = "user-a";
const permissions = [
  "admissions.application.read",
  "admissions.application.create",
  "admissions.application.review",
  "admissions.application.admit",
  "students.profile.read",
  "students.profile.update",
  "students.profile.status",
  "guardians.profile.read",
  "guardians.profile.manage",
  "students.guardian.manage",
];
const hasher: PasswordHasher = {
  hash: async (password) => `hash:${password}`,
  verify: async (hash, password) => hash === `hash:${password}`,
};

function setup(grantedPermissions = permissions) {
  const identityStore = new FakeIdentityStore();
  identityStore.users.set(userId, {
    id: userId,
    email: "staff@school-a.test",
    passwordHash: "hash:Correct Horse Battery Staple",
    status: "ACTIVE",
  });
  identityStore.schools.set(schoolAId, {
    userId,
    access: { id: schoolAId, name: "Elimara Academy", permissions: grantedPermissions },
  });
  const authService = new AuthService(identityStore, hasher, config);
  const admissionsStore = new FakeAdmissionsStore();
  const app = createApp(config, {
    authService,
    admissionsService: new AdmissionsService(admissionsStore),
    checkDatabase: async () => {},
  });
  return { app, admissionsStore, identityStore };
}

async function login(app: ReturnType<typeof createApp>) {
  const agent = request.agent(app);
  const response = await agent.post("/api/v1/auth/login").send({
    email: "staff@school-a.test",
    password: "Correct Horse Battery Staple",
  });
  const csrfCookie = (response.headers["set-cookie"] as string[]).find((cookie) =>
    cookie.startsWith(`${config.CSRF_COOKIE_NAME}=`),
  );
  if (!csrfCookie) throw new Error("Login response did not set a CSRF cookie.");
  const csrfToken = csrfCookie.split(";")[0]?.split("=")[1];
  if (!csrfToken) throw new Error("CSRF cookie did not contain a token.");
  return { agent, csrfToken };
}

function seedTransferStudent(
  admissionsStore: FakeAdmissionsStore,
  schoolId: string,
  branchId: string | null,
) {
  const student = {
    id: randomUUID(),
    admissionNumber: "2020/001",
    admissionYearId: randomUUID(),
    admissionApplicationId: randomUUID(),
    givenName: "Amina",
    middleName: null,
    familyName: "Otieno",
    dateOfBirth: new Date("2014-03-14T00:00:00.000Z"),
    status: "ACTIVE" as const,
    createdAt: new Date("2020-01-01T00:00:00.000Z"),
    updatedAt: new Date("2020-01-01T00:00:00.000Z"),
  };
  admissionsStore.seedStudentForTest(schoolId, student);
  admissionsStore.placements.push({
    id: randomUUID(),
    studentId: student.id,
    academicYearId: randomUUID(),
    classId: randomUUID(),
    streamId: null,
    branchId,
    startedAt: new Date("2019-01-01T00:00:00.000Z"),
    endedAt: null,
  });
  return student;
}

function grantBranch(
  identityStore: FakeIdentityStore,
  schoolId: string,
  branchId: string,
  branchName: string,
  grantedPermissions: string[],
) {
  identityStore.branches.set(`${schoolId}:${branchId}`, {
    userId,
    schoolId,
    access: {
      schoolId,
      schoolName: "Elimara Academy",
      branchId,
      branchName,
      permissions: grantedPermissions,
    },
  });
}

function applicationPayload(givenName = "Amina") {
  return {
    givenName,
    middleName: null,
    familyName: "Otieno",
    dateOfBirth: "2017-03-14",
    guardians: [
      {
        givenName: "Grace",
        familyName: "Otieno",
        phone: "+254700000000",
        relationship: "Parent",
        authorizedAccess: true,
      },
    ],
  };
}

describe("admissions and student API", () => {
  it("requires authentication, active school membership, and the exact permission", async () => {
    const { app } = setup();
    const path = `/api/v1/schools/${schoolAId}/students`;
    const anonymous = await request(app).get(path);
    expect(anonymous.status).toBe(401);

    const noPermission = setup([]);
    const { agent } = await login(noPermission.app);
    const denied = await agent.get(path);
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("FORBIDDEN");

    const allowed = setup();
    const signedIn = await login(allowed.app);
    const crossSchool = await signedIn.agent.get(`/api/v1/schools/${schoolBId}/students`);
    expect(crossSchool.status).toBe(404);
    expect(crossSchool.body.error.code).toBe("SCHOOL_NOT_FOUND");
    expect(JSON.stringify(crossSchool.body)).not.toContain("student");
  });

  it("limits guardian relationships to the school and the student's exact branch", async () => {
    const grantedPermissions = permissions.filter(
      (permission) => permission !== "students.guardian.manage",
    );
    const { app, admissionsStore, identityStore } = setup(grantedPermissions);
    const branchAId = randomUUID();
    const branchBId = randomUUID();
    const studentA = seedTransferStudent(admissionsStore, schoolAId, branchAId);
    const studentB = seedTransferStudent(admissionsStore, schoolAId, branchBId);
    const unassignedStudent = seedTransferStudent(admissionsStore, schoolAId, null);
    grantBranch(identityStore, schoolAId, branchAId, "North", ["students.guardian.manage"]);

    const { agent, csrfToken } = await login(app);
    const base = `/api/v1/schools/${schoolAId}`;
    const branchAccess = await agent.get(
      `${base}/students/${studentA.id}/guardian-management-access`,
    );
    const otherBranchAccess = await agent.get(
      `${base}/students/${studentB.id}/guardian-management-access`,
    );
    expect(branchAccess.body.data.canManage).toBe(true);
    expect(otherBranchAccess.body.data.canManage).toBe(false);
    const createdGuardian = await agent
      .post(`${base}/guardians`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        givenName: "Grace",
        familyName: "Otieno",
        phone: "+254700000000",
      });
    expect(createdGuardian.status).toBe(201);
    const guardianId = createdGuardian.body.data.id as string;
    const relationshipBody = {
      guardianId,
      relationship: "Parent",
      authorizedAccess: true,
    };

    const deniedBranchLink = await agent
      .post(`${base}/students/${studentB.id}/guardians`)
      .set("X-CSRF-Token", csrfToken)
      .send(relationshipBody);
    const deniedUnassignedLink = await agent
      .post(`${base}/students/${unassignedStudent.id}/guardians`)
      .set("X-CSRF-Token", csrfToken)
      .send(relationshipBody);
    expect(deniedBranchLink.status).toBe(403);
    expect(deniedUnassignedLink.status).toBe(403);
    expect(admissionsStore.studentGuardians).toHaveLength(0);

    const linked = await agent
      .post(`${base}/students/${studentA.id}/guardians`)
      .set("X-CSRF-Token", csrfToken)
      .send(relationshipBody);
    expect(linked.status).toBe(201);
    const duplicate = await agent
      .post(`${base}/students/${studentA.id}/guardians`)
      .set("X-CSRF-Token", csrfToken)
      .send(relationshipBody);
    expect(duplicate.status).toBe(409);

    const updatedLink = await agent
      .patch(`${base}/students/${studentA.id}/guardians/${guardianId}`)
      .set("X-CSRF-Token", csrfToken)
      .send({ relationship: "Mother", authorizedAccess: false });
    expect(updatedLink.status).toBe(200);
    expect(updatedLink.body.data.relationship).toBe("Mother");
    expect(updatedLink.body.data.authorizedAccess).toBe(false);

    const reverseLinks = await agent.get(`${base}/guardians/${guardianId}/students`);
    expect(reverseLinks.status).toBe(200);
    expect(reverseLinks.body.data).toHaveLength(1);
    expect(reverseLinks.body.data[0].student.admissionNumber).toBe(studentA.admissionNumber);
    expect(reverseLinks.body.data[0].relationship).toBe("Mother");
    expect(reverseLinks.body.data[0].canManage).toBe(true);
    expect(JSON.stringify(reverseLinks.body)).not.toContain(studentB.id);

    const foreignGuardian = await admissionsStore.createGuardian({
      schoolId: schoolBId,
      actorUserId: userId,
      requestId: "test-request",
      givenName: "Private",
      familyName: "Guardian",
      phone: "+254700000001",
    });
    const inaccessibleGuardianLinks = await agent.get(
      `${base}/guardians/${foreignGuardian.id}/students`,
    );
    expect(inaccessibleGuardianLinks.status).toBe(404);
    expect(JSON.stringify(inaccessibleGuardianLinks.body)).not.toContain(foreignGuardian.id);

    identityStore.branches.delete(`${schoolAId}:${branchAId}`);
    const deniedRemoval = await agent
      .delete(`${base}/students/${studentA.id}/guardians/${guardianId}`)
      .set("X-CSRF-Token", csrfToken);
    expect(deniedRemoval.status).toBe(403);

    grantBranch(identityStore, schoolAId, branchAId, "North", ["students.guardian.manage"]);
    const removed = await agent
      .delete(`${base}/students/${studentA.id}/guardians/${guardianId}`)
      .set("X-CSRF-Token", csrfToken);
    expect(removed.status).toBe(204);
    expect(admissionsStore.guardians.has(guardianId)).toBe(true);
    expect(admissionsStore.students.has(studentA.id)).toBe(true);
    expect(await admissionsStore.listGuardianStudents(schoolAId, guardianId)).toEqual([]);
  });

  it("requires both student and guardian read permissions for reverse relationship details", async () => {
    const grantedPermissions = permissions.filter(
      (permission) => permission !== "students.profile.read",
    );
    const { app, admissionsStore } = setup(grantedPermissions);
    const guardian = await admissionsStore.createGuardian({
      schoolId: schoolAId,
      actorUserId: userId,
      requestId: "test-request",
      givenName: "Grace",
      familyName: "Otieno",
      phone: "+254700000000",
    });
    const { agent } = await login(app);

    const response = await agent.get(
      `/api/v1/schools/${schoolAId}/guardians/${guardian.id}/students`,
    );
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });

  it("returns school-scoped student counts and filtered records", async () => {
    const { app, admissionsStore } = setup();
    const ownStudentId = randomUUID();
    const foreignStudentId = randomUUID();
    const student = {
      admissionNumber: "2026/001",
      admissionYearId: randomUUID(),
      admissionApplicationId: randomUUID(),
      givenName: "Amina",
      middleName: null,
      familyName: "Otieno",
      dateOfBirth: null,
      status: "ACTIVE" as const,
      createdAt: new Date("2026-09-01T10:00:00.000Z"),
      updatedAt: new Date("2026-09-01T10:00:00.000Z"),
    };
    admissionsStore.seedStudentForTest(schoolAId, { id: ownStudentId, ...student });
    admissionsStore.seedStudentForTest(schoolBId, {
      id: foreignStudentId,
      ...student,
      admissionNumber: "2026/002",
      givenName: "Confidential",
    });
    const { agent } = await login(app);

    const response = await agent.get(`/api/v1/schools/${schoolAId}/students?limit=1&status=ACTIVE`);

    expect(response.status).toBe(200);
    expect(response.body.meta.total).toBe(1);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].id).toBe(ownStudentId);
    expect(JSON.stringify(response.body)).not.toContain("Confidential");
    expect(JSON.stringify(response.body)).not.toContain(foreignStudentId);
  });

  it("validates guardian requirements and protects mutations with CSRF", async () => {
    const { app, admissionsStore } = setup();
    const { agent, csrfToken } = await login(app);
    const path = `/api/v1/schools/${schoolAId}/admission-applications`;
    const missingCsrf = await agent
      .post(path)
      .set("Idempotency-Key", randomUUID())
      .send(applicationPayload());
    expect(missingCsrf.status).toBe(403);

    const invalid = await agent
      .post(path)
      .set("X-CSRF-Token", csrfToken)
      .set("Idempotency-Key", randomUUID())
      .send({ ...applicationPayload(), guardians: [] });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_FAILED");
    expect(admissionsStore.applications.size).toBe(0);

    const noGuardianContact = await agent
      .post(path)
      .set("X-CSRF-Token", csrfToken)
      .set("Idempotency-Key", randomUUID())
      .send({
        ...applicationPayload(),
        guardians: [
          {
            givenName: "Grace",
            familyName: "Otieno",
            relationship: "Parent",
            authorizedAccess: true,
          },
        ],
      });
    expect(noGuardianContact.status).toBe(400);
    expect(admissionsStore.applications.size).toBe(0);
  });

  it("creates idempotent drafts, flags possible duplicates, and admits only once", async () => {
    const { app, admissionsStore } = setup();
    const { agent, csrfToken } = await login(app);
    const base = `/api/v1/schools/${schoolAId}`;
    const idempotencyKey = randomUUID();
    const first = await agent
      .post(`${base}/admission-applications`)
      .set("X-CSRF-Token", csrfToken)
      .set("Idempotency-Key", idempotencyKey)
      .send(applicationPayload());
    expect(first.status).toBe(201);
    expect(first.body.data.status).toBe("DRAFT");
    expect(first.body.data.possibleDuplicate).toBe(false);
    expect(first.body.data.guardians[0].phone).toBe("+254700000000");
    expect(JSON.stringify(first.body)).not.toMatch(/password|token/i);

    const replay = await agent
      .post(`${base}/admission-applications`)
      .set("X-CSRF-Token", csrfToken)
      .set("Idempotency-Key", idempotencyKey)
      .send(applicationPayload());
    expect(replay.status).toBe(201);
    expect(replay.body.data.id).toBe(first.body.data.id);
    expect(admissionsStore.applications.size).toBe(1);

    const reusedKey = await agent
      .post(`${base}/admission-applications`)
      .set("X-CSRF-Token", csrfToken)
      .set("Idempotency-Key", idempotencyKey)
      .send(applicationPayload("Different"));
    expect(reusedKey.status).toBe(409);
    expect(reusedKey.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");

    const potentialDuplicate = await agent
      .post(`${base}/admission-applications`)
      .set("X-CSRF-Token", csrfToken)
      .set("Idempotency-Key", randomUUID())
      .send(applicationPayload());
    expect(potentialDuplicate.status).toBe(201);
    expect(potentialDuplicate.body.data.possibleDuplicate).toBe(true);

    const applicationId = first.body.data.id as string;
    const transitionPath = `${base}/admission-applications/${applicationId}/transitions`;
    for (const transition of ["submit", "review", "accept"]) {
      const result = await agent
        .post(transitionPath)
        .set("X-CSRF-Token", csrfToken)
        .send({ transition });
      expect(result.status).toBe(200);
    }

    const duplicateId = potentialDuplicate.body.data.id as string;
    const duplicateTransitionPath = `${base}/admission-applications/${duplicateId}/transitions`;
    for (const transition of ["submit", "review", "accept"]) {
      const result = await agent
        .post(duplicateTransitionPath)
        .set("X-CSRF-Token", csrfToken)
        .send({ transition });
      expect(result.status).toBe(200);
    }

    const admissionInput = {
      academicYearId: randomUUID(),
      classId: randomUUID(),
    };
    const admitPath = `${base}/admission-applications/${applicationId}/admit`;
    const [firstAdmission, idempotentRetry, concurrentAdmission] = await Promise.all([
      agent.post(admitPath).set("X-CSRF-Token", csrfToken).send(admissionInput),
      agent.post(admitPath).set("X-CSRF-Token", csrfToken).send(admissionInput),
      agent
        .post(`${base}/admission-applications/${duplicateId}/admit`)
        .set("X-CSRF-Token", csrfToken)
        .send(admissionInput),
    ]);
    expect(
      [firstAdmission.status, idempotentRetry.status, concurrentAdmission.status].sort(),
    ).toEqual([200, 201, 201]);
    expect(firstAdmission.body.data.admissionNumber).toBe(
      idempotentRetry.body.data.admissionNumber,
    );
    const assignedNumbers = [
      firstAdmission.body.data.admissionNumber,
      concurrentAdmission.body.data.admissionNumber,
    ].sort();
    expect(assignedNumbers).toEqual(["2026/001", "2026/002"]);
    expect(admissionsStore.students.size).toBe(2);
    expect(admissionsStore.studentGuardians).toHaveLength(2);
    expect(admissionsStore.studentGuardians[0]?.authorizedAccess).toBe(true);

    const studentId = firstAdmission.body.data.id as string;
    const linkedGuardianId = admissionsStore.studentGuardians[0]?.guardianId;
    if (!linkedGuardianId) throw new Error("Admission did not create a guardian link.");
    const revoked = await agent
      .patch(`${base}/students/${studentId}/guardians/${linkedGuardianId}`)
      .set("X-CSRF-Token", csrfToken)
      .send({ authorizedAccess: false });
    expect(revoked.status).toBe(200);
    expect(revoked.body.data.authorizedAccess).toBe(false);

    const correction = await agent
      .patch(`${base}/students/${studentId}`)
      .set("X-CSRF-Token", csrfToken)
      .send({ givenName: "Amina Rose" });
    expect(correction.status).toBe(200);
    expect(correction.body.data.givenName).toBe("Amina Rose");
    const profileHistory = await agent.get(`${base}/students/${studentId}/profile-history?limit=1`);
    expect(profileHistory.status).toBe(200);
    expect(profileHistory.body.data[0].givenName).toBe("Amina");
    expect(profileHistory.body.meta).toEqual({ limit: 1, offset: 0, total: 1 });

    const statusChange = await agent
      .post(`${base}/students/${studentId}/status`)
      .set("X-CSRF-Token", csrfToken)
      .send({ status: "WITHDRAWN" });
    expect(statusChange.status).toBe(200);
    const repeatedStatusChange = await agent
      .post(`${base}/students/${studentId}/status`)
      .set("X-CSRF-Token", csrfToken)
      .send({ status: "WITHDRAWN" });
    expect(repeatedStatusChange.status).toBe(409);

    const invalidTransition = await agent
      .post(transitionPath)
      .set("X-CSRF-Token", csrfToken)
      .send({ transition: "reject" });
    expect(invalidTransition.status).toBe(409);
  });

  it("returns non-disclosing record errors for another school's identifiers", async () => {
    const { app, admissionsStore } = setup();
    const foreignStudentId = randomUUID();
    admissionsStore.seedStudentForTest(schoolBId, {
      id: foreignStudentId,
      admissionNumber: "2026/999",
      admissionYearId: randomUUID(),
      admissionApplicationId: randomUUID(),
      givenName: "Confidential",
      middleName: null,
      familyName: "Student",
      dateOfBirth: null,
      status: "ACTIVE",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const { agent } = await login(app);
    const response = await agent.get(`/api/v1/schools/${schoolAId}/students/${foreignStudentId}`);
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("RECORD_NOT_FOUND");
    expect(JSON.stringify(response.body)).not.toContain("Confidential");
    expect(JSON.stringify(response.body)).not.toContain(foreignStudentId);
  });

  it("fails closed when the transfer read permission is unavailable", async () => {
    const { app } = setup();
    const { agent } = await login(app);
    const response = await agent.get(`/api/v1/schools/${schoolAId}/student-transfers`);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });

  it("denies outgoing requests before checking destination IDs without source permission", async () => {
    const { app, admissionsStore } = setup();
    const student = seedTransferStudent(admissionsStore, schoolAId, null);
    const { agent, csrfToken } = await login(app);
    const base = `/api/v1/schools/${schoolAId}/student-transfers/outgoing`;
    const requestTransfer = (destinationSchoolId: string) =>
      agent.post(base).set("X-CSRF-Token", csrfToken).send({
        studentId: student.id,
        destinationSchoolId,
        reason: "Family relocation",
        effectiveDate: "2020-01-01",
      });

    const knownSchool = await requestTransfer(schoolBId);
    const unknownSchool = await requestTransfer(randomUUID());
    expect(knownSchool.status).toBe(403);
    expect(unknownSchool.status).toBe(403);
    expect(knownSchool.body.error.code).toBe(unknownSchool.body.error.code);
    expect(admissionsStore.studentTransfers.size).toBe(0);
  });

  it("completes internal transfers only after review and preserves placement history", async () => {
    const transferKeys = [
      "students.transfer.read",
      "students.transfer.internal.initiate",
      "students.transfer.internal.review",
      "students.transfer.complete",
    ];
    const { app, admissionsStore, identityStore } = setup([...permissions, ...transferKeys]);
    const sourceBranchId = randomUUID();
    const destinationBranchId = randomUUID();
    const student = seedTransferStudent(admissionsStore, schoolAId, sourceBranchId);
    grantBranch(identityStore, schoolAId, sourceBranchId, "North", [
      "students.transfer.internal.initiate",
      "students.transfer.internal.review",
      "students.transfer.complete",
      "students.transfer.read",
    ]);
    grantBranch(identityStore, schoolAId, destinationBranchId, "South", [
      "students.transfer.internal.initiate",
      "students.transfer.complete",
      "students.transfer.read",
    ]);

    const { agent, csrfToken } = await login(app);
    const base = `/api/v1/schools/${schoolAId}/student-transfers`;
    const initiated = await agent.post(`${base}/internal`).set("X-CSRF-Token", csrfToken).send({
      studentId: student.id,
      destinationBranchId,
      destinationAcademicYearId: randomUUID(),
      destinationClassId: randomUUID(),
      reason: "Family relocation within the school network",
      effectiveDate: "2020-01-01",
    });
    expect(initiated.status).toBe(201);
    expect(initiated.body.data.status).toBe("PENDING");
    const transferId = initiated.body.data.id as string;
    const sourceBranchTransfers = await agent.get(
      `/api/v1/schools/${schoolAId}/branches/${sourceBranchId}/student-transfers`,
    );
    expect(sourceBranchTransfers.status).toBe(200);
    expect(sourceBranchTransfers.body.data[0].destinationBranchId).toBe(destinationBranchId);

    const prematureCompletion = await agent
      .post(`${base}/${transferId}/complete`)
      .set("X-CSRF-Token", csrfToken);
    expect(prematureCompletion.status).toBe(409);

    const approved = await agent
      .post(`${base}/${transferId}/internal-review`)
      .set("X-CSRF-Token", csrfToken)
      .send({ action: "approve" });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe("APPROVED");

    const completed = await agent
      .post(`${base}/${transferId}/complete`)
      .set("X-CSRF-Token", csrfToken);
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe("COMPLETED");
    expect(admissionsStore.students.get(student.id)?.status).toBe("ACTIVE");
    const placements = await admissionsStore.listStudentPlacements(schoolAId, student.id);
    expect(placements).toHaveLength(2);
    expect(placements?.filter((placement) => placement.endedAt === null)).toHaveLength(1);
    expect(placements?.find((placement) => placement.endedAt === null)?.branchId).toBe(
      destinationBranchId,
    );
    expect(completed.body.data.events.map((event: { action: string }) => event.action)).toEqual([
      "INITIATED",
      "APPROVED",
      "COMPLETED",
    ]);

    const directStatusChange = await agent
      .post(`/api/v1/schools/${schoolAId}/students/${student.id}/status`)
      .set("X-CSRF-Token", csrfToken)
      .send({ status: "TRANSFERRED" });
    expect(directStatusChange.status).toBe(400);
  });

  it("does not complete a reviewed transfer before its effective date", async () => {
    const sourceBranchId = randomUUID();
    const destinationBranchId = randomUUID();
    const { app, admissionsStore, identityStore } = setup([
      ...permissions,
      "students.transfer.read",
      "students.transfer.internal.initiate",
      "students.transfer.internal.review",
      "students.transfer.complete",
    ]);
    const student = seedTransferStudent(admissionsStore, schoolAId, sourceBranchId);
    grantBranch(identityStore, schoolAId, sourceBranchId, "North", [
      "students.transfer.internal.initiate",
      "students.transfer.internal.review",
      "students.transfer.complete",
    ]);
    grantBranch(identityStore, schoolAId, destinationBranchId, "South", [
      "students.transfer.internal.initiate",
      "students.transfer.complete",
    ]);

    const { agent, csrfToken } = await login(app);
    const base = `/api/v1/schools/${schoolAId}/student-transfers`;
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const initiated = await agent.post(`${base}/internal`).set("X-CSRF-Token", csrfToken).send({
      studentId: student.id,
      destinationBranchId,
      destinationAcademicYearId: randomUUID(),
      destinationClassId: randomUUID(),
      reason: "Scheduled internal transfer",
      effectiveDate: tomorrow,
    });
    expect(initiated.status).toBe(201);
    const transferId = initiated.body.data.id as string;
    const approved = await agent
      .post(`${base}/${transferId}/internal-review`)
      .set("X-CSRF-Token", csrfToken)
      .send({ action: "approve" });
    expect(approved.status).toBe(200);

    const completion = await agent
      .post(`${base}/${transferId}/complete`)
      .set("X-CSRF-Token", csrfToken);
    expect(completion.status).toBe(409);
    expect(admissionsStore.students.get(student.id)?.status).toBe("ACTIVE");
    expect((await admissionsStore.listStudentPlacements(schoolAId, student.id))?.length).toBe(1);
  });

  it("creates an isolated receiving record only after destination acceptance", async () => {
    const sourceBranchId = randomUUID();
    const destinationBranchId = randomUUID();
    const transferKeys = [
      "students.transfer.read",
      "students.transfer.outgoing.initiate",
      "students.transfer.outgoing.review",
      "students.transfer.incoming.review",
      "students.transfer.complete",
    ];
    const { app, admissionsStore, identityStore } = setup([...permissions, ...transferKeys]);
    const student = seedTransferStudent(admissionsStore, schoolAId, sourceBranchId);
    identityStore.schools.set(schoolBId, {
      userId,
      access: {
        id: schoolBId,
        name: "Elimara Academy B",
        permissions: ["students.transfer.read"],
      },
    });
    grantBranch(identityStore, schoolAId, sourceBranchId, "North", [
      "students.transfer.outgoing.initiate",
      "students.transfer.outgoing.review",
      "students.transfer.complete",
      "students.transfer.cancel",
    ]);
    grantBranch(identityStore, schoolBId, destinationBranchId, "East", [
      "students.transfer.incoming.review",
      "students.transfer.read",
    ]);

    const { agent, csrfToken } = await login(app);
    const sourceTransfers = `/api/v1/schools/${schoolAId}/student-transfers`;
    const targetTransfers = `/api/v1/schools/${schoolBId}/student-transfers`;
    const initiated = await agent
      .post(`${sourceTransfers}/outgoing`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        studentId: student.id,
        destinationSchoolId: schoolBId,
        reason: "Family moved to the destination school's area",
        effectiveDate: "2020-01-01",
      });
    expect(initiated.status).toBe(201);
    const transferId = initiated.body.data.id as string;

    const inaccessibleSchoolId = randomUUID();
    const existingTransferAtInaccessibleSchool = await agent.get(
      `/api/v1/schools/${inaccessibleSchoolId}/student-transfers/${transferId}`,
    );
    const unknownTransferAtInaccessibleSchool = await agent.get(
      `/api/v1/schools/${inaccessibleSchoolId}/student-transfers/${randomUUID()}`,
    );
    expect(existingTransferAtInaccessibleSchool.status).toBe(404);
    expect(unknownTransferAtInaccessibleSchool.status).toBe(404);
    expect(existingTransferAtInaccessibleSchool.body.error.code).toBe(
      unknownTransferAtInaccessibleSchool.body.error.code,
    );
    expect(JSON.stringify(existingTransferAtInaccessibleSchool.body)).not.toContain("Amina");

    const incoming = await agent.get(`${targetTransfers}/${transferId}`);
    expect(incoming.status).toBe(200);
    expect(incoming.body.data.student).not.toHaveProperty("id");
    expect(incoming.body.data).not.toHaveProperty("sourceSchoolId");
    expect(incoming.body.data).not.toHaveProperty("sourcePlacementId");
    expect(incoming.body.data.sourceSchoolName).toBe("Elimara School");
    expect(admissionsStore.students.size).toBe(1);

    // TD-9 Stage 2: the initiator cannot approve their own outgoing transfer, so a different
    // source reviewer approves it.
    const selfApproval = await agent
      .post(`${sourceTransfers}/${transferId}/outgoing-review`)
      .set("X-CSRF-Token", csrfToken)
      .send({ action: "approve" });
    expect([selfApproval.status, selfApproval.body.error.code]).toEqual([
      403,
      "SELF_APPROVAL_NOT_ALLOWED",
    ]);
    const approved = await admissionsStore.transitionStudentTransfer({
      schoolId: schoolAId,
      actorUserId: "user-source-reviewer",
      requestId: "test-approval",
      id: transferId,
      action: "approve",
    });
    expect(approved?.status).toBe("APPROVED");

    const incomingBranch = await agent.get(
      `/api/v1/schools/${schoolBId}/branches/${destinationBranchId}/student-transfers`,
    );
    expect(incomingBranch.status).toBe(200);
    expect(incomingBranch.body.data).toHaveLength(1);
    expect(incomingBranch.body.data[0].student).not.toHaveProperty("id");
    expect(incomingBranch.body.data[0]).not.toHaveProperty("sourceSchoolId");

    const accepted = await agent
      .post(`${targetTransfers}/${transferId}/incoming-review`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        action: "accept",
        destinationBranchId,
        destinationAcademicYearId: randomUUID(),
        destinationClassId: randomUUID(),
      });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.events.at(-1)).toMatchObject({
      action: "ACCEPTED",
      side: "destination",
    });

    const cancelled = await agent
      .post(`${sourceTransfers}/${transferId}/cancel`)
      .set("X-CSRF-Token", csrfToken)
      .send({ reason: "Too late" });
    expect(cancelled.status).toBe(409);

    const completed = await agent
      .post(`${sourceTransfers}/${transferId}/complete`)
      .set("X-CSRF-Token", csrfToken);
    expect(completed.status).toBe(200);
    expect(admissionsStore.students.get(student.id)?.status).toBe("TRANSFERRED");
    const destinationStudents = await admissionsStore.listStudents(schoolBId, {
      limit: 25,
      offset: 0,
      sortBy: "admissionNumber",
      sortOrder: "asc",
    });
    expect(destinationStudents.total).toBe(1);
    expect(destinationStudents.items[0]?.admissionApplicationId).toBeNull();
    expect(destinationStudents.items[0]?.admissionNumber).not.toBe(student.admissionNumber);
    expect(admissionsStore.studentGuardians).toHaveLength(0);

    const retriedCompletion = await agent
      .post(`${sourceTransfers}/${transferId}/complete`)
      .set("X-CSRF-Token", csrfToken);
    expect(retriedCompletion.status).toBe(409);
    expect(
      (
        await admissionsStore.listStudents(schoolBId, {
          limit: 25,
          offset: 0,
          sortBy: "admissionNumber",
          sortOrder: "asc",
        })
      ).total,
    ).toBe(1);
  });

  it("allows an exact destination-branch reviewer to reject an unassigned incoming transfer", async () => {
    const sourceBranchId = randomUUID();
    const destinationBranchId = randomUUID();
    const { app, admissionsStore, identityStore } = setup([
      ...permissions,
      "students.transfer.read",
      "students.transfer.outgoing.initiate",
    ]);
    const student = seedTransferStudent(admissionsStore, schoolAId, sourceBranchId);
    identityStore.schools.set(schoolBId, {
      userId,
      access: {
        id: schoolBId,
        name: "Elimara Academy B",
        permissions: ["students.transfer.read"],
      },
    });
    grantBranch(identityStore, schoolAId, sourceBranchId, "North", [
      "students.transfer.outgoing.initiate",
      "students.transfer.outgoing.review",
    ]);
    grantBranch(identityStore, schoolBId, destinationBranchId, "East", [
      "students.transfer.incoming.review",
      "students.transfer.read",
    ]);
    admissionsStore.seedTransferBranchesForTest(schoolBId, [
      { id: destinationBranchId, name: "East" },
    ]);

    const { agent, csrfToken } = await login(app);
    const sourceTransfers = `/api/v1/schools/${schoolAId}/student-transfers`;
    const destinationTransfers = `/api/v1/schools/${schoolBId}/student-transfers`;
    const initiated = await agent
      .post(`${sourceTransfers}/outgoing`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        studentId: student.id,
        destinationSchoolId: schoolBId,
        reason: "Family moved to another school area",
        effectiveDate: "2020-01-01",
      });
    expect(initiated.status).toBe(201);
    const transferId = initiated.body.data.id as string;
    // TD-9 Stage 2: the initiator cannot approve their own outgoing transfer, so a different
    // source reviewer approves it.
    const selfApproval = await agent
      .post(`${sourceTransfers}/${transferId}/outgoing-review`)
      .set("X-CSRF-Token", csrfToken)
      .send({ action: "approve" });
    expect([selfApproval.status, selfApproval.body.error.code]).toEqual([
      403,
      "SELF_APPROVAL_NOT_ALLOWED",
    ]);
    const approved = await admissionsStore.transitionStudentTransfer({
      schoolId: schoolAId,
      actorUserId: "user-source-reviewer",
      requestId: "test-approval",
      id: transferId,
      action: "approve",
    });
    expect(approved?.status).toBe("APPROVED");

    const incomingBranchDetail = await agent.get(
      `/api/v1/schools/${schoolBId}/branches/${destinationBranchId}/student-transfers/${transferId}`,
    );
    expect(incomingBranchDetail.status).toBe(200);
    expect(incomingBranchDetail.body.data).not.toHaveProperty("sourceSchoolId");
    expect(incomingBranchDetail.body.data).not.toHaveProperty("sourcePlacementId");

    const rejected = await agent
      .post(`${destinationTransfers}/${transferId}/incoming-review`)
      .set("X-CSRF-Token", csrfToken)
      .send({ action: "reject", decisionReason: "Placement unavailable" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe("REJECTED");
  });
});
