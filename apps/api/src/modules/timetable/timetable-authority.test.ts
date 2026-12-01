import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { FakeOperationsStore } from "../attendance/test-support/fake-operations-store.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { TimetableService } from "./timetable-service.js";

/**
 * TD-9 Stage 2 (system-owner decision, 2026-11-19): timetable publishing belongs to the
 * Headteacher; the Deputy and Headteacher may both prepare drafts. The server enforces this with
 * `timetable.publish` (publish and unpublish) separate from `timetable.manage` (drafts).
 * Permission sets below are test fixtures only; nothing is granted to any role.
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
const yearId = "0b4d63e1-0c47-4e4f-9f63-2d3f8d1c7a10";
const userId = "user-a";
const deputy = ["timetable.read", "timetable.manage"];
const headteacher = ["timetable.read", "timetable.manage", "timetable.publish"];
const hasher: PasswordHasher = {
  hash: async (password) => `hash:${password}`,
  verify: async (hash, password) => hash === `hash:${password}`,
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
  const store = new FakeOperationsStore();
  const app = createApp(config, {
    authService: new AuthService(identityStore, hasher, config),
    timetableService: new TimetableService(store),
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
  const post = (path: string, body: unknown = {}) =>
    agent.post(`/api/v1/schools/${path}`).set("X-CSRF-Token", csrf).send(body);
  return { post, store };
}

describe("TD-9 Stage 2: timetable publishing authority", () => {
  it("lets a Deputy prepare a draft but refuses publishing and unpublishing on the server", async () => {
    const { post, store } = await signIn(deputy);

    const draft = await post(`${schoolAId}/academic-years/${yearId}/timetables`, {
      name: "2027 draft",
    });
    expect(draft.status).toBe(201);
    expect(draft.body.data.status).toBe("DRAFT");
    const timetableId = draft.body.data.id as string;

    const publish = await post(`${schoolAId}/timetables/${timetableId}/publish`);
    expect([publish.status, publish.body.error.code]).toEqual([403, "FORBIDDEN"]);
    expect(store.timetables.get(timetableId)?.status).toBe("DRAFT");

    // A published timetable cannot be returned to draft by the Deputy either.
    store.timetables.set(timetableId, {
      ...(store.timetables.get(timetableId) as NonNullable<
        ReturnType<typeof store.timetables.get>
      >),
      status: "PUBLISHED",
    });
    const unpublish = await post(`${schoolAId}/timetables/${timetableId}/unpublish`);
    expect(unpublish.status).toBe(403);
    expect(store.timetables.get(timetableId)?.status).toBe("PUBLISHED");
  });

  it("lets the Headteacher prepare, publish and unpublish", async () => {
    const { post, store } = await signIn(headteacher);

    const draft = await post(`${schoolAId}/academic-years/${yearId}/timetables`, {
      name: "2027 timetable",
    });
    expect(draft.status).toBe(201);
    const timetableId = draft.body.data.id as string;

    expect((await post(`${schoolAId}/timetables/${timetableId}/publish`)).status).toBe(200);
    expect(store.timetables.get(timetableId)?.status).toBe("PUBLISHED");
    expect((await post(`${schoolAId}/timetables/${timetableId}/unpublish`)).status).toBe(200);
    expect(store.timetables.get(timetableId)?.status).toBe("DRAFT");
  });

  it("does not let publishing authority reach another school", async () => {
    const { post } = await signIn(headteacher);

    const foreign = await post(`${schoolBId}/timetables/${yearId}/publish`);
    expect([foreign.status, foreign.body.error.code]).toEqual([404, "SCHOOL_NOT_FOUND"]);
  });
});
