import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { createMockPrismaForPortalTests } from "../portal-entitlements/test-support/mock-prisma-for-portal-tests.js";
import { TeachingService } from "./teaching-service.js";
import { FakeTeachingStore } from "./test-support/fake-teaching-store.js";

const config = parseEnvironment({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
});

const schoolId = "f7c03023-6909-4ca9-81d7-b7e9e66b4ca5";
const otherSchoolId = "a0abdb4a-0b26-47a8-9bd7-0dc77b34e300";
const teacherUserId = "user-teacher-1";

const hasher: PasswordHasher = {
  hash: async (password) => `hash:${password}`,
  verify: async (hash, password) => hash === `hash:${password}`,
};

function setup(permissions: string[], fakeStore: FakeTeachingStore) {
  const identityStore = new FakeIdentityStore();
  identityStore.users.set(teacherUserId, {
    id: teacherUserId,
    email: "teacher@school.test",
    passwordHash: "hash:Password123!",
    status: "ACTIVE",
  });
  identityStore.schools.set(schoolId, {
    userId: teacherUserId,
    access: { id: schoolId, name: "Elimara Academy", permissions },
  });
  identityStore.schools.set(otherSchoolId, {
    userId: teacherUserId,
    access: { id: otherSchoolId, name: "Other Academy", permissions },
  });

  const authService = new AuthService(identityStore, hasher, config);
  const teachingService = new TeachingService(fakeStore);
  const app = createApp(config, {
    authService,
    teachingService,
    prisma: createMockPrismaForPortalTests(),
    checkDatabase: async () => {},
  });

  return { app, identityStore };
}

async function login(app: ReturnType<typeof createApp>) {
  const agent = request.agent(app);
  const response = await agent.post("/api/v1/auth/login").send({
    email: "teacher@school.test",
    password: "Password123!",
  });
  const csrfCookie = (response.headers["set-cookie"] as string[]).find((cookie) =>
    cookie.startsWith(`${config.CSRF_COOKIE_NAME}=`),
  );
  if (!csrfCookie) throw new Error("Login response did not set a CSRF cookie.");
  const csrfToken = csrfCookie.split(";")[0]?.split("=")[1];
  if (!csrfToken) throw new Error("Login response did not set a CSRF token.");
  return { agent, csrfToken };
}

describe("TeachingRouter", () => {
  it("requires authentication for all teaching endpoints", async () => {
    const fakeStore = new FakeTeachingStore();
    const { app } = setup(["staff.teaching.read"], fakeStore);

    expect((await request(app).get(`/api/v1/schools/${schoolId}/teaching/my-classes`)).status).toBe(401);
    expect((await request(app).get(`/api/v1/schools/${schoolId}/teaching/my-students`)).status).toBe(401);
    expect((await request(app).get(`/api/v1/schools/${schoolId}/teaching/my-timetable`)).status).toBe(401);
    expect((await request(app).get(`/api/v1/schools/${schoolId}/teaching/my-attendance`)).status).toBe(401);
    expect((await request(app).get(`/api/v1/schools/${schoolId}/teaching/my-assessments`)).status).toBe(401);
  });

  it("forbids access if staff.teaching.read permission is missing", async () => {
    const fakeStore = new FakeTeachingStore();
    const { app } = setup([], fakeStore); // No permissions
    const { agent } = await login(app);

    expect((await agent.get(`/api/v1/schools/${schoolId}/teaching/my-classes`)).status).toBe(403);
    expect((await agent.get(`/api/v1/schools/${schoolId}/teaching/my-students`)).status).toBe(403);
    expect((await agent.get(`/api/v1/schools/${schoolId}/teaching/my-timetable`)).status).toBe(403);
    expect((await agent.get(`/api/v1/schools/${schoolId}/teaching/my-attendance`)).status).toBe(403);
    expect((await agent.get(`/api/v1/schools/${schoolId}/teaching/my-assessments`)).status).toBe(403);
  });

  it("returns assigned classes for authenticated teacher with permission", async () => {
    const fakeStore = new FakeTeachingStore();
    const mockClasses = [
      {
        id: "class-1",
        name: "Grade 4 East",
        academicYearId: "year-2026",
        academicYearName: "2026",
        classCode: "Grade 4 East",
        studentCount: 28,
        subjects: [
          { id: "sub-math", name: "Mathematics" },
          { id: "sub-sci", name: "Science" },
        ],
      },
    ];
    fakeStore.setTeacherClasses(schoolId, teacherUserId, mockClasses);

    const { app } = setup(["staff.teaching.read"], fakeStore);
    const { agent } = await login(app);

    const response = await agent.get(`/api/v1/schools/${schoolId}/teaching/my-classes`);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(mockClasses);
  });

  it("returns assigned students for authenticated teacher with permission", async () => {
    const fakeStore = new FakeTeachingStore();
    const mockStudents = [
      {
        id: "student-1",
        admissionNumber: "ADM-001",
        givenName: "Jane",
        familyName: "Akinyi",
        status: "ACTIVE",
        classId: "class-1",
        className: "Grade 4 East",
      },
      {
        id: "student-2",
        admissionNumber: "ADM-002",
        givenName: "Brian",
        familyName: "Kiprono",
        status: "ACTIVE",
        classId: "class-1",
        className: "Grade 4 East",
      },
    ];
    fakeStore.setTeacherStudents(schoolId, teacherUserId, mockStudents);

    const { app } = setup(["staff.teaching.read"], fakeStore);
    const { agent } = await login(app);

    const response = await agent.get(`/api/v1/schools/${schoolId}/teaching/my-students`);
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
    expect(response.body.data[0].familyName).toBe("Akinyi");
  });

  it("returns timetable lessons for teacher", async () => {
    const fakeStore = new FakeTeachingStore();
    const mockLessons = [
      {
        id: "lesson-1",
        weekday: "MONDAY",
        startsAt: "08:00",
        endsAt: "08:45",
        className: "Grade 4 East",
        subjectName: "Mathematics",
        streamName: null,
        roomName: "Room 101",
      },
    ];
    fakeStore.setTeacherTimetable(schoolId, teacherUserId, mockLessons);

    const { app } = setup(["staff.teaching.read"], fakeStore);
    const { agent } = await login(app);

    const response = await agent.get(`/api/v1/schools/${schoolId}/teaching/my-timetable`);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(mockLessons);
  });

  it("returns attendance registers for teacher's classes", async () => {
    const fakeStore = new FakeTeachingStore();
    const mockRegisters = [
      {
        id: "reg-1",
        classId: "class-1",
        className: "Grade 4 East",
        date: "2026-11-22",
        status: "OPEN" as const,
      },
    ];
    fakeStore.setTeacherAttendance(schoolId, teacherUserId, mockRegisters);

    const { app } = setup(["staff.teaching.read"], fakeStore);
    const { agent } = await login(app);

    const response = await agent.get(`/api/v1/schools/${schoolId}/teaching/my-attendance`);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(mockRegisters);
  });

  it("returns assessments for teacher's classes", async () => {
    const fakeStore = new FakeTeachingStore();
    const mockAssessments = [
      {
        id: "ass-1",
        title: "Mid-Term Mathematics",
        classId: "class-1",
        className: "Grade 4 East",
        subjectId: "sub-math",
        subjectName: "Mathematics",
        status: "DRAFT",
      },
    ];
    fakeStore.setTeacherAssessments(schoolId, teacherUserId, mockAssessments);

    const { app } = setup(["staff.teaching.read"], fakeStore);
    const { agent } = await login(app);

    const response = await agent.get(`/api/v1/schools/${schoolId}/teaching/my-assessments`);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(mockAssessments);
  });

  it("enforces tenant isolation between different schools", async () => {
    const fakeStore = new FakeTeachingStore();
    fakeStore.setTeacherClasses(schoolId, teacherUserId, [
      {
        id: "class-a",
        name: "Grade 1A",
        academicYearId: "year-2026",
        academicYearName: "2026",
        classCode: "Grade 1A",
        studentCount: 20,
        subjects: [],
      },
    ]);

    const { app } = setup(["staff.teaching.read"], fakeStore);
    const { agent } = await login(app);

    const responseA = await agent.get(`/api/v1/schools/${schoolId}/teaching/my-classes`);
    expect(responseA.status).toBe(200);
    expect(responseA.body.data).toHaveLength(1);

    const responseB = await agent.get(`/api/v1/schools/${otherSchoolId}/teaching/my-classes`);
    expect(responseB.status).toBe(200);
    expect(responseB.body.data).toHaveLength(0);
  });
});
