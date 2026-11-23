import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseSchoolRoleContext } from "@/lib/auth/school-role-context";
import {
  getLeadershipLandingPath,
  LeadershipDashboardRouteElement,
  leadershipDashboardRoutes,
  SchoolRoleContextProvider,
} from "./school-leadership-route";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));
vi.mock("@/pages/dashboard-page", () => ({
  DashboardPage: () => <p>Shared live school overview</p>,
}));

const ownerPermissions = [
  "school.profile.read",
  "school.profile.update",
  "finance.reports.read",
  "reports.dashboard.read",
  "staff.profile.read",
];

const owner = { key: "school_owner_director", scope: { type: "school" } };
const principal = { key: "principal_headteacher", scope: { type: "school" } };
const deputy = { key: "deputy_headteacher", scope: { type: "school" } };

function payload(roles?: unknown[], extra: Record<string, unknown> = {}, schoolId = "school-1") {
  return {
    data: {
      school: { id: schoolId, name: "Authorized School", permissions: ownerPermissions },
      ...(roles ? { roles } : {}),
      ...extra,
    },
  };
}

function renderAt(path: string, wrap: (children: ReactNode) => ReactNode = (children) => children) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        {wrap(
          <Routes>
            {leadershipDashboardRoutes.map((route) => (
              <Route
                element={<LeadershipDashboardRouteElement role={route.role} />}
                key={route.path}
                path={route.path}
              />
            ))}
          </Routes>,
        )}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function withPayload(body: unknown) {
  return (children: ReactNode) => (
    <SchoolRoleContextProvider payload={body}>{children}</SchoolRoleContextProvider>
  );
}

const ownerPath = "/leadership/owner-director";
const principalPath = "/leadership/principal-headteacher";

beforeEach(() => {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions: ownerPermissions },
  });
});

afterEach(cleanup);

describe("leadership dashboard routing", () => {
  it("keeps Owner/Director, Principal/Headteacher and Deputy Headteacher on separate routes", () => {
    expect(leadershipDashboardRoutes.map((route) => [route.role, route.path])).toEqual([
      ["school_owner_director", ownerPath],
      ["principal_headteacher", principalPath],
      ["deputy_headteacher", "/leadership/deputy-headteacher"],
    ]);
  });

  it("does not open the Owner dashboard when no role context is supplied, even with Owner-like permissions", () => {
    renderAt(ownerPath);

    expect(screen.getByRole("alert").textContent).toContain(
      "Your school role could not be confirmed by the server",
    );
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("treats today's access response as unavailable role context", () => {
    renderAt(ownerPath, withPayload(payload()));

    expect(screen.getByText("School Owner / Director dashboard unavailable")).toBeTruthy();
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("fails closed for malformed role context", () => {
    renderAt(ownerPath, withPayload(payload([{ key: "school_owner_director" }])));

    expect(screen.getByRole("alert").textContent).toContain("could not be verified");
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("fails closed for role context issued for another school", () => {
    renderAt(ownerPath, withPayload(payload([owner], {}, "school-2")));

    expect(screen.getByRole("alert").textContent).toContain("could not be verified");
  });

  it("does not open the Owner dashboard for an unknown role", () => {
    renderAt(ownerPath, withPayload(payload([{ key: "school_admin", scope: { type: "school" } }])));

    expect(screen.getByRole("alert").textContent).toContain("is not assigned to you");
  });

  it("does not infer Headteacher access from academic or timetable permissions", () => {
    renderAt(
      principalPath,
      withPayload(
        payload([], {
          school: {
            id: "school-1",
            name: "Authorized School",
            permissions: ["academics.configuration.read", "timetable.read"],
          },
        }),
      ),
    );

    expect(screen.getByText("Principal / Headteacher dashboard unavailable")).toBeTruthy();
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("opens only the Owner dashboard for a verified Owner/Director", async () => {
    renderAt(ownerPath, withPayload(payload([owner])));
    expect(
      await screen.findByText("School Owner / Director", { exact: true }, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.getByText("Verified role: School Owner / Director")).toBeTruthy();
    expect(screen.queryByText("Not available as an authorized role dashboard")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();

    renderAt(principalPath, withPayload(payload([owner])));
    expect(screen.getByText("Principal / Headteacher dashboard unavailable")).toBeTruthy();
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("opens only the Principal dashboard for a verified Principal/Headteacher", async () => {
    renderAt(ownerPath, withPayload(payload([principal])));
    expect(screen.getByText("School Owner / Director dashboard unavailable")).toBeTruthy();
    cleanup();

    renderAt(principalPath, withPayload(payload([principal])));
    expect(
      await screen.findByText("Shared live school overview", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.getByText("Verified role: Principal / Headteacher")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("opens only the Deputy Headteacher dashboard for a verified Deputy Headteacher", async () => {
    renderAt(ownerPath, withPayload(payload([deputy])));
    expect(screen.getByText("School Owner / Director dashboard unavailable")).toBeTruthy();
    cleanup();

    renderAt("/leadership/deputy-headteacher", withPayload(payload([deputy])));
    expect(
      await screen.findByText("Shared live school overview", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.getByText("Verified role: Deputy Headteacher")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a checking state while role context is loading", () => {
    renderAt(ownerPath, (children) => (
      <SchoolRoleContextProvider payload={payload([owner])} pending>
        {children}
      </SchoolRoleContextProvider>
    ));

    expect(screen.getByText("Checking your school role...")).toBeTruthy();
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("does not open a leadership dashboard from a branch-limited grant", () => {
    renderAt(
      principalPath,
      withPayload(
        payload([{ key: "principal_headteacher", scope: { type: "branch", branchId: "b-1" } }]),
      ),
    );

    expect(screen.getByText("Principal / Headteacher dashboard unavailable")).toBeTruthy();
  });

  it("does not open the Headteacher dashboard for a Deputy Headteacher", () => {
    renderAt(principalPath, withPayload(payload([deputy])));

    expect(screen.getByText("Principal / Headteacher dashboard unavailable")).toBeTruthy();
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("does not open the Deputy dashboard from a branch-limited Deputy grant", () => {
    renderAt(
      "/leadership/deputy-headteacher",
      withPayload(
        payload([{ key: "deputy_headteacher", scope: { type: "branch", branchId: "b-1" } }]),
      ),
    );

    expect(screen.getByText("Deputy Headteacher dashboard unavailable")).toBeTruthy();
    expect(screen.queryByText("Shared live school overview")).toBeNull();
  });

  it("opens both dashboards for a user holding both roles", () => {
    const both = withPayload(payload([owner, principal]));
    renderAt(ownerPath, both);
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();

    renderAt(principalPath, both);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("getLeadershipLandingPath", () => {
  it("has no landing path without verified role context", () => {
    expect(getLeadershipLandingPath({ status: "unavailable" })).toBeNull();
    expect(getLeadershipLandingPath({ status: "invalid" })).toBeNull();
  });

  it("lands on the only leadership role held", () => {
    expect(getLeadershipLandingPath(parseSchoolRoleContext(payload([owner]), "school-1"))).toBe(
      ownerPath,
    );
  });

  it("lands on the Principal dashboard for a verified Principal-only context", () => {
    expect(getLeadershipLandingPath(parseSchoolRoleContext(payload([principal]), "school-1"))).toBe(
      principalPath,
    );
  });

  it("uses the server landing role for a user with both roles", () => {
    const context = parseSchoolRoleContext(
      payload([owner, principal], { presentation: { primaryRoleKey: "principal_headteacher" } }),
      "school-1",
    );

    expect(getLeadershipLandingPath(context)).toBe(principalPath);
  });

  it("does not guess a landing path when multiple roles have no server landing role", () => {
    expect(
      getLeadershipLandingPath(parseSchoolRoleContext(payload([owner, principal]), "school-1")),
    ).toBeNull();
  });
});
