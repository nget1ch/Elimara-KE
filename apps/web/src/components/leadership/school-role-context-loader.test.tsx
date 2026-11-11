import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/layout/app-shell";
import { parseSchoolRoleContext } from "@/lib/auth/school-role-context";
import { jsonResponse } from "@/test-utils/mock-response";
import {
  getLeadershipDashboardLinks,
  LeadershipDashboardRouteElement,
  leadershipDashboardRoutes,
  SchoolRoleContextLoader,
} from "./school-leadership-route";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));
vi.mock("@/pages/dashboard-page", () => ({
  DashboardPage: () => <p>Shared live school overview</p>,
}));

const fetchMock = vi.fn<typeof fetch>();
const school = { id: "school-1", name: "Authorized School", permissions: ["staff.profile.read"] };
const owner = { key: "school_owner_director", scope: { type: "school" } };
const principal = { key: "principal_headteacher", scope: { type: "school" } };
const deputy = { key: "deputy_headteacher", scope: { type: "school" } };

function accessBody(roles: unknown[], primaryRoleKey: string | null) {
  return { data: { school, roles, presentation: { primaryRoleKey } } };
}

function respond(response: Response) {
  fetchMock.mockImplementation((input) =>
    Promise.resolve(
      String(input).endsWith("/schools/school-1/access")
        ? response
        : jsonResponse(404, { error: { code: "NOT_FOUND", message: "Unexpected" } }),
    ),
  );
}

function renderShellAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            element={
              <SchoolRoleContextLoader>
                <AppShell />
              </SchoolRoleContextLoader>
            }
          >
            <Route element={<p>School dashboard page</p>} path="/dashboard" />
            {leadershipDashboardRoutes.map((route) => (
              <Route
                element={<LeadershipDashboardRouteElement role={route.role} />}
                key={route.path}
                path={route.path}
              />
            ))}
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function leadershipLinks() {
  const nav = screen.queryAllByRole("navigation", { name: "Leadership navigation" })[0];
  return nav
    ? within(nav)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"))
    : [];
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  useAuthMock.mockReturnValue({
    school,
    schools: [school],
    user: { id: "user-1", email: "leader@example.test" },
    logout: vi.fn(),
    selectSchool: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SchoolRoleContextLoader", () => {
  it("fetches the selected school's access response and opens the verified Owner dashboard", async () => {
    respond(jsonResponse(200, accessBody([owner], "school_owner_director")));
    renderShellAt("/leadership/owner-director");

    expect(
      await screen.findByText("Verified role: School Owner / Director", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain(
      "/api/v1/schools/school-1/access",
    );
    expect(leadershipLinks()).toEqual(["/leadership/owner-director"]);
  });

  it("keeps the Principal dashboard closed for an Owner-only user", async () => {
    respond(jsonResponse(200, accessBody([owner], "school_owner_director")));
    renderShellAt("/leadership/principal-headteacher");

    expect(await screen.findByText("Principal / Headteacher dashboard unavailable")).toBeTruthy();
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("shows only the Principal leadership link for a Principal-only user", async () => {
    respond(jsonResponse(200, accessBody([principal], "principal_headteacher")));
    renderShellAt("/dashboard");

    await screen.findByRole("navigation", { name: "Leadership navigation" });
    expect(leadershipLinks()).toEqual(["/leadership/principal-headteacher"]);

    const menu = await screen.findByRole("navigation", { name: "Main navigation" });
    expect(
      within(menu)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/dashboard", "/staff"]);
  });

  it("lists the server's landing role first for a user with both roles", async () => {
    respond(jsonResponse(200, accessBody([owner, principal], "principal_headteacher")));
    renderShellAt("/dashboard");

    await screen.findByRole("navigation", { name: "Leadership navigation" });
    expect(leadershipLinks()).toEqual([
      "/leadership/principal-headteacher",
      "/leadership/owner-director",
    ]);
  });

  it("includes the Deputy Headteacher dashboard when it is in the resolved role context", async () => {
    respond(jsonResponse(200, accessBody([deputy], "deputy_headteacher")));
    renderShellAt("/dashboard");

    await screen.findByRole("navigation", { name: "Leadership navigation" });
    expect(leadershipLinks()).toEqual(["/leadership/deputy-headteacher"]);
  });

  it("shows no leadership navigation and keeps dashboards closed with an empty role list", async () => {
    respond(jsonResponse(200, accessBody([], null)));
    renderShellAt("/leadership/owner-director");

    expect(await screen.findByText(/is not assigned to you/)).toBeTruthy();
    expect(leadershipLinks()).toEqual([]);
  });

  it("treats a response without role fields as unavailable", async () => {
    respond(jsonResponse(200, { data: { school } }));
    renderShellAt("/leadership/owner-director");

    expect(await screen.findByText(/could not be confirmed by the server/)).toBeTruthy();
    expect(leadershipLinks()).toEqual([]);
  });

  it("fails closed for a malformed response", async () => {
    respond(jsonResponse(200, { data: { school, roles: "school_owner_director" } }));
    renderShellAt("/leadership/owner-director");

    expect(await screen.findByText(/could not be verified/)).toBeTruthy();
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("fails closed when the access request fails", async () => {
    respond(jsonResponse(503, { error: { code: "UNAVAILABLE", message: "Unavailable" } }));
    renderShellAt("/leadership/owner-director");

    expect(await screen.findByText(/could not be verified/)).toBeTruthy();
    expect(leadershipLinks()).toEqual([]);
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("keeps the existing permission-filtered school menu", async () => {
    respond(jsonResponse(200, accessBody([owner], "school_owner_director")));
    renderShellAt("/dashboard");

    const menu = await screen.findByRole("navigation", { name: "Main navigation" });
    expect(
      within(menu)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/dashboard", "/staff"]);
  });
});

describe("getLeadershipDashboardLinks", () => {
  it("returns no links without resolved role context", () => {
    expect(getLeadershipDashboardLinks({ status: "loading" })).toEqual([]);
    expect(getLeadershipDashboardLinks({ status: "unavailable" })).toEqual([]);
    expect(getLeadershipDashboardLinks({ status: "invalid" })).toEqual([]);
  });

  it("puts the Owner dashboard first when it is the landing role", () => {
    const context = parseSchoolRoleContext(
      accessBody([owner, principal], "school_owner_director"),
      "school-1",
    );

    expect(getLeadershipDashboardLinks(context).map((link) => link.path)).toEqual([
      "/leadership/owner-director",
      "/leadership/principal-headteacher",
    ]);
  });
});
