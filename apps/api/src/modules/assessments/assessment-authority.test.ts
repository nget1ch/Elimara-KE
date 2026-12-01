import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { AssessmentService } from "./assessment-service.js";
import { FakeAssessmentStore } from "./test-support/fake-assessment-store.js";

/**
 * TD-9 Stage 2 (system-owner decision, 2026-11-19): grading configuration, and results
 * finalization and publication, belong to the Headteacher. Grading scales now need
 * `assessments.grading.manage`; `assessments.manage` keeps assessment scheduling (draft
 * preparation), which the Deputy also holds. Permission sets are test fixtures only.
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
const userId = "leader-a";
const deputy = ["assessments.read", "assessments.manage", "results.moderate"];
const headteacher = [
  "assessments.read",
  "assessments.manage",
  "assessments.grading.manage",
  "results.finalize",
  "results.publish",
];
const hasher: PasswordHasher = {
  hash: async (password) => `hash:${password}`,
  verify: async (hash, password) => hash === `hash:${password}`,
};
const scale = {
  name: "Primary scale",
  bands: [
    { code: "B", label: "Below", lowerPercent: "0", upperPercent: "50" },
    { code: "A", label: "Above", lowerPercent: "50", upperPercent: "100" },
  ],
};

async function signIn(permissions: string[]) {
  const identityStore = new FakeIdentityStore();
  identityStore.users.set(userId, {
    id: userId,
    email: "leader@school-a.test",
    passwordHash: "hash:Correct Horse Battery Staple",
    status: "ACTIVE",
  });
  identityStore.schools.set(schoolAId, {
    userId,
    access: { id: schoolAId, name: "Elimara Academy", permissions },
  });
  const store = new FakeAssessmentStore();
  const app = createApp(config, {
    authService: new AuthService(identityStore, hasher, config),
    assessmentService: new AssessmentService(store),
    checkDatabase: async () => {},
  });
  const agent = request.agent(app);
  const response = await agent
    .post("/api/v1/auth/login")
    .send({ email: "leader@school-a.test", password: "Correct Horse Battery Staple" });
  const csrf = (response.headers["set-cookie"] as string[])
    .find((cookie) => cookie.startsWith(`${config.CSRF_COOKIE_NAME}=`))
    ?.split(";")[0]
    ?.split("=")[1];
  if (!csrf) throw new Error("Login did not set a CSRF token.");
  const send = (method: "post" | "patch", path: string, body: unknown = {}) =>
    agent[method](`/api/v1/schools/${path}`).set("X-CSRF-Token", csrf).send(body);
  return { send, store };
}

function addAssessment(store: FakeAssessmentStore, status: "MODERATION" | "FINALIZED") {
  const id = randomUUID();
  store.schoolIds.set(id, schoolAId);
  store.assessments.set(id, {
    id,
    academicYearId: randomUUID(),
    termId: randomUUID(),
    classId: randomUUID(),
    streamId: null,
    classSubjectAssignmentId: randomUUID(),
    subjectId: randomUUID(),
    subjectName: "Mathematics",
    gradingScaleId: randomUUID(),
    name: "Term 3 Examination",
    startsOn: new Date("2026-11-02T00:00:00.000Z"),
    endsOn: new Date("2026-11-06T00:00:00.000Z"),
    maximumScore: "100.0000",
    status,
    eligibleCount: 1,
    enteredCount: 1,
    missingCount: 0,
    createdAt: new Date("2026-10-01T00:00:00.000Z"),
    updatedAt: new Date("2026-10-01T00:00:00.000Z"),
  });
  return id;
}

const draftBody = {
  academicYearId: randomUUID(),
  termId: randomUUID(),
  classId: randomUUID(),
  classSubjectAssignmentId: randomUUID(),
  gradingScaleId: randomUUID(),
  name: "Mid-term Mathematics",
  startsOn: "2026-11-23",
  endsOn: "2026-11-24",
  maximumScore: "100",
};

describe("TD-9 Stage 2: grading configuration authority", () => {
  it("refuses grading-scale creation and retirement to a Deputy with assessments.manage", async () => {
    const { send, store } = await signIn(deputy);

    const created = await send("post", `${schoolAId}/grading-scales`, scale);
    expect([created.status, created.body.error.code]).toEqual([403, "FORBIDDEN"]);
    const retired = await send("post", `${schoolAId}/grading-scales/${randomUUID()}/deactivate`);
    expect(retired.status).toBe(403);
    expect(store.gradingScales).toHaveLength(0);
  });

  it("lets the holder of assessments.grading.manage create a grading scale", async () => {
    const { send, store } = await signIn(headteacher);

    const created = await send("post", `${schoolAId}/grading-scales`, scale);
    expect(created.status).toBe(201);
    expect(store.gradingScales).toHaveLength(1);
  });

  it("keeps assessment draft preparation available under assessments.manage", async () => {
    const { send } = await signIn(deputy);

    // The route authorizes the Deputy; the fake has no such draft, so the store answers 404.
    const draft = await send("patch", `${schoolAId}/assessments/${randomUUID()}`, draftBody);
    expect(draft.status).toBe(404);

    const { send: sendWithoutManage } = await signIn(["assessments.read"]);
    const denied = await sendWithoutManage(
      "patch",
      `${schoolAId}/assessments/${randomUUID()}`,
      draftBody,
    );
    expect(denied.status).toBe(403);
  });
});

describe("TD-9 Stage 2: results finalization and publication authority", () => {
  it("refuses finalizing and publishing to a Deputy and leaves the results unchanged", async () => {
    const { send, store } = await signIn(deputy);
    const moderated = addAssessment(store, "MODERATION");
    const finalized = addAssessment(store, "FINALIZED");

    expect((await send("post", `${schoolAId}/assessments/${moderated}/finalize`)).status).toBe(403);
    expect((await send("post", `${schoolAId}/assessments/${finalized}/publish`)).status).toBe(403);
    expect(store.assessments.get(moderated)?.status).toBe("MODERATION");
    expect(store.assessments.get(finalized)?.status).toBe("FINALIZED");
  });

  it("lets the Headteacher finalize and publish", async () => {
    const { send, store } = await signIn(headteacher);
    const id = addAssessment(store, "MODERATION");

    expect((await send("post", `${schoolAId}/assessments/${id}/finalize`)).status).toBe(200);
    expect((await send("post", `${schoolAId}/assessments/${id}/publish`)).status).toBe(200);
    expect(store.assessments.get(id)?.status).toBe("PUBLISHED");
  });

  it("does not carry the Headteacher's authority into another school", async () => {
    const { send } = await signIn(headteacher);

    const foreign = await send("post", `${schoolBId}/grading-scales`, scale);
    expect([foreign.status, foreign.body.error.code]).toEqual([404, "SCHOOL_NOT_FOUND"]);
  });
});
