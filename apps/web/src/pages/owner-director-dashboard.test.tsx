import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { navigationItems } from "@/config/navigation";
import {
  ownerDirectorDashboardModules,
  ownerDirectorUnavailableCapabilities,
} from "@/config/owner-director-dashboard";
import { jsonResponse } from "@/test-utils/mock-response";
import { SchoolOwnerDirectorDashboardPage } from "./role-dashboards";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
}));

const fetchMock = vi.fn<typeof fetch>();
const financeReport = {
  from: "2026-10-01",
  to: "2026-10-30",
  paymentsReceived: "12500.00",
  paymentCount: 4,
  chargeCount: 3,
  outstandingCharges: "7400.00",
  unappliedCredit: "250.00",
  reconciliationExceptionCount: 0,
};
const academicSummary = {
  assessmentCount: 3,
  eligibleCount: 20,
  enteredCount: 18,
  missingCount: 2,
  publishedCount: 2,
};
const ownerReportPermissions = [
  "school.profile.read",
  "reports.staff.read",
  "staff.profile.read",
  "reports.attendance.read",
  "attendance.register.read",
  "reports.academics.read",
  "assessments.read",
  "academics.configuration.read",
  "reports.finance.read",
  "finance.reports.read",
];

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

function renderWithPermissions(permissions: string[]) {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SchoolOwnerDirectorDashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function setDefaultResponses() {
  fetchMock.mockImplementation((input) => {
    const url = String(input);
    if (url.includes("/reports/staff")) {
      return Promise.resolve(
        jsonResponse(200, {
          data: [
            { id: "staff-1", staffNumber: "STAFF-001", givenName: "Private", familyName: "Record" },
          ],
          meta: { total: 3 },
        }),
      );
    }
    if (url.includes("/reports/attendance")) {
      return Promise.resolve(
        jsonResponse(200, {
          data: [
            { date: "2026-11-12", status: "PRESENT", total: 18 },
            { date: "2026-11-12", status: "ABSENT", total: 2 },
          ],
        }),
      );
    }
    if (url.includes("/reports/academics")) {
      return Promise.resolve(jsonResponse(200, { data: academicSummary }));
    }
    if (url.includes("/reports/finance")) {
      return Promise.resolve(jsonResponse(200, { data: financeReport }));
    }
    if (url.includes("/academic-years")) {
      return Promise.resolve(
        jsonResponse(200, { data: [{ id: "year-1", name: "2026", status: "ACTIVE" }] }),
      );
    }
    if (url.includes("/terms")) {
      return Promise.resolve(
        jsonResponse(200, { data: [{ id: "term-1", name: "Term 1", status: "ACTIVE" }] }),
      );
    }
    return Promise.resolve(jsonResponse(404, { error: { message: "Unexpected request" } }));
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  setDefaultResponses();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Owner/Director dashboard configuration", () => {
  it("only links to existing permission-gated school routes", () => {
    const knownRoutes = new Set(navigationItems.map((item) => item.href));
    for (const module of ownerDirectorDashboardModules) {
      expect(knownRoutes.has(module.href)).toBe(true);
    }
  });

  it("keeps the secondary navigation to school profile and contacts", () => {
    expect(ownerDirectorDashboardModules.map((module) => module.href)).toEqual(["/settings"]);
  });
});

describe("SchoolOwnerDirectorDashboardPage", () => {
  it("shows all five oversight areas without requesting data the school has not authorized", () => {
    renderWithPermissions([]);

    expect(screen.getByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "School Performance" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Financial Overview" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Management Reports" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Important Matters" })).toBeTruthy();
    expect(
      screen.getAllByText("Unavailable: the server did not return a permission for this module."),
    ).toHaveLength(ownerDirectorDashboardModules.length);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not link Owners to Finance Officer or staff-management workspaces", () => {
    renderWithPermissions([
      "finance.reports.read",
      "finance.fees.read",
      "staff.profile.read",
      "school.profile.read",
    ]);

    expect(screen.getByRole("link", { name: "Open school profile and contacts" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /finance/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /staff/i })).toBeNull();
  });

  it("does not expose existing source reports without their complete permission sets", () => {
    renderWithPermissions(["reports.finance.read", "reports.staff.read"]);

    fireEvent.click(screen.getByRole("tab", { name: "Management Reports" }));
    expect(screen.queryByRole("link", { name: "Open available school reports" })).toBeNull();
    expect(
      screen.getByText("No source reports are available for this school permission context."),
    ).toBeTruthy();
  });

  it("links to the existing reports page only when the server returned a complete report permission set", () => {
    renderWithPermissions(["reports.finance.read", "finance.reports.read"]);

    fireEvent.click(screen.getByRole("tab", { name: "Management Reports" }));
    expect(
      screen.getByRole("link", { name: "Open available school reports" }).getAttribute("href"),
    ).toBe("/reports");
  });

  it("does not add operational module links even when other permissions are present", () => {
    renderWithPermissions([
      "admissions.application.read",
      "students.profile.read",
      "academics.configuration.read",
      "attendance.register.read",
      "assessments.read",
      "timetable.read",
      "library.catalog.read",
    ]);

    expect(
      screen.queryByRole("link", { name: /admissions|students|attendance|library|timetable/i }),
    ).toBeNull();
  });

  it("keeps important matters empty when no server-owned alert feed exists", () => {
    renderWithPermissions(ownerReportPermissions);

    fireEvent.click(screen.getByRole("tab", { name: "Important Matters" }));
    expect(
      screen.getByText(/No important-matters or serious-alert feed is available/),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: /acknowledge|approve|decision/i })).toBeNull();
  });

  it("renders real summaries without exposing paginated records or requesting student data", async () => {
    renderWithPermissions([
      ...ownerReportPermissions,
      "reports.students.read",
      "students.profile.read",
    ]);

    expect(await screen.findByText("3", { selector: "p" })).toBeTruthy();
    await waitFor(() =>
      expect(document.body.textContent).toContain(
        "18 of 20 eligible results entered; 2 assessments published.",
      ),
    );
    expect(await screen.findByText("20", { selector: "p" })).toBeTruthy();
    expect(await screen.findByText("KES 12,500.00")).toBeTruthy();
    expect(await screen.findByText("KES 7,400.00")).toBeTruthy();
    expect(screen.queryByText("Private Record")).toBeNull();
    const requests = fetchMock.mock.calls.map(([input, init]) => ({
      url: String(input),
      method: init?.method,
    }));
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every(({ url }) => url.includes("/api/v1/schools/school-1/"))).toBe(true);
    expect(requests.every(({ method }) => method === "GET")).toBe(true);
    expect(requests.some(({ url }) => url.includes("/students"))).toBe(false);
    expect(requests.some(({ url }) => url.includes("/finance/accounts"))).toBe(false);
    expect(requests.some(({ url }) => url.includes("branchId="))).toBe(false);
  });

  it("renders a real empty attendance summary", async () => {
    fetchMock.mockImplementation((input) =>
      String(input).includes("/reports/attendance")
        ? Promise.resolve(jsonResponse(200, { data: [] }))
        : Promise.resolve(jsonResponse(404, { error: { message: "Unexpected request" } })),
    );
    renderWithPermissions(["reports.attendance.read", "attendance.register.read"]);
    fireEvent.click(screen.getByRole("tab", { name: "School Performance" }));

    expect(await screen.findByText("No attendance records in this reporting window.")).toBeTruthy();
  });

  it("announces loading and recoverable API failure states", async () => {
    let resolveAttendance!: (response: Response) => void;
    fetchMock.mockImplementation((input) => {
      if (String(input).includes("/reports/attendance")) {
        return new Promise<Response>((resolve) => {
          resolveAttendance = resolve;
        });
      }
      return Promise.resolve(
        jsonResponse(500, { error: { message: "Attendance report is temporarily unavailable." } }),
      );
    });
    renderWithPermissions(["reports.attendance.read", "attendance.register.read"]);

    expect(await screen.findByText("Loading authorized summary...")).toBeTruthy();
    resolveAttendance(
      jsonResponse(500, { error: { message: "Attendance report is temporarily unavailable." } }),
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Attendance report is temporarily unavailable.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("does not retry a permission-denied request and shows an unavailable state", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        jsonResponse(403, { error: { message: "Attendance report is not authorized." } }),
      ),
    );
    renderWithPermissions(["reports.attendance.read", "attendance.register.read"]);

    expect(
      await screen.findByText(
        "Unavailable: the server did not authorize this summary for the current school.",
      ),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("retries a recoverable failure when Retry is pressed", async () => {
    let attempts = 0;
    fetchMock.mockImplementation((input) => {
      if (!String(input).includes("/reports/staff")) {
        return Promise.resolve(jsonResponse(404, { error: { message: "Unexpected request" } }));
      }
      attempts += 1;
      return Promise.resolve(
        attempts === 1
          ? jsonResponse(500, { error: { message: "Staff report is temporarily unavailable." } })
          : jsonResponse(200, { data: [], meta: { total: 7 } }),
      );
    });
    renderWithPermissions(["reports.staff.read", "staff.profile.read"]);

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("7", { selector: "p" })).toBeTruthy();
  });

  it("lists unsupported capabilities without presenting actions as approvals", () => {
    renderWithPermissions(["finance.reports.read", "staff.profile.read", "school.profile.read"]);
    for (const capability of ownerDirectorUnavailableCapabilities) {
      expect(screen.getByText(capability)).toBeTruthy();
    }
    expect(screen.queryByRole("link", { name: /approv/i })).toBeNull();
  });
});

describe("Owner dashboard tidy-up (oversight M1)", () => {
  function respondWith(overrides: Record<string, unknown>) {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      for (const [path, body] of Object.entries(overrides)) {
        if (url.includes(path)) return Promise.resolve(jsonResponse(200, body));
      }
      return Promise.resolve(jsonResponse(404, { error: { message: "Unexpected request" } }));
    });
  }

  function stateOf(element: Element | null) {
    return element?.closest("[data-oversight-state]")?.getAttribute("data-oversight-state");
  }

  it("no longer shows the obsolete Headteacher report card or unavailable entry", () => {
    renderWithPermissions(ownerReportPermissions);

    expect(screen.queryByText("Latest Headteacher report")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Headteacher submission/i);
    expect(ownerDirectorUnavailableCapabilities.some((item) => /Headteacher/.test(item))).toBe(
      false,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Management Reports" }));
    expect(document.body.textContent).not.toMatch(/Headteacher submission|clarification/i);
  });

  it("shows unapplied credit and reconciliation exceptions from the existing finance summary", async () => {
    respondWith({
      "/reports/finance": {
        data: { ...financeReport, unappliedCredit: "250.00", reconciliationExceptionCount: 3 },
      },
    });
    renderWithPermissions(["reports.finance.read", "finance.reports.read"]);

    expect(await screen.findByText("KES 250.00")).toBeTruthy();
    expect(screen.getByText("Unapplied credit")).toBeTruthy();
    expect(screen.getByText("Reconciliation exceptions")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(
      screen.getByText("Reporting window returned by the server: 2026-10-01 through 2026-10-30."),
    ).toBeTruthy();
    const financeRequests = fetchMock.mock.calls.filter(([input]) =>
      String(input).includes("/finance"),
    );
    expect(financeRequests).toHaveLength(1);
    expect(String(financeRequests[0]?.[0])).toContain("/api/v1/schools/school-1/reports/finance");
  });

  it("shows a returned zero as a value and a missing value as unavailable, never as zero", async () => {
    respondWith({
      "/reports/finance": {
        data: {
          ...financeReport,
          unappliedCredit: "0.00",
          reconciliationExceptionCount: undefined,
          outstandingCharges: null,
        },
      },
    });
    renderWithPermissions(["reports.finance.read", "finance.reports.read"]);

    expect(await screen.findByText("KES 0.00")).toBeTruthy();
    expect(stateOf(screen.getByText("KES 0.00"))).toBeUndefined();

    const unavailable = screen
      .getAllByText("The server did not return this value.")
      .map((node) => node.closest("[data-oversight-state]"));
    expect(unavailable).toHaveLength(2);
    expect(
      unavailable.every((node) => node?.getAttribute("data-oversight-state") === "unavailable"),
    ).toBe(true);
    expect(document.body.textContent).not.toContain("KES undefined");
    expect(document.body.textContent).not.toContain("KES null");
  });

  it("shows no recorded payments as 'no records entered' rather than KES 0.00", async () => {
    respondWith({
      "/reports/finance": {
        data: { ...financeReport, paymentsReceived: "0.00", paymentCount: 0 },
      },
    });
    renderWithPermissions(["reports.finance.read", "finance.reports.read"]);

    const notice = await screen.findByText("No payments were recorded in this reporting period.");
    expect(stateOf(notice)).toBe("no-records");
    expect(screen.queryByText("KES 0.00")).toBeNull();
  });

  it("distinguishes incomplete and complete academic results from the returned counts", async () => {
    respondWith({
      "/reports/academics": { data: academicSummary },
      "/academic-years": { data: [{ id: "year-1", name: "2026", status: "ACTIVE" }] },
      "/terms": { data: [{ id: "term-1", name: "Term 1", status: "ACTIVE" }] },
    });
    renderWithPermissions([
      "reports.academics.read",
      "assessments.read",
      "academics.configuration.read",
    ]);

    const incomplete = await screen.findByText("2 eligible results have not been entered yet.");
    expect(stateOf(incomplete)).toBe("incomplete");
    cleanup();

    respondWith({
      "/reports/academics": {
        data: { ...academicSummary, enteredCount: 20, missingCount: 0 },
      },
      "/academic-years": { data: [{ id: "year-1", name: "2026", status: "ACTIVE" }] },
      "/terms": { data: [{ id: "term-1", name: "Term 1", status: "ACTIVE" }] },
    });
    renderWithPermissions([
      "reports.academics.read",
      "assessments.read",
      "academics.configuration.read",
    ]);
    expect(stateOf(await screen.findByText("No eligible results are missing."))).toBe("zero");
  });

  it("shows empty attendance and zero staff records as 'no records entered'", async () => {
    respondWith({
      "/reports/attendance": { data: [] },
      "/reports/staff": { data: [], meta: { total: 0 } },
    });
    renderWithPermissions([
      "reports.attendance.read",
      "attendance.register.read",
      "reports.staff.read",
      "staff.profile.read",
    ]);

    expect(
      stateOf(await screen.findByText("No attendance marks were recorded in this window.")),
    ).toBe("no-records");
    expect(stateOf(await screen.findByText("No staff records have been entered."))).toBe(
      "no-records",
    );
  });

  it("marks absent capabilities as unavailable and absent permissions as not authorized", () => {
    renderWithPermissions([]);

    expect(stateOf(screen.getByText(/No school-health or risk indicator/))).toBe("unavailable");
    expect(
      screen
        .getAllByText("Not available for this school permission context.")
        .every((node) => stateOf(node) === "unauthorized"),
    ).toBe(true);
    expect(document.querySelector('[data-oversight-state="stale"]')).toBeNull();
  });

  it("marks a 403 response as not authorized", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(403, { error: { message: "Not authorized." } })),
    );
    renderWithPermissions(["reports.finance.read", "finance.reports.read"]);

    const notice = await screen.findByText(
      "Unavailable: the server did not authorize this summary for the current school.",
    );
    expect(stateOf(notice)).toBe("unauthorized");
  });

  it("never renders individual student financial details from the summary response", async () => {
    respondWith({
      "/reports/finance": {
        data: {
          ...financeReport,
          accounts: [{ studentName: "Private Student", balance: "999.00" }],
        },
      },
    });
    renderWithPermissions(["reports.finance.read", "finance.reports.read"]);
    fireEvent.click(screen.getByRole("tab", { name: "Financial Overview" }));

    expect(await screen.findByText("KES 12,500.00")).toBeTruthy();
    expect(screen.queryByText(/Private Student/)).toBeNull();
    expect(screen.queryByText("KES 999.00")).toBeNull();
    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls.some((url) => /\/students\/|\/finance\/accounts|\/payments/.test(url))).toBe(false);
  });
});
