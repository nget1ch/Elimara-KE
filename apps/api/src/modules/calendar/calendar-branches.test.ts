import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AdmissionsService } from "../admissions/admissions-service.js";
import { FakeAdmissionsStore } from "../admissions/test-support/fake-admissions-store.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { CalendarService } from "./calendar-service.js";
import { FakeCalendarStore } from "./test-support/fake-calendar-store.js";
import { MultiUserIdentityStore } from "./test-support/multi-user-identity-store.js";

/**
 * TD-9 Stage 4d: `GET /schools/{schoolId}/calendar/branches`. It lists only the branches on which
 * the caller holds an exact branch-level `calendar.read` grant. Permission sets are test fixtures
 * only; nothing is granted.
 */
const config = parseEnvironment({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
});
const password = "Correct Horse Battery Staple";
const hasher: PasswordHasher = {
  hash: async (value) => `hash:${value}`,
  verify: async (hash, value) => hash === `hash:${value}`,
};
const schoolA = randomUUID();
const schoolB = randomUUID();
const north = randomUUID();
const south = randomUUID();
const west = randomUUID();
const closed = randomUUID();
const eastB = randomUUID();
const names: Record<string, string> = {
  [north]: "North",
  [south]: "South",
  [west]: "West",
  [closed]: "Closed annex",
  [eastB]: "East (School B)",
};

type Grants = Array<{ schoolId?: string; branchId: string; permissions: string[] }>;

function setup() {
  const identity = new MultiUserIdentityStore();
  const calendar = new FakeCalendarStore();
  const admissions = new FakeAdmissionsStore();
  calendar.branches.push(
    { schoolId: schoolA, id: west, name: "West", active: true },
    { schoolId: schoolA, id: south, name: "South", active: true },
    { schoolId: schoolA, id: north, name: "North", active: true },
    { schoolId: schoolA, id: closed, name: "Closed annex", active: false },
    { schoolId: schoolB, id: eastB, name: "East (School B)", active: true },
  );
  admissions.seedTransferBranchesForTest(schoolA, [
    { id: north, name: "North" },
    { id: south, name: "South" },
    { id: west, name: "West" },
  ]);

  const user = (name: string, schoolPermissions: Record<string, string[]>, grants: Grants = []) => {
    const userId = `user-${name}`;
    identity.users.set(userId, {
      id: userId,
      email: `${name}@school.test`,
      passwordHash: `hash:${password}`,
      status: "ACTIVE",
    });
    for (const [schoolId, permissions] of Object.entries(schoolPermissions)) {
      identity.access.set(`${schoolId}:${userId}`, { id: schoolId, name: "School", permissions });
    }
    for (const grant of grants) {
      const schoolId = grant.schoolId ?? schoolA;
      identity.branchAccess.set(`${schoolId}:${grant.branchId}:${userId}`, {
        schoolId,
        schoolName: "School",
        branchId: grant.branchId,
        branchName: names[grant.branchId] ?? "Branch",
        permissions: grant.permissions,
      });
    }
  };

  user("northreader", { [schoolA]: [] }, [{ branchId: north, permissions: ["calendar.read"] }]);
  user("multi", { [schoolA]: [] }, [
    { branchId: north, permissions: ["calendar.read", "timetable.read"] },
    { branchId: south, permissions: ["calendar.manage", "calendar.read", "calendar.confirm"] },
    { branchId: west, permissions: ["timetable.read"] },
  ]);
  user("schoolreader", { [schoolA]: ["calendar.read", "calendar.manage", "calendar.confirm"] });
  user("otherkeys", { [schoolA]: ["calendar.read"] }, [
    { branchId: north, permissions: ["students.transfer.read", "timetable.read"] },
    { branchId: south, permissions: ["calendar.manage", "calendar.confirm"] },
  ]);
  user("closedonly", { [schoolA]: [] }, [{ branchId: closed, permissions: ["calendar.read"] }]);
  user("nogrants", { [schoolA]: [] });
  user("schoolbonly", { [schoolB]: ["calendar.read"] }, [
    { schoolId: schoolB, branchId: eastB, permissions: ["calendar.read"] },
  ]);
  user("twoschools", { [schoolA]: [], [schoolB]: [] }, [
    { branchId: north, permissions: ["calendar.read"] },
    { schoolId: schoolB, branchId: eastB, permissions: ["calendar.read"] },
  ]);
  user("transfers", { [schoolA]: [] }, [
    { branchId: north, permissions: ["students.transfer.read"] },
    { branchId: south, permissions: ["calendar.read"] },
  ]);
  // A lookup that answers for a different branch than the one asked about never qualifies.
  user("mismatch", { [schoolA]: [] });
  identity.branchAccess.set(`${schoolA}:${west}:user-mismatch`, {
    schoolId: schoolA,
    schoolName: "School",
    branchId: north,
    branchName: "North",
    permissions: ["calendar.read"],
  });

  const app = createApp(config, {
    authService: new AuthService(identity, hasher, config),
    calendarService: new CalendarService(calendar),
    admissionsService: new AdmissionsService(admissions),
    checkDatabase: async () => {},
  });
  return { app };
}

async function login(app: ReturnType<typeof createApp>, name: string) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/v1/auth/login")
    .send({ email: `${name}@school.test`, password });
  expect(response.status).toBe(200);
  return (path: string) => agent.get(`/api/v1/schools/${path}`);
}

const branches = (schoolId = schoolA) => `${schoolId}/calendar/branches`;

describe("Calendar branch discovery (TD-9 Stage 4d)", () => {
  it("shows a user with one branch calendar.read grant only that branch", async () => {
    const { app } = setup();
    const get = await login(app, "northreader");
    const response = await get(branches());
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [{ id: north, name: "North", permissions: ["calendar.read"] }],
    });
  });

  it("shows only the branches with an exact calendar.read grant, with calendar keys only", async () => {
    const { app } = setup();
    const get = await login(app, "multi");
    const response = await get(branches());
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([
      { id: north, name: "North", permissions: ["calendar.read"] },
      {
        id: south,
        name: "South",
        permissions: ["calendar.confirm", "calendar.manage", "calendar.read"],
      },
    ]);
  });

  it("never treats school-wide calendar.read as branch access", async () => {
    const { app } = setup();
    const get = await login(app, "schoolreader");
    const response = await get(branches());
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    // The branch routes stay closed too.
    expect((await get(`${schoolA}/branches/${north}/calendar/events`)).status).toBe(403);
  });

  it("does not count other branch permissions, or calendar keys without calendar.read", async () => {
    const { app } = setup();
    const get = await login(app, "otherkeys");
    expect((await get(branches())).body.data).toEqual([]);
  });

  it("lists no inactive branch and ignores a lookup answered for another branch", async () => {
    const { app } = setup();
    expect((await (await login(app, "closedonly"))(branches())).body.data).toEqual([]);
    expect((await (await login(app, "mismatch"))(branches())).body.data).toEqual([]);
  });

  it("keeps schools apart", async () => {
    const { app } = setup();
    // No membership in the requested school: the same non-disclosing 404 as the school routes.
    const outsider = await login(app, "schoolbonly");
    const refused = await outsider(branches(schoolA));
    expect([refused.status, refused.body.error.code]).toEqual([404, "SCHOOL_NOT_FOUND"]);
    expect((await outsider(branches(schoolB))).body.data).toEqual([
      { id: eastB, name: "East (School B)", permissions: ["calendar.read"] },
    ]);

    // Grants in two schools: each school lists only its own branches.
    const both = await login(app, "twoschools");
    expect((await both(branches(schoolA))).body.data.map((row: { id: string }) => row.id)).toEqual([
      north,
    ]);
    expect((await both(branches(schoolB))).body.data.map((row: { id: string }) => row.id)).toEqual([
      eastB,
    ]);
  });

  it("fails closed without authentication, membership or a valid school", async () => {
    const { app } = setup();
    expect((await request(app).get(`/api/v1/schools/${branches()}`)).status).toBe(401);
    const get = await login(app, "nogrants");
    expect((await get(branches())).body).toEqual({ data: [] });
    expect((await get(branches(randomUUID()))).status).toBe(404);
    expect((await get("not-a-uuid/calendar/branches")).status).toBe(400);
  });

  it("leaves transfer branch discovery unchanged", async () => {
    const { app } = setup();
    const get = await login(app, "transfers");
    const transfers = await get(`${schoolA}/student-transfers/branches`);
    expect(transfers.status).toBe(200);
    expect(transfers.body.data).toEqual([
      { id: north, name: "North", permissions: ["students.transfer.read"] },
    ]);
    expect((await get(branches())).body.data).toEqual([
      { id: south, name: "South", permissions: ["calendar.read"] },
    ]);
  });
});
