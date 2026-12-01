import { randomUUID } from "node:crypto";
import {
  type CalendarEventFields,
  type CalendarScope,
  type LeadershipContext,
  PrismaCalendarStore,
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
 * TD-9 Stage 4c: the real calendar store against PostgreSQL.
 *
 * Runs only against the disposable integration database accepted by `database-safety.ts`. Every
 * row is test fixture data in that database. Roles and grants are created only for these test
 * schools (role keys start "calendar-it-"); nothing is provisioned anywhere else.
 *
 * Scopes are resolved through the real `PrismaIdentityStore`, exactly as the routes do:
 * `getSchoolAccess` (school-wide grants) for school scope, `getBranchAccess` (grants on that exact
 * branch) for branch scope.
 *
 * Event history is undeletable since Stage 4c (Option B), so afterAll removes only what the
 * application role may remove: leadership tasks, their audit rows, and the fixture grants and
 * roles. Schools, users, events, checklists and history stay in the disposable database; the
 * local runner purges them as the database superuser, and in CI they disappear with the
 * ephemeral database.
 */
describe("PostgreSQL integration: calendar store (TD-9 Stage 4c)", () => {
  const prisma = getTestPrismaClient();
  const identity = new PrismaIdentityStore(prisma);
  const calendar = new PrismaCalendarStore(prisma);
  const leadership = new PrismaLeadershipStore(prisma);
  let schoolA: TestSchoolFixture;
  let schoolB: TestSchoolFixture;
  let branchA1 = "";
  let branchA2 = "";
  const users = {
    manager: "",
    confirmer: "",
    confirmer2: "",
    branchManager: "",
    branchConfirmer: "",
    branchA2Manager: "",
    head: "",
    deputy: "",
    managerB: "",
  };
  const memberships: Record<keyof typeof users, string> = { ...users };

  const fields = (overrides: Partial<CalendarEventFields> = {}): CalendarEventFields => ({
    category: "SPORTS",
    title: "Inter-house athletics",
    startsOn: "2026-12-01",
    endsOn: "2026-12-01",
    startsAt: "08:00",
    endsAt: "12:00",
    location: "Main field",
    ...overrides,
  });

  async function createUser(label: string) {
    const user = await prisma.user.create({
      data: { email: `calendar-it-${label}-${randomUUID()}@example.test`, status: "ACTIVE" },
    });
    return user.id;
  }

  async function createRole(schoolId: string, key: string, permissionKeys: string[]) {
    const role = await prisma.schoolRole.create({
      data: { schoolId, key: `calendar-it-${key}`, displayName: `Test ${key}` },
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

  async function schoolScope(userId: string, schoolId = schoolA.id): Promise<CalendarScope> {
    const access = await identity.getSchoolAccess(userId, schoolId);
    return {
      schoolId,
      branchId: null,
      actorUserId: userId,
      requestId: `it-${randomUUID()}`,
      permissions: access?.permissions ?? [],
    };
  }

  async function branchScope(userId: string, branchId: string): Promise<CalendarScope> {
    const access = await identity.getBranchAccess(userId, schoolA.id, branchId);
    if (!access) throw new Error("expected branch access for this fixture user");
    return {
      schoolId: schoolA.id,
      branchId,
      actorUserId: userId,
      requestId: `it-${randomUUID()}`,
      permissions: access.permissions,
    };
  }

  async function leadershipContext(userId: string): Promise<LeadershipContext> {
    const access = await identity.getSchoolAccess(userId, schoolA.id);
    return {
      schoolId: schoolA.id,
      actorUserId: userId,
      requestId: `it-${randomUUID()}`,
      permissions: access?.permissions ?? [],
    };
  }

  async function historyOf(eventId: string) {
    return prisma.schoolCalendarEventHistory.findMany({
      where: { eventId },
      select: {
        schoolId: true,
        action: true,
        fromStatus: true,
        toStatus: true,
        checklistItemId: true,
        actorMembershipId: true,
      },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
    });
  }

  const summary = (rows: Awaited<ReturnType<typeof historyOf>>) =>
    rows.map((row) => `${row.action}:${row.fromStatus ?? "-"}>${row.toStatus ?? "-"}`).sort();

  beforeAll(async () => {
    await ensureDatabaseConnected(prisma);
    schoolA = await createTestSchool(prisma, "Calendar Store School A");
    schoolB = await createTestSchool(prisma, "Calendar Store School B");
    branchA1 = (
      await prisma.branch.create({
        data: { schoolId: schoolA.id, name: `North ${randomUUID().slice(0, 8)}` },
      })
    ).id;
    branchA2 = (
      await prisma.branch.create({
        data: { schoolId: schoolA.id, name: `South ${randomUUID().slice(0, 8)}` },
      })
    ).id;

    const manager = await createRole(schoolA.id, "manager", ["calendar.read", "calendar.manage"]);
    const confirmer = await createRole(schoolA.id, "confirmer", [
      "calendar.read",
      "calendar.confirm",
    ]);
    const head = await createRole(schoolA.id, "head", ["leadership.tasks.assign"]);
    const deputy = await createRole(schoolA.id, "deputy", ["leadership.tasks.work"]);
    const both = await createRole(schoolB.id, "manager-confirmer", [
      "calendar.read",
      "calendar.manage",
      "calendar.confirm",
    ]);

    const add = async (
      key: keyof typeof users,
      schoolId: string,
      roleId: string,
      branchId?: string,
    ) => {
      users[key] = await createUser(key);
      memberships[key] = await member(schoolId, users[key], roleId, branchId);
    };
    await add("manager", schoolA.id, manager);
    await add("confirmer", schoolA.id, confirmer);
    await add("confirmer2", schoolA.id, confirmer);
    await add("branchManager", schoolA.id, manager, branchA1);
    await add("branchConfirmer", schoolA.id, confirmer, branchA1);
    await add("branchA2Manager", schoolA.id, manager, branchA2);
    await add("head", schoolA.id, head);
    await add("deputy", schoolA.id, deputy);
    await add("managerB", schoolB.id, both);
  });

  afterAll(async () => {
    const bySchool = { where: { schoolId: { in: [schoolA.id, schoolB.id] } } };
    try {
      await prisma.leadershipTaskEntry.deleteMany(bySchool);
      await prisma.leadershipTask.deleteMany(bySchool);
      await prisma.securityAuditEvent.deleteMany(bySchool);
      // No calendar grant outlives the suite, even where fixtures are retained.
      await prisma.membershipRoleGrant.deleteMany(bySchool);
      await prisma.schoolRolePermission.deleteMany(bySchool);
      await prisma.schoolRole.deleteMany(bySchool);
    } finally {
      await prisma.$disconnect();
    }
  });

  it("runs create, edit, confirm, return-to-draft and cancel with history for each change", async () => {
    const manager = await schoolScope(users.manager);
    const confirmer = await schoolScope(users.confirmer);

    const created = await calendar.createEvent(manager, fields({ title: "  Sports day  " }));
    expect(created).toMatchObject({ status: "DRAFT", branchId: null, title: "Sports day" });
    expect(summary(await historyOf(created.id))).toEqual(["CREATED:->DRAFT"]);

    const edited = await calendar.updateEvent(manager, created.id, { location: "Annex field" });
    expect(edited).toMatchObject({ status: "DRAFT", location: "Annex field" });

    expect(await calendar.confirmEvent(confirmer, created.id)).toMatchObject({
      status: "CONFIRMED",
    });

    // A calendar.manage edit of a confirmed event returns it to draft.
    expect(
      await calendar.updateEvent(manager, created.id, { startsAt: "09:00", endsAt: "13:00" }),
    ).toMatchObject({ status: "DRAFT", startsAt: "09:00" });

    await calendar.confirmEvent(confirmer, created.id);
    // A calendar.confirm edit keeps it confirmed.
    expect(
      await calendar.updateEvent(confirmer, created.id, { title: "Sports day 2026" }),
    ).toMatchObject({ status: "CONFIRMED", title: "Sports day 2026" });

    expect(await calendar.cancelEvent(confirmer, created.id)).toMatchObject({
      status: "CANCELLED",
    });

    const rows = await historyOf(created.id);
    expect(summary(rows)).toEqual(
      [
        "CREATED:->DRAFT",
        "UPDATED:->-",
        "CONFIRMED:DRAFT>CONFIRMED",
        "UPDATED:->-",
        "RETURNED_TO_DRAFT:CONFIRMED>DRAFT",
        "CONFIRMED:DRAFT>CONFIRMED",
        "UPDATED:->-",
        "CANCELLED:CONFIRMED>CANCELLED",
      ].sort(),
    );
    expect(rows.every((row) => row.schoolId === schoolA.id)).toBe(true);
    for (const row of rows) {
      const expected =
        row.action === "CONFIRMED" || row.action === "CANCELLED"
          ? memberships.confirmer
          : row.action === "CREATED" || row.action === "RETURNED_TO_DRAFT"
            ? memberships.manager
            : row.actorMembershipId;
      expect(row.actorMembershipId).toBe(expected);
    }

    // Cancelled events are final; refused changes write no history.
    await expect(calendar.updateEvent(manager, created.id, { title: "x" })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await expect(calendar.confirmEvent(confirmer, created.id)).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await expect(calendar.cancelEvent(confirmer, created.id)).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    expect(await historyOf(created.id)).toHaveLength(rows.length);
  });

  it("refuses transitions without the right key, and invalid fields, without writing history", async () => {
    const manager = await schoolScope(users.manager);
    const confirmer = await schoolScope(users.confirmer);
    const draft = await calendar.createEvent(manager, fields());

    await expect(calendar.confirmEvent(manager, draft.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(calendar.cancelEvent(manager, draft.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(calendar.createEvent(confirmer, fields())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      calendar.updateEvent(manager, draft.id, { endsOn: "2026-11-30" }),
    ).rejects.toMatchObject({ code: "INVALID_EVENT" });
    await expect(
      calendar.createEvent(manager, fields({ startsAt: null, endsAt: "10:00" })),
    ).rejects.toMatchObject({ code: "INVALID_EVENT" });

    expect(summary(await historyOf(draft.id))).toEqual(["CREATED:->DRAFT"]);
    expect(await prisma.schoolCalendarEvent.findUnique({ where: { id: draft.id } })).toMatchObject({
      status: "DRAFT",
      endsOn: new Date("2026-12-01T00:00:00.000Z"),
    });
  });

  it("creates, completes, reopens and edits checklist items only within their own event", async () => {
    const manager = await schoolScope(users.manager);
    const confirmer = await schoolScope(users.confirmer);
    const event = await calendar.createEvent(manager, fields({ title: "Prize giving" }));
    const other = await calendar.createEvent(manager, fields({ title: "Parents' meeting" }));

    const item = await calendar.addChecklistItem(manager, event.id, {
      title: " Order trophies ",
      dueOn: "2026-11-25",
    });
    expect(item).toMatchObject({ eventId: event.id, title: "Order trophies", completed: false });
    if (!item) throw new Error("expected a checklist item");

    const done = await calendar.updateChecklistItem(manager, event.id, item.id, {
      completed: true,
    });
    expect(done).toMatchObject({ completed: true });
    expect(done?.completedAt).toBeInstanceOf(Date);
    // Completing an already completed item changes nothing and writes no history.
    await calendar.updateChecklistItem(manager, event.id, item.id, { completed: true });
    expect(
      await calendar.updateChecklistItem(manager, event.id, item.id, { completed: false }),
    ).toMatchObject({ completed: false, completedAt: null });
    expect(
      await calendar.updateChecklistItem(manager, event.id, item.id, {
        title: "Order trophies and medals",
        dueOn: "2026-11-26",
      }),
    ).toMatchObject({ title: "Order trophies and medals", dueOn: "2026-11-26" });
    // Same title again is not a change.
    await calendar.updateChecklistItem(manager, event.id, item.id, {
      title: "Order trophies and medals",
    });

    const rows = await historyOf(event.id);
    expect(summary(rows)).toEqual(
      [
        "CREATED:->DRAFT",
        "CHECKLIST_ITEM_ADDED:->-",
        "CHECKLIST_ITEM_COMPLETED:->-",
        "CHECKLIST_ITEM_REOPENED:->-",
        "CHECKLIST_ITEM_UPDATED:->-",
      ].sort(),
    );
    expect(
      rows
        .filter((row) => row.action !== "CREATED")
        .every((row) => row.checklistItemId === item.id),
    ).toBe(true);

    // Same-event ownership: the item cannot be read or changed through another event.
    expect(
      await calendar.updateChecklistItem(manager, other.id, item.id, { completed: true }),
    ).toBeNull();
    expect(await calendar.listChecklist(manager, other.id)).toEqual([]);
    expect((await calendar.listChecklist(manager, event.id))?.map((row) => row.id)).toEqual([
      item.id,
    ]);
    expect(await historyOf(other.id)).toHaveLength(1);

    // Checklists need calendar.manage, valid input, and a non-cancelled event.
    await expect(
      calendar.addChecklistItem(confirmer, event.id, { title: "No", dueOn: "2026-11-25" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      calendar.addChecklistItem(manager, event.id, { title: "   ", dueOn: "2026-11-25" }),
    ).rejects.toMatchObject({ code: "INVALID_EVENT" });
    await calendar.cancelEvent(confirmer, event.id);
    await expect(
      calendar.updateChecklistItem(manager, event.id, item.id, { completed: true }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("keeps school scope and each exact branch scope apart", async () => {
    // Branch grants give no school-wide permission, and school grants open no branch.
    expect((await schoolScope(users.branchManager)).permissions).toEqual([]);
    expect(await identity.getBranchAccess(users.manager, schoolA.id, branchA1)).toBeNull();
    expect(await identity.getBranchAccess(users.branchManager, schoolA.id, branchA2)).toBeNull();

    const school = await schoolScope(users.manager);
    const branch = await branchScope(users.branchManager, branchA1);
    const branchConfirmer = await branchScope(users.branchConfirmer, branchA1);
    const otherBranch = await branchScope(users.branchA2Manager, branchA2);

    const schoolEvent = await calendar.createEvent(school, fields({ title: "Whole-school" }));
    const branchEvent = await calendar.createEvent(branch, fields({ title: "North only" }));
    expect(branchEvent.branchId).toBe(branchA1);
    expect(await calendar.confirmEvent(branchConfirmer, branchEvent.id)).toMatchObject({
      status: "CONFIRMED",
    });

    const ids = async (scope: CalendarScope) =>
      (await calendar.listEvents(scope, { limit: 200, offset: 0 })).items.map((row) => row.id);
    expect(await ids(school)).toContain(schoolEvent.id);
    expect(await ids(school)).not.toContain(branchEvent.id);
    expect(await ids(branch)).toEqual([branchEvent.id]);
    expect(await ids(otherBranch)).not.toContain(branchEvent.id);

    // Out of scope behaves as not found, and changes nothing.
    expect(await calendar.updateEvent(school, branchEvent.id, { title: "x" })).toBeNull();
    expect(await calendar.updateEvent(branch, schoolEvent.id, { title: "x" })).toBeNull();
    expect(await calendar.updateEvent(otherBranch, branchEvent.id, { title: "x" })).toBeNull();
    expect(await calendar.listChecklist(otherBranch, branchEvent.id)).toBeNull();
    expect(
      await calendar.addChecklistItem(otherBranch, branchEvent.id, {
        title: "x",
        dueOn: "2026-11-25",
      }),
    ).toBeNull();
    expect(summary(await historyOf(branchEvent.id))).toEqual(
      ["CREATED:->DRAFT", "CONFIRMED:DRAFT>CONFIRMED"].sort(),
    );
    expect(summary(await historyOf(schoolEvent.id))).toEqual(["CREATED:->DRAFT"]);
  });

  it("returns not found across schools and refuses an actor from another school", async () => {
    const schoolAManager = await schoolScope(users.manager);
    const managerB = await schoolScope(users.managerB, schoolB.id);
    const eventA = await calendar.createEvent(schoolAManager, fields({ title: "School A only" }));

    expect(await calendar.updateEvent(managerB, eventA.id, { title: "x" })).toBeNull();
    expect(await calendar.confirmEvent(managerB, eventA.id)).toBeNull();
    expect(await calendar.cancelEvent(managerB, eventA.id)).toBeNull();
    expect(await calendar.listChecklist(managerB, eventA.id)).toBeNull();
    expect(
      await calendar.addChecklistItem(managerB, eventA.id, { title: "x", dueOn: "2026-11-25" }),
    ).toBeNull();
    const listed = await calendar.listEvents(managerB, { limit: 200, offset: 0 });
    expect(listed.items.map((row) => row.id)).not.toContain(eventA.id);

    // A forged scope (school A, with B's permissions and B's user) has no membership in A.
    await expect(
      calendar.createEvent({ ...managerB, schoolId: schoolA.id }, fields()),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(summary(await historyOf(eventA.id))).toEqual(["CREATED:->DRAFT"]);
  });

  it("links Stage 1 tasks only to non-cancelled events of the same school", async () => {
    const head = await leadershipContext(users.head);
    const manager = await schoolScope(users.manager);
    const confirmer = await schoolScope(users.confirmer);
    const managerB = await schoolScope(users.managerB, schoolB.id);
    const event = await calendar.createEvent(manager, fields({ title: "Open day" }));
    const cancelled = await calendar.createEvent(manager, fields({ title: "Called off" }));
    await calendar.cancelEvent(confirmer, cancelled.id);
    const eventB = await calendar.createEvent(managerB, fields({ title: "School B event" }));

    const task = (calendarEventId?: string | null) =>
      leadership.createTask(head, {
        title: "Prepare the hall",
        detail: null,
        assigneeMembershipId: memberships.deputy,
        dueOn: "2026-11-28",
        ...(calendarEventId !== undefined ? { calendarEventId } : {}),
      });

    expect(await task()).toMatchObject({ calendarEventId: null });
    const linked = await task(event.id);
    expect(linked).toMatchObject({ calendarEventId: event.id });
    for (const invalid of [cancelled.id, eventB.id, randomUUID()]) {
      await expect(task(invalid)).rejects.toMatchObject({ code: "INVALID_RELATIONSHIP" });
    }

    await expect(
      leadership.updateTask(head, linked.id, { calendarEventId: cancelled.id }),
    ).rejects.toMatchObject({ code: "INVALID_RELATIONSHIP" });
    expect(await leadership.updateTask(head, linked.id, { calendarEventId: null })).toMatchObject({
      calendarEventId: null,
    });
    expect(
      await leadership.updateTask(head, linked.id, { calendarEventId: event.id }),
    ).toMatchObject({ calendarEventId: event.id });

    // The task still exposes only the identifier, and the link never touches event history.
    expect(summary(await historyOf(event.id))).toEqual(["CREATED:->DRAFT"]);
  });

  it("serializes concurrent confirmations: one succeeds, one is refused", async () => {
    const manager = await schoolScope(users.manager);
    const first = await schoolScope(users.confirmer);
    const second = await schoolScope(users.confirmer2);
    const event = await calendar.createEvent(manager, fields({ title: "Race" }));

    const results = await Promise.allSettled([
      calendar.confirmEvent(first, event.id),
      calendar.confirmEvent(second, event.id),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const refused = results.filter((result) => result.status === "rejected");
    expect(refused).toHaveLength(1);
    expect((refused[0] as PromiseRejectedResult).reason).toMatchObject({ code: "INVALID_STATE" });

    const rows = await historyOf(event.id);
    expect(rows.filter((row) => row.action === "CONFIRMED")).toHaveLength(1);
  });

  it("keeps a consistent status chain when confirmation races cancellation", async () => {
    const manager = await schoolScope(users.manager);
    const first = await schoolScope(users.confirmer);
    const second = await schoolScope(users.confirmer2);

    for (let round = 0; round < 3; round += 1) {
      const event = await calendar.createEvent(manager, fields({ title: `Race ${round}` }));
      await Promise.allSettled([
        calendar.confirmEvent(first, event.id),
        calendar.cancelEvent(second, event.id),
      ]);
      const stored = await prisma.schoolCalendarEvent.findUnique({ where: { id: event.id } });
      expect(stored?.status).toBe("CANCELLED");

      // Follow the chain from DRAFT: each change starts where the previous one ended.
      const changes = (await historyOf(event.id)).filter((row) => row.fromStatus !== null);
      let status = "DRAFT";
      for (let step = 0; step < changes.length; step += 1) {
        const next = changes.find((row) => row.fromStatus === status);
        expect(next).toBeDefined();
        status = next?.toStatus ?? "";
      }
      expect(status).toBe("CANCELLED");
      expect(changes.filter((row) => row.action === "CANCELLED")).toHaveLength(1);
    }
  });

  it("waits for the event row lock before deciding a transition", async () => {
    const manager = await schoolScope(users.manager);
    const confirmer = await schoolScope(users.confirmer);
    const event = await calendar.createEvent(manager, fields({ title: "Locked" }));

    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked: () => void = () => {};
    const isLocked = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM school_calendar_events WHERE id = ${event.id}::uuid FOR UPDATE`;
        locked();
        await held;
      },
      { timeout: 15_000 },
    );
    await isLocked;

    let finished = false;
    const confirming = calendar.confirmEvent(confirmer, event.id).finally(() => {
      finished = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(finished).toBe(false);

    release();
    await holder;
    expect(await confirming).toMatchObject({ status: "CONFIRMED" });
  });

  it("never deletes event history, including when an event is deleted (Option B)", async () => {
    const manager = await schoolScope(users.manager);
    const event = await calendar.createEvent(manager, fields({ title: "Keep my history" }));
    await calendar.addChecklistItem(manager, event.id, { title: "Item", dueOn: "2026-11-25" });
    const before = await historyOf(event.id);
    expect(before).toHaveLength(2);

    // The store has no delete operation at all.
    expect("deleteEvent" in calendar).toBe(false);

    await expect(prisma.schoolCalendarEvent.delete({ where: { id: event.id } })).rejects.toThrow(
      /foreign key/i,
    );
    await expect(
      prisma.schoolCalendarEvent.deleteMany({ where: { schoolId: schoolA.id } }),
    ).rejects.toThrow(/foreign key/i);
    await expect(
      prisma.schoolCalendarEventHistory.updateMany({
        where: { eventId: event.id },
        data: { action: "UPDATED" },
      }),
    ).rejects.toThrow(/append-only/i);
    await expect(
      prisma.schoolCalendarEventHistory.deleteMany({ where: { eventId: event.id } }),
    ).rejects.toThrow(/append-only/i);
    await expect(
      prisma.$executeRawUnsafe('TRUNCATE "school_calendar_event_history"'),
    ).rejects.toThrow(/append-only|permission denied/i);
    await expect(
      prisma.$executeRawUnsafe('TRUNCATE "school_calendar_events" CASCADE'),
    ).rejects.toThrow(/append-only|permission denied/i);

    expect(await historyOf(event.id)).toEqual(before);
    expect(await prisma.schoolCalendarEvent.count({ where: { id: event.id } })).toBe(1);
  });
});
