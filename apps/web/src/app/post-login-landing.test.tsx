import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/app/auth-provider";
import {
  ACTIVE_PORTAL_SCHOOL_KEY,
  ACTIVE_PORTAL_STORAGE_KEY,
  ACTIVE_PORTAL_USER_KEY,
  ActivePortalProvider,
} from "@/context/active-portal-context";
import { jsonResponse } from "@/test-utils/mock-response";
import { AppRouter } from "./router";

vi.mock("@/pages/dashboard-page", () => ({
  DashboardPage: () => <p>Generic school dashboard</p>,
}));
vi.mock("@/pages/academic-portal", () => ({
  AcademicPortal: () => <p>Academic portal content</p>,
}));
vi.mock("@/pages/finance-page", () => ({
  FinancePage: () => <p>Finance portal content</p>,
}));
vi.mock("@/pages/teacher-portal-page", () => ({
  TeacherPortalPage: () => <p>Teacher portal content</p>,
}));
vi.mock("@/pages/library-page", () => ({
  LibraryPage: () => <p>Library portal content</p>,
}));
vi.mock("@/pages/parent-portal-page", () => ({
  ParentPortalPage: () => <p>Parent portal content</p>,
}));
vi.mock("@/pages/staff-page", () => ({
  StaffPage: () => <p>Staff portal content</p>,
}));
vi.mock("@/pages/role-dashboards", () => ({
  SchoolOwnerDirectorDashboardPage: () => <p>Owner director dashboard</p>,
  PrincipalHeadteacherDashboardPage: () => <p>Headteacher dashboard</p>,
  DeputyHeadteacherDashboardPage: () => <p>Deputy headteacher dashboard</p>,
}));

const fetchMock = vi.fn<typeof fetch>();

function CurrentRoute() {
  const { pathname } = useLocation();
  return <p>Route: {pathname}</p>;
}

function renderLanding(initialPath = "/dashboard") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ActivePortalProvider>
            <CurrentRoute />
            <AppRouter />
          </ActivePortalProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function mockSchoolSession({
  permissions,
  roles = [],
  primaryRoleKey = null,
  holdAccessPromise,
}: {
  permissions: string[];
  roles?: Array<{ key: string; scope: { type: "school" } }>;
  primaryRoleKey?: string | null;
  holdAccessPromise?: Promise<Response>;
}) {
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("/auth/me")) {
      return jsonResponse(200, {
        data: { user: { id: "user-1", email: "user@elimara.test" } },
      });
    }
    if (url.endsWith("/auth/schools")) {
      return jsonResponse(200, {
        data: [{ id: "school-1", name: "Elimara Academy", permissions }],
      });
    }
    if (url.endsWith("/schools/school-1/access")) {
      if (holdAccessPromise) return holdAccessPromise;
      return jsonResponse(200, {
        data: {
          school: { id: "school-1", name: "Elimara Academy", permissions },
          roles,
          presentation: { primaryRoleKey },
        },
      });
    }
    return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  sessionStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Shared post-login portal landing", () => {
  it("routes a Dean with Academic and shared oversight module permissions directly to /academics", async () => {
    mockSchoolSession({
      permissions: [
        "academics.configuration.manage",
        "academics.configuration.read",
        "assessments.manage",
        "assessments.read",
        "attendance.register.manage",
        "attendance.register.read",
        "communication.notifications.read",
        "reports.academics.read",
        "reports.attendance.read",
        "reports.dashboard.read",
        "reports.exports.generate",
        "reports.students.read",
        "results.correct",
        "results.enter",
        "results.finalize",
        "results.moderate",
        "results.publish",
        "school.profile.read",
        "staff.assignment.manage",
        "staff.assignment.read",
        "staff.profile.read",
        "students.placement.manage",
        "students.profile.read",
        "timetable.manage",
        "timetable.publish",
        "timetable.read",
      ],
    });

    renderLanding("/dashboard");

    expect(await screen.findByText("Academic portal content")).toBeTruthy();
    expect(screen.getByText("Route: /academics")).toBeTruthy();
    expect(screen.queryByText("Generic school dashboard")).toBeNull();
  });

  it.each([
    {
      label: "Finance-only",
      permissions: ["finance.fees.read", "finance.reports.read", "reports.finance.read"],
      expectedText: "Finance portal content",
      expectedRoute: "/finance",
    },
    {
      label: "Teaching-only",
      permissions: ["staff.teaching.read", "timetable.read"],
      expectedText: "Teacher portal content",
      expectedRoute: "/teacher",
    },
    {
      label: "Library-only",
      permissions: ["library.catalog.read", "library.loans.read"],
      expectedText: "Library portal content",
      expectedRoute: "/library",
    },
    {
      label: "Parent-only",
      permissions: ["portal.children.read"],
      expectedText: "Parent portal content",
      expectedRoute: "/parent",
    },
    {
      label: "Staff-only",
      permissions: ["staff.profile.read", "staff.employment.manage", "reports.staff.read"],
      expectedText: "Staff portal content",
      expectedRoute: "/staff",
    },
  ])("routes a $label user directly to $expectedRoute", async ({ permissions, expectedText, expectedRoute }) => {
    mockSchoolSession({ permissions });

    renderLanding("/dashboard");

    expect(await screen.findByText(expectedText)).toBeTruthy();
    expect(screen.getByText(`Route: ${expectedRoute}`)).toBeTruthy();
    expect(screen.queryByText("Generic school dashboard")).toBeNull();
  });

  it("routes a Leadership-only user directly to their authorized leadership workspace", async () => {
    mockSchoolSession({
      permissions: ["reports.dashboard.read", "reports.academics.read"],
      roles: [{ key: "principal_headteacher", scope: { type: "school" } }],
      primaryRoleKey: "principal_headteacher",
    });

    renderLanding("/dashboard");

    expect(await screen.findByText("Headteacher dashboard")).toBeTruthy();
    expect(screen.getByText("Route: /leadership/principal-headteacher")).toBeTruthy();
  });

  it("shows portal selection for genuinely multi-portal users", async () => {
    mockSchoolSession({
      permissions: ["finance.fees.read", "library.catalog.read"],
    });

    renderLanding("/dashboard");

    expect(await screen.findByRole("heading", { name: "Select a portal" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Finance/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Library/ })).toBeTruthy();
    expect(screen.queryByText("Generic school dashboard")).toBeNull();
  });

  it("waits until school access data finishes loading before redirecting", async () => {
    let resolveAccess!: (res: Response) => void;
    const accessPromise = new Promise<Response>((resolve) => {
      resolveAccess = resolve;
    });

    mockSchoolSession({
      permissions: ["reports.dashboard.read"],
      roles: [{ key: "school_owner_director", scope: { type: "school" } }],
      primaryRoleKey: "school_owner_director",
      holdAccessPromise: accessPromise,
    });

    renderLanding("/dashboard");

    expect(await screen.findByText("Loading workspace...")).toBeTruthy();
    expect(screen.queryByText("Generic school dashboard")).toBeNull();

    resolveAccess(
      jsonResponse(200, {
        data: {
          school: { id: "school-1", name: "Elimara Academy", permissions: ["reports.dashboard.read"] },
          roles: [{ key: "school_owner_director", scope: { type: "school" } }],
          presentation: { primaryRoleKey: "school_owner_director" },
        },
      }),
    );

    expect(await screen.findByText("Owner director dashboard")).toBeTruthy();
    expect(screen.getByText("Route: /leadership/owner-director")).toBeTruthy();
  });

  it("restores an authorized active portal from sessionStorage for multi-portal users", async () => {
    sessionStorage.setItem(ACTIVE_PORTAL_STORAGE_KEY, "library");
    sessionStorage.setItem(ACTIVE_PORTAL_USER_KEY, "user-1");
    sessionStorage.setItem(ACTIVE_PORTAL_SCHOOL_KEY, "school-1");

    mockSchoolSession({
      permissions: ["finance.fees.read", "library.catalog.read"],
    });

    renderLanding("/dashboard");

    expect(await screen.findByText("Library portal content")).toBeTruthy();
    expect(screen.getByText("Route: /library")).toBeTruthy();
  });

  it("ignores unauthorized stored active portal and does not redirect when user has no portal access", async () => {
    sessionStorage.setItem(ACTIVE_PORTAL_STORAGE_KEY, "finance");
    sessionStorage.setItem(ACTIVE_PORTAL_USER_KEY, "user-1");
    sessionStorage.setItem(ACTIVE_PORTAL_SCHOOL_KEY, "school-1");

    mockSchoolSession({
      permissions: [],
    });

    renderLanding("/dashboard");

    expect(await screen.findByText("Generic school dashboard")).toBeTruthy();
    expect(screen.getByText("Route: /dashboard")).toBeTruthy();
    expect(screen.queryByText("Finance portal content")).toBeNull();
  });
});
