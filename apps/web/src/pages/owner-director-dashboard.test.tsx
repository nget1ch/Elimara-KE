import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { navigationItems } from "@/config/navigation";
import {
  ownerDirectorDashboardModules,
  ownerDirectorUnavailableCapabilities,
} from "@/config/owner-director-dashboard";
import { SchoolOwnerDirectorDashboardPage } from "./role-dashboards";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
}));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));
vi.mock("@/pages/dashboard-page", () => ({
  DashboardPage: () => <p>Shared live school overview</p>,
}));

function renderWithPermissions(permissions: string[]) {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SchoolOwnerDirectorDashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function linkHrefs() {
  return screen.queryAllByRole("link").map((link) => link.getAttribute("href"));
}

afterEach(cleanup);

describe("Owner/Director dashboard configuration", () => {
  it("only links to existing permission-gated school routes", () => {
    const knownRoutes = new Set(navigationItems.map((item) => item.href));
    for (const module of ownerDirectorDashboardModules) {
      expect(knownRoutes.has(module.href)).toBe(true);
    }
  });

  it("focuses on the role's finance, staff, reports, and settings responsibilities", () => {
    expect(ownerDirectorDashboardModules.map((module) => module.href)).toEqual([
      "/finance",
      "/staff",
      "/reports",
      "/settings",
    ]);
  });
});

describe("SchoolOwnerDirectorDashboardPage", () => {
  it("shows no module links when the server returns no permissions", () => {
    renderWithPermissions([]);

    expect(linkHrefs()).toEqual([]);
    expect(
      screen.getAllByText("Unavailable: the server did not return a permission for this module."),
    ).toHaveLength(ownerDirectorDashboardModules.length);
    expect(screen.getByText("Not available as an authorized role dashboard")).toBeTruthy();
  });

  it("links finance, staff, and settings only when their permissions are returned", () => {
    renderWithPermissions([
      "finance.reports.read",
      "finance.fees.read",
      "staff.profile.read",
      "school.profile.read",
    ]);

    expect(linkHrefs()).toEqual(["/finance", "/staff", "/settings"]);
    expect(screen.getByRole("link", { name: "Open school settings" })).toBeTruthy();
  });

  it("does not link to Reports without a complete report view permission set", () => {
    renderWithPermissions(["reports.finance.read", "reports.staff.read"]);

    expect(screen.queryByRole("link", { name: "Open reports" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Reports", level: 3 })).toBeTruthy();
  });

  it("links to Reports for a complete report view permission set, without export", () => {
    renderWithPermissions(["reports.finance.read", "finance.reports.read"]);

    expect(screen.getByRole("link", { name: "Open reports" }).getAttribute("href")).toBe(
      "/reports",
    );
  });

  it("does not add operational module links outside the role's oversight scope", () => {
    renderWithPermissions([
      "admissions.application.read",
      "students.profile.read",
      "academics.configuration.read",
      "attendance.register.read",
      "assessments.read",
      "timetable.read",
      "library.catalog.read",
    ]);

    expect(linkHrefs()).toEqual([]);
  });

  it("lists unsupported capabilities without presenting any action as an approval", () => {
    renderWithPermissions(["finance.reports.read", "staff.profile.read", "school.profile.read"]);

    for (const capability of ownerDirectorUnavailableCapabilities) {
      expect(screen.getByText(capability)).toBeTruthy();
    }
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link", { name: /approv/i })).toBeNull();
  });
});
