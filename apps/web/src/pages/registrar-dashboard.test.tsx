import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { RegistrarDashboardPage } from "./registrar-dashboard";

const defaultPermissions = [
  "students.profile.read",
  "guardians.profile.read",
  "students.transfer.read",
  "reports.students.read",
  "admissions.application.read",
  "admissions.application.create",
];

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: {
      id: "school-1",
      name: "Authorized School",
      permissions: [] as string[],
    },
  })),
}));

vi.mock("@/app/auth-provider", () => ({
  useAuth: useAuthMock,
}));

const fetchMock = vi.fn<typeof fetch>();
const totals: Record<string, number> = {
  total: 20,
  ACTIVE: 11,
  WITHDRAWN: 2,
  TRANSFERRED: 3,
  GRADUATED: 4,
};

function studentListResponse(input: RequestInfo | URL) {
  const url = new URL(String(input), "http://local");
  if (url.pathname.endsWith("/student-transfers/branches")) {
    return jsonResponse(200, { data: [] });
  }
  if (url.pathname.endsWith("/student-transfers")) {
    return jsonResponse(200, {
      data: [
        {
          id: "transfer-1",
          type: "INTER_SCHOOL",
          status: "PENDING",
          effectiveDate: "2026-10-01",
          createdAt: "2026-09-10T10:00:00.000Z",
        },
      ],
      meta: { total: 8, limit: 5, offset: 0 },
    });
  }
  if (url.pathname.endsWith("/guardians")) {
    return jsonResponse(200, {
      data: [],
      meta: { total: 6, limit: 1, offset: 0 },
    });
  }
  const status = url.searchParams.get("status");
  const isRecent = url.searchParams.get("sortBy") === "createdAt";
  if (isRecent) {
    return jsonResponse(200, {
      data: [
        {
          id: "student-1",
          admissionNumber: "2026/001",
          givenName: "Amina",
          familyName: "Njeri",
          createdAt: "2026-09-01T10:00:00.000Z",
        },
      ],
      meta: { total: 20, limit: 5, offset: 0 },
    });
  }
  return jsonResponse(200, {
    data: [],
    meta: { total: totals[status ?? "total"], limit: 1, offset: 0 },
  });
}

function LocationOutput() {
  const location = useLocation();
  return (
    <p>
      Current route: {location.pathname}
      {location.search}
    </p>
  );
}

function renderDashboard(
  permissions = defaultPermissions,
  schoolId = "school-1",
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
) {
  useAuthMock.mockReturnValue({
    school: { id: schoolId, name: "Authorized School", permissions },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/registrar"]}>
        <RegistrarDashboardPage />
        <LocationOutput />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("RegistrarDashboardPage", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation((input) => Promise.resolve(studentListResponse(input)));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows authoritative totals, recent registrations, and permission-supported actions", async () => {
    renderDashboard();

    expect(await screen.findByText("20")).toBeTruthy();
    expect(screen.getByText("11")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("4")).toBeTruthy();
    expect(await screen.findByText("Amina Njeri")).toBeTruthy();
    expect(screen.getByText("2026/001")).toBeTruthy();
    expect(await screen.findByText("6")).toBeTruthy();
    expect(await screen.findByText("8")).toBeTruthy();
    expect(await screen.findByText("Inter-school transfer")).toBeTruthy();

    expect(screen.getByRole("link", { name: /open student register/i })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /open guardians directory/i }).getAttribute("href"),
    ).toBe("/students?tab=guardians");
    expect(screen.getByRole("link", { name: /student placement histories/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /manage student transfers/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /view student reports/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /student registration/i })).toBeTruthy();
    expect(screen.getByText(/class or programme totals are not available/i)).toBeTruthy();

    const studentRequests = fetchMock.mock.calls
      .map(([input]) => new URL(String(input), "http://local"))
      .filter((url) => url.pathname.endsWith("/students"));
    expect(
      studentRequests.every((url) => url.pathname === "/api/v1/schools/school-1/students"),
    ).toBe(true);
    expect(
      studentRequests.some(
        (url) =>
          url.searchParams.get("limit") === "1" && url.searchParams.get("status") === "ACTIVE",
      ),
    ).toBe(true);
    expect(
      studentRequests
        .map((url) => url.searchParams.get("status"))
        .filter((status): status is string => status !== null)
        .sort(),
    ).toEqual(["ACTIVE", "GRADUATED", "TRANSFERRED", "WITHDRAWN"]);
    expect(
      studentRequests.some(
        (url) =>
          url.searchParams.get("limit") === "5" &&
          url.searchParams.get("sortBy") === "createdAt" &&
          url.searchParams.get("sortOrder") === "desc",
      ),
    ).toBe(true);
    expect(
      fetchMock.mock.calls.some(
        ([input]) =>
          new URL(String(input), "http://local").pathname === "/api/v1/schools/school-1/guardians",
      ),
    ).toBe(true);
    expect(
      fetchMock.mock.calls.some(
        ([input]) =>
          new URL(String(input), "http://local").pathname ===
          "/api/v1/schools/school-1/student-transfers",
      ),
    ).toBe(true);
  });

  it("routes a dashboard search to the existing student-list search", async () => {
    renderDashboard();

    const searchbox = screen.getByRole("searchbox", {
      name: "Search student records by name or admission number",
    });
    fireEvent.change(searchbox, { target: { value: "  ADM-001  " } });
    fireEvent.click(screen.getByRole("button", { name: "Search student records" }));

    expect(await screen.findByText("Current route: /students?q=ADM-001")).toBeTruthy();
  });

  it("keeps all counts and recent activity loading while server requests are pending", () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));

    renderDashboard();

    expect(screen.getAllByText("Loading...")).toHaveLength(7);
    expect(
      screen
        .getAllByRole("status")
        .some((status) => status.textContent?.includes("Loading recent registrations")),
    ).toBe(true);
  });

  it("retries a failed count without treating the failure as zero", async () => {
    let activeCalls = 0;
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://local");
      if (url.searchParams.get("status") === "ACTIVE") {
        activeCalls += 1;
        if (activeCalls === 1) {
          return Promise.resolve(
            jsonResponse(503, { error: { message: "Student count unavailable" } }),
          );
        }
        return Promise.resolve(
          jsonResponse(200, { data: [], meta: { total: 7, limit: 1, offset: 0 } }),
        );
      }
      return Promise.resolve(studentListResponse(input));
    });

    renderDashboard();

    expect(await screen.findByText("Student count unavailable")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry active students" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry active students" }));
    expect(await screen.findByText("7")).toBeTruthy();
    expect(activeCalls).toBe(2);
  });

  it("shows valid zero totals and an empty recent-registration state", async () => {
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://local");
      const isRecent = url.searchParams.get("sortBy") === "createdAt";
      return Promise.resolve(
        jsonResponse(200, {
          data: [],
          meta: { total: 0, limit: isRecent ? 5 : 1, offset: 0 },
        }),
      );
    });

    renderDashboard();

    expect(await screen.findAllByText("0")).toHaveLength(7);
    expect(
      await screen.findByText("No student registrations have been recorded yet."),
    ).toBeTruthy();
  });

  it("retries recent registration activity after a failed request", async () => {
    let recentCalls = 0;
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://local");
      if (url.searchParams.get("sortBy") === "createdAt") {
        recentCalls += 1;
        if (recentCalls === 1) {
          return Promise.resolve(
            jsonResponse(503, { error: { message: "Recent registrations unavailable" } }),
          );
        }
        return Promise.resolve(studentListResponse(input));
      }
      return Promise.resolve(studentListResponse(input));
    });

    renderDashboard();

    expect(await screen.findByText("Recent registrations unavailable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry recent registrations" }));
    expect(await screen.findByText("Amina Njeri")).toBeTruthy();
    expect(recentCalls).toBe(2);
  });

  it("retries recent transfer activity after a failed request", async () => {
    let transferCalls = 0;
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers")) {
        transferCalls += 1;
        if (transferCalls === 1) {
          return Promise.resolve(
            jsonResponse(503, { error: { message: "Transfer overview unavailable" } }),
          );
        }
      }
      return Promise.resolve(studentListResponse(input));
    });

    renderDashboard();

    expect(await screen.findAllByText("Transfer overview unavailable")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Retry recent transfers" }));
    expect(await screen.findByText("Inter-school transfer")).toBeTruthy();
    expect(transferCalls).toBe(2);
  });

  it("refreshes authoritative totals when the school student list is invalidated", async () => {
    let totalCalls = 0;
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://local");
      if (
        url.pathname.endsWith("/students") &&
        !url.searchParams.has("status") &&
        url.searchParams.get("sortBy") !== "createdAt"
      ) {
        totalCalls += 1;
        return Promise.resolve(
          jsonResponse(200, {
            data: [],
            meta: { total: totalCalls === 1 ? 20 : 21, limit: 1, offset: 0 },
          }),
        );
      }
      return Promise.resolve(studentListResponse(input));
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    renderDashboard(defaultPermissions, "school-1", queryClient);

    expect(await screen.findByText("20")).toBeTruthy();
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: ["school-data", "school-1", "/students"],
      });
    });
    expect(await screen.findByText("21")).toBeTruthy();
    expect(totalCalls).toBe(2);
  });

  it("does not fetch or expose student data without student-read permission", () => {
    renderDashboard(["admissions.application.read"]);

    expect(screen.getByText("Student statistics unavailable")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /open student register/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /open guardians directory/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /manage student transfers/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /student placement histories/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /view student reports/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /student registration/i })).toBeNull();
    expect(
      fetchMock.mock.calls.every(([input]) =>
        new URL(String(input), "http://local").pathname.endsWith("/student-transfers/branches"),
      ),
    ).toBe(true);
  });

  it("scopes every student request to the selected school", async () => {
    renderDashboard(defaultPermissions, "school-2");

    expect(await screen.findByText("Amina Njeri")).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(0);
    const studentRequests = fetchMock.mock.calls
      .map(([input]) => new URL(String(input), "http://local"))
      .filter((url) => url.pathname.endsWith("/students"));
    expect(studentRequests.length).toBeGreaterThan(0);
    expect(
      studentRequests.every((url) => url.pathname === "/api/v1/schools/school-2/students"),
    ).toBe(true);
  });

  it("only exposes student reports when both required permissions are present", () => {
    renderDashboard(["students.profile.read"]);

    expect(screen.queryByRole("link", { name: /view student reports/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /student registration/i })).toBeNull();
  });

  it("uses branch-scoped transfer counts only for branches with server-granted read access", async () => {
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/student-transfers/branches")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [
              {
                id: "branch-1",
                name: "North Branch",
                permissions: ["students.transfer.read"],
              },
              {
                id: "branch-2",
                name: "Restricted Branch",
                permissions: ["students.transfer.internal.initiate"],
              },
            ],
          }),
        );
      }
      if (url.pathname.endsWith("/branches/branch-1/student-transfers")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [
              {
                id: "branch-transfer-1",
                type: "INTERNAL",
                status: "APPROVED",
                effectiveDate: "2026-10-01",
                createdAt: "2026-09-10T10:00:00.000Z",
              },
            ],
            meta: { total: 4, limit: 5, offset: 0 },
          }),
        );
      }
      return Promise.resolve(studentListResponse(input));
    });

    renderDashboard(["students.profile.read"]);

    expect(await screen.findByText("North Branch transfers")).toBeTruthy();
    expect(await screen.findByText("4 transfer records")).toBeTruthy();
    expect(screen.queryByText("Restricted Branch transfers")).toBeNull();
    expect(screen.getByRole("link", { name: /manage student transfers/i })).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([input]) =>
          new URL(String(input), "http://local").pathname ===
          "/api/v1/schools/school-1/branches/branch-1/student-transfers",
      ),
    ).toBe(true);
    expect(
      fetchMock.mock.calls.some(
        ([input]) =>
          new URL(String(input), "http://local").pathname ===
          "/api/v1/schools/school-1/branches/branch-2/student-transfers",
      ),
    ).toBe(false);
  });

  it("does not request guardian or transfer totals without their read permissions", async () => {
    renderDashboard(["students.profile.read"]);

    await screen.findByText("20");
    const paths = fetchMock.mock.calls.map(
      ([input]) => new URL(String(input), "http://local").pathname,
    );
    expect(paths.some((path) => path.endsWith("/guardians"))).toBe(false);
    expect(paths.some((path) => path.endsWith("/student-transfers"))).toBe(false);
    expect(screen.queryByRole("link", { name: /open guardians directory/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /manage student transfers/i })).toBeNull();
  });

  it("does not show registration shortcut with read-only application access", () => {
    renderDashboard(["students.profile.read", "admissions.application.read"]);

    expect(screen.queryByRole("link", { name: /student registration/i })).toBeNull();
  });

  it("does not render generic finance, payroll, library, attendance, or platform content", () => {
    renderDashboard();

    expect(
      screen.queryByText(/finance balances|payment reports|payroll|library circulation/i),
    ).toBeNull();
    expect(screen.queryByText(/staff attendance|platform administration/i)).toBeNull();
  });
});
