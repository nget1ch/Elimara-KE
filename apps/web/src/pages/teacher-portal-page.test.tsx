import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TeacherPortalPage } from "./teacher-portal-page";
import * as teachingApi from "@/lib/api/teaching";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const mockSchool = {
  id: "school-1",
  name: "Elimara High School",
  domain: "elimara.test",
  primaryRoleKey: "teacher",
  roles: ["teacher"],
  permissions: ["staff.teaching.read"],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const mockAuthValue = {
  user: {
    id: "user-1",
    email: "teacher@elimara.test",
    name: "Teacher Jane",
    status: "ACTIVE",
    isEmailVerified: true,
    mfaEnabled: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  school: mockSchool,
  schools: [mockSchool],
  platform: null,
  membership: {
    id: "member-1",
    userId: "user-1",
    schoolId: "school-1",
    status: "ACTIVE",
    roles: ["teacher"],
    permissions: ["staff.teaching.read"],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  branches: [],
  status: "authenticated",
  isReady: true,
  checkSession: vi.fn(),
  selectSchool: vi.fn(),
  selectBranch: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
};

beforeEach(() => {
  useAuthMock.mockReturnValue(mockAuthValue);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderPage(section = "dashboard") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <MemoryRouter initialEntries={[`/teacher?section=${section}`]}>
      <QueryClientProvider client={queryClient}>
        <TeacherPortalPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("TeacherPortalPage", () => {
  it("renders teacher dashboard overview", () => {
    renderPage("dashboard");
    expect(screen.getByRole("heading", { name: "Teacher Portal" })).toBeTruthy();
    expect(screen.getByText("Classes Taught")).toBeTruthy();
  });

  it("renders assigned classes when classes section is selected", async () => {
    vi.spyOn(teachingApi, "getTeacherClasses").mockResolvedValue([
      {
        id: "class-1",
        name: "Grade 4 East",
        academicYearId: "year-2026",
        academicYearName: "2026",
        classCode: "Grade 4 East",
        studentCount: 32,
        subjects: [{ id: "sub-1", name: "Mathematics" }],
      },
    ]);

    renderPage("classes");

    await waitFor(() => {
      expect(screen.getByText("Grade 4 East")).toBeTruthy();
      expect(screen.getByText(/32 students/i)).toBeTruthy();
      expect(screen.getByText("Mathematics")).toBeTruthy();
    });
  });

  it("renders empty state when teacher has no classes", async () => {
    vi.spyOn(teachingApi, "getTeacherClasses").mockResolvedValue([]);

    renderPage("classes");

    await waitFor(() => {
      expect(screen.getByText("No classes assigned")).toBeTruthy();
    });
  });

  it("renders assigned students in table when students section is selected", async () => {
    vi.spyOn(teachingApi, "getTeacherStudents").mockResolvedValue([
      {
        id: "student-1",
        admissionNumber: "ADM-101",
        givenName: "Grace",
        familyName: "Muthoni",
        status: "ACTIVE",
        classId: "class-1",
        className: "Grade 4 East",
      },
    ]);

    renderPage("students");

    await waitFor(() => {
      expect(screen.getByText("Grace Muthoni")).toBeTruthy();
      expect(screen.getByText("ADM-101")).toBeTruthy();
      expect(screen.getByText("Grade 4 East")).toBeTruthy();
      expect(screen.getByText("ACTIVE")).toBeTruthy();
    });
  });

  it("renders empty state when teacher has no students", async () => {
    vi.spyOn(teachingApi, "getTeacherStudents").mockResolvedValue([]);

    renderPage("students");

    await waitFor(() => {
      expect(screen.getByText("No students yet")).toBeTruthy();
    });
  });

  it("renders timetable lessons when timetable section is selected", async () => {
    vi.spyOn(teachingApi, "getTeacherTimetable").mockResolvedValue([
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
    ]);

    renderPage("timetable");

    await waitFor(() => {
      expect(screen.getByText("MONDAY")).toBeTruthy();
      expect(screen.getByText("08:00 – 08:45")).toBeTruthy();
      expect(screen.getByText("Grade 4 East")).toBeTruthy();
      expect(screen.getByText("Mathematics")).toBeTruthy();
    });
  });

  it("renders attendance registers when attendance section is selected", async () => {
    vi.spyOn(teachingApi, "getTeacherAttendance").mockResolvedValue([
      {
        id: "reg-1",
        classId: "class-1",
        className: "Grade 4 East",
        date: "2026-11-22",
        status: "OPEN",
      },
    ]);

    renderPage("attendance");

    await waitFor(() => {
      expect(screen.getByText("Grade 4 East")).toBeTruthy();
      expect(screen.getByText("2026-11-22")).toBeTruthy();
      expect(screen.getByText("OPEN")).toBeTruthy();
      expect(screen.getByText("Mark Attendance")).toBeTruthy();
    });
  });

  it("renders assessments when marks section is selected", async () => {
    vi.spyOn(teachingApi, "getTeacherAssessments").mockResolvedValue([
      {
        id: "ass-1",
        title: "End Term Exam",
        classId: "class-1",
        className: "Grade 4 East",
        subjectId: "sub-math",
        subjectName: "Mathematics",
        status: "DRAFT",
      },
    ]);

    renderPage("marks");

    await waitFor(() => {
      expect(screen.getByText("End Term Exam")).toBeTruthy();
      expect(screen.getByText("Grade 4 East")).toBeTruthy();
      expect(screen.getByText("Mathematics")).toBeTruthy();
      expect(screen.getByText("DRAFT")).toBeTruthy();
      expect(screen.getByText("Enter Marks")).toBeTruthy();
    });
  });

  it("renders error state when fetching students fails", async () => {
    vi.spyOn(teachingApi, "getTeacherStudents").mockRejectedValue(
      new Error("Network connection error"),
    );

    renderPage("students");

    await waitFor(() => {
      expect(screen.getByText("Network connection error")).toBeTruthy();
    });
  });
});

describe("Teacher portal navigation and role-scoping", () => {
  const teacherPermissions = [
    "staff.teaching.read",
    "academics.configuration.read",
    "timetable.read",
    "results.enter",
    "assessments.read",
    "attendance.register.read",
    "attendance.register.manage",
    "results.correct",
    "communication.notifications.read",
    "students.profile.read",
    "staff.profile.read",
    "school.profile.read",
  ];

  it("identifies teacher-only accounts for the landing redirect", () => {
    expect(teachingApi.isTeacherOnlyAccess(teacherPermissions)).toBe(true);
    expect(teachingApi.isTeacherOnlyAccess(["staff.teaching.read"])).toBe(true);
    expect(
      teachingApi.isTeacherOnlyAccess([...teacherPermissions, "school.accounts.manage"]),
    ).toBe(false);
    expect(
      teachingApi.isTeacherOnlyAccess([...teacherPermissions, "staff.assignment.manage"]),
    ).toBe(false);
    expect(
      teachingApi.isTeacherOnlyAccess([...teacherPermissions, "finance.fees.manage"]),
    ).toBe(false);
    expect(teachingApi.isTeacherOnlyAccess(["portal.self.read"])).toBe(false);
    expect(teachingApi.isTeacherOnlyAccess([])).toBe(false);
  });
});
