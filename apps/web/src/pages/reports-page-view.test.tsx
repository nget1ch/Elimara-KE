import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { ReportsPage } from "./reports-page";

const { useAuthMock, downloadReportMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  downloadReportMock: vi.fn(),
}));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  downloadReport: downloadReportMock,
}));

const fetchMock = vi.fn<typeof fetch>();

function setPermissions(permissions: string[]) {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions },
  });
}

function renderReportsPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ReportsPage />
    </QueryClientProvider>,
  );
}

function reportRequests() {
  return fetchMock.mock.calls
    .map(([input]) => String(input))
    .filter((url) => url.includes("/reports/"));
}

function respondWith(handler: (url: string) => Response | undefined) {
  fetchMock.mockImplementation((input) => {
    const url = String(input);
    return Promise.resolve(
      handler(url) ?? jsonResponse(404, { error: { code: "NOT_FOUND", message: "Unexpected" } }),
    );
  });
}

const financeReport = {
  from: "2026-10-01",
  to: "2026-10-24",
  paymentsReceived: "125000.5",
  paymentCount: 12,
  chargeCount: 30,
  outstandingCharges: "48000",
  unappliedCredit: "1500.25",
  reconciliationExceptionCount: 2,
};

beforeEach(() => {
  fetchMock.mockReset();
  downloadReportMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ReportsPage on-screen reports", () => {
  it("fetches a report only when the user asks to view it", async () => {
    setPermissions(["reports.finance.read", "finance.reports.read"]);
    respondWith((url) =>
      url.includes("/reports/finance?") ? jsonResponse(200, { data: financeReport }) : undefined,
    );
    renderReportsPage();

    expect(reportRequests()).toEqual([]);
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-10-24" } });
    fireEvent.click(screen.getByRole("button", { name: "View report" }));

    expect(await screen.findByText("KES 125,000.50")).toBeTruthy();
    expect(reportRequests()).toEqual([
      "/api/v1/schools/school-1/reports/finance?from=2026-10-01&to=2026-10-24",
    ]);
    expect(screen.getByText("KES 48,000.00")).toBeTruthy();
    expect(screen.getByText("KES 1,500.25")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Finance summary", level: 2 })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download CSV" })).toBeNull();
  });

  it("announces loading while a report is being fetched", async () => {
    setPermissions(["reports.finance.read", "finance.reports.read"]);
    fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));
    renderReportsPage();

    fireEvent.click(screen.getByRole("button", { name: "View report" }));

    expect(await screen.findByText("Loading report...")).toBeTruthy();
  });

  it("clears the shown report when its filters change", async () => {
    setPermissions(["reports.finance.read", "finance.reports.read"]);
    respondWith((url) =>
      url.includes("/reports/finance?") ? jsonResponse(200, { data: financeReport }) : undefined,
    );
    renderReportsPage();

    fireEvent.click(screen.getByRole("button", { name: "View report" }));
    expect(await screen.findByText("KES 125,000.50")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-09-01" } });

    expect(screen.queryByText("KES 125,000.50")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Finance summary", level: 2 })).toBeNull();
  });

  it("shows the student directory fields returned by the endpoint and pages through results", async () => {
    setPermissions(["reports.students.read", "students.profile.read"]);
    respondWith((url) => {
      if (!url.includes("/reports/students?")) return undefined;
      const offset = new URL(url, "http://local").searchParams.get("offset");
      return jsonResponse(200, {
        data: [
          {
            id: offset === "0" ? "student-1" : "student-26",
            admissionNumber: offset === "0" ? "ADM-001" : "ADM-026",
            givenName: "Amina",
            familyName: offset === "0" ? "Otieno" : "Wanjiru",
            status: "ACTIVE",
            createdAt: "2026-01-15T08:00:00.000Z",
          },
        ],
        meta: { limit: 25, offset: Number(offset), total: 26 },
      });
    });
    renderReportsPage();

    fireEvent.click(screen.getByRole("button", { name: "View report" }));

    const table = await screen.findByRole("table");
    expect(within(table).getByText("ADM-001")).toBeTruthy();
    expect(within(table).getByText("Amina Otieno")).toBeTruthy();
    expect(within(table).getByText("Active")).toBeTruthy();
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Admission number", "Name", "Status", "Created"]);
    expect(screen.getByText("Showing 1–1 of 26 students")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("ADM-026")).toBeTruthy();
    expect(reportRequests()).toEqual([
      "/api/v1/schools/school-1/reports/students?limit=25&offset=0",
      "/api/v1/schools/school-1/reports/students?limit=25&offset=25",
    ]);
  });

  it("shows an empty state when the staff report has no records", async () => {
    setPermissions(["reports.staff.read", "staff.profile.read"]);
    respondWith((url) =>
      url.includes("/reports/staff?")
        ? jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } })
        : undefined,
    );
    renderReportsPage();

    fireEvent.click(screen.getByRole("button", { name: "View report" }));

    expect(await screen.findByText("No staff")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("totals attendance counts by status for the chosen date range", async () => {
    setPermissions(["reports.attendance.read", "attendance.register.read"]);
    respondWith((url) =>
      url.includes("/reports/attendance?")
        ? jsonResponse(200, {
            data: [
              { date: "2026-10-01", status: "PRESENT", total: 40 },
              { date: "2026-10-02", status: "PRESENT", total: 38 },
              { date: "2026-10-02", status: "EARLY_DEPARTURE", total: 2 },
            ],
          })
        : undefined,
    );
    renderReportsPage();

    fireEvent.click(screen.getByRole("button", { name: "View report" }));

    // Present total across both dates is 40 + 38.
    expect(await screen.findByText("78")).toBeTruthy();
    expect(screen.getAllByText("Early departure").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("row")).toHaveLength(4);
  });

  it("requires an academic year and term before viewing the academic summary", async () => {
    setPermissions(["reports.academics.read", "assessments.read", "academics.configuration.read"]);
    respondWith((url) => {
      if (url.includes("/academic-years?")) {
        return jsonResponse(200, {
          data: [{ id: "year-1", name: "2026", status: "ACTIVE" }],
          meta: { limit: 100, offset: 0, total: 1 },
        });
      }
      if (url.includes("/terms?")) {
        return jsonResponse(200, {
          data: [{ id: "term-1", name: "Term 1", academicYearId: "year-1", status: "ACTIVE" }],
          meta: { limit: 100, offset: 0, total: 1 },
        });
      }
      if (url.includes("/reports/academics?")) {
        return jsonResponse(200, {
          data: {
            assessmentCount: 4,
            eligibleCount: 160,
            enteredCount: 150,
            missingCount: 10,
            publishedCount: 120,
          },
        });
      }
      return undefined;
    });
    renderReportsPage();

    expect(screen.getByRole("button", { name: "View report" }).hasAttribute("disabled")).toBe(true);
    await screen.findByRole("option", { name: "2026" });
    fireEvent.change(screen.getByRole("combobox", { name: "Academic year" }), {
      target: { value: "year-1" },
    });
    await screen.findByRole("option", { name: "Term 1" });
    fireEvent.change(screen.getByRole("combobox", { name: "Term" }), {
      target: { value: "term-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "View report" }));

    expect(await screen.findByText("Missing results")).toBeTruthy();
    expect(screen.getByText("150")).toBeTruthy();
    expect(reportRequests()).toEqual([
      "/api/v1/schools/school-1/reports/academics?academicYearId=year-1&termId=term-1",
    ]);
  });

  it("shows an unauthorized state when the server denies the report", async () => {
    setPermissions(["reports.finance.read", "finance.reports.read"]);
    respondWith(() =>
      jsonResponse(403, { error: { code: "FORBIDDEN", message: "You are not authorized." } }),
    );
    renderReportsPage();

    fireEvent.click(screen.getByRole("button", { name: "View report" }));

    expect(await screen.findByText("Report not available")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry report" })).toBeNull();
    expect(screen.queryByText("KES", { exact: false })).toBeNull();
  });

  it("shows a retryable error when the report request fails", async () => {
    setPermissions(["reports.finance.read", "finance.reports.read"]);
    let calls = 0;
    respondWith((url) => {
      if (!url.includes("/reports/finance?")) return undefined;
      calls += 1;
      return calls === 1
        ? jsonResponse(503, { error: { code: "UNAVAILABLE", message: "Reports are unavailable." } })
        : jsonResponse(200, { data: financeReport });
    });
    renderReportsPage();

    fireEvent.click(screen.getByRole("button", { name: "View report" }));
    expect(await screen.findByText("Reports are unavailable.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry report" }));

    expect(await screen.findByText("KES 125,000.50")).toBeTruthy();
    await waitFor(() => expect(calls).toBe(2));
  });

  it("offers CSV export alongside the on-screen view only with the export permission", () => {
    setPermissions(["reports.exports.generate", "reports.staff.read", "staff.profile.read"]);
    respondWith(() => undefined);
    renderReportsPage();

    expect(screen.getByRole("button", { name: "View report" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));

    expect(downloadReportMock).toHaveBeenCalledWith(
      "/schools/school-1/reports/staff/export.csv",
      "staff-report.csv",
    );
    expect(screen.queryByText(/do not include report exports/)).toBeNull();
  });

  it("does not offer a report when its source permission is missing", () => {
    setPermissions(["reports.students.read", "reports.exports.generate"]);
    renderReportsPage();

    expect(screen.queryByRole("option", { name: "Student directory" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View report" })).toBeNull();
    expect(reportRequests()).toEqual([]);
  });
});
