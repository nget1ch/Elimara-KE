import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/app/auth-provider";
import { jsonResponse, noContentResponse } from "@/test-utils/mock-response";
import { AppRouter } from "./router";

const { dashboardModuleLoad } = vi.hoisted(() => ({
  dashboardModuleLoad: { wait: null as (() => Promise<void>) | null },
}));

vi.mock("@/pages/dashboard-page", async () => {
  await dashboardModuleLoad.wait?.();
  return { DashboardPage: () => <p>School dashboard content</p> };
});

vi.mock("@/pages/finance-page", () => ({
  FinancePage: () => <p>Finance route content</p>,
}));

vi.mock("@/pages/students-page", () => ({
  StudentsPage: () => <p>School administration student records</p>,
}));

vi.mock("@/pages/registrar-dashboard", () => ({
  RegistrarDashboardPage: () => <p>Student Records dashboard content</p>,
}));

const fetchMock = vi.fn<typeof fetch>();

function CurrentPath() {
  const { pathname } = useLocation();
  return <p>Current route: {pathname}</p>;
}

function renderAppRouter(path: string, showCurrentPath = false) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          {showCurrentPath && <CurrentPath />}
          <AppRouter />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function mockIdentity(schools: unknown[], options: { registrarEnabled?: boolean } = {}) {
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    const entitlements = url.match(/\/schools\/([^/]+)\/portal-entitlements$/);
    if (entitlements && options.registrarEnabled !== undefined) {
      return jsonResponse(200, {
        data: {
          schoolId: entitlements[1],
          optionalPortals: [{ key: "REGISTRAR", enabled: options.registrarEnabled }],
        },
      });
    }
    if (url.endsWith("/auth/me")) {
      return jsonResponse(200, {
        data: { user: { id: "user-1", email: "user@example.test" } },
      });
    }
    if (url.endsWith("/auth/schools")) {
      return jsonResponse(200, { data: schools });
    }
    if (url.endsWith("/platform/access")) {
      return jsonResponse(403, {
        error: { code: "FORBIDDEN", message: "Forbidden" },
      });
    }
    return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  fetchMock.mockReset();
  sessionStorage.removeItem("elimara_school_id");
  sessionStorage.removeItem("elimara_session_active");
  vi.stubGlobal("fetch", fetchMock);
});

describe("AppRouter dashboard entry", () => {
  it("announces the route fallback while a page module is loading", async () => {
    let resolveModule!: () => void;
    const moduleGate = new Promise<void>((resolve) => {
      resolveModule = resolve;
    });
    dashboardModuleLoad.wait = () => moduleGate;
    mockIdentity([{ id: "school-1", name: "Authorized School", permissions: [] }]);

    renderAppRouter("/dashboard");

    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Loading page...");
    resolveModule();
    expect(await screen.findByText("School dashboard content")).toBeTruthy();
    dashboardModuleLoad.wait = null;
  });

  it("returns a previously authenticated user to sign in when session restoration confirms expiry", async () => {
    sessionStorage.setItem("elimara_session_active", "true");
    fetchMock.mockResolvedValueOnce(
      jsonResponse(401, {
        error: { code: "UNAUTHENTICATED", message: "Unauthorized" },
      }),
    );

    renderAppRouter("/dashboard", true);

    expect(await screen.findByText("Sign in to Elimara")).toBeTruthy();
    expect(await screen.findByText("Current route: /login")).toBeTruthy();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Your session has expired. Sign in again.",
    );
    expect(screen.queryByText("School dashboard content")).toBeNull();
  });

  it("keeps the sign-in form visible with a pending state until login completes", async () => {
    let resolveLogin!: (response: Response) => void;
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(401, {
          error: { code: "UNAUTHENTICATED", message: "Unauthorized" },
        }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveLogin = resolve;
          }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: { user: { id: "user-1", email: "user@example.test" } },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: [{ id: "school-1", name: "Authorized School", permissions: [] }],
        }),
      );

    renderAppRouter("/login");

    fireEvent.change(await screen.findByRole("textbox", { name: "Email" }), {
      target: { value: "user@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-password" },
    });
    const signInForm = screen.getByRole("button", { name: "Sign in" }).closest("form");
    if (!signInForm) throw new Error("The sign-in form was not rendered.");
    fireEvent.submit(signInForm);

    expect(await screen.findByRole("button", { name: "Signing in..." })).toBeTruthy();
    expect(screen.queryByText("Checking your session...")).toBeNull();

    resolveLogin(noContentResponse());
    expect(await screen.findByText("School dashboard content")).toBeTruthy();
  });

  it("routes the platform alias through the server-verified access gate without requiring school membership", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "user-1", email: "user@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) {
        return jsonResponse(200, { data: [] });
      }
      if (url.endsWith("/platform/access")) {
        return jsonResponse(403, {
          error: { code: "FORBIDDEN", message: "Forbidden" },
        });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderAppRouter("/platform");

    expect(await screen.findByText("Platform access is unavailable")).toBeTruthy();
    expect(screen.queryByText("No active school access")).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/access", expect.any(Object));
  });

  it("routes a platform-authorized user without school membership to the platform dashboard", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "operator-1", email: "operator@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access")) {
        return jsonResponse(200, {
          data: { access: "platform", role: "PLATFORM_ADMINISTRATOR" },
        });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderAppRouter("/dashboard", true);

    expect(await screen.findByText("Current route: /superadmin")).toBeTruthy();
    expect(await screen.findByRole("navigation", { name: "Platform navigation" })).toBeTruthy();
    expect(screen.queryByText("No active school access")).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/access", expect.any(Object));
  });

  it("keeps platform MFA step-up required when routing a school-less platform administrator", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "operator-1", email: "operator@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access")) {
        return jsonResponse(403, {
          error: {
            code: "PLATFORM_MFA_REQUIRED",
            message: "Verify platform MFA.",
          },
        });
      }
      if (url.endsWith("/platform/mfa/status")) {
        return jsonResponse(200, {
          data: { enrolled: true, sessionVerified: false },
        });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderAppRouter("/dashboard", true);

    expect(await screen.findByText("Current route: /superadmin")).toBeTruthy();
    expect(await screen.findByText("Verify your authenticator")).toBeTruthy();
    expect(screen.queryByText("No active school access")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Platform navigation" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/mfa/status", expect.any(Object));
  });

  it("opens a school detail route inside the existing platform access gate", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "user-1", email: "user@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access")) {
        return jsonResponse(200, {
          data: { access: "platform", role: "PLATFORM_ADMINISTRATOR" },
        });
      }
      if (url.endsWith("/platform/schools/school-1")) {
        return jsonResponse(200, {
          data: {
            id: "school-1",
            name: "North School",
            contactEmail: "office@example.test",
            contactPhone: null,
            status: "ACTIVE",
            createdAt: "2026-10-20T00:00:00.000Z",
            updatedAt: "2026-10-20T00:00:00.000Z",
          },
        });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderAppRouter("/superadmin/schools/school-1");

    // This path loads a lazy route and makes four sequential requests (session, schools,
    // platform access, school) before the heading renders: 600-900 ms on its own, so the default
    // 1000 ms findBy limit failed intermittently under full-suite load. Same assertion, more time.
    expect(
      await screen.findByRole("heading", { name: "North School" }, { timeout: 4000 }),
    ).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "School detail sections" })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/access", expect.any(Object));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/schools/school-1", expect.any(Object));
  });

  it("blocks direct Overview access for a platform role without Overview visibility", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "user-1", email: "user@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access")) {
        return jsonResponse(200, {
          data: { access: "platform", role: "PLATFORM_SUPPORT" },
        });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderAppRouter("/superadmin");

    expect((await screen.findByRole("alert")).textContent).toContain(
      "This platform area is not available for your assigned role.",
    );
    expect(screen.queryByRole("heading", { name: "Platform overview" })).toBeNull();
    expect(
      fetchMock.mock.calls.every(
        ([input]) =>
          !String(input).includes("/platform/summary") &&
          !String(input).includes("/platform/audit-events"),
      ),
    ).toBe(true);
  });

  it("keeps unknown platform paths inside the platform control plane", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "user-1", email: "user@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access")) {
        return jsonResponse(200, {
          data: { access: "platform", role: "PLATFORM_ADMINISTRATOR" },
        });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderAppRouter("/superadmin/unknown", true);

    expect(await screen.findByText("Current route: /superadmin")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Platform navigation" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Main navigation" })).toBeNull();
  });

  it("blocks direct access to unavailable analytics pages", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "user-1", email: "user@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access")) {
        return jsonResponse(200, {
          data: { access: "platform", role: "PLATFORM_ADMINISTRATOR" },
        });
      }
      if (url.endsWith("/platform/summary")) {
        return jsonResponse(200, {
          data: {
            schools: { ACTIVE: 1, SUSPENDED: 0, CLOSED: 0 },
            activePlans: 0,
            activeSubscriptions: 0,
          },
        });
      }
      if (url.endsWith("/platform/audit-events?limit=5&offset=0")) {
        return jsonResponse(200, {
          data: [],
          meta: { limit: 5, offset: 0, total: 0 },
        });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });

    renderAppRouter("/superadmin/analytics");

    expect((await screen.findByRole("alert")).textContent).toContain(
      "This platform area is not available yet. No platform API supports it, so no role can open it.",
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/access", expect.any(Object));
    expect(
      fetchMock.mock.calls.every(([input]) => !String(input).includes("/platform/analytics")),
    ).toBe(true);
  });

  it("does not allow direct access to unavailable platform settings", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "user-1", email: "user@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) {
        return jsonResponse(200, {
          data: [{ id: "school-1", name: "School One", permissions: [] }],
        });
      }
      if (url.endsWith("/platform/access")) {
        return jsonResponse(403, {
          error: { code: "FORBIDDEN", message: "Forbidden" },
        });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderAppRouter("/superadmin/settings");

    expect(await screen.findByText("Platform access is unavailable")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Platform settings" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/access", expect.any(Object));
  });

  it.each(["/teacher", "/school/teacher"])(
    "does not infer an unsupported school dashboard from %s",
    async (path) => {
      mockIdentity([{ id: "school-1", name: "Authorized School", permissions: [] }]);

      renderAppRouter(path);

      expect(await screen.findByText("School dashboard content")).toBeTruthy();
      expect(screen.queryByText("Teacher dashboard")).toBeNull();
    },
  );

  it("does not route to the internal Parent Dashboard from /parent", async () => {
    mockIdentity([{ id: "school-1", name: "Authorized School", permissions: [] }]);

    renderAppRouter("/parent");

    expect(await screen.findByText("Parent portal unavailable")).toBeTruthy();
    expect(screen.queryByText("Parent / Guardian")).toBeNull();
    expect(screen.queryByText("Child profiles and academic overview")).toBeNull();
  });

  it("does not route to the internal Student Dashboard from /students/dashboard", async () => {
    mockIdentity([{ id: "school-1", name: "Authorized School", permissions: [] }]);

    renderAppRouter("/students/dashboard");

    expect(await screen.findByText("School dashboard content")).toBeTruthy();
    expect(screen.queryByText("Student dashboard")).toBeNull();
  });

  it("keeps the student portal closed without portal.self.read", async () => {
    mockIdentity([{ id: "school-1", name: "Authorized School", permissions: [] }]);

    renderAppRouter("/student");

    expect(await screen.findByText("Student portal unavailable")).toBeTruthy();
    expect(screen.queryByText("Student dashboard")).toBeNull();
    const portalRequests = fetchMock.mock.calls.filter(([input]) =>
      String(input).includes("/me/student"),
    );
    expect(portalRequests).toHaveLength(0);
  });

  it("sends a student-only account from the school dashboard to its own portal", async () => {
    mockIdentity([
      { id: "school-1", name: "Authorized School", permissions: ["portal.self.read"] },
    ]);

    renderAppRouter("/dashboard");

    expect(await screen.findByText("Loading your student record...")).toBeTruthy();
    expect(screen.queryByText("School dashboard content")).toBeNull();
  });

  it("keeps the parent portal closed without portal.children.read", async () => {
    mockIdentity([
      { id: "school-1", name: "Authorized School", permissions: ["portal.self.read"] },
    ]);

    renderAppRouter("/parent");

    expect(await screen.findByText("Parent portal unavailable")).toBeTruthy();
    const portalRequests = fetchMock.mock.calls.filter(([input]) =>
      String(input).includes("/me/children"),
    );
    expect(portalRequests).toHaveLength(0);
  });

  it("sends a Library-only account from the school dashboard to the Library", async () => {
    mockIdentity([
      {
        id: "school-1",
        name: "Authorized School",
        permissions: ["library.catalog.read", "library.loans.read"],
      },
    ]);

    renderAppRouter("/dashboard");

    expect(await screen.findByText("Library overview")).toBeTruthy();
    expect(screen.queryByText("School dashboard content")).toBeNull();
  });

  it("sends a Finance-only account from the school dashboard to Finance", async () => {
    mockIdentity([
      {
        id: "school-1",
        name: "Authorized School",
        permissions: ["finance.fees.read", "finance.reports.read", "reports.finance.read"],
      },
    ]);

    renderAppRouter("/dashboard");

    expect(await screen.findByText("Finance route content")).toBeTruthy();
    expect(screen.queryByText("School dashboard content")).toBeNull();
  });

  it("sends a Finance Officer holding academics.configuration.read from the school dashboard to Finance", async () => {
    mockIdentity([
      {
        id: "school-1",
        name: "Authorized School",
        permissions: [
          "finance.fees.read",
          "finance.fees.manage",
          "finance.accounts.read",
          "finance.charges.post",
          "finance.payments.read",
          "finance.payments.record",
          "finance.payments.reconcile",
          "finance.receipts.read",
          "finance.reports.read",
          "reports.finance.read",
          "academics.configuration.read",
        ],
      },
    ]);

    renderAppRouter("/dashboard");

    expect(await screen.findByText("Finance route content")).toBeTruthy();
    expect(screen.queryByText("School dashboard content")).toBeNull();
  });

  it("keeps a Teacher or Academic user on the dashboard when they have academics.configuration.read", async () => {
    mockIdentity([
      {
        id: "school-1",
        name: "Authorized School",
        permissions: ["academics.configuration.read", "timetable.read", "results.enter"],
      },
    ]);

    renderAppRouter("/dashboard");

    expect(await screen.findByText("School dashboard content")).toBeTruthy();
    expect(screen.queryByText("Finance route content")).toBeNull();
  });

  it("sends a parent-only account from the school dashboard to the parent portal", async () => {
    mockIdentity([
      { id: "school-1", name: "Authorized School", permissions: ["portal.children.read"] },
    ]);

    renderAppRouter("/dashboard");

    expect(await screen.findByText("Loading your linked children...")).toBeTruthy();
    expect(screen.queryByText("School dashboard content")).toBeNull();
  });

  it("opens the Library workspace within the selected authorized school context", async () => {
    mockIdentity([
      {
        id: "school-1",
        name: "Authorized School",
        permissions: ["library.catalog.read"],
      },
    ]);
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "user-1", email: "user@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) {
        return jsonResponse(200, {
          data: [
            {
              id: "school-1",
              name: "Authorized School",
              permissions: ["library.catalog.read"],
            },
          ],
        });
      }
      if (url.includes("/schools/school-1/library/catalog/items?")) {
        return jsonResponse(200, {
          data: [],
          meta: { limit: 25, offset: 0, total: 0 },
        });
      }
      return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    renderAppRouter("/library");

    expect(await screen.findByRole("heading", { name: "Library overview" })).toBeTruthy();
    expect(await screen.findByText("Catalog is empty")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/schools\/school-1\/library\/catalog\/items\?/),
      expect.any(Object),
    );
  });

  it("registers and exposes the Finance route for a server-granted refund capability", async () => {
    mockIdentity([
      {
        id: "school-1",
        name: "Authorized School",
        permissions: ["finance.refunds.manage"],
      },
    ]);

    renderAppRouter("/finance");

    expect(await screen.findByText("Finance route content")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Finance" }).length).toBeGreaterThan(0);
  });

  it("keeps the Registrar / Student Records label for viewers who can change student records", async () => {
    mockIdentity(
      [
        {
          id: "school-1",
          name: "Authorized School",
          permissions: ["students.profile.read", "students.profile.update"],
        },
      ],
      { registrarEnabled: true },
    );

    renderAppRouter("/dashboard");

    const recordsLink = await screen.findByRole("link", { name: "Registrar / Student Records" });
    expect(recordsLink.getAttribute("href")).toBe("/students");
    expect(screen.queryByRole("link", { name: "Students" })).toBeNull();
  });

  it("routes the read-only Students navigation link to school records", async () => {
    mockIdentity([
      {
        id: "school-1",
        name: "Authorized School",
        permissions: ["students.profile.read"],
      },
    ]);

    renderAppRouter("/dashboard", true);

    // Read-only viewers see plain "Students" wording rather than the registrar label.
    const recordsLink = await screen.findByRole("link", { name: "Students" });
    expect(screen.queryByRole("link", { name: "Registrar / Student Records" })).toBeNull();
    expect(recordsLink.getAttribute("href")).toBe("/students");
    // Student profile reads alone open the Students list, not the registrar dashboard.
    expect(screen.queryByRole("link", { name: "Student Records Dashboard" })).toBeNull();
    fireEvent.click(recordsLink);

    expect(await screen.findByText("School administration student records")).toBeTruthy();
    expect(await screen.findByText("Current route: /students")).toBeTruthy();
    expect(screen.queryByText("Student dashboard")).toBeNull();
  });

  it("opens the permission-scoped Student Records dashboard from its navigation link", async () => {
    mockIdentity(
      [
        {
          id: "school-1",
          name: "Authorized School",
          permissions: ["students.profile.read", "guardians.profile.read"],
        },
      ],
      { registrarEnabled: true },
    );

    renderAppRouter("/dashboard", true);

    const dashboardLink = await screen.findByRole("link", {
      name: "Student Records Dashboard",
    });
    expect(dashboardLink.getAttribute("href")).toBe("/registrar");
    fireEvent.click(dashboardLink);

    expect(await screen.findByText("Student Records dashboard content")).toBeTruthy();
    expect(await screen.findByText("Current route: /registrar")).toBeTruthy();
  });

  it("closes the Registrar portal route when the school has not enabled Registrar", async () => {
    mockIdentity(
      [
        {
          id: "school-1",
          name: "Authorized School",
          permissions: ["students.profile.read", "guardians.profile.read", "students.transfer.read"],
        },
      ],
      { registrarEnabled: false },
    );

    renderAppRouter("/registrar");

    expect(await screen.findByText("Portal not available")).toBeTruthy();
    expect(screen.queryByText("Student Records dashboard content")).toBeNull();
    expect(screen.queryByRole("link", { name: "Student Records Dashboard" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Registrar / Student Records" })).toBeNull();
  });

  it.each([true, false])(
    "lands a Finance user holding guardian reads on Finance only (Registrar enabled: %s)",
    async (registrarEnabled) => {
      mockIdentity(
        [
          {
            id: "school-1",
            name: "Authorized School",
            permissions: [
              "finance.fees.read",
              "finance.payments.read",
              "finance.reports.read",
              "guardians.profile.read",
            ],
          },
        ],
        { registrarEnabled },
      );

      renderAppRouter("/dashboard", true);

      expect(await screen.findByText("Current route: /finance")).toBeTruthy();
      expect(screen.queryByText("Registrar / Student Records")).toBeNull();
      expect(screen.queryByRole("link", { name: "Student Records Dashboard" })).toBeNull();
    },
  );

  it("redirects unauthenticated visitors to the login route", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(401, {
        error: { code: "UNAUTHENTICATED", message: "Unauthorized" },
      }),
    );

    renderAppRouter("/dashboard", true);

    expect(await screen.findByText("Sign in to Elimara")).toBeTruthy();
    expect(await screen.findByText("Current route: /login")).toBeTruthy();
  });

  it("displays unauthorized state when an authenticated user has no active school access", async () => {
    mockIdentity([]);

    renderAppRouter("/dashboard");

    expect(await screen.findByText("No active school access")).toBeTruthy();
    expect(await screen.findByText(/Ask your school administrator to grant access\./)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/platform/access", expect.any(Object));
  });

  it.each([
    "/academic-dean",
    "/principal",
    "/headteacher",
    "/bursar",
    "/librarian",
    "/hr",
    "/staff-manager",
  ])(
    "does not infer a role dashboard from guessed path %s and falls back to dashboard",
    async (path) => {
      mockIdentity([{ id: "school-1", name: "Authorized School", permissions: [] }]);

      renderAppRouter(path, true);

      expect(await screen.findByText("School dashboard content")).toBeTruthy();
      expect(await screen.findByText("Current route: /dashboard")).toBeTruthy();
    },
  );

  it("renders only authorized navigation items matching real registered routes", async () => {
    mockIdentity([
      {
        id: "school-1",
        name: "Authorized School",
        permissions: [
          "admissions.application.read",
          "students.profile.read",
          "academics.configuration.read",
        ],
      },
    ]);

    renderAppRouter("/dashboard");

    expect(await screen.findByRole("link", { name: "Dashboard" })).toBeTruthy();
    // Reading admissions does not change student records, so the read-only label applies.
    expect(screen.getByRole("link", { name: "Students" }).getAttribute("href")).toBe("/students");
    expect(screen.queryByRole("link", { name: "Registrar / Student Records" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Student Records Dashboard" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Admissions" })).toBeNull();
    expect(screen.getByRole("link", { name: "Academics" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Finance" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Staff" })).toBeNull();
  });
});
