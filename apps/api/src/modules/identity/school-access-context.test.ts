import { mapSchoolAccessContext, SCHOOL_LEADERSHIP_ROLE_KEYS } from "@elimara/database";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AuthService } from "./auth-service.js";
import type { PasswordHasher } from "./identity-store.js";
import { toSchoolAccessResponse } from "./school-access-response.js";
import { FakeIdentityStore, type FakeRoleGrant } from "./test-support/fake-identity-store.js";

const config = parseEnvironment({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://user:password@localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
});

const hasher: PasswordHasher = {
  hash: async (password) => `hash:${password}`,
  verify: async (hash, password) => hash === `hash:${password}`,
};

const password = "Correct Horse Battery Staple";
const schoolAId = "f7c03023-6909-4ca9-81d7-b7e9e66b4ca5";
const schoolBId = "a0abdb4a-0b26-47a8-9bd7-0dc77b34e300";

const owner: FakeRoleGrant = {
  key: "school_owner_director",
  permissions: ["school.profile.update", "finance.reports.read"],
};
const principal: FakeRoleGrant = {
  key: "principal_headteacher",
  permissions: ["students.profile.read", "staff.profile.read"],
};
const deputy: FakeRoleGrant = {
  key: "deputy_headteacher",
  permissions: ["timetable.manage", "attendance.register.read"],
};

function setup(grantsA: FakeRoleGrant[], grantsB: FakeRoleGrant[] = [owner]) {
  const store = new FakeIdentityStore();
  for (const [id, email] of [
    ["user-a", "user-a@school-a.test"],
    ["user-b", "user-b@school-b.test"],
  ]) {
    store.users.set(id, { id, email, passwordHash: `hash:${password}`, status: "ACTIVE" });
  }
  store.schools.set(schoolAId, {
    userId: "user-a",
    access: { id: schoolAId, name: "School A", permissions: [] },
    grants: grantsA,
  });
  store.schools.set(schoolBId, {
    userId: "user-b",
    access: { id: schoolBId, name: "School B", permissions: [] },
    grants: grantsB,
  });
  const app = createApp(config, {
    authService: new AuthService(store, hasher, config),
    checkDatabase: async () => {},
  });
  return { app, store };
}

async function signIn(app: ReturnType<typeof setup>["app"], email = "user-a@school-a.test") {
  const agent = request.agent(app);
  const login = await agent.post("/api/v1/auth/login").send({ email, password });
  expect(login.status).toBe(200);
  return agent;
}

describe("mapSchoolAccessContext", () => {
  const school = { id: schoolAId, name: "School A" };
  const grant = (
    key: string,
    extra: Partial<{ branchId: string | null; active: boolean }> = {},
  ) => ({
    branchId: extra.branchId ?? null,
    role: {
      key,
      active: extra.active ?? true,
      permissions: [{ permissionKey: `${key}.permission` }],
    },
  });

  it("returns only reserved keys, without duplicates, in Owner-first order", () => {
    const context = mapSchoolAccessContext({
      school,
      roleGrants: [
        grant("deputy_headteacher"),
        grant("principal_headteacher"),
        grant("school_admin"),
        grant("school_owner_director"),
        grant("school_owner_director"),
      ],
    });

    expect(context.leadershipRoleKeys).toEqual([...SCHOOL_LEADERSHIP_ROLE_KEYS]);
  });

  it("derives permissions and roles from the same active school-wide grants", () => {
    const context = mapSchoolAccessContext({
      school,
      roleGrants: [
        grant("school_owner_director"),
        grant("principal_headteacher", { branchId: "branch-1" }),
        grant("school_admin", { active: false }),
      ],
    });

    expect(context.leadershipRoleKeys).toEqual(["school_owner_director"]);
    expect(context.access.permissions).toEqual(["school_owner_director.permission"]);
  });

  it("returns no roles and no permissions when there are no qualifying grants", () => {
    expect(mapSchoolAccessContext({ school, roleGrants: [] })).toEqual({
      access: { id: schoolAId, name: "School A", permissions: [] },
      leadershipRoleKeys: [],
    });
  });
});

describe("toSchoolAccessResponse", () => {
  it("builds the approved shape and does not copy extra fields from the access record", () => {
    const access = { id: schoolAId, name: "School A", permissions: ["a"], secret: "x" };
    const body = toSchoolAccessResponse({
      access,
      leadershipRoleKeys: ["school_owner_director", "principal_headteacher"],
    });

    expect(body).toEqual({
      school: { id: schoolAId, name: "School A", permissions: ["a"] },
      roles: [
        { key: "school_owner_director", scope: { type: "school" } },
        { key: "principal_headteacher", scope: { type: "school" } },
      ],
      presentation: { primaryRoleKey: "school_owner_director" },
    });
  });
});

describe("deputy_headteacher in the role context (TD-1 scope amendment, 2026-11-18)", () => {
  it("lands a Deputy-only user on the Deputy role", () => {
    expect(
      toSchoolAccessResponse({
        access: { id: schoolAId, name: "School A", permissions: [] },
        leadershipRoleKeys: ["deputy_headteacher"],
      }),
    ).toMatchObject({
      roles: [{ key: "deputy_headteacher", scope: { type: "school" } }],
      presentation: { primaryRoleKey: "deputy_headteacher" },
    });
  });

  it("orders Deputy last, so a Headteacher who is also Deputy lands on the Headteacher role", async () => {
    const { app } = setup([deputy, principal]);
    const agent = await signIn(app);

    const response = await agent.get(`/api/v1/schools/${schoolAId}/access`);

    expect(response.body.data.roles).toEqual([
      { key: "principal_headteacher", scope: { type: "school" } },
      { key: "deputy_headteacher", scope: { type: "school" } },
    ]);
    expect(response.body.data.presentation.primaryRoleKey).toBe("principal_headteacher");
    // Permissions stay the union of both grants; the landing role adds or removes nothing.
    expect(response.body.data.school.permissions).toEqual([
      "attendance.register.read",
      "staff.profile.read",
      "students.profile.read",
      "timetable.manage",
    ]);
  });

  it("never emits a branch-limited Deputy grant or its permissions", async () => {
    const { app } = setup([{ ...deputy, branchId: "branch-1" }]);
    const agent = await signIn(app);

    const response = await agent.get(`/api/v1/schools/${schoolAId}/access`);

    expect(response.body.data.roles).toEqual([]);
    expect(response.body.data.presentation.primaryRoleKey).toBeNull();
    expect(response.body.data.school.permissions).toEqual([]);
  });
});

describe("GET /api/v1/schools/{schoolId}/access role context", () => {
  it("returns an Owner/Director role, its landing role, and unchanged school access", async () => {
    const { app } = setup([owner]);
    const agent = await signIn(app);

    const response = await agent.get(`/api/v1/schools/${schoolAId}/access`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: {
        school: {
          id: schoolAId,
          name: "School A",
          permissions: ["finance.reports.read", "school.profile.update"],
        },
        roles: [{ key: "school_owner_director", scope: { type: "school" } }],
        presentation: { primaryRoleKey: "school_owner_director" },
      },
    });
  });

  it("keeps Owner/Director and Principal/Headteacher distinct", async () => {
    const { app } = setup([principal]);
    const agent = await signIn(app);

    const response = await agent.get(`/api/v1/schools/${schoolAId}/access`);

    expect(response.body.data.roles).toEqual([
      { key: "principal_headteacher", scope: { type: "school" } },
    ]);
    expect(response.body.data.presentation.primaryRoleKey).toBe("principal_headteacher");
  });

  it("returns both roles once, Owner first, with additive permissions", async () => {
    const { app } = setup([principal, owner, owner]);
    const agent = await signIn(app);

    const response = await agent.get(`/api/v1/schools/${schoolAId}/access`);

    expect(response.body.data.roles.map((role: { key: string }) => role.key)).toEqual([
      "school_owner_director",
      "principal_headteacher",
    ]);
    expect(response.body.data.presentation.primaryRoleKey).toBe("school_owner_director");
    expect(response.body.data.school.permissions).toEqual([
      "finance.reports.read",
      "school.profile.update",
      "staff.profile.read",
      "students.profile.read",
    ]);
  });

  it("returns an empty role list and null landing role without a leadership grant", async () => {
    const { app } = setup([{ key: "school_admin", permissions: ["school.profile.read"] }]);
    const agent = await signIn(app);

    const response = await agent.get(`/api/v1/schools/${schoolAId}/access`);

    expect(response.body.data.roles).toEqual([]);
    expect(response.body.data.presentation).toEqual({ primaryRoleKey: null });
    expect(JSON.stringify(response.body)).not.toContain("school_admin");
    expect(response.body.data.school.permissions).toEqual(["school.profile.read"]);
  });

  it("excludes branch-limited grants from roles and from school permissions", async () => {
    const { app } = setup([{ ...owner, branchId: "branch-1" }]);
    const agent = await signIn(app);

    const response = await agent.get(`/api/v1/schools/${schoolAId}/access`);

    expect(response.body.data.roles).toEqual([]);
    expect(response.body.data.presentation.primaryRoleKey).toBeNull();
    expect(response.body.data.school.permissions).toEqual([]);
  });

  it("excludes grants of inactive roles", async () => {
    const { app } = setup([{ ...principal, active: false }]);
    const agent = await signIn(app);

    const response = await agent.get(`/api/v1/schools/${schoolAId}/access`);

    expect(response.body.data.roles).toEqual([]);
    expect(response.body.data.school.permissions).toEqual([]);
  });

  it("uses the same grants as the permissions returned by /auth/schools", async () => {
    const { app } = setup([
      owner,
      principal,
      { key: "school_admin", permissions: ["timetable.read"] },
    ]);
    const agent = await signIn(app);

    const access = await agent.get(`/api/v1/schools/${schoolAId}/access`);
    const schools = await agent.get("/api/v1/auth/schools");

    expect(schools.body).toEqual({ data: [access.body.data.school] });
    expect(schools.body.data[0]).not.toHaveProperty("roles");
  });

  it("never returns another user's or another school's roles", async () => {
    const { app } = setup([], [owner]);
    const agentA = await signIn(app);

    const ownSchool = await agentA.get(`/api/v1/schools/${schoolAId}/access`);
    const otherSchool = await agentA.get(`/api/v1/schools/${schoolBId}/access`);

    expect(ownSchool.body.data.roles).toEqual([]);
    expect(otherSchool.status).toBe(404);
    expect(otherSchool.body.error.code).toBe("SCHOOL_NOT_FOUND");
    expect(JSON.stringify(otherSchool.body)).not.toContain("school_owner_director");
  });

  it("ignores client-supplied role claims", async () => {
    const { app } = setup([principal]);
    const agent = await signIn(app);

    const plain = await agent.get(`/api/v1/schools/${schoolAId}/access`);
    const claimed = await agent
      .get(
        `/api/v1/schools/${schoolAId}/access?role=school_owner_director&primaryRoleKey=school_owner_director`,
      )
      .set("X-Elimara-Role", "school_owner_director")
      .send({ roles: [{ key: "school_owner_director" }] });

    expect(claimed.status).toBe(200);
    expect(claimed.body).toEqual(plain.body);
    expect(claimed.body.data.roles).toEqual([
      { key: "principal_headteacher", scope: { type: "school" } },
    ]);
  });

  it("keeps the landing role presentation-only: same grants give the same permissions in any order", async () => {
    const first = setup([owner, principal]);
    const second = setup([principal, owner]);
    const agentFirst = await signIn(first.app);
    const agentSecond = await signIn(second.app);

    const a = await agentFirst.get(`/api/v1/schools/${schoolAId}/access`);
    const b = await agentSecond.get(`/api/v1/schools/${schoolAId}/access`);

    expect(a.body).toEqual(b.body);
  });

  it("denies anonymous requests without returning role context", async () => {
    const { app } = setup([owner]);

    const response = await request(app).get(`/api/v1/schools/${schoolAId}/access`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
    expect(response.body).not.toHaveProperty("data");
  });

  it("fails closed without partial roles when role context cannot be computed", async () => {
    const { app, store } = setup([owner]);
    const agent = await signIn(app);
    store.failSchoolAccessContext = true;

    const response = await agent.get(`/api/v1/schools/${schoolAId}/access`);

    expect(response.status).toBe(500);
    expect(response.body).not.toHaveProperty("data");
    expect(JSON.stringify(response.body)).not.toContain("school_owner_director");
  });
});
