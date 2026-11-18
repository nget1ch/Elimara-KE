import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AcademicDeanDashboardPage,
  AccountantBursarDashboardPage,
  AdmissionsOfficerDashboardPage,
  FinanceOfficerDashboardPage,
  HrStaffManagerDashboardPage,
  LibrarianDashboardPage,
  ParentDashboardPage,
  ParentGuardianDashboardPage,
  PlatformSuperadminDashboardPage,
  PrincipalHeadteacherDashboardPage,
  RegistrarAdministratorDashboardPage,
  SchoolAdministratorDashboardPage,
  SchoolOwnerDirectorDashboardPage,
  StudentDashboardPage,
  TeacherDashboardPage,
} from "./role-dashboards";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(
    (): {
      school: { id: string; name: string; permissions: string[] };
    } => ({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: [],
      },
    }),
  ),
}));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));
vi.mock("@/pages/dashboard-page", () => ({
  DashboardPage: ({ showHeading = true }: { showHeading?: boolean }) => (
    <>
      <p>Shared live school overview</p>
      {showHeading && <h2>Welcome to your school workspace</h2>}
    </>
  ),
}));
vi.mock("@/pages/registrar-dashboard", () => ({
  RegistrarDashboardPage: () => <p>Registrar student records dashboard</p>,
}));
vi.mock("@/pages/finance-page", () => ({
  FinancePage: () => <p>Live finance capability</p>,
}));
vi.mock("@/pages/library-page", () => ({
  LibraryPage: () => <p>Live library capability</p>,
}));
vi.mock("@/pages/staff-page", () => ({
  StaffPage: () => <p>Live staff management capability</p>,
}));
vi.mock("@/components/dashboard/admissions-pipeline", () => ({
  AdmissionsPipeline: () => <p>Live admissions pipeline</p>,
}));
vi.mock("@/components/dashboard/assessment-stages-panel", () => ({
  AssessmentStagesPanel: () => <p>Assessments by stage panel</p>,
}));

const dashboards = [
  {
    title: "Platform Superadmin",
    heading: "Platform Superadmin Control Plane",
    render: () => <PlatformSuperadminDashboardPage />,
    child: "Central Platform Control Plane",
  },
  {
    title: "School Administrator",
    heading: "Welcome to your school workspace",
    render: () => <SchoolAdministratorDashboardPage />,
    child: "Shared live school overview",
  },
  {
    title: "School Owner / Director",
    heading: "School-wide oversight",
    render: () => <SchoolOwnerDirectorDashboardPage />,
    child: "Overall school health",
  },
  {
    title: "Principal / Headteacher",
    render: () => <PrincipalHeadteacherDashboardPage />,
    child: "Shared live school overview",
  },
  {
    title: "Academic Dean",
    heading: "Academic Dean Governance Workspace",
    render: () => <AcademicDeanDashboardPage />,
    child: "Academic Dean Governance Overview",
  },
  {
    title: "Teacher",
    heading: "Teacher dashboard",
    render: () => <TeacherDashboardPage />,
    dependency: "Class assignments are unavailable",
  },
  {
    title: "Finance Officer",
    heading: "Finance and Bursar Workspace",
    render: () => <FinanceOfficerDashboardPage />,
    child: "Live finance capability",
  },
  {
    title: "Accountant / Bursar",
    render: () => <AccountantBursarDashboardPage />,
    child: "Live finance capability",
  },
  {
    title: "Admissions Officer",
    heading: "Admissions & Enrolment Workspace",
    render: () => <AdmissionsOfficerDashboardPage />,
    child: "Live admissions pipeline",
  },
  {
    title: "Registrar / Student Records",
    render: () => <RegistrarAdministratorDashboardPage />,
    child: "Registrar student records dashboard",
  },
  {
    title: "Librarian",
    render: () => <LibrarianDashboardPage />,
    child: "Live library capability",
  },
  {
    title: "HR & Staff Manager",
    heading: "Human Resources & Staff Administration",
    render: () => <HrStaffManagerDashboardPage />,
    child: "Live staff management capability",
  },
  {
    title: "Student",
    heading: "Student portal",
    render: () => <StudentDashboardPage />,
    dependency: "Personal timetable unavailable",
  },
  {
    title: "Parent",
    heading: "Parent / Guardian portal",
    render: () => <ParentDashboardPage />,
    dependency: "Child profiles and academic overview",
  },
  {
    title: "Parent / Guardian",
    render: () => <ParentGuardianDashboardPage />,
    dependency: "Child profiles and academic overview",
  },
];

function renderDashboard(element: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("school role dashboard integration points", () => {
  beforeEach(() => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: [],
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it.each(dashboards)(
    "renders $title without treating the page as authorized",
    ({ title, heading, render: renderPage, child, dependency }) => {
      renderDashboard(renderPage());

      expect(screen.getByRole("heading", { name: heading ?? title })).toBeTruthy();
      if (heading) expect(screen.getByText(title)).toBeTruthy();
      expect(screen.getByText("Not available as an authorized role dashboard")).toBeTruthy();
      expect(screen.getByText("Authorized School")).toBeTruthy();
      if (child) expect(screen.getByText(child)).toBeTruthy();
      if (dependency) expect(screen.getByText(new RegExp(dependency))).toBeTruthy();
    },
  );

  it("renders the teacher dashboard sections without duplicate placeholder panels", () => {
    renderDashboard(<TeacherDashboardPage />);

    expect(screen.getByRole("heading", { name: "Teacher dashboard" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Classes and subjects" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Classes" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Subjects" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: "Timetable" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("heading", { name: "Attendance" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "Assessments and marks" })).toBeTruthy();
    expect(screen.getByText(/Class assignments are unavailable/i)).toBeTruthy();
    expect(screen.getByText(/Subject assignments are unavailable/i)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Teacher attendance unavailable" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Teacher workspace overview" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Activity and alerts" })).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Backend requirements still pending" }),
    ).toBeNull();
    expect(screen.queryByRole("heading", { name: "Role-specific data not available" })).toBeNull();
    expect(screen.queryByText("Awaiting approved teacher scope")).toBeNull();
    expect(screen.getByRole("heading", { name: "Marks entry" })).toBeTruthy();
  });

  it("renders parent child-specific sections without authorizing school-wide data", () => {
    renderDashboard(<ParentGuardianDashboardPage />);

    expect(
      screen.getByRole("heading", { name: "Child profiles and academic overview" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child attendance" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child timetable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child examinations and results" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child fees and payment history" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "School communications" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child attendance unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child timetable unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child results unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child fee information unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "School communications unavailable" })).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does not turn school-wide permissions into parent access to linked-child data", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: [
          "students.profile.read",
          "guardians.profile.read",
          "attendance.register.read",
          "timetable.read",
          "assessments.read",
          "finance.accounts.read",
          "finance.payments.read",
          "communication.notifications.read",
        ],
      },
    });

    renderDashboard(<ParentGuardianDashboardPage />);

    expect(screen.getByRole("heading", { name: "Linked children unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child attendance unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child timetable unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child results unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child fee information unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "School communications unavailable" })).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps the teacher page heading hierarchy and section order semantic", () => {
    renderDashboard(<TeacherDashboardPage />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const sectionHeadings = [
      screen.getByRole("heading", { name: "Classes and subjects", level: 2 }),
      screen.getByRole("heading", { name: "Timetable", level: 2 }),
      screen.getByRole("heading", { name: "Attendance", level: 2 }),
      screen.getByRole("heading", { name: "Assessments and marks", level: 2 }),
    ];
    for (let index = 0; index < sectionHeadings.length - 1; index += 1) {
      expect(
        sectionHeadings[index].compareDocumentPosition(sectionHeadings[index + 1]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("does not present school-wide permissions as teacher-assigned module access", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: [
          "students.profile.read",
          "timetable.read",
          "attendance.register.read",
          "assessments.read",
          "results.enter",
          "results.correct",
          "results.moderate",
          "results.finalize",
          "results.publish",
        ],
      },
    });

    renderDashboard(<TeacherDashboardPage />);

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(/No teacher-specific module links are shown/i)).toBeTruthy();
  });

  it("shows module links only when the server-returned permission makes them visible", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: ["finance.accounts.read"],
      },
    });
    renderDashboard(<AccountantBursarDashboardPage />);

    expect(screen.getByRole("link", { name: "Open finance" }).getAttribute("href")).toBe(
      "/finance",
    );
    expect(screen.getAllByText(/server did not return a permission for this module/).length).toBe(
      1,
    );
    expect(screen.getByRole("link", { name: "Open finance" })).toBeTruthy();
  });

  it("uses one concise oversight heading rather than the shared operational overview", () => {
    renderDashboard(<SchoolOwnerDirectorDashboardPage />);

    expect(screen.getAllByRole("heading", { name: "School-wide oversight" })).toHaveLength(1);
    expect(screen.getByText("Overall school health")).toBeTruthy();
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("keeps secondary school information after the oversight areas and avoids operator workspaces", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: ["staff.profile.read"],
      },
    });
    renderDashboard(<SchoolOwnerDirectorDashboardPage />);

    const overview = screen.getByRole("tab", { name: "Dashboard" });
    const oversightHeading = screen.getByRole("heading", { name: "Secondary school information" });
    expect(
      overview.compareDocumentPosition(oversightHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open staff" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Open school overview" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Open finance" })).toBeNull();
  });

  it("shows Headteacher oversight modules only when the server grants their permissions", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: [
          "academics.configuration.read",
          "attendance.register.read",
          "assessments.read",
          "staff.profile.read",
          "timetable.read",
        ],
      },
    });
    renderDashboard(<PrincipalHeadteacherDashboardPage />);

    expect(screen.getByRole("heading", { name: "Principal / Headteacher" })).toBeTruthy();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/dashboard",
      "/academics",
      "/attendance",
      "/examinations",
      "/staff",
      "/timetable",
    ]);
    expect(screen.queryByRole("link", { name: "Open finance" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Open settings" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Open reports" })).toBeNull();
  });

  it("links Headteachers to the Students list, never to the registrar dashboard", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: [
          "academics.configuration.read",
          "students.profile.read",
          "staff.profile.read",
          "staff.assignment.read",
          "attendance.register.read",
          "timetable.read",
          "assessments.read",
          "reports.dashboard.read",
          "reports.students.read",
          "reports.attendance.read",
          "reports.academics.read",
          "reports.staff.read",
        ],
      },
    });
    renderDashboard(<PrincipalHeadteacherDashboardPage />);

    expect(screen.getByRole("link", { name: "Open students" }).getAttribute("href")).toBe(
      "/students",
    );
    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs).not.toContain("/registrar");
  });

  it("lists the Headteacher module cards in order with their existing routes", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: [
          "academics.configuration.read",
          "students.profile.read",
          "staff.profile.read",
          "staff.assignment.read",
          "attendance.register.read",
          "timetable.read",
          "assessments.read",
          "reports.dashboard.read",
          "reports.students.read",
          "reports.attendance.read",
          "reports.academics.read",
          "reports.staff.read",
        ],
      },
    });
    renderDashboard(<PrincipalHeadteacherDashboardPage />);

    // Module card names as defined in `headteacherModules`; each link is "Open <name>".
    expect(
      screen
        .getAllByRole("link")
        .map((link) => [link.getAttribute("aria-label"), link.getAttribute("href")]),
    ).toEqual([
      ["Open school overview", "/dashboard"],
      ["Open students", "/students"],
      ["Open academic configuration", "/academics"],
      ["Open attendance", "/attendance"],
      ["Open assessments", "/examinations"],
      ["Open staff", "/staff"],
      ["Open school timetable", "/timetable"],
      ["Open reports", "/reports"],
    ]);
    // Read-only card descriptions replace the shared "Manage..." navigation wording.
    for (const text of [
      "View enrolled student records and academic placements.",
      "View academic years, terms, classes, streams, and subjects.",
      "Review attendance registers, records, and summaries.",
      "Review assessments, result completion, and report cards.",
      "View staff profiles, departments, and teaching assignments.",
      "View the school timetable and lesson schedule.",
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.queryByText(/^Manage /)).toBeNull();
    expect(screen.queryByText("View and manage the school's timetable.")).toBeNull();
  });

  it("does not link Headteachers to Students without the student profile read permission", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: ["academics.configuration.read", "assessments.read"],
      },
    });
    renderDashboard(<PrincipalHeadteacherDashboardPage />);

    expect(screen.queryByRole("link", { name: "Open students" })).toBeNull();
  });

  it("mounts the assessments-by-stage panel on the Headteacher dashboard only", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: ["assessments.read", "academics.configuration.read"],
      },
    });
    renderDashboard(<PrincipalHeadteacherDashboardPage />);
    expect(screen.getByText("Assessments by stage panel")).toBeTruthy();
    expect(screen.getByText("Shared live school overview")).toBeTruthy();
    cleanup();

    renderDashboard(<SchoolAdministratorDashboardPage />);
    expect(screen.getByText("Shared live school overview")).toBeTruthy();
    expect(screen.queryByText("Assessments by stage panel")).toBeNull();
  });

  it("does not expose timetable oversight without the server-granted timetable permission", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: ["academics.configuration.read"],
      },
    });
    renderDashboard(<PrincipalHeadteacherDashboardPage />);

    expect(screen.getByRole("link", { name: "Open academic configuration" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open school timetable" })).toBeNull();
  });

  it("does not expose school-wide records as a substitute for personal portal data", () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: [
          "students.profile.read",
          "academics.configuration.read",
          "timetable.read",
          "attendance.register.read",
          "assessments.read",
          "finance.accounts.read",
          "finance.payments.read",
          "communication.notifications.read",
        ],
      },
    });
    renderDashboard(<StudentDashboardPage />);

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(/No school-wide records are used as a substitute/i)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Personal timetable unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Personal attendance unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Personal results unavailable" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Personal fee information unavailable" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Student notifications unavailable" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("explains which student profile, class, and finance workflows lack self-service scope", () => {
    renderDashboard(<StudentDashboardPage />);

    for (const section of [
      "Academic overview",
      "Classes and subjects",
      "Timetable",
      "Attendance",
      "Results",
      "Fees and payments",
      "Notifications and announcements",
    ]) {
      expect(screen.getByRole("heading", { name: section, level: 2 })).toBeTruthy();
    }
    expect(screen.getByRole("heading", { name: "Profile", level: 2 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Student portal" })).toBeTruthy();
    expect(
      screen.getByText(/authenticated student identity and self-service profile access/),
    ).toBeTruthy();
    expect(
      screen.getByText(/no server-authorized student enrollment data is provided/),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Personal timetable unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Personal attendance unavailable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Personal results unavailable" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Personal fee information unavailable" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Student notifications unavailable" })).toBeTruthy();
    expect(screen.getAllByText(/this is not an empty/i)).toHaveLength(5);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
