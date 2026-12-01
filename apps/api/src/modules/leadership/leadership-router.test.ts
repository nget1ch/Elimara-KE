import { randomUUID } from "node:crypto";
import type { SchoolAccessContextRecord, SchoolAccessRecord } from "@elimara/database";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { createMockPrismaForPortalTests } from "../portal-entitlements/test-support/mock-prisma-for-portal-tests.js";
import { LeadershipService } from "./leadership-service.js";
import { FakeLeadershipStore } from "./test-support/fake-leadership-store.js";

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

/** Test fixtures only: proposed Stage 1 mappings (proposal §6); nothing is granted anywhere. */
const deputyKeys = [
  "leadership.reports.submit",
  "leadership.tasks.work",
  "leadership.matters.raise",
  "leadership.matters.respond",
];
const headteacherKeys = [
  "leadership.reports.review",
  "leadership.tasks.assign",
  "leadership.matters.raise",
  "leadership.matters.respond",
];

/** An identity store that serves several users per school, keyed by school and user. */
class MultiUserIdentityStore extends FakeIdentityStore {
  readonly access = new Map<string, SchoolAccessRecord>();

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
}

type UserName =
  | "deputy"
  | "head"
  | "teacher"
  | "branchdeputy"
  | "dual"
  | "otherdeputy"
  | "headb"
  | "deputyb";

function setup() {
  const identity = new MultiUserIdentityStore();
  const store = new FakeLeadershipStore();
  const users = {} as Record<UserName, { email: string; membershipId: string }>;
  const addUser = (
    name: UserName,
    schoolId: string,
    permissions: string[],
    memberPermissions = permissions,
  ) => {
    const userId = `user-${name}`;
    const email = `${name}@school.test`;
    identity.users.set(userId, {
      id: userId,
      email,
      passwordHash: `hash:${password}`,
      status: "ACTIVE",
    });
    identity.access.set(`${schoolId}:${userId}`, {
      id: schoolId,
      name: `School ${schoolId}`,
      permissions,
    });
    const member = store.addMember({ schoolId, userId, name, permissions: memberPermissions });
    users[name] = { email, membershipId: member.membershipId };
  };
  addUser("deputy", schoolA, deputyKeys);
  addUser("head", schoolA, headteacherKeys);
  addUser("teacher", schoolA, ["timetable.read"]);
  // A branch-only Deputy grant: school access is built from school-wide grants only, so none of
  // the Deputy keys reach the school context.
  addUser("branchdeputy", schoolA, [], []);
  addUser("dual", schoolA, [...deputyKeys, "leadership.reports.review"]);
  addUser("otherdeputy", schoolA, deputyKeys);
  addUser("headb", schoolB, headteacherKeys);
  addUser("deputyb", schoolB, deputyKeys);
  const authService = new AuthService(identity, hasher, config);
  const app = createApp(config, {
    authService,
    leadershipService: new LeadershipService(store),
    prisma: createMockPrismaForPortalTests(),
    checkDatabase: async () => {},
  });
  return { app, store, users };
}

type Session = { agent: request.SuperAgentTest; csrf: string };

async function login(app: ReturnType<typeof createApp>, email: string): Promise<Session> {
  const agent = request.agent(app);
  const response = await agent.post("/api/v1/auth/login").send({ email, password });
  const cookie = (response.headers["set-cookie"] as string[]).find((value) =>
    value.startsWith(`${config.CSRF_COOKIE_NAME}=`),
  );
  const csrf = cookie?.split(";")[0]?.split("=")[1];
  if (!csrf) throw new Error("Login did not set a CSRF cookie.");
  return { agent, csrf };
}

const base = (schoolId = schoolA) => `/api/v1/schools/${schoolId}/leadership`;
const post = (session: Session, path: string, body: unknown = {}) =>
  session.agent.post(path).set("X-CSRF-Token", session.csrf).send(body);
const patch = (session: Session, path: string, body: unknown) =>
  session.agent.patch(path).set("X-CSRF-Token", session.csrf).send(body);

const reportInput = {
  periodFrom: "2026-11-09",
  periodTo: "2026-11-13",
  sections: {
    ACADEMIC: "Grade 7 mathematics marks are behind; two classes still to enter.",
    CONCERNS_RECOMMENDATIONS: "Recommend a staff meeting on assessment deadlines.",
  },
};

async function submittedReport(
  app: ReturnType<typeof createApp>,
  users: ReturnType<typeof setup>["users"],
) {
  const deputy = await login(app, users.deputy.email);
  const created = await post(deputy, `${base()}/reports`, reportInput);
  expect(created.status).toBe(201);
  const submitted = await post(deputy, `${base()}/reports/${created.body.data.id}/submit`);
  expect(submitted.status).toBe(200);
  return { deputy, reportId: created.body.data.id as string };
}

describe("Leadership coordination: route authorization", () => {
  const someId = randomUUID();
  const routes: Array<[method: "get" | "post" | "patch", path: string, body?: unknown]> = [
    ["get", "/reports?scope=mine"],
    ["get", "/reports?scope=submitted"],
    ["post", "/reports", reportInput],
    ["get", `/reports/${someId}`],
    ["patch", `/reports/${someId}`, reportInput],
    ["post", `/reports/${someId}/submit`],
    ["post", `/reports/${someId}/entries`, { kind: "RESPONSE", body: "Noted." }],
    ["get", "/tasks?scope=mine"],
    ["get", "/tasks?scope=all"],
    ["get", "/tasks/assignees"],
    ["post", "/tasks", { title: "Check registers", assigneeMembershipId: someId }],
    ["get", `/tasks/${someId}`],
    ["patch", `/tasks/${someId}`, { title: "Updated" }],
    ["post", `/tasks/${someId}/entries`, { action: "START" }],
    ["get", "/matters"],
    ["get", "/matters/recipients"],
    ["post", "/matters", { subject: "Bus", body: "Late bus.", addressedToMembershipId: someId }],
    ["get", `/matters/${someId}`],
    ["post", `/matters/${someId}/entries`, { body: "Reply." }],
  ];

  it.each([
    ["a member with no leadership permission", "teacher"],
    ["a branch-only Deputy grant", "branchdeputy"],
  ])("denies every route to %s", async (_label, name) => {
    const { app, users } = setup();
    const session = await login(app, users[name as UserName].email);
    for (const [method, path, body] of routes) {
      const url = `${base()}${path}`;
      const response =
        method === "get"
          ? await session.agent.get(url)
          : method === "post"
            ? await post(session, url, body)
            : await patch(session, url, body);
      expect([method, path, response.status]).toEqual([method, path, 403]);
    }
  });

  it("requires authentication and CSRF", async () => {
    const { app, users } = setup();
    expect((await request(app).get(`${base()}/reports?scope=mine`)).status).toBe(401);
    const deputy = await login(app, users.deputy.email);
    const noCsrf = await deputy.agent.post(`${base()}/reports`).send(reportInput);
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe("CSRF_VALIDATION_FAILED");
  });

  it("keeps each list behind its own key", async () => {
    const { app, users } = setup();
    const deputy = await login(app, users.deputy.email);
    const head = await login(app, users.head.email);
    expect((await deputy.agent.get(`${base()}/reports?scope=submitted`)).status).toBe(403);
    expect((await deputy.agent.get(`${base()}/tasks?scope=all`)).status).toBe(403);
    expect((await deputy.agent.get(`${base()}/tasks/assignees`)).status).toBe(403);
    expect((await head.agent.get(`${base()}/reports?scope=mine`)).status).toBe(403);
    expect((await head.agent.get(`${base()}/tasks?scope=mine`)).status).toBe(403);
    expect((await post(head, `${base()}/reports`, reportInput)).status).toBe(403);
  });
});

describe("Leadership coordination: reports", () => {
  it("runs the draft, submit, respond, follow-up and close workflow", async () => {
    const { app, users } = setup();
    const deputy = await login(app, users.deputy.email);
    const head = await login(app, users.head.email);

    const created = await post(deputy, `${base()}/reports`, reportInput);
    expect(created.status).toBe(201);
    const reportId = created.body.data.id;
    expect(created.body.data.status).toBe("DRAFT");
    expect(created.body.data.viewerIsAuthor).toBe(true);
    expect(created.body.data.sections.map((s: { section: string }) => s.section)).toEqual([
      "ACADEMIC",
      "CONCERNS_RECOMMENDATIONS",
    ]);

    // The Headteacher never sees drafts.
    expect((await head.agent.get(`${base()}/reports/${reportId}`)).status).toBe(404);
    expect((await head.agent.get(`${base()}/reports?scope=submitted`)).body.data).toEqual([]);

    const updated = await patch(deputy, `${base()}/reports/${reportId}`, {
      ...reportInput,
      sections: { ...reportInput.sections, STAFF: "Two teachers absent this week." },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.sections).toHaveLength(3);

    const submitted = await post(deputy, `${base()}/reports/${reportId}/submit`);
    expect(submitted.body.data.status).toBe("SUBMITTED");
    expect(submitted.body.data.submittedAt).toEqual(expect.any(String));

    const list = await head.agent.get(`${base()}/reports?scope=submitted`);
    expect(list.body.data.map((report: { id: string }) => report.id)).toEqual([reportId]);
    expect(list.body.data[0].viewerIsAuthor).toBe(false);

    const response = await post(head, `${base()}/reports/${reportId}/entries`, {
      kind: "RESPONSE",
      body: "Thank you. Please follow up with Grade 7.",
    });
    expect(response.status).toBe(201);
    expect(response.body.data.status).toBe("SUBMITTED");

    const requested = await post(head, `${base()}/reports/${reportId}/entries`, {
      kind: "FOLLOW_UP_REQUESTED",
      body: "Which teachers are behind?",
    });
    expect(requested.body.data.status).toBe("FOLLOW_UP_REQUESTED");

    const provided = await post(deputy, `${base()}/reports/${reportId}/entries`, {
      kind: "FOLLOW_UP_PROVIDED",
      body: "Two teachers; both have agreed dates.",
    });
    expect(provided.body.data.status).toBe("SUBMITTED");

    const closed = await post(head, `${base()}/reports/${reportId}/entries`, { kind: "CLOSED" });
    expect(closed.body.data.status).toBe("CLOSED");
    expect(closed.body.data.entries.map((entry: { kind: string }) => entry.kind)).toEqual([
      "RESPONSE",
      "FOLLOW_UP_REQUESTED",
      "FOLLOW_UP_PROVIDED",
      "CLOSED",
    ]);

    const afterClose = await post(head, `${base()}/reports/${reportId}/entries`, {
      kind: "RESPONSE",
      body: "One more thing.",
    });
    expect(afterClose.status).toBe(409);
  });

  it("makes a submitted report immutable", async () => {
    const { app, users } = setup();
    const { deputy, reportId } = await submittedReport(app, users);

    expect((await patch(deputy, `${base()}/reports/${reportId}`, reportInput)).status).toBe(409);
    expect((await post(deputy, `${base()}/reports/${reportId}/submit`)).status).toBe(409);
  });

  it("separates the author from the reviewer", async () => {
    const { app, users } = setup();
    const { deputy, reportId } = await submittedReport(app, users);
    const head = await login(app, users.head.email);

    // The Deputy cannot review, and the Headteacher cannot provide the author's follow-up.
    const deputyReview = await post(deputy, `${base()}/reports/${reportId}/entries`, {
      kind: "RESPONSE",
      body: "Self-approved.",
    });
    expect(deputyReview.status).toBe(403);
    await post(head, `${base()}/reports/${reportId}/entries`, {
      kind: "FOLLOW_UP_REQUESTED",
      body: "More detail, please.",
    });
    const headFollowUp = await post(head, `${base()}/reports/${reportId}/entries`, {
      kind: "FOLLOW_UP_PROVIDED",
      body: "On the Deputy's behalf.",
    });
    expect(headFollowUp.status).toBe(403);

    // A user holding both keys still cannot review their own report.
    const dual = await login(app, users.dual.email);
    const own = await post(dual, `${base()}/reports`, reportInput);
    await post(dual, `${base()}/reports/${own.body.data.id}/submit`);
    const selfReview = await post(dual, `${base()}/reports/${own.body.data.id}/entries`, {
      kind: "CLOSED",
    });
    expect(selfReview.status).toBe(403);
  });

  it("hides another Deputy's drafts and reports", async () => {
    const { app, users } = setup();
    const { reportId } = await submittedReport(app, users);
    const other = await login(app, users.otherdeputy.email);

    expect((await other.agent.get(`${base()}/reports/${reportId}`)).status).toBe(404);
    expect((await other.agent.get(`${base()}/reports?scope=mine`)).body.data).toEqual([]);
  });

  it("validates the report period, sections and term", async () => {
    const { app, users } = setup();
    const deputy = await login(app, users.deputy.email);
    const bad = [
      { ...reportInput, periodFrom: "2026-11-20", periodTo: "2026-11-01" },
      { ...reportInput, periodFrom: "2025-01-01", periodTo: "2026-11-01" },
      { ...reportInput, sections: { ACADEMIC: "x".repeat(4001) } },
      { ...reportInput, sections: { SAFEGUARDING: "Not a section." } },
      { ...reportInput, termId: randomUUID() },
      { ...reportInput, figures: { invented: 1 } },
    ];
    for (const body of bad) {
      expect((await post(deputy, `${base()}/reports`, body)).status).toBe(400);
    }
  });

  it("snapshots the author's outstanding delegated tasks at submission", async () => {
    const { app, users } = setup();
    const head = await login(app, users.head.email);
    const deputy = await login(app, users.deputy.email);
    await post(head, `${base()}/tasks`, {
      title: "Review Grade 8 timetable",
      assigneeMembershipId: users.deputy.membershipId,
      dueOn: "2026-11-30",
    });

    const created = await post(deputy, `${base()}/reports`, reportInput);
    const submitted = await post(deputy, `${base()}/reports/${created.body.data.id}/submit`);

    expect(submitted.body.data.figures.delegatedTasks.open).toBe(1);
    expect(submitted.body.data.figures.delegatedTasks.items[0].title).toBe(
      "Review Grade 8 timetable",
    );
  });

  it("writes audit events with identifiers only, never report text", async () => {
    const { app, users, store } = setup();
    await submittedReport(app, users);

    expect(store.audit.map((event) => event.eventType)).toEqual([
      "LEADERSHIP_REPORT_CREATED",
      "LEADERSHIP_REPORT_SUBMITTED",
    ]);
    expect(JSON.stringify(store.audit)).not.toContain("mathematics");
  });
});

describe("Leadership coordination: delegated tasks", () => {
  it("lets the Headteacher assign and the Deputy work the task", async () => {
    const { app, users } = setup();
    const head = await login(app, users.head.email);
    const deputy = await login(app, users.deputy.email);

    const assignees = await head.agent.get(`${base()}/tasks/assignees`);
    const names = assignees.body.data.map((member: { name: string }) => member.name);
    expect(names).toContain("deputy");
    expect(names).not.toContain("head");
    expect(names).not.toContain("teacher");
    expect(names).not.toContain("branchdeputy");
    expect(names).not.toContain("deputyb");

    const task = await post(head, `${base()}/tasks`, {
      title: "Confirm cover for Thursday",
      assigneeMembershipId: users.deputy.membershipId,
    });
    expect(task.status).toBe(201);
    const taskId = task.body.data.id;

    const mine = await deputy.agent.get(`${base()}/tasks?scope=mine`);
    expect(mine.body.data.map((row: { id: string }) => row.id)).toEqual([taskId]);

    expect(
      (await post(head, `${base()}/tasks/${taskId}/entries`, { action: "START" })).status,
    ).toBe(403);
    expect(
      (await post(deputy, `${base()}/tasks/${taskId}/entries`, { action: "CANCEL" })).status,
    ).toBe(403);
    expect((await patch(deputy, `${base()}/tasks/${taskId}`, { title: "Mine now" })).status).toBe(
      403,
    );

    const started = await post(deputy, `${base()}/tasks/${taskId}/entries`, { action: "START" });
    expect(started.body.data.status).toBe("IN_PROGRESS");
    const noted = await post(deputy, `${base()}/tasks/${taskId}/entries`, {
      action: "NOTE",
      note: "Two teachers available.",
    });
    expect(noted.body.data.status).toBe("IN_PROGRESS");
    const done = await post(deputy, `${base()}/tasks/${taskId}/entries`, { action: "COMPLETE" });
    expect(done.body.data.status).toBe("DONE");
    expect(done.body.data.entries.map((entry: { kind: string }) => entry.kind)).toEqual([
      "ASSIGNED",
      "STARTED",
      "NOTE",
      "COMPLETED",
    ]);

    expect(
      (await post(head, `${base()}/tasks/${taskId}/entries`, { action: "CANCEL" })).status,
    ).toBe(409);
  });

  it("rejects self-assignment and assignees without the work permission", async () => {
    const { app, users } = setup();
    const head = await login(app, users.head.email);
    const attempt = (assigneeMembershipId: string) =>
      post(head, `${base()}/tasks`, { title: "A task", assigneeMembershipId });

    const self = await attempt(users.head.membershipId);
    expect([self.status, self.body.error.code]).toEqual([400, "SELF_ASSIGNMENT"]);
    for (const name of ["teacher", "branchdeputy", "deputyb"] as const) {
      const response = await attempt(users[name as UserName].membershipId);
      expect([name, response.status, response.body.error.code]).toEqual([
        name,
        400,
        "INVALID_RELATIONSHIP",
      ]);
    }
  });

  it("hides tasks assigned to someone else from a worker", async () => {
    const { app, users } = setup();
    const head = await login(app, users.head.email);
    const task = await post(head, `${base()}/tasks`, {
      title: "Private to the Deputy",
      assigneeMembershipId: users.deputy.membershipId,
    });
    const other = await login(app, users.otherdeputy.email);

    expect((await other.agent.get(`${base()}/tasks/${task.body.data.id}`)).status).toBe(404);
  });
});

describe("Leadership coordination: optional calendar event links (TD-9 Stage 4b)", () => {
  it("links a task to a non-cancelled event in the same school, and keeps the link optional", async () => {
    const { app, store, users } = setup();
    const linkable = randomUUID();
    const cancelled = randomUUID();
    const otherSchool = randomUUID();
    store.calendarEvents.set(linkable, { schoolId: schoolA, status: "CONFIRMED" });
    store.calendarEvents.set(cancelled, { schoolId: schoolA, status: "CANCELLED" });
    store.calendarEvents.set(otherSchool, { schoolId: schoolB, status: "DRAFT" });
    const head = await login(app, users.head.email);
    const assign = (calendarEventId?: string | null) =>
      post(head, `${base()}/tasks`, {
        title: "Prepare the hall",
        assigneeMembershipId: users.deputy.membershipId,
        ...(calendarEventId !== undefined ? { calendarEventId } : {}),
      });

    const unlinked = await assign();
    expect([unlinked.status, unlinked.body.data.calendarEventId]).toEqual([201, null]);
    const linked = await assign(linkable);
    expect(linked.body.data.calendarEventId).toBe(linkable);
    for (const eventId of [cancelled, otherSchool, randomUUID()]) {
      const refused = await assign(eventId);
      expect([refused.status, refused.body.error.code]).toEqual([400, "INVALID_RELATIONSHIP"]);
    }

    // Linking and unlinking an existing task.
    const taskId = unlinked.body.data.id as string;
    const link = await patch(head, `${base()}/tasks/${taskId}`, { calendarEventId: linkable });
    expect(link.body.data.calendarEventId).toBe(linkable);
    const unlink = await patch(head, `${base()}/tasks/${taskId}`, { calendarEventId: null });
    expect(unlink.body.data.calendarEventId).toBeNull();
    expect(
      (await patch(head, `${base()}/tasks/${taskId}`, { calendarEventId: otherSchool })).status,
    ).toBe(400);

    // The Deputy still works a linked task exactly as before.
    const deputy = await login(app, users.deputy.email);
    const started = await post(deputy, `${base()}/tasks/${linked.body.data.id}/entries`, {
      action: "START",
    });
    expect(started.body.data).toMatchObject({ status: "IN_PROGRESS", calendarEventId: linkable });
  });
});

describe("Leadership coordination: matters", () => {
  it("lets the two parties exchange, and only the addressee close", async () => {
    const { app, users } = setup();
    const deputy = await login(app, users.deputy.email);
    const head = await login(app, users.head.email);

    const recipients = await deputy.agent.get(`${base()}/matters/recipients`);
    const names = recipients.body.data.map((member: { name: string }) => member.name);
    expect(names).toContain("head");
    expect(names).not.toContain("deputy");

    const created = await post(deputy, `${base()}/matters`, {
      subject: "Exam room clash",
      body: "Grade 8 and Grade 9 are both booked in the hall on Friday.",
      addressedToMembershipId: users.head.membershipId,
    });
    expect(created.status).toBe(201);
    const matterId = created.body.data.id;

    const responded = await post(head, `${base()}/matters/${matterId}/entries`, {
      body: "Move Grade 9 to the library.",
    });
    expect(responded.body.data.status).toBe("RESPONDED");
    const replied = await post(deputy, `${base()}/matters/${matterId}/entries`, {
      body: "Done; the library is free.",
    });
    expect(replied.body.data.status).toBe("OPEN");
    const deputyClose = await post(deputy, `${base()}/matters/${matterId}/entries`, {
      body: "Closing.",
      close: true,
    });
    expect(deputyClose.status).toBe(403);
    const closed = await post(head, `${base()}/matters/${matterId}/entries`, {
      body: "Thanks.",
      close: true,
    });
    expect(closed.body.data.status).toBe("CLOSED");
    expect(
      (await post(deputy, `${base()}/matters/${matterId}/entries`, { body: "Reopen?" })).status,
    ).toBe(409);

    const other = await login(app, users.otherdeputy.email);
    expect((await other.agent.get(`${base()}/matters/${matterId}`)).status).toBe(404);
  });

  it("rejects matters addressed to yourself or to someone who cannot respond", async () => {
    const { app, users } = setup();
    const deputy = await login(app, users.deputy.email);
    const send = (addressedToMembershipId: string) =>
      post(deputy, `${base()}/matters`, { subject: "S", body: "B", addressedToMembershipId });

    expect((await send(users.deputy.membershipId)).body.error.code).toBe("SELF_ASSIGNMENT");
    expect((await send(users.teacher.membershipId)).body.error.code).toBe("INVALID_RELATIONSHIP");
    expect((await send(users.headb.membershipId)).body.error.code).toBe("INVALID_RELATIONSHIP");
  });
});

describe("Leadership coordination: school isolation", () => {
  it("never shows or accepts records across schools", async () => {
    const { app, users } = setup();
    const { reportId } = await submittedReport(app, users);
    const headB = await login(app, users.headb.email);

    // School B's Headteacher, in school B's context, cannot read school A's report.
    expect((await headB.agent.get(`${base(schoolB)}/reports/${reportId}`)).status).toBe(404);
    expect((await headB.agent.get(`${base(schoolB)}/reports?scope=submitted`)).body.data).toEqual(
      [],
    );
    // And has no membership in school A at all.
    expect((await headB.agent.get(`${base(schoolA)}/reports/${reportId}`)).status).toBe(404);
    // Assigning school A's Deputy from school B is rejected.
    const crossTask = await post(headB, `${base(schoolB)}/tasks`, {
      title: "Cross-school",
      assigneeMembershipId: users.deputy.membershipId,
    });
    expect(crossTask.body.error.code).toBe("INVALID_RELATIONSHIP");
  });
});
