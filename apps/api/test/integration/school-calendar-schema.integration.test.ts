import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestSchool,
  ensureDatabaseConnected,
  getTestPrismaClient,
  type TestSchoolFixture,
} from "./setup.js";

/**
 * TD-9 Stage 4a: school calendar database foundation. Proves the integrity and isolation rules in
 * PostgreSQL itself (constraints, composite keys and the append-only trigger), not in application
 * code. Runs only against the disposable integration database accepted by `database-safety.ts`;
 * every row is test fixture data in that database.
 *
 * Since TD-9 Stage 4c (Option B), an event with history can never be deleted, so afterAll removes
 * only the leadership tasks. The fixture schools, users, events, checklists and history stay in
 * the disposable database; the local runner purges them as the database superuser after the
 * suite, and in CI they disappear with the ephemeral database.
 */
describe("PostgreSQL integration: school calendar schema (TD-9 Stage 4a)", () => {
  const prisma = getTestPrismaClient();
  let schoolA: TestSchoolFixture;
  let schoolB: TestSchoolFixture;
  const userIds: string[] = [];
  let memberA = "";
  let otherMemberA = "";
  let memberB = "";
  let branchA = "";
  let branchB = "";

  const rejected = (operation: Promise<unknown>, pattern: RegExp = /constraint/i) =>
    expect(operation).rejects.toThrow(pattern);

  async function member(schoolId: string, label: string) {
    const user = await prisma.user.create({
      data: { email: `calendar-${label}-${randomUUID()}@example.test`, status: "ACTIVE" },
    });
    userIds.push(user.id);
    const membership = await prisma.schoolMembership.create({
      data: { schoolId, userId: user.id, status: "ACTIVE" },
    });
    return membership.id;
  }

  function event(schoolId: string, actor: string, overrides: Record<string, unknown> = {}) {
    return prisma.schoolCalendarEvent.create({
      data: {
        schoolId,
        category: "SPORTS",
        title: "Inter-house athletics",
        startsOn: new Date("2026-12-01"),
        endsOn: new Date("2026-12-01"),
        createdByMembershipId: actor,
        updatedByMembershipId: actor,
        ...overrides,
      },
    });
  }

  beforeAll(async () => {
    await ensureDatabaseConnected(prisma);
    schoolA = await createTestSchool(prisma, "Calendar School A");
    schoolB = await createTestSchool(prisma, "Calendar School B");
    memberA = await member(schoolA.id, "a");
    otherMemberA = await member(schoolA.id, "a2");
    memberB = await member(schoolB.id, "b");
    branchA = (
      await prisma.branch.create({
        data: { schoolId: schoolA.id, name: `North ${randomUUID().slice(0, 6)}` },
      })
    ).id;
    branchB = (
      await prisma.branch.create({
        data: { schoolId: schoolB.id, name: `East ${randomUUID().slice(0, 6)}` },
      })
    ).id;
  });

  afterAll(async () => {
    try {
      await prisma.leadershipTask.deleteMany({
        where: { schoolId: { in: [schoolA.id, schoolB.id] } },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  it("creates a valid event with branch, times, location, history and a checklist item", async () => {
    const created = await event(schoolA.id, memberA, {
      branchId: branchA,
      category: "MEETING",
      title: "Heads of department meeting",
      startsAt: "08:00",
      endsAt: "10:30",
      location: "Staff room",
    });
    expect(created.status).toBe("DRAFT");

    const item = await prisma.schoolCalendarChecklistItem.create({
      data: {
        schoolId: schoolA.id,
        eventId: created.id,
        title: "Book the staff room",
        dueOn: new Date("2026-11-28"),
        createdByMembershipId: memberA,
      },
    });
    await prisma.schoolCalendarEventHistory.createMany({
      data: [
        {
          schoolId: schoolA.id,
          eventId: created.id,
          action: "CREATED",
          toStatus: "DRAFT",
          actorMembershipId: memberA,
        },
        {
          schoolId: schoolA.id,
          eventId: created.id,
          action: "CHECKLIST_ITEM_ADDED",
          checklistItemId: item.id,
          actorMembershipId: memberA,
        },
        {
          schoolId: schoolA.id,
          eventId: created.id,
          action: "CONFIRMED",
          fromStatus: "DRAFT",
          toStatus: "CONFIRMED",
          actorMembershipId: otherMemberA,
        },
      ],
    });
    expect(await prisma.schoolCalendarEventHistory.count({ where: { eventId: created.id } })).toBe(
      3,
    );
  });

  it("rejects an end date before the start date", async () => {
    await rejected(
      event(schoolA.id, memberA, {
        startsOn: new Date("2026-12-05"),
        endsOn: new Date("2026-12-04"),
      }),
    );
  });

  it("rejects invalid or inconsistent HH:mm times", async () => {
    for (const startsAt of ["8:00", "24:00", "12:60", "10:3", "noon", "08:00:00"]) {
      // "08:00:00" exceeds VARCHAR(5); the others fail the HH:mm CHECK.
      await rejected(event(schoolA.id, memberA, { startsAt }), /constraint|too long/i);
    }
    await rejected(event(schoolA.id, memberA, { endsAt: "09:00" }));
    await rejected(event(schoolA.id, memberA, { startsAt: "10:00", endsAt: "09:00" }));
    // Across days, an earlier end time is valid.
    await expect(
      event(schoolA.id, memberA, {
        endsOn: new Date("2026-12-02"),
        startsAt: "15:00",
        endsAt: "09:00",
      }),
    ).resolves.toMatchObject({ startsAt: "15:00", endsAt: "09:00" });
  });

  it("rejects blank titles and locations", async () => {
    await rejected(event(schoolA.id, memberA, { title: "   " }));
    await rejected(event(schoolA.id, memberA, { location: "  " }));
    const valid = await event(schoolA.id, memberA);
    await rejected(
      prisma.schoolCalendarChecklistItem.create({
        data: {
          schoolId: schoolA.id,
          eventId: valid.id,
          title: " ",
          dueOn: new Date("2026-11-30"),
          createdByMembershipId: memberA,
        },
      }),
    );
  });

  it("rejects categories and statuses outside the enums in the database", async () => {
    const insert = (category: string, status: string) =>
      prisma.$executeRaw`
        INSERT INTO "school_calendar_events"
          ("id", "school_id", "category", "title", "starts_on", "ends_on", "status",
           "created_by_membership_id", "updated_by_membership_id", "updated_at")
        VALUES (${randomUUID()}::uuid, ${schoolA.id}::uuid,
          ${category}::"SchoolCalendarEventCategory", 'Raw insert', '2026-12-01', '2026-12-01',
          ${status}::"SchoolCalendarEventStatus", ${memberA}::uuid, ${memberA}::uuid, now())`;
    await rejected(insert("PICNIC", "DRAFT"), /invalid input value for enum/i);
    await rejected(insert("SPORTS", "POSTPONED"), /invalid input value for enum/i);
    await expect(insert("HOLIDAY", "DRAFT")).resolves.toBe(1);
  });

  it("rejects a branch or actor that belongs to another school", async () => {
    await rejected(event(schoolA.id, memberA, { branchId: branchB }), /foreign key/i);
    await rejected(event(schoolA.id, memberB), /foreign key/i);
  });

  it("keeps checklist items and history inside their event and school", async () => {
    const eventA = await event(schoolA.id, memberA);
    const eventB = await event(schoolB.id, memberB);
    // A checklist item cannot point at another school's event.
    await rejected(
      prisma.schoolCalendarChecklistItem.create({
        data: {
          schoolId: schoolA.id,
          eventId: eventB.id,
          title: "Cross-school item",
          dueOn: new Date("2026-11-30"),
          createdByMembershipId: memberA,
        },
      }),
      /foreign key/i,
    );
    // History for one event cannot reference another event's checklist item.
    const otherEvent = await event(schoolA.id, memberA);
    const otherItem = await prisma.schoolCalendarChecklistItem.create({
      data: {
        schoolId: schoolA.id,
        eventId: otherEvent.id,
        title: "Belongs to the other event",
        dueOn: new Date("2026-11-30"),
        createdByMembershipId: memberA,
      },
    });
    await rejected(
      prisma.schoolCalendarEventHistory.create({
        data: {
          schoolId: schoolA.id,
          eventId: eventA.id,
          action: "CHECKLIST_ITEM_COMPLETED",
          checklistItemId: otherItem.id,
          actorMembershipId: memberA,
        },
      }),
      /foreign key/i,
    );
    // Completion time and completer are recorded together.
    await rejected(
      prisma.schoolCalendarChecklistItem.update({
        where: { id: otherItem.id },
        data: { completedAt: new Date() },
      }),
    );
  });

  it("links leadership tasks only to events in the same school, and allows no link", async () => {
    const eventA = await event(schoolA.id, memberA);
    const eventB = await event(schoolB.id, memberB);
    const task = (calendarEventId?: string) =>
      prisma.leadershipTask.create({
        data: {
          schoolId: schoolA.id,
          title: "Prepare the hall",
          assignedByMembershipId: memberA,
          assigneeMembershipId: otherMemberA,
          ...(calendarEventId ? { calendarEventId } : {}),
        },
      });

    const unlinked = await task();
    expect(unlinked.calendarEventId).toBeNull();
    await expect(task(eventA.id)).resolves.toMatchObject({ calendarEventId: eventA.id });
    await rejected(task(eventB.id), /foreign key/i);
  });

  it("keeps history append-only and status changes well formed", async () => {
    const created = await event(schoolA.id, memberA);
    const row = await prisma.schoolCalendarEventHistory.create({
      data: {
        schoolId: schoolA.id,
        eventId: created.id,
        action: "CREATED",
        toStatus: "DRAFT",
        actorMembershipId: memberA,
      },
    });

    await rejected(
      prisma.schoolCalendarEventHistory.update({
        where: { id: row.id },
        data: { action: "UPDATED", toStatus: null },
      }),
      /append-only/i,
    );
    await rejected(
      prisma.schoolCalendarEventHistory.delete({ where: { id: row.id } }),
      /append-only/i,
    );
    await rejected(
      prisma.schoolCalendarEventHistory.create({
        data: {
          schoolId: schoolA.id,
          eventId: created.id,
          action: "CONFIRMED",
          toStatus: "CONFIRMED",
          actorMembershipId: memberA,
        },
      }),
    );

    // History has no free-text column: only identifiers, enums and the timestamp.
    const columns = await prisma.$queryRaw<Array<{ column_name: string; data_type: string }>>`
      SELECT column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'school_calendar_event_history'`;
    expect(columns.filter((column) => /char|text/i.test(column.data_type))).toEqual([]);

    // Stage 4c (Option B): deleting the event is refused while it has history, so history and
    // the checklist both survive.
    await prisma.schoolCalendarChecklistItem.create({
      data: {
        schoolId: schoolA.id,
        eventId: created.id,
        title: "Temporary",
        dueOn: new Date("2026-11-30"),
        createdByMembershipId: memberA,
      },
    });
    await rejected(
      prisma.schoolCalendarEvent.delete({ where: { id: created.id } }),
      /foreign key/i,
    );
    expect(await prisma.schoolCalendarEventHistory.count({ where: { eventId: created.id } })).toBe(
      1,
    );
    expect(await prisma.schoolCalendarChecklistItem.count({ where: { eventId: created.id } })).toBe(
      1,
    );
    await rejected(
      prisma.$executeRawUnsafe('TRUNCATE "school_calendar_event_history"'),
      /append-only|permission denied/i,
    );
  });

  it("refuses history deletion in the database itself (Stage 4c)", async () => {
    const rows = await prisma.$queryRaw<Array<{ delete_rule: string; source: string }>>`
      SELECT rc.delete_rule, p.prosrc AS source
      FROM information_schema.referential_constraints rc
      CROSS JOIN pg_proc p
      WHERE rc.constraint_name = 'school_calendar_event_history_school_id_event_id_fkey'
        AND p.proname = 'prevent_school_calendar_event_history_change'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.delete_rule).toBe("RESTRICT");
    // The trigger has no cascade exception: it rejects every UPDATE, DELETE and TRUNCATE.
    expect(rows[0]?.source).not.toMatch(/pg_trigger_depth|IFs/i);
  });

  it("registers the three calendar keys and grants them to no role", async () => {
    // Fixture roles of the calendar store suite (keys starting "calendar-it-") are excluded: that
    // suite grants calendar keys to roles in its own test schools only.
    const keys = await prisma.permission.findMany({
      where: { key: { startsWith: "calendar." } },
      select: { key: true },
      orderBy: { key: "asc" },
    });
    expect(keys.map((row) => row.key)).toEqual([
      "calendar.confirm",
      "calendar.manage",
      "calendar.read",
    ]);
    expect(
      await prisma.schoolRolePermission.count({
        where: {
          permissionKey: { startsWith: "calendar." },
          role: { key: { not: { startsWith: "calendar-it-" } } },
        },
      }),
    ).toBe(0);
  });
});
