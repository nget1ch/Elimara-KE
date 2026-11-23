import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { AttendanceFollowUpService } from "./attendance-follow-up-service.js";
import { FakeAttendanceFollowUpStore } from "./test-support/fake-attendance-follow-up-store.js";

/**
 * TD-9 Stage 3a: repeated-absence follow-up. Permission sets are test fixtures only.
 * Calendar: weekday registers from Mon 2026-10-26 to Fri 2026-11-27, except Wed 2026-11-11 (a
 * holiday: no register), plus a register on Sat 2026-11-14. With the default window of 20 school
 * days ending on 2026-11-27, the window runs from Fri 2026-10-30 to Fri 2026-11-27.
 */
const config = parseEnvironment({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://user:password@localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
});
const schoolA = "f7c03023-6909-4ca9-81d7-b7e9e66b4ca5";
const schoolB = "a0abdb4a-0b26-47a8-9bd7-0dc77b34e300";
const north = randomUUID();
const south = randomUUID();
const userId = "user-a";
const password = "Correct Horse Battery Staple";
const asOf = "2026-11-27";
const deputy = ["attendance.register.read", "students.profile.read"];
const hasher: PasswordHasher = {
  hash: async (value) => `hash:${value}`,
  verify: async (hash, value) => hash === `hash:${value}`,
};

function weekdaysBetween(from: string, to: string) {
  const dates: string[] = [];
  for (let day = new Date(`${from}T00:00:00Z`); day <= new Date(`${to}T00:00:00Z`); ) {
    if (day.getUTCDay() >= 1 && day.getUTCDay() <= 5) dates.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return dates;
}

function seed(store: FakeAttendanceFollowUpStore) {
  const register = (schoolId: string, date: string, type = "STUDENT_DAILY") => {
    const id = randomUUID();
    store.registers.push({ id, schoolId, date, type });
    return id;
  };
  const daily = new Map<string, string>();
  for (const date of weekdaysBetween("2026-10-26", "2026-11-27")) {
    if (date !== "2026-11-11") daily.set(date, register(schoolA, date));
  }
  const saturday = register(schoolA, "2026-11-14");
  const secondDaily = register(schoolA, "2026-11-09");
  const student = (id: string, branchId: string | null = north, status = "ACTIVE") =>
    store.students.push({
      id,
      schoolId: schoolA,
      admissionNumber: `ADM-${id}`,
      givenName: id,
      familyName: id.toUpperCase(),
      status,
      dateOfBirth: "2014-02-01",
      classId: "class-7",
      className: "Grade 7",
      branchId,
    });
  const absent = (studentId: string, dates: string[], status = "ABSENT", reasonId?: string) => {
    for (const date of dates) {
      const registerId = daily.get(date);
      if (!registerId) throw new Error(`No register on ${date}`);
      store.marks.push({ registerId, studentId, status, ...(reasonId ? { reasonId } : {}) });
    }
  };

  // Exactly at the default threshold.
  student("three");
  absent("three", ["2026-11-03", "2026-11-10", "2026-11-20"]);
  // One below it.
  student("two");
  absent("two", ["2026-11-04", "2026-11-05"]);
  // Absent with a recorded reason; the reason must never be returned.
  student("reason");
  absent(
    "reason",
    ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19"],
    "ABSENT",
    "reason-medical",
  );
  // In the South branch.
  student("south", south);
  absent("south", ["2026-11-23", "2026-11-24", "2026-11-25"]);
  // Only one absence counts: the others are a Saturday, outside the window, or not ABSENT.
  student("mixed");
  absent("mixed", ["2026-11-02", "2026-10-27"]);
  store.marks.push({ registerId: saturday, studentId: "mixed", status: "ABSENT" });
  absent("mixed", ["2026-11-03"], "LATE");
  absent("mixed", ["2026-11-06"], "EARLY_DEPARTURE");
  absent("mixed", ["2026-11-12"], "PRESENT");
  // Two daily registers on the same date count once.
  student("twice");
  absent("twice", ["2026-11-09", "2026-11-12"]);
  store.marks.push({ registerId: secondDaily, studentId: "twice", status: "ABSENT" });
  // Absences on lesson registers do not count.
  student("lesson");
  for (const date of ["2026-11-02", "2026-11-03", "2026-11-04"]) {
    store.marks.push({
      registerId: register(schoolA, date, "STUDENT_LESSON"),
      studentId: "lesson",
      status: "ABSENT",
    });
  }
  // Withdrawn students are not listed.
  student("withdrawn", north, "WITHDRAWN");
  absent("withdrawn", ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"]);
  // Another school's student and registers.
  const other = register(schoolB, "2026-11-20");
  store.students.push({
    id: "school-b-student",
    schoolId: schoolB,
    admissionNumber: "B-1",
    givenName: "Other",
    familyName: "School",
    status: "ACTIVE",
    dateOfBirth: "2014-01-01",
    classId: null,
    className: null,
    branchId: null,
  });
  store.marks.push({ registerId: other, studentId: "school-b-student", status: "ABSENT" });
}

async function signIn(
  schoolPermissions: string[],
  branchGrants: Array<{ branchId: string; permissions: string[] }> = [],
  store = new FakeAttendanceFollowUpStore(),
) {
  if (store.registers.length === 0) seed(store);
  const identity = new FakeIdentityStore();
  identity.users.set(userId, {
    id: userId,
    email: "leader@school-a.test",
    passwordHash: `hash:${password}`,
    status: "ACTIVE",
  });
  identity.schools.set(schoolA, {
    userId,
    access: { id: schoolA, name: "Elimara Academy", permissions: schoolPermissions },
  });
  for (const grant of branchGrants) {
    identity.branches.set(`${schoolA}:${grant.branchId}`, {
      userId,
      schoolId: schoolA,
      access: {
        schoolId: schoolA,
        schoolName: "Elimara Academy",
        branchId: grant.branchId,
        branchName: grant.branchId === north ? "North" : "South",
        permissions: grant.permissions,
      },
    });
  }
  const app = createApp(config, {
    authService: new AuthService(identity, hasher, config),
    attendanceFollowUpService: new AttendanceFollowUpService(store),
    checkDatabase: async () => {},
  });
  const agent = request.agent(app);
  const login = await agent
    .post("/api/v1/auth/login")
    .send({ email: "leader@school-a.test", password });
  const csrf = (login.headers["set-cookie"] as string[])
    .find((cookie) => cookie.startsWith(`${config.CSRF_COOKIE_NAME}=`))
    ?.split(";")[0]
    ?.split("=")[1];
  if (!csrf) throw new Error("Login did not set a CSRF token.");
  return {
    app,
    store,
    get: (path: string) => agent.get(`/api/v1/schools/${path}`),
    put: (path: string, body: unknown) =>
      agent.put(`/api/v1/schools/${path}`).set("X-CSRF-Token", csrf).send(body),
  };
}

const listed = (body: { data: Array<{ student: { id: string } }> }) =>
  body.data.map((row) => row.student.id);

describe("TD-9 Stage 3a: default and school-specific settings", () => {
  it("applies the approved default of 3 absent days within 20 school days", async () => {
    const { get } = await signIn(deputy);

    const setting = await get(`${schoolA}/attendance/follow-up-setting`);
    expect(setting.body.data).toEqual({
      absentDaysThreshold: 3,
      windowSchoolDays: 20,
      isDefault: true,
      updatedAt: null,
    });

    const report = await get(`${schoolA}/attendance/repeated-absence?asOf=${asOf}`);
    expect(report.status).toBe(200);
    expect(report.body.meta.window).toEqual({
      from: "2026-10-30",
      to: "2026-11-27",
      schoolDays: 20,
      complete: true,
    });
    expect(listed(report.body)).toEqual(["reason", "south", "three"]);
  });

  it("uses a school's saved threshold and window", async () => {
    const store = new FakeAttendanceFollowUpStore();
    store.settings.set(schoolA, { absentDaysThreshold: 2, windowSchoolDays: 20 });
    const { get } = await signIn(deputy, [], store);

    const atTwo = await get(`${schoolA}/attendance/repeated-absence?asOf=${asOf}`);
    expect(atTwo.body.meta.setting).toMatchObject({ absentDaysThreshold: 2, isDefault: false });
    expect(listed(atTwo.body)).toEqual(["reason", "south", "three", "twice", "two"]);

    // A five-school-day window covers 2026-11-23 to 2026-11-27 only.
    store.settings.set(schoolA, { absentDaysThreshold: 3, windowSchoolDays: 5 });
    const shortWindow = await get(`${schoolA}/attendance/repeated-absence?asOf=${asOf}`);
    expect(shortWindow.body.meta.window).toMatchObject({ from: "2026-11-23", schoolDays: 5 });
    expect(listed(shortWindow.body)).toEqual(["south"]);
  });

  it("applies the threshold boundary exactly", async () => {
    const store = new FakeAttendanceFollowUpStore();
    store.settings.set(schoolA, { absentDaysThreshold: 4, windowSchoolDays: 20 });
    const { get } = await signIn(deputy, [], store);

    // Only the student absent on four days remains; three is now below the threshold.
    const report = await get(`${schoolA}/attendance/repeated-absence?asOf=${asOf}`);
    expect(listed(report.body)).toEqual(["reason"]);
  });

  it("reports an incomplete window early in the period", async () => {
    const { get } = await signIn(deputy);

    const report = await get(`${schoolA}/attendance/repeated-absence?asOf=2026-10-28`);
    expect(report.body.meta.window).toEqual({
      from: "2026-10-26",
      to: "2026-10-28",
      schoolDays: 3,
      complete: false,
    });
  });

  it("changes the setting only with school.profile.update, within bounds, and audits it", async () => {
    const deputySession = await signIn(deputy);
    const refused = await deputySession.put(`${schoolA}/attendance/follow-up-setting`, {
      absentDaysThreshold: 4,
      windowSchoolDays: 20,
    });
    expect(refused.status).toBe(403);

    const admin = await signIn(["school.profile.read", "school.profile.update"]);
    for (const body of [
      { absentDaysThreshold: 21, windowSchoolDays: 20 },
      { absentDaysThreshold: 0, windowSchoolDays: 20 },
      { absentDaysThreshold: 3, windowSchoolDays: 4 },
      { absentDaysThreshold: 3, windowSchoolDays: 61 },
      { absentDaysThreshold: 3 },
    ]) {
      expect((await admin.put(`${schoolA}/attendance/follow-up-setting`, body)).status).toBe(400);
    }
    const saved = await admin.put(`${schoolA}/attendance/follow-up-setting`, {
      absentDaysThreshold: 4,
      windowSchoolDays: 15,
    });
    expect(saved.body.data).toMatchObject({
      absentDaysThreshold: 4,
      windowSchoolDays: 15,
      isDefault: false,
    });
    expect(admin.store.audit).toEqual([
      {
        eventType: "ATTENDANCE_FOLLOW_UP_SETTING_SAVED",
        metadata: { absentDaysThreshold: 4, windowSchoolDays: 15 },
      },
    ]);
  });
});

describe("TD-9 Stage 3a: attendance statuses and minimum information", () => {
  it("counts only ABSENT marks on daily registers on school days", async () => {
    const { get } = await signIn(deputy);

    const ids = listed((await get(`${schoolA}/attendance/repeated-absence?asOf=${asOf}`)).body);
    for (const excluded of ["mixed", "twice", "lesson", "withdrawn", "two"]) {
      expect(ids).not.toContain(excluded);
    }
  });

  it("returns only the minimum student information and never an absence reason", async () => {
    const { get } = await signIn(deputy);

    const report = await get(`${schoolA}/attendance/repeated-absence?asOf=${asOf}`);
    const row = report.body.data.find(
      (item: { student: { id: string } }) => item.student.id === "reason",
    );
    expect(Object.keys(row).sort()).toEqual(
      ["absentDates", "absentDays", "branchId", "className", "classId", "student"].sort(),
    );
    expect(Object.keys(row.student).sort()).toEqual(
      ["admissionNumber", "familyName", "givenName", "id"].sort(),
    );
    expect(row.absentDates).toEqual(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19"]);
    const serialized = JSON.stringify(report.body);
    expect(serialized).not.toContain("reason-medical");
    expect(serialized).not.toContain("dateOfBirth");
  });
});

describe("TD-9 Stage 3a: authorization and isolation", () => {
  it("requires both attendance and student read access for the report", async () => {
    for (const permissions of [["attendance.register.read"], ["students.profile.read"], []]) {
      const { get } = await signIn(permissions);
      expect((await get(`${schoolA}/attendance/repeated-absence`)).status).toBe(403);
    }
    const { app } = await signIn(deputy);
    expect(
      (await request(app).get(`/api/v1/schools/${schoolA}/attendance/repeated-absence`)).status,
    ).toBe(401);
    const noKeys = await signIn(["timetable.read"]);
    expect((await noKeys.get(`${schoolA}/attendance/follow-up-setting`)).status).toBe(403);
  });

  it("never shows another school's students and refuses another school's selector", async () => {
    const { get } = await signIn(deputy);

    const report = await get(`${schoolA}/attendance/repeated-absence?asOf=${asOf}`);
    expect(JSON.stringify(report.body)).not.toContain("school-b-student");
    const foreign = await get(`${schoolB}/attendance/repeated-absence`);
    expect([foreign.status, foreign.body.error.code]).toEqual([404, "SCHOOL_NOT_FOUND"]);
  });

  it("limits a branch grant to that branch's students and keeps it off the school-wide report", async () => {
    const { get } = await signIn([], [{ branchId: north, permissions: deputy }]);

    expect((await get(`${schoolA}/attendance/repeated-absence`)).status).toBe(403);
    const northReport = await get(
      `${schoolA}/branches/${north}/attendance/repeated-absence?asOf=${asOf}`,
    );
    expect(northReport.status).toBe(200);
    expect(listed(northReport.body)).toEqual(["reason", "three"]);
    const southReport = await get(
      `${schoolA}/branches/${south}/attendance/repeated-absence?asOf=${asOf}`,
    );
    expect(southReport.status).toBe(403);
  });
});
