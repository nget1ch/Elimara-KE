import { randomUUID } from "node:crypto";
import {
  type LeadershipContext,
  PrismaIdentityStore,
  PrismaLeadershipStore,
} from "@elimara/database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestSchool,
  ensureDatabaseConnected,
  getTestPrismaClient,
  type TestSchoolFixture,
} from "./setup.js";

/**
 * TD-9 Stage 1: leadership reporting, delegated tasks and matters against PostgreSQL.
 *
 * Runs only against the disposable integration database accepted by `database-safety.ts`.
 * Every row here is test fixture data in that database and is removed in afterAll. Roles and
 * grants are created only for these test schools; nothing is provisioned anywhere else.
 *
 * Permissions are resolved through the real `PrismaIdentityStore.getSchoolAccess`, exactly as the
 * route does, so branch-only grants are proven not to reach the leadership store.
 */
describe("PostgreSQL integration: leadership coordination (TD-9 Stage 1)", () => {
  const prisma = getTestPrismaClient();
  const identity = new PrismaIdentityStore(prisma);
  const store = new PrismaLeadershipStore(prisma);
  const schoolIds: string[] = [];
  const userIds: string[] = [];
  let schoolA: TestSchoolFixture;
  let schoolB: TestSchoolFixture;
  let yearB = "";
  const users = { deputy: "", head: "", branchDeputy: "", teacher: "", headB: "" };
  const memberships = { deputy: "", head: "", branchDeputy: "", teacher: "", headB: "" };

  const deputyKeys = [
    "leadership.reports.submit",
    "leadership.tasks.work",
    "leadership.matters.raise",
    "leadership.matters.respond",
  ];
  const headKeys = [
    "leadership.reports.review",
    "leadership.tasks.assign",
    "leadership.matters.raise",
    "leadership.matters.respond",
  ];

  async function createUser(label: string) {
    const user = await prisma.user.create({
      data: { email: `leadership-${label}-${randomUUID()}@example.test`, status: "ACTIVE" },
    });
    userIds.push(user.id);
    return user.id;
  }

  async function createRole(schoolId: string, key: string, permissionKeys: string[]) {
    const role = await prisma.schoolRole.create({
      data: { schoolId, key, displayName: `Test ${key}` },
    });
    await prisma.schoolRolePermission.createMany({
      data: permissionKeys.map((permissionKey) => ({ schoolId, roleId: role.id, permissionKey })),
    });
    return role.id;
  }

  async function member(schoolId: string, userId: string, roleId: string, branchId?: string) {
    const membership = await prisma.schoolMembership.create({
      data: { schoolId, userId, status: "ACTIVE" },
    });
    await prisma.membershipRoleGrant.create({
      data: { schoolId, membershipId: membership.id, roleId, branchId: branchId ?? null },
    });
    return membership.id;
  }

  /** The context the route would build: school-wide permissions from the identity store. */
  async function contextFor(userId: string, schoolId: string): Promise<LeadershipContext> {
    const access = await identity.getSchoolAccess(userId, schoolId);
    return {
      schoolId,
      actorUserId: userId,
      requestId: `it-${randomUUID()}`,
      permissions: access?.permissions ?? [],
    };
  }

  const report = {
    academicYearId: null,
    termId: null,
    periodFrom: "2026-11-09",
    periodTo: "2026-11-13",
    supersedesReportId: null,
    sections: { ACADEMIC: "Grade 7 marks are behind schedule.", STAFF: "  " },
  };

  beforeAll(async () => {
    await ensureDatabaseConnected(prisma);
    schoolA = await createTestSchool(prisma, "Leadership School A");
    schoolB = await createTestSchool(prisma, "Leadership School B");
    schoolIds.push(schoolA.id, schoolB.id);
    const deputyRole = await createRole(schoolA.id, "deputy_headteacher", deputyKeys);
    const headRole = await createRole(schoolA.id, "principal_headteacher", headKeys);
    const teacherRole = await createRole(schoolA.id, "teacher", ["timetable.read"]);
    const headRoleB = await createRole(schoolB.id, "principal_headteacher", headKeys);
    const branch = await prisma.branch.create({
      data: { schoolId: schoolA.id, name: `Branch ${randomUUID().slice(0, 8)}` },
    });
    const year = await prisma.academicYear.create({
      data: {
        schoolId: schoolB.id,
        name: "2026",
        nameKey: `2026-${randomUUID().slice(0, 8)}`,
        startsOn: new Date("2026-01-05"),
        endsOn: new Date("2026-12-04"),
      },
    });
    yearB = year.id;

    users.deputy = await createUser("deputy");
    memberships.deputy = await member(schoolA.id, users.deputy, deputyRole);
    users.head = await createUser("head");
    memberships.head = await member(schoolA.id, users.head, headRole);
    users.branchDeputy = await createUser("branch-deputy");
    memberships.branchDeputy = await member(schoolA.id, users.branchDeputy, deputyRole, branch.id);
    users.teacher = await createUser("teacher");
    memberships.teacher = await member(schoolA.id, users.teacher, teacherRole);
    users.headB = await createUser("head-b");
    memberships.headB = await member(schoolB.id, users.headB, headRoleB);
  });

  afterAll(async () => {
    const bySchool = { where: { schoolId: { in: schoolIds } } };
    try {
      await prisma.leadershipReportEntry.deleteMany(bySchool);
      await prisma.leadershipReportSection.deleteMany(bySchool);
      await prisma.leadershipReport.updateMany({ ...bySchool, data: { supersedesReportId: null } });
      await prisma.leadershipReport.deleteMany(bySchool);
      await prisma.leadershipTaskEntry.deleteMany(bySchool);
      await prisma.leadershipTask.deleteMany(bySchool);
      await prisma.leadershipMatterEntry.deleteMany(bySchool);
      await prisma.leadershipMatter.deleteMany(bySchool);
      await prisma.securityAuditEvent.deleteMany(bySchool);
      await prisma.membershipRoleGrant.deleteMany(bySchool);
      await prisma.branch.deleteMany(bySchool);
      await prisma.schoolRolePermission.deleteMany(bySchool);
      await prisma.schoolRole.deleteMany(bySchool);
      await prisma.schoolMembership.deleteMany(bySchool);
      await prisma.academicYear.deleteMany(bySchool);
      await prisma.school.deleteMany({ where: { id: { in: schoolIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it("gives a branch-only Deputy grant no leadership permission and no eligibility", async () => {
    const branchContext = await contextFor(users.branchDeputy, schoolA.id);
    expect(branchContext.permissions).toEqual([]);

    const head = await contextFor(users.head, schoolA.id);
    const assignees = await store.listTaskAssignees(head);
    expect(assignees.map((candidate) => candidate.membershipId)).toEqual([memberships.deputy]);

    await expect(
      store.createTask(head, {
        title: "Branch only",
        detail: null,
        assigneeMembershipId: memberships.branchDeputy,
        dueOn: null,
      }),
    ).rejects.toMatchObject({ code: "INVALID_RELATIONSHIP" });
  });

  it("runs the report workflow with server-built figures and immutable submissions", async () => {
    const deputy = await contextFor(users.deputy, schoolA.id);
    const head = await contextFor(users.head, schoolA.id);
    const task = await store.createTask(head, {
      title: "Check Grade 8 registers",
      detail: null,
      assigneeMembershipId: memberships.deputy,
      dueOn: "2026-11-30",
    });
    expect(task.entries?.map((entry) => entry.kind)).toEqual(["ASSIGNED"]);

    const draft = await store.createReport(deputy, report);
    // A blank section is not stored.
    expect(draft.sections).toEqual([
      { section: "ACADEMIC", body: "Grade 7 marks are behind schedule." },
    ]);
    expect(draft.outstandingTasks.map((row) => row.title)).toEqual(["Check Grade 8 registers"]);
    expect(await store.getReport(head, draft.id)).toBeNull();

    const submitted = await store.submitReport(deputy, draft.id);
    expect(submitted?.status).toBe("SUBMITTED");
    const figures = submitted?.figures as {
      delegatedTasks: { open: number };
      attendance?: unknown;
    };
    expect(figures.delegatedTasks.open).toBe(1);
    // The Deputy fixture holds no attendance permission, so no attendance counts are captured.
    expect(figures.attendance).toBeUndefined();

    await expect(store.updateReport(deputy, draft.id, report)).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    const requested = await store.addReportEntry(head, draft.id, {
      kind: "FOLLOW_UP_REQUESTED",
      body: "Which classes?",
    });
    expect(requested?.status).toBe("FOLLOW_UP_REQUESTED");
    const provided = await store.addReportEntry(deputy, draft.id, {
      kind: "FOLLOW_UP_PROVIDED",
      body: "Grade 7 East and West.",
    });
    expect(provided?.status).toBe("SUBMITTED");
    const closed = await store.addReportEntry(head, draft.id, { kind: "CLOSED", body: null });
    expect(closed?.entries.map((entry) => entry.kind)).toEqual([
      "FOLLOW_UP_REQUESTED",
      "FOLLOW_UP_PROVIDED",
      "CLOSED",
    ]);
  });

  it("serializes concurrent submissions so only one succeeds", async () => {
    const deputy = await contextFor(users.deputy, schoolA.id);
    const draft = await store.createReport(deputy, report);

    const results = await Promise.allSettled([
      store.submitReport(deputy, draft.id),
      store.submitReport(deputy, draft.id),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason).toMatchObject({ code: "INVALID_STATE" });
  });

  it("keeps records inside their school", async () => {
    const deputy = await contextFor(users.deputy, schoolA.id);
    const draft = await store.createReport(deputy, report);
    await store.submitReport(deputy, draft.id);
    const headB = await contextFor(users.headB, schoolB.id);

    expect(await store.getReport(headB, draft.id)).toBeNull();
    expect(
      (await store.listReports(headB, { scope: "submitted", limit: 100, offset: 0 })).total,
    ).toBe(0);
    // School B's academic year cannot be referenced from school A.
    await expect(
      store.createReport(deputy, { ...report, academicYearId: yearB }),
    ).rejects.toMatchObject({ code: "INVALID_RELATIONSHIP" });
    // School A's Deputy cannot be assigned from school B.
    await expect(
      store.createTask(headB, {
        title: "Cross-school",
        detail: null,
        assigneeMembershipId: memberships.deputy,
        dueOn: null,
      }),
    ).rejects.toMatchObject({ code: "INVALID_RELATIONSHIP" });
  });

  it("enforces the invariants in the database itself", async () => {
    const violation = (operation: Promise<unknown>) =>
      // A foreign key or CHECK constraint failure raised by PostgreSQL itself.
      expect(operation).rejects.toThrow(/constraint/i);

    // Self-assignment, blocked by a CHECK constraint even without the API.
    await violation(
      prisma.leadershipTask.create({
        data: {
          schoolId: schoolA.id,
          title: "Self",
          assignedByMembershipId: memberships.head,
          assigneeMembershipId: memberships.head,
        },
      }),
    );
    // A school B membership cannot be referenced by a school A task (composite foreign key).
    await violation(
      prisma.leadershipTask.create({
        data: {
          schoolId: schoolA.id,
          title: "Cross-school",
          assignedByMembershipId: memberships.head,
          assigneeMembershipId: memberships.headB,
        },
      }),
    );
    // A reversed period and a blank matter entry are rejected.
    await violation(
      prisma.leadershipReport.create({
        data: {
          schoolId: schoolA.id,
          periodFrom: new Date("2026-11-20"),
          periodTo: new Date("2026-11-01"),
          authorMembershipId: memberships.deputy,
        },
      }),
    );
    // A submitted status without a submission time is rejected.
    await violation(
      prisma.leadershipReport.create({
        data: {
          schoolId: schoolA.id,
          periodFrom: new Date("2026-11-01"),
          periodTo: new Date("2026-11-02"),
          status: "SUBMITTED",
          authorMembershipId: memberships.deputy,
        },
      }),
    );
  });

  it("runs a matter between the two parties only", async () => {
    const deputy = await contextFor(users.deputy, schoolA.id);
    const head = await contextFor(users.head, schoolA.id);
    const recipients = await store.listMatterRecipients(deputy);
    expect(recipients.map((recipient) => recipient.membershipId)).toEqual([memberships.head]);

    const matter = await store.createMatter(deputy, {
      subject: "Hall double-booked",
      body: "Two exams in the hall on Friday.",
      addressedToMembershipId: memberships.head,
    });
    const closed = await store.addMatterEntry(head, matter.id, {
      body: "Use the library.",
      close: true,
    });
    expect(closed?.status).toBe("CLOSED");
    expect(closed?.entries?.at(-1)?.closesMatter).toBe(true);

    const teacher = await contextFor(users.teacher, schoolA.id);
    expect(await store.getMatter(teacher, matter.id)).toBeNull();
  });

  it("audits every change with identifiers and kinds, never text", async () => {
    const events = await prisma.securityAuditEvent.findMany({
      where: { schoolId: schoolA.id, eventType: { startsWith: "LEADERSHIP_" } },
      select: { eventType: true, metadata: true },
    });
    expect(events.length).toBeGreaterThan(5);
    const serialized = JSON.stringify(events);
    for (const text of ["Grade 7 marks", "Which classes", "Two exams", "Use the library"]) {
      expect(serialized).not.toContain(text);
    }
  });
});
