import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { CalendarService } from "./calendar-service.js";
import { FakeCalendarStore } from "./test-support/fake-calendar-store.js";
import { MultiUserIdentityStore } from "./test-support/multi-user-identity-store.js";

/**
 * TD-9 Stage 4b calendar routes, against an in-memory store that applies the same rules as the
 * Prisma store. These tests prove routing, authorization, scope and lifecycle; database
 * constraints and row locking are proven separately against PostgreSQL (Stage 4a suite, and the
 * Stage 4c integration suite). Permission sets are test fixtures only; nothing is granted.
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
const deputyKeys = ["calendar.read", "calendar.manage"];
const headKeys = ["calendar.read", "calendar.manage", "calendar.confirm"];

const event = {
  category: "SPORTS",
  title: "Inter-house athletics",
  startsOn: "2026-12-01",
  endsOn: "2026-12-01",
  startsAt: "08:00",
  endsAt: "12:30",
  location: "Main field",
};

function setup() {
  const identity = new MultiUserIdentityStore();
  const store = new FakeCalendarStore();
  const user = (
    name: string,
    schoolId: string,
    schoolPermissions: string[],
    branches: Array<{ branchId: string; permissions: string[] }> = [],
  ) => {
    const userId = `user-${name}`;
    identity.users.set(userId, {
      id: userId,
      email: `${name}@school.test`,
      passwordHash: `hash:${password}`,
      status: "ACTIVE",
    });
    identity.access.set(`${schoolId}:${userId}`, {
      id: schoolId,
      name: "School",
      permissions: schoolPermissions,
    });
    for (const branch of branches) {
      identity.branchAccess.set(`${schoolId}:${branch.branchId}:${userId}`, {
        schoolId,
        schoolName: "School",
        branchId: branch.branchId,
        branchName: branch.branchId === north ? "North" : "South",
        permissions: branch.permissions,
      });
    }
    store.memberships.set(`${schoolId}:${userId}`, `member-${name}`);
  };
  user("deputy", schoolA, deputyKeys);
  user("head", schoolA, headKeys);
  user("reader", schoolA, ["calendar.read"]);
  user("teacher", schoolA, ["timetable.read"]);
  // Branch-only grants: no school-wide calendar permission at all.
  user("branchdeputy", schoolA, [], [{ branchId: north, permissions: deputyKeys }]);
  user("branchhead", schoolA, [], [{ branchId: north, permissions: headKeys }]);
  user("headb", schoolB, headKeys);
  const app = createApp(config, {
    authService: new AuthService(identity, hasher, config),
    calendarService: new CalendarService(store),
    checkDatabase: async () => {},
  });
  return { app, store };
}

async function login(app: ReturnType<typeof createApp>, name: string) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/v1/auth/login")
    .send({ email: `${name}@school.test`, password });
  const csrf = (response.headers["set-cookie"] as string[])
    .find((cookie) => cookie.startsWith(`${config.CSRF_COOKIE_NAME}=`))
    ?.split(";")[0]
    ?.split("=")[1];
  if (!csrf) throw new Error("Login did not set a CSRF token.");
  return {
    agent,
    get: (path: string) => agent.get(`/api/v1/schools/${path}`),
    post: (path: string, body: unknown = {}) =>
      agent.post(`/api/v1/schools/${path}`).set("X-CSRF-Token", csrf).send(body),
    patch: (path: string, body: unknown) =>
      agent.patch(`/api/v1/schools/${path}`).set("X-CSRF-Token", csrf).send(body),
  };
}

const events = (schoolId = schoolA) => `${schoolId}/calendar/events`;
const branchEvents = (branchId: string) => `${schoolA}/branches/${branchId}/calendar/events`;

async function draft(app: ReturnType<typeof createApp>, by = "deputy", overrides = {}) {
  const session = await login(app, by);
  const created = await session.post(events(), { ...event, ...overrides });
  expect(created.status).toBe(201);
  return { session, id: created.body.data.id as string };
}

describe("Calendar: authentication, CSRF and permissions", () => {
  it("requires authentication and CSRF", async () => {
    const { app } = setup();
    expect((await request(app).get(`/api/v1/schools/${events()}`)).status).toBe(401);
    const { agent } = await login(app, "deputy");
    const noCsrf = await agent.post(`/api/v1/schools/${events()}`).send(event);
    expect([noCsrf.status, noCsrf.body.error.code]).toEqual([403, "CSRF_VALIDATION_FAILED"]);
  });

  it("denies every route without a calendar permission", async () => {
    const { app } = setup();
    const { id } = await draft(app);
    const teacher = await login(app, "teacher");
    const item = randomUUID();
    const calls = [
      teacher.get(events()),
      teacher.post(events(), event),
      teacher.patch(`${events()}/${id}`, { title: "Changed" }),
      teacher.post(`${events()}/${id}/confirm`),
      teacher.post(`${events()}/${id}/cancel`),
      teacher.get(`${events()}/${id}/checklist`),
      teacher.post(`${events()}/${id}/checklist`, { title: "Item", dueOn: "2026-11-30" }),
      teacher.patch(`${events()}/${id}/checklist/${item}`, { completed: true }),
    ];
    for (const response of await Promise.all(calls)) expect(response.status).toBe(403);
  });

  it("lets calendar.read read but not change", async () => {
    const { app } = setup();
    const { id } = await draft(app);
    const reader = await login(app, "reader");

    expect((await reader.get(events())).body.data.map((row: { id: string }) => row.id)).toEqual([
      id,
    ]);
    expect((await reader.get(`${events()}/${id}/checklist`)).status).toBe(200);
    expect((await reader.post(events(), event)).status).toBe(403);
    expect((await reader.patch(`${events()}/${id}`, { title: "Changed" })).status).toBe(403);
    expect(
      (await reader.post(`${events()}/${id}/checklist`, { title: "Item", dueOn: "2026-11-30" }))
        .status,
    ).toBe(403);
  });
});

describe("Calendar: creating and editing drafts", () => {
  it("creates a draft and edits it, recording history", async () => {
    const { app, store } = setup();
    const { session, id } = await draft(app);

    const fetched = await session.get(`${events()}?from=2026-11-01&to=2026-12-31&category=SPORTS`);
    expect(fetched.body.data[0]).toMatchObject({ id, status: "DRAFT", branchId: null, ...event });
    const edited = await session.patch(`${events()}/${id}`, {
      title: "Athletics day",
      location: null,
    });
    expect(edited.body.data).toMatchObject({
      status: "DRAFT",
      title: "Athletics day",
      location: null,
    });
    expect(store.history.map((row) => row.action)).toEqual(["CREATED", "UPDATED"]);
  });

  it("refuses invalid event data", async () => {
    const { app } = setup();
    const { session, id } = await draft(app);
    const invalid = [
      { ...event, endsOn: "2026-11-30" },
      { ...event, startsAt: "8:00" },
      { ...event, startsAt: null, endsAt: "09:00" },
      { ...event, startsAt: "10:00", endsAt: "09:00" },
      { ...event, title: "   " },
      { ...event, title: "x".repeat(121) },
      { ...event, category: "PICNIC" },
      { ...event, description: "Long text is not part of the first version." },
      { ...event, location: "  " },
    ];
    for (const body of invalid) expect((await session.post(events(), body)).status).toBe(400);
    // A patch that would make the merged event invalid is refused too.
    const bad = await session.patch(`${events()}/${id}`, { startsOn: "2026-12-05" });
    expect([bad.status, bad.body.error.code]).toEqual([400, "INVALID_EVENT"]);
    expect((await session.patch(`${events()}/${id}`, {})).status).toBe(400);
  });
});

describe("Calendar: confirmation authority", () => {
  it("refuses confirmation and cancellation to the Deputy", async () => {
    const { app } = setup();
    const { session, id } = await draft(app);

    expect((await session.post(`${events()}/${id}/confirm`)).status).toBe(403);
    expect((await session.post(`${events()}/${id}/cancel`)).status).toBe(403);
  });

  it("returns a confirmed event to draft when the Deputy edits it", async () => {
    const { app, store } = setup();
    const { session, id } = await draft(app);
    const head = await login(app, "head");
    expect((await head.post(`${events()}/${id}/confirm`)).body.data.status).toBe("CONFIRMED");

    const edited = await session.patch(`${events()}/${id}`, { startsAt: "09:00" });

    expect(edited.body.data.status).toBe("DRAFT");
    expect(store.history.map((row) => [row.action, row.fromStatus, row.toStatus])).toEqual([
      ["CREATED", null, "DRAFT"],
      ["CONFIRMED", "DRAFT", "CONFIRMED"],
      ["UPDATED", null, null],
      ["RETURNED_TO_DRAFT", "CONFIRMED", "DRAFT"],
    ]);
  });

  it("keeps a confirmed event confirmed when a calendar.confirm holder edits it", async () => {
    const { app } = setup();
    const { id } = await draft(app);
    const head = await login(app, "head");
    await head.post(`${events()}/${id}/confirm`);

    const edited = await head.patch(`${events()}/${id}`, { location: "Sports hall" });

    expect(edited.body.data).toMatchObject({ status: "CONFIRMED", location: "Sports hall" });
  });

  it("treats a cancelled event as final", async () => {
    const { app } = setup();
    const { session, id } = await draft(app);
    const head = await login(app, "head");
    expect((await head.post(`${events()}/${id}/cancel`)).body.data.status).toBe("CANCELLED");

    for (const response of [
      await head.post(`${events()}/${id}/confirm`),
      await head.post(`${events()}/${id}/cancel`),
      await head.patch(`${events()}/${id}`, { title: "Reopened?" }),
      await session.patch(`${events()}/${id}`, { title: "Reopened?" }),
      await session.post(`${events()}/${id}/checklist`, { title: "Item", dueOn: "2026-11-30" }),
    ]) {
      expect([response.status, response.body.error.code]).toEqual([409, "INVALID_STATE"]);
    }
  });

  it("keeps history consistent when confirmations and cancellations race", async () => {
    const { app, store } = setup();
    const { id } = await draft(app);
    const head = await login(app, "head");

    const confirms = await Promise.all([
      head.post(`${events()}/${id}/confirm`),
      head.post(`${events()}/${id}/confirm`),
    ]);
    expect(confirms.map((response) => response.status).sort()).toEqual([200, 409]);

    const { id: second } = await draft(app);
    await Promise.all([
      head.post(`${events()}/${second}/confirm`),
      head.post(`${events()}/${second}/cancel`),
    ]);
    const chain = store.history.filter((row) => row.eventId === second && row.toStatus !== null);
    for (let index = 1; index < chain.length; index += 1) {
      expect(chain[index]?.fromStatus).toBe(chain[index - 1]?.toStatus);
    }
    expect(chain.at(-1)?.toStatus).toBe("CANCELLED");
  });
});

describe("Calendar: preparation checklist", () => {
  it("adds, lists, completes, reopens and edits checklist items", async () => {
    const { app, store } = setup();
    const { session, id } = await draft(app);

    const added = await session.post(`${events()}/${id}/checklist`, {
      title: "Book the field",
      dueOn: "2026-11-28",
    });
    expect(added.status).toBe(201);
    const itemId = added.body.data.id as string;
    expect((await session.get(`${events()}/${id}/checklist`)).body.data).toHaveLength(1);

    const done = await session.patch(`${events()}/${id}/checklist/${itemId}`, { completed: true });
    expect(done.body.data).toMatchObject({ completed: true });
    expect(done.body.data.completedAt).toEqual(expect.any(String));
    const reopened = await session.patch(`${events()}/${id}/checklist/${itemId}`, {
      completed: false,
    });
    expect(reopened.body.data).toMatchObject({ completed: false, completedAt: null });
    await session.patch(`${events()}/${id}/checklist/${itemId}`, { title: "Book the main field" });

    expect(
      store.history.filter((row) => row.checklistItemId === itemId).map((row) => row.action),
    ).toEqual([
      "CHECKLIST_ITEM_ADDED",
      "CHECKLIST_ITEM_COMPLETED",
      "CHECKLIST_ITEM_REOPENED",
      "CHECKLIST_ITEM_UPDATED",
    ]);
  });

  it("keeps checklist items inside their event", async () => {
    const { app } = setup();
    const { session, id } = await draft(app);
    const { id: other } = await draft(app);
    const added = await session.post(`${events()}/${other}/checklist`, {
      title: "Other event's item",
      dueOn: "2026-11-28",
    });

    const crossEvent = await session.patch(`${events()}/${id}/checklist/${added.body.data.id}`, {
      completed: true,
    });
    expect(crossEvent.status).toBe(404);
    expect(
      (await session.patch(`${events()}/${id}/checklist/${randomUUID()}`, { completed: true }))
        .status,
    ).toBe(404);
    expect(
      (await session.post(`${events()}/${id}/checklist`, { title: " ", dueOn: "2026-11-28" }))
        .status,
    ).toBe(400);
  });
});

describe("Calendar: school and branch isolation", () => {
  it("never shows or changes another school's events", async () => {
    const { app } = setup();
    const { id } = await draft(app);
    const headB = await login(app, "headb");

    expect((await headB.get(events(schoolB))).body.data).toEqual([]);
    expect((await headB.patch(`${events(schoolB)}/${id}`, { title: "Cross" })).status).toBe(404);
    expect((await headB.post(`${events(schoolB)}/${id}/confirm`)).status).toBe(404);
    expect((await headB.get(`${events(schoolB)}/${id}/checklist`)).status).toBe(404);
    // No membership in school A at all.
    const foreign = await headB.get(events(schoolA));
    expect([foreign.status, foreign.body.error.code]).toEqual([404, "SCHOOL_NOT_FOUND"]);
  });

  it("limits branch events to grants on that exact branch", async () => {
    const { app } = setup();
    const branchDeputy = await login(app, "branchdeputy");
    const created = await branchDeputy.post(branchEvents(north), event);
    expect(created.body.data).toMatchObject({ branchId: north, status: "DRAFT" });
    const branchId = created.body.data.id as string;
    const { id: schoolEvent } = await draft(app);

    // The branch scope sees its own event and never the school-wide one.
    expect(
      (await branchDeputy.get(branchEvents(north))).body.data.map((row: { id: string }) => row.id),
    ).toEqual([branchId]);
    expect(
      (await branchDeputy.patch(`${branchEvents(north)}/${schoolEvent}`, { title: "X" })).status,
    ).toBe(404);
    // A branch grant never opens the school scope or another branch.
    expect((await branchDeputy.get(events())).status).toBe(403);
    expect((await branchDeputy.get(branchEvents(south))).status).toBe(403);

    // School-wide grants do not reach branch events.
    const head = await login(app, "head");
    expect((await head.get(events())).body.data.map((row: { id: string }) => row.id)).toEqual([
      schoolEvent,
    ]);
    expect((await head.post(`${events()}/${branchId}/confirm`)).status).toBe(404);
    expect((await head.get(branchEvents(north))).status).toBe(403);

    // Confirmation in a branch needs calendar.confirm on that branch.
    expect((await branchDeputy.post(`${branchEvents(north)}/${branchId}/confirm`)).status).toBe(
      403,
    );
    const branchHead = await login(app, "branchhead");
    expect(
      (await branchHead.post(`${branchEvents(north)}/${branchId}/confirm`)).body.data.status,
    ).toBe("CONFIRMED");
  });
});

describe("Calendar: history holds identifiers, actions and statuses only", () => {
  it("never copies titles, locations or checklist text into history", async () => {
    const { app, store } = setup();
    const { session, id } = await draft(app, "deputy", {
      title: "Parents evening",
      location: "Hall B",
    });
    await session.post(`${events()}/${id}/checklist`, {
      title: "Print the agenda",
      dueOn: "2026-11-28",
    });
    await session.patch(`${events()}/${id}`, { title: "Parents and guardians evening" });

    const serialized = JSON.stringify(store.history);
    for (const text of ["Parents", "Hall B", "Print the agenda", "guardians"]) {
      expect(serialized).not.toContain(text);
    }
    for (const row of store.history) {
      expect(Object.keys(row).sort()).toEqual([
        "action",
        "actorMembershipId",
        "checklistItemId",
        "eventId",
        "fromStatus",
        "schoolId",
        "toStatus",
      ]);
    }
  });
});
