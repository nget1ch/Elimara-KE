import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { DashboardPage } from "./dashboard-page";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: {
      id: "school-1",
      name: "Authorized School",
      permissions: [
        "students.profile.read",
        "admissions.application.read",
        "reports.staff.read",
        "staff.profile.read",
        "reports.attendance.read",
        "attendance.register.read",
        "academics.configuration.read",
        "reports.dashboard.read",
        "assessments.read",
        "finance.reports.read",
      ],
    },
  })),
}));

vi.mock("@/app/auth-provider", () => ({
  useAuth: useAuthMock,
}));

const studentResponse = (total: number) => ({
  data: [],
  meta: { total, limit: 1, offset: 0 },
});

const applicationResponse = (
  applications: Array<{
    id: string;
    givenName: string;
    familyName: string;
    status: string;
    createdAt: string;
  }>,
  total = applications.length,
) => ({
  data: applications,
  meta: { total, limit: 5, offset: 0 },
});

const recentApplication = {
  id: "application-1",
  givenName: "Amina",
  familyName: "Njeri",
  status: "UNDER_REVIEW",
  createdAt: "2026-09-01T10:00:00.000Z",
};
const fetchMock = vi.fn<typeof fetch>();

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function getSummaryCard(title: string) {
  const overview = screen.getByRole("heading", { name: "At a glance" }).closest("section");
  if (!overview) {
    throw new Error("Could not find the Dashboard overview section.");
  }
  const card = within(overview).getByText(title).closest('[class*="rounded-xl border"]');
  if (!(card instanceof HTMLElement)) {
    throw new Error(`Could not find the summary card for "${title}".`);
  }
  return within(card);
}

describe("DashboardPage live-query states", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: [
          "students.profile.read",
          "admissions.application.read",
          "reports.staff.read",
          "staff.profile.read",
          "reports.attendance.read",
          "attendance.register.read",
          "academics.configuration.read",
          "reports.dashboard.read",
          "assessments.read",
          "finance.reports.read",
        ],
      },
    });
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation((input) => {
      const endpoint = String(input);
      if (endpoint.includes("/students?"))
        return Promise.resolve(jsonResponse(200, studentResponse(12)));
      if (endpoint.includes("/admission-applications?"))
        return Promise.resolve(jsonResponse(200, applicationResponse([recentApplication], 3)));
      if (endpoint.includes("/reports/staff?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [],
            meta: { total: 8, limit: 1, offset: 0 },
          }),
        );
      }
      if (endpoint.includes("/reports/attendance?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [
              { date: "2026-10-20", status: "PRESENT", total: 28 },
              { date: "2026-10-20", status: "ABSENT", total: 2 },
            ],
          }),
        );
      }
      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } }),
      );
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows loading status while both Dashboard queries are pending", async () => {
    fetchMock.mockImplementation((input) => {
      if (
        String(input).includes("/students?") ||
        String(input).includes("/admission-applications?")
      ) {
        return new Promise<Response>(() => {});
      }
      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } }),
      );
    });

    renderDashboard();

    expect((await screen.findByRole("status")).textContent).toContain(
      "Loading recent admissions...",
    );
    expect(getSummaryCard("Active students").getByText("Loading...")).toBeTruthy();
    expect(getSummaryCard("Admissions").getByText("Loading...")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/schools/school-1/students?limit=1&status=ACTIVE",
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/schools/school-1/admission-applications?limit=5&sortBy=createdAt&sortOrder=desc",
      expect.any(Object),
    );
  });

  it("shows a successful empty admissions response and valid zero totals", async () => {
    fetchMock.mockImplementation((input) => {
      const endpoint = String(input);
      if (endpoint.includes("/students?"))
        return Promise.resolve(jsonResponse(200, studentResponse(0)));
      if (endpoint.includes("/admission-applications?"))
        return Promise.resolve(jsonResponse(200, applicationResponse([], 0)));
      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } }),
      );
    });

    renderDashboard();

    expect(await screen.findByText("No admissions yet")).toBeTruthy();
    expect(getSummaryCard("Active students").getByText("0")).toBeTruthy();
    expect(getSummaryCard("Admissions").getByText("0")).toBeTruthy();
    expect(screen.queryByText("Recent admissions could not be loaded.")).toBeNull();
  });

  it("shows successful student and admissions data", async () => {
    fetchMock.mockImplementation((input) => {
      const endpoint = String(input);
      if (endpoint.includes("/students?"))
        return Promise.resolve(jsonResponse(200, studentResponse(42)));
      if (endpoint.includes("/admission-applications?"))
        return Promise.resolve(jsonResponse(200, applicationResponse([recentApplication], 7)));
      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } }),
      );
    });

    renderDashboard();

    expect(await screen.findByText("Amina Njeri")).toBeTruthy();
    expect(getSummaryCard("Active students").getByText("42")).toBeTruthy();
    expect(getSummaryCard("Admissions").getByText("7")).toBeTruthy();
    expect(screen.getByText("under review")).toBeTruthy();
  });

  it("omits a recent-activity feed when no activity API is available", async () => {
    renderDashboard();

    expect(await screen.findByText("Amina Njeri")).toBeTruthy();
    expect(screen.queryByText(/school activity feed is not currently connected/i)).toBeNull();
    expect(screen.getByLabelText("Recent admissions and quick actions")).toBeTruthy();
  });

  it("reports an admissions failure and retries it without losing student data", async () => {
    let admissionsCalls = 0;
    fetchMock.mockImplementation((input) => {
      const endpoint = String(input);
      if (endpoint.includes("/students?")) {
        return Promise.resolve(jsonResponse(200, studentResponse(19)));
      }
      if (endpoint.includes("/admission-applications?")) {
        if (new URL(endpoint, "http://local").searchParams.has("status")) {
          return Promise.resolve(
            jsonResponse(200, {
              data: [],
              meta: { total: 0, limit: 1, offset: 0 },
            }),
          );
        }
        admissionsCalls += 1;
        return admissionsCalls === 1
          ? Promise.resolve(jsonResponse(503, { error: { message: "Admissions unavailable" } }))
          : Promise.resolve(jsonResponse(200, applicationResponse([recentApplication], 1)));
      }
      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } }),
      );
    });

    renderDashboard();

    expect(
      await screen.findByText(
        "Recent admissions could not be loaded. Use the retry control above to try again.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "Some school overview data could not be loaded",
    );
    expect(getSummaryCard("Active students").getByText("19")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Retry admissions" }));

    expect(await screen.findByText("Amina Njeri")).toBeTruthy();
    expect(getSummaryCard("Admissions").getByText("1")).toBeTruthy();
    expect(admissionsCalls).toBe(2);
  });

  it("keeps valid admissions data visible when the student request fails", async () => {
    fetchMock.mockImplementation((input) => {
      const endpoint = String(input);
      if (endpoint.includes("/students?"))
        return Promise.resolve(jsonResponse(503, { error: { message: "Students unavailable" } }));
      if (endpoint.includes("/admission-applications?"))
        return Promise.resolve(jsonResponse(200, applicationResponse([recentApplication], 4)));
      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } }),
      );
    });

    renderDashboard();

    expect(await screen.findByText("Amina Njeri")).toBeTruthy();
    expect(getSummaryCard("Admissions").getByText("4")).toBeTruthy();
    expect(getSummaryCard("Active students").getByText("Unavailable")).toBeTruthy();
    expect(
      getSummaryCard("Active students").getByText("Student count could not be loaded"),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "Some school overview data could not be loaded",
    );
  });

  it("shows staff and attendance counts from permission-protected report endpoints", async () => {
    renderDashboard();

    expect(await getSummaryCard("Staff").findByText("8")).toBeTruthy();
    expect(await getSummaryCard("Attendance").findByText("30")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/schools\/school-1\/reports\/staff\?/),
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/schools\/school-1\/reports\/attendance\?/),
      expect.any(Object),
    );
  });

  it("marks attendance as needing a valid date range and skips the invalid request", async () => {
    renderDashboard();
    expect(await getSummaryCard("Attendance").findByText("30")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-10-20" } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-10-21" } });

    expect(await getSummaryCard("Attendance").findByText("Check dates")).toBeTruthy();
    expect(
      getSummaryCard("Attendance").getByText(
        "Select a valid date range in the school report section",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "The start date must be on or before the end date.",
    );
    expect(
      fetchMock.mock.calls.some(([input]) => {
        const url = new URL(String(input), "http://local");
        return (
          url.pathname.endsWith("/reports/attendance") &&
          url.searchParams.get("from") === "2026-10-21" &&
          url.searchParams.get("to") === "2026-10-20"
        );
      }),
    ).toBe(false);
  });

  it("does not request reports without all required staff and attendance permissions", async () => {
    useAuthMock.mockReturnValue({
      school: {
        id: "school-1",
        name: "Authorized School",
        permissions: ["staff.profile.read", "attendance.register.read"],
      },
    });

    renderDashboard();

    expect(getSummaryCard("Staff").getByText("Not available")).toBeTruthy();
    expect(getSummaryCard("Attendance").getByText("Not available")).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        /\/reports\/(staff|attendance)(\?|$)/.test(String(input)),
      ),
    ).toBe(false);
  });

  it("hides school report results while the selected date range is invalid", async () => {
    fetchMock.mockImplementation((input) => {
      const endpoint = String(input);
      if (endpoint.includes("/academic-years?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [{ id: "year-1", name: "2026", status: "ACTIVE" }],
            meta: { total: 1, limit: 100, offset: 0 },
          }),
        );
      }
      if (endpoint.includes("/terms?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [{ id: "term-1", name: "Term 1", status: "ACTIVE" }],
            meta: { total: 1, limit: 100, offset: 0 },
          }),
        );
      }
      if (endpoint.includes("/reports/dashboard?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: {
              attendance: [],
              academics: {
                assessmentCount: 7,
                eligibleCount: 0,
                enteredCount: 0,
                missingCount: 0,
                publishedCount: 0,
              },
              finance: {
                from: "2026-10-01",
                to: "2026-10-07",
                paymentsReceived: "12500.50",
                paymentCount: 0,
                outstandingCharges: "7400.00",
                unappliedCredit: "350.50",
              },
            },
          }),
        );
      }
      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } }),
      );
    });

    renderDashboard();

    expect(await screen.findByText("Assessments:")).toBeTruthy();
    expect(screen.getByText("7")).toBeTruthy();
    expect(screen.getByText("KES 12,500.50")).toBeTruthy();
    expect(screen.getByText("KES 7,400.00")).toBeTruthy();
    expect(screen.getByText("KES 350.50")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2099-01-02" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2099-01-01" } });

    expect(
      await screen.findByText("Choose a valid date range to view the school report."),
    ).toBeTruthy();
    expect(screen.queryByText("Assessments:")).toBeNull();
  });

  it("retries a failed combined school report without showing report values as zero", async () => {
    let reportCalls = 0;
    fetchMock.mockImplementation((input) => {
      const endpoint = String(input);
      if (endpoint.includes("/academic-years?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [{ id: "year-1", name: "2026", status: "ACTIVE" }],
            meta: { total: 1, limit: 100, offset: 0 },
          }),
        );
      }
      if (endpoint.includes("/terms?")) {
        return Promise.resolve(
          jsonResponse(200, {
            data: [{ id: "term-1", name: "Term 1", status: "ACTIVE" }],
            meta: { total: 1, limit: 100, offset: 0 },
          }),
        );
      }
      if (endpoint.includes("/reports/dashboard?")) {
        reportCalls += 1;
        return reportCalls === 1
          ? Promise.resolve(
              jsonResponse(503, { error: { message: "Dashboard report unavailable" } }),
            )
          : Promise.resolve(
              jsonResponse(200, {
                data: {
                  attendance: [],
                  academics: {
                    assessmentCount: 2,
                    eligibleCount: 10,
                    enteredCount: 8,
                    missingCount: 2,
                    publishedCount: 1,
                  },
                  finance: {
                    from: "2026-10-21",
                    to: "2026-10-28",
                    paymentsReceived: "12500.50",
                    paymentCount: 3,
                    outstandingCharges: "7400.00",
                    unappliedCredit: "350.50",
                  },
                },
              }),
            );
      }
      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } }),
      );
    });

    renderDashboard();

    expect(await screen.findByText("Dashboard report unavailable")).toBeTruthy();
    expect(screen.queryByText("Assessments:")).toBeNull();
    expect(screen.queryByText("KES 0.00")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry school report" }));

    expect(await screen.findByText("Assessments:")).toBeTruthy();
    expect(screen.getByText("KES 12,500.50")).toBeTruthy();
    expect(screen.getByText("KES 7,400.00")).toBeTruthy();
    expect(reportCalls).toBe(2);
  });

  it("does not request dashboard data without matching server-returned permissions", async () => {
    useAuthMock.mockReturnValue({
      school: { id: "school-1", name: "Authorized School", permissions: [] },
    });

    renderDashboard();

    expect(getSummaryCard("Active students").getByText("Not available")).toBeTruthy();
    // Admissions sections are omitted entirely without admissions read access.
    expect(screen.queryByText("Applications received by this school")).toBeNull();
    expect(getSummaryCard("Staff").getByText("Not available")).toBeTruthy();
    expect(getSummaryCard("Attendance").getByText("Not available")).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        /\/(students|admission-applications|reports\/staff|reports\/attendance|academic-years|reports\/dashboard)/.test(
          String(input),
        ),
      ),
    ).toBe(false);
    expect(screen.queryByRole("link", { name: "View admissions" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Review applications" })).toBeNull();
  });
});

describe("DashboardPage report sections without finance permissions", () => {
  const headteacherPermissions = [
    "reports.dashboard.read",
    "reports.attendance.read",
    "attendance.register.read",
    "reports.academics.read",
    "assessments.read",
    "academics.configuration.read",
  ];
  const withoutDashboard = (permissions: string[]) =>
    permissions.filter((key) => key !== "reports.dashboard.read");
  const academicReport = {
    assessmentCount: 4,
    eligibleCount: 30,
    enteredCount: 27,
    missingCount: 3,
    publishedCount: 2,
  };
  const financeReport = {
    from: "2026-10-01",
    to: "2026-10-07",
    paymentsReceived: "9100.00",
    paymentCount: 5,
    chargeCount: 2,
    outstandingCharges: "4300.00",
    unappliedCredit: "120.00",
    reconciliationExceptionCount: 0,
  };

  type Responder = () => Promise<Response>;
  const ok =
    (body: unknown): Responder =>
    () =>
      Promise.resolve(jsonResponse(200, body));
  const fail =
    (status: number, message: string): Responder =>
    () =>
      Promise.resolve(jsonResponse(status, { error: { message } }));

  function respond(overrides: Record<string, Responder> = {}) {
    const routes: Record<string, Responder> = {
      "/academic-years?": ok({
        data: [{ id: "year-1", name: "2026", status: "ACTIVE" }],
        meta: { total: 1, limit: 100, offset: 0 },
      }),
      "/terms?": ok({
        data: [{ id: "term-1", name: "Term 1", status: "ACTIVE" }],
        meta: { total: 1, limit: 100, offset: 0 },
      }),
      "/reports/attendance?": ok({
        data: [{ date: "2026-10-20", status: "PRESENT", total: 28 }],
      }),
      "/reports/academics?": ok({ data: academicReport }),
      "/reports/finance?": ok({ data: financeReport }),
      ...overrides,
    };
    fetchMock.mockImplementation((input) => {
      const endpoint = String(input);
      for (const [path, responder] of Object.entries(routes)) {
        if (endpoint.includes(path)) return responder();
      }
      return Promise.resolve(
        jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } }),
      );
    });
  }

  function withPermissions(permissions: string[]) {
    useAuthMock.mockReturnValue({
      school: { id: "school-1", name: "Authorized School", permissions },
    });
  }

  const requested = (path: string) =>
    fetchMock.mock.calls.some(([input]) =>
      new URL(String(input), "http://local").pathname.endsWith(path),
    );

  function reportCard(title: string) {
    const section = screen.getByRole("heading", { name: "School report" }).closest("section");
    if (!section) throw new Error("Could not find the School report section.");
    const card = within(section)
      .getAllByText(title)
      .map((node) => node.closest('[class*="rounded-xl border"]'))
      .find((node) => node instanceof HTMLElement);
    if (!(card instanceof HTMLElement)) throw new Error(`Could not find the "${title}" card.`);
    return within(card);
  }

  /** Re-finds the card on every attempt: a section card is replaced when its state changes. */
  const findInCard = (title: string, text: string) =>
    waitFor(() => reportCard(title).getByText(text));

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows attendance and academic results to a Headteacher without finance access", async () => {
    withPermissions(headteacherPermissions);
    respond();
    renderDashboard();

    expect(await findInCard("Attendance", "2026-10-20 · present")).toBeTruthy();
    expect(await findInCard("Academic results", "27")).toBeTruthy();
    expect(reportCard("Academic results").getByText("3")).toBeTruthy();
    expect(
      reportCard("Finance").getByText(
        "Financial information is restricted to finance-authorized users.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/KES/)).toBeNull();

    expect(requested("/reports/finance")).toBe(false);
    expect(requested("/reports/dashboard")).toBe(false);
    const academicsUrl = fetchMock.mock.calls
      .map(([input]) => new URL(String(input), "http://local"))
      .find((url) => url.pathname.endsWith("/reports/academics"));
    expect(academicsUrl?.searchParams.get("academicYearId")).toBe("year-1");
    expect(academicsUrl?.searchParams.get("termId")).toBe("term-1");
  });

  it("keeps every request scoped to the active school with no branch selector", async () => {
    withPermissions(
      withoutDashboard([...headteacherPermissions, "reports.finance.read", "finance.reports.read"]),
    );
    respond();
    renderDashboard();

    expect(await findInCard("Finance", "KES 9,100.00")).toBeTruthy();
    expect(await findInCard("Academic results", "27")).toBeTruthy();
    const urls = fetchMock.mock.calls.map(([input]) => new URL(String(input), "http://local"));
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.every((url) => url.pathname.startsWith("/api/v1/schools/school-1/"))).toBe(true);
    expect(urls.some((url) => url.searchParams.has("branchId"))).toBe(false);
  });

  it("shows finance figures to a finance-authorized user from the finance report", async () => {
    withPermissions(["reports.finance.read", "finance.reports.read"]);
    respond();
    renderDashboard();

    const finance = reportCard("Finance");
    expect(await finance.findByText("KES 9,100.00")).toBeTruthy();
    expect(finance.getByText("KES 4,300.00")).toBeTruthy();
    expect(finance.getByText("KES 120.00")).toBeTruthy();
    expect(finance.getByText("5")).toBeTruthy();
    expect(requested("/reports/finance")).toBe(true);
    expect(requested("/reports/dashboard")).toBe(false);
  });

  it("keeps attendance and academics visible when the finance report is denied", async () => {
    withPermissions(
      withoutDashboard([...headteacherPermissions, "reports.finance.read", "finance.reports.read"]),
    );
    respond({ "/reports/finance?": fail(403, "Finance report is not authorized.") });
    renderDashboard();

    expect(
      await findInCard(
        "Finance",
        "Financial information is restricted to finance-authorized users.",
      ),
    ).toBeTruthy();
    expect(
      reportCard("Finance").queryByRole("button", { name: "Retry finance report" }),
    ).toBeNull();
    expect(await findInCard("Attendance", "2026-10-20 · present")).toBeTruthy();
    expect(await findInCard("Academic results", "27")).toBeTruthy();
    expect(screen.queryByText(/KES/)).toBeNull();
  });

  it("keeps academics visible when attendance fails, and retries attendance", async () => {
    let attendanceCalls = 0;
    withPermissions(headteacherPermissions);
    respond({
      "/reports/attendance?": () => {
        attendanceCalls += 1;
        return attendanceCalls === 1
          ? Promise.resolve(jsonResponse(503, { error: { message: "Attendance unavailable" } }))
          : Promise.resolve(
              jsonResponse(200, { data: [{ date: "2026-10-21", status: "LATE", total: 4 }] }),
            );
      },
    });
    renderDashboard();

    expect(await findInCard("Attendance", "Attendance unavailable")).toBeTruthy();
    expect(await findInCard("Academic results", "27")).toBeTruthy();

    fireEvent.click(
      reportCard("Attendance").getByRole("button", { name: "Retry attendance report" }),
    );
    expect(await findInCard("Attendance", "2026-10-21 · late")).toBeTruthy();
    expect(reportCard("Academic results").getByText("27")).toBeTruthy();
  });

  it("keeps attendance visible when academics fail, and retries academics", async () => {
    let academicCalls = 0;
    withPermissions(headteacherPermissions);
    respond({
      "/reports/academics?": () => {
        academicCalls += 1;
        return academicCalls === 1
          ? Promise.resolve(
              jsonResponse(503, { error: { message: "Academic report unavailable" } }),
            )
          : Promise.resolve(jsonResponse(200, { data: academicReport }));
      },
    });
    renderDashboard();

    expect(await findInCard("Academic results", "Academic report unavailable")).toBeTruthy();
    expect(await findInCard("Attendance", "2026-10-20 · present")).toBeTruthy();

    fireEvent.click(
      reportCard("Academic results").getByRole("button", { name: "Retry academic report" }),
    );
    expect(await findInCard("Academic results", "27")).toBeTruthy();
    expect(academicCalls).toBe(2);
  });

  it("shows a restricted state when the server denies the academic report", async () => {
    withPermissions(headteacherPermissions);
    respond({ "/reports/academics?": fail(403, "Academic report is not authorized.") });
    renderDashboard();

    expect(
      await findInCard(
        "Academic results",
        "The server did not authorize academic reporting for this workspace.",
      ),
    ).toBeTruthy();
    expect(await findInCard("Attendance", "2026-10-20 · present")).toBeTruthy();
  });

  it("shows an empty attendance section separately from academic results", async () => {
    withPermissions(headteacherPermissions);
    respond({ "/reports/attendance?": ok({ data: [] }) });
    renderDashboard();

    expect(await findInCard("Attendance", "No marked attendance in this date range.")).toBeTruthy();
    expect(await findInCard("Academic results", "27")).toBeTruthy();
  });

  it("keeps the combined dashboard report for users holding all four permissions", async () => {
    withPermissions([...headteacherPermissions, "finance.reports.read"]);
    respond({
      "/reports/dashboard?": ok({
        data: {
          attendance: [{ date: "2026-10-22", status: "ABSENT", total: 1 }],
          academics: academicReport,
          finance: financeReport,
        },
      }),
    });
    renderDashboard();

    expect(await screen.findByText("KES 9,100.00")).toBeTruthy();
    expect(screen.getByText("2026-10-22 · absent")).toBeTruthy();
    expect(requested("/reports/dashboard")).toBe(true);
    expect(requested("/reports/academics")).toBe(false);
    expect(requested("/reports/finance")).toBe(false);
  });
});

describe("DashboardPage admissions sections", () => {
  const withoutAdmissions = [
    "students.profile.read",
    "reports.staff.read",
    "staff.profile.read",
    "reports.attendance.read",
    "attendance.register.read",
  ];

  function respond() {
    fetchMock.mockImplementation(async (input) => {
      const endpoint = String(input);
      if (endpoint.includes("/students?")) return jsonResponse(200, studentResponse(12));
      if (endpoint.includes("/admission-applications?")) {
        return jsonResponse(200, applicationResponse([recentApplication], 3));
      }
      if (endpoint.includes("/reports/staff?")) {
        return jsonResponse(200, { data: [], meta: { total: 8, limit: 1, offset: 0 } });
      }
      if (endpoint.includes("/reports/attendance?")) {
        return jsonResponse(200, {
          data: [{ date: "2026-10-20", status: "PRESENT", total: 28 }],
        });
      }
      return jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } });
    });
  }

  function withPermissions(permissions: string[]) {
    useAuthMock.mockReturnValue({
      school: { id: "school-1", name: "Authorized School", permissions },
    });
  }

  const admissionRequests = () =>
    fetchMock.mock.calls.filter(([input]) => String(input).includes("/admission-applications"));

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    respond();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows all three admissions sections with admissions read access", async () => {
    withPermissions([...withoutAdmissions, "admissions.application.read"]);
    renderDashboard();

    expect(await screen.findByText("Amina Njeri")).toBeTruthy();
    expect(getSummaryCard("Admissions").getByText("3")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Admissions pipeline" })).toBeTruthy();
    expect(screen.getByText("Recent admissions")).toBeTruthy();
    expect(screen.getByLabelText("Recent admissions and quick actions")).toBeTruthy();
    expect(admissionRequests().length).toBeGreaterThan(0);
  });

  it("omits all three admissions sections and requests nothing without admissions read access", async () => {
    withPermissions(withoutAdmissions);
    renderDashboard();

    // Other sections still load and work independently.
    expect(await getSummaryCard("Active students").findByText("12")).toBeTruthy();
    expect(await getSummaryCard("Staff").findByText("8")).toBeTruthy();
    expect(await getSummaryCard("Attendance").findByText("28")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "School report" })).toBeTruthy();
    expect(screen.getByLabelText("Quick actions")).toBeTruthy();

    expect(screen.queryByText("Applications received by this school")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Admissions pipeline" })).toBeNull();
    expect(screen.queryByText("Recent admissions")).toBeNull();
    expect(screen.queryByText(/admissions read permission/i)).toBeNull();
    expect(screen.queryByText("Admissions are not available to this workspace.")).toBeNull();
    expect(screen.queryByLabelText("Recent admissions and quick actions")).toBeNull();
    expect(admissionRequests()).toHaveLength(0);
  });

  it("keeps the summary grid filled with three cards when admissions are hidden", async () => {
    withPermissions(withoutAdmissions);
    renderDashboard();
    await getSummaryCard("Staff").findByText("8");

    const grid = screen.getByText("Active students").closest('[class*="grid gap-4"]');
    expect(grid?.className).toContain("xl:grid-cols-3");
    expect(grid?.className).not.toContain("xl:grid-cols-4");
  });
});
