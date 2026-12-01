import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssessmentStagesPanel } from "@/components/dashboard/assessment-stages-panel";
import { jsonResponse } from "@/test-utils/mock-response";
import { DashboardPage } from "./dashboard-page";
import {
  DeputyHeadteacherDashboardPage,
  PrincipalHeadteacherDashboardPage,
  SchoolAdministratorDashboardPage,
} from "./role-dashboards";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

// Full role dashboards render here, including the Deputy dashboard's five sections; under a
// loaded run their first render can exceed the 1 s default wait. Assertions are unchanged.
configure({ asyncUtilTimeout: 4000 });

// The planned 12-key Principal/Headteacher baseline (school-leadership-roles-proposal.md §2.3).
const headteacherPermissions = [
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
];

function respond() {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input), "http://local");
    const path = url.pathname;
    if (path.endsWith("/academic-years")) {
      return jsonResponse(200, {
        data: [
          { id: "year-1", name: "2026", status: "ACTIVE" },
          { id: "year-2", name: "2027", status: "ACTIVE" },
        ],
        meta: { total: 2, limit: 100, offset: 0 },
      });
    }
    if (path.endsWith("/terms")) {
      const prefix = url.searchParams.get("academicYearId") === "year-2" ? "y2-" : "";
      return jsonResponse(200, {
        data: [
          { id: `${prefix}term-1`, name: `${prefix}Term 1`, status: "ACTIVE" },
          { id: `${prefix}term-2`, name: `${prefix}Term 2`, status: "ACTIVE" },
        ],
        meta: { total: 2, limit: 100, offset: 0 },
      });
    }
    if (path.endsWith("/assessments")) {
      return jsonResponse(200, { data: [], meta: { total: 1, limit: 1, offset: 0 } });
    }
    if (path.endsWith("/reports/academics")) {
      return jsonResponse(200, {
        data: {
          assessmentCount: 1,
          eligibleCount: 1,
          enteredCount: 1,
          missingCount: 0,
          publishedCount: 1,
        },
      });
    }
    if (path.endsWith("/reports/attendance")) return jsonResponse(200, { data: [] });
    return jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } });
  });
}

function render_(element: ReactNode, permissions = headteacherPermissions) {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const requests = (pathEnd: string) =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input), "http://local"))
    .filter((url) => url.pathname.endsWith(pathEnd));
const withPeriod = (pathEnd: string, academicYearId: string, termId: string) =>
  requests(pathEnd).filter(
    (url) =>
      url.searchParams.get("academicYearId") === academicYearId &&
      url.searchParams.get("termId") === termId,
  );
const caption = () => screen.getByTestId("assessment-stages-period").textContent ?? "";

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  respond();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Headteacher dashboard shared academic period", () => {
  it("shows one year selector and one term selector, loaded once", async () => {
    render_(<PrincipalHeadteacherDashboardPage />);

    await waitFor(() => expect(withPeriod("/assessments", "year-1", "term-1")).toHaveLength(4));
    expect(screen.getAllByLabelText("Academic year")).toHaveLength(1);
    expect(screen.getAllByLabelText("Term")).toHaveLength(1);
    expect(screen.queryByLabelText("Assessment academic year")).toBeNull();
    expect(screen.queryByLabelText("Assessment term")).toBeNull();
    expect(requests("/academic-years")).toHaveLength(1);
    expect(requests("/terms")).toHaveLength(1);
    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-1", "term-1")).toHaveLength(1),
    );
  });

  it("captions the panel with the shared period", async () => {
    render_(<PrincipalHeadteacherDashboardPage />);

    await waitFor(() => expect(caption()).toContain("Showing 2026 · Term 1."));
    expect(caption()).toContain("chosen under School report");
  });

  it("updates both the stage counts and the academic report when the term changes", async () => {
    render_(<PrincipalHeadteacherDashboardPage />);
    await waitFor(() => expect(withPeriod("/assessments", "year-1", "term-1")).toHaveLength(4));

    fireEvent.change(screen.getByLabelText("Term"), { target: { value: "term-2" } });

    await waitFor(() => expect(withPeriod("/assessments", "year-1", "term-2")).toHaveLength(4));
    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-1", "term-2")).toHaveLength(1),
    );
    expect(caption()).toContain("Showing 2026 · Term 2.");
    expect(requests("/terms")).toHaveLength(1);
  });

  it("resets the term when the year changes and updates both with the same IDs", async () => {
    render_(<PrincipalHeadteacherDashboardPage />);
    await waitFor(() => expect(withPeriod("/assessments", "year-1", "term-1")).toHaveLength(4));
    fireEvent.change(screen.getByLabelText("Term"), { target: { value: "term-2" } });
    await waitFor(() => expect(withPeriod("/assessments", "year-1", "term-2")).toHaveLength(4));

    fireEvent.change(screen.getByLabelText("Academic year"), { target: { value: "year-2" } });

    await waitFor(() => expect(withPeriod("/assessments", "year-2", "y2-term-1")).toHaveLength(4));
    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-2", "y2-term-1")).toHaveLength(1),
    );
    expect((screen.getByLabelText("Term") as HTMLSelectElement).value).toBe("y2-term-1");
    expect(caption()).toContain("Showing 2027 · y2-Term 1.");
    expect(withPeriod("/assessments", "year-2", "y2-term-2")).toHaveLength(0);
  });

  it("makes no academic configuration requests without academics.configuration.read", async () => {
    render_(
      <PrincipalHeadteacherDashboardPage />,
      headteacherPermissions.filter((key) => key !== "academics.configuration.read"),
    );

    expect(await screen.findByText(/cannot list them/)).toBeTruthy();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(requests("/academic-years")).toHaveLength(0);
    expect(requests("/terms")).toHaveLength(0);
    expect(requests("/assessments")).toHaveLength(0);
  });
});

describe("Headteacher academic period retries", () => {
  /** Fails the first `count` requests matched by `matches`, then answers normally. */
  function failFirst(matches: (url: URL) => boolean, count = 1) {
    const succeed = fetchMock.getMockImplementation();
    let failures = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://local");
      if (matches(url) && failures < count) {
        failures += 1;
        return jsonResponse(503, { error: { message: "Period list unavailable" } });
      }
      return succeed?.(input, init) ?? jsonResponse(500, {});
    });
  }

  it("retries a failed academic-year list, then loads the shared period once", async () => {
    failFirst((url) => url.pathname.endsWith("/academic-years"));
    render_(<PrincipalHeadteacherDashboardPage />);

    const retry = await screen.findByRole("button", { name: "Retry academic years" });
    expect(requests("/terms")).toHaveLength(0);
    expect(requests("/assessments")).toHaveLength(0);
    expect(requests("/reports/academics")).toHaveLength(0);

    fireEvent.click(retry);

    await waitFor(() => expect(withPeriod("/assessments", "year-1", "term-1")).toHaveLength(4));
    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-1", "term-1")).toHaveLength(1),
    );
    expect(requests("/academic-years")).toHaveLength(2);
    expect(requests("/terms")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Retry academic years" })).toBeNull();
  });

  it("retries a failed term list without reloading academic years", async () => {
    failFirst((url) => url.pathname.endsWith("/terms"));
    render_(<PrincipalHeadteacherDashboardPage />);

    const retry = await screen.findByRole("button", { name: "Retry terms" });
    expect(requests("/assessments")).toHaveLength(0);
    expect(requests("/reports/academics")).toHaveLength(0);

    fireEvent.click(retry);

    await waitFor(() => expect(withPeriod("/assessments", "year-1", "term-1")).toHaveLength(4));
    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-1", "term-1")).toHaveLength(1),
    );
    expect(requests("/academic-years")).toHaveLength(1);
    expect(requests("/terms")).toHaveLength(2);
  });

  it("keeps the selected year during a term retry and refetches nothing for the old term", async () => {
    failFirst(
      (url) =>
        url.pathname.endsWith("/terms") && url.searchParams.get("academicYearId") === "year-2",
    );
    render_(<PrincipalHeadteacherDashboardPage />);
    await waitFor(() => expect(withPeriod("/assessments", "year-1", "term-1")).toHaveLength(4));
    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-1", "term-1")).toHaveLength(1),
    );

    fireEvent.change(screen.getByLabelText("Academic year"), { target: { value: "year-2" } });
    const retry = await screen.findByRole("button", { name: "Retry terms" });
    expect((screen.getByLabelText("Academic year") as HTMLSelectElement).value).toBe("year-2");

    fireEvent.click(retry);

    await waitFor(() => expect(withPeriod("/assessments", "year-2", "y2-term-1")).toHaveLength(4));
    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-2", "y2-term-1")).toHaveLength(1),
    );
    expect((screen.getByLabelText("Academic year") as HTMLSelectElement).value).toBe("year-2");
    expect((screen.getByLabelText("Term") as HTMLSelectElement).value).toBe("y2-term-1");
    expect(requests("/academic-years")).toHaveLength(1);
    expect(withPeriod("/assessments", "year-1", "term-1")).toHaveLength(4);
    expect(withPeriod("/reports/academics", "year-1", "term-1")).toHaveLength(1);
  });

  it("offers the same retry on the School Admin dashboard's own selector", async () => {
    failFirst((url) => url.pathname.endsWith("/academic-years"));
    render_(<SchoolAdministratorDashboardPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Retry academic years" }));

    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-1", "term-1")).toHaveLength(1),
    );
    expect(requests("/assessments")).toHaveLength(0);
  });
});

describe("Default to the current academic year and term", () => {
  const dated = (id: string, name: string, startsOn: string, endsOn: string) => ({
    id,
    name,
    status: "ACTIVE",
    startsOn,
    endsOn,
  });

  beforeEach(() => {
    // Only Date is faked, so request timing and waitFor keep using real timers.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 5, 10, 12, 0));
    const succeed = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://local");
      if (url.pathname.endsWith("/academic-years")) {
        return jsonResponse(200, {
          data: [
            dated("y2025", "2025", "2025-01-06", "2025-11-28"),
            dated("y2026", "2026", "2026-01-05", "2026-11-27"),
          ],
          meta: { total: 2, limit: 100, offset: 0 },
        });
      }
      if (url.pathname.endsWith("/terms")) {
        return jsonResponse(200, {
          data: [
            dated("t1", "Term 1", "2026-01-05", "2026-04-02"),
            dated("t2", "Term 2", "2026-04-27", "2026-08-07"),
            dated("t3", "Term 3", "2026-08-31", "2026-10-30"),
          ],
          meta: { total: 3, limit: 100, offset: 0 },
        });
      }
      return succeed?.(input, init) ?? jsonResponse(500, {});
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("selects the current year and term for the Headteacher's panel and report", async () => {
    render_(<PrincipalHeadteacherDashboardPage />);

    await waitFor(() => expect(withPeriod("/assessments", "y2026", "t2")).toHaveLength(4));
    await waitFor(() => expect(withPeriod("/reports/academics", "y2026", "t2")).toHaveLength(1));
    expect((screen.getByLabelText("Academic year") as HTMLSelectElement).value).toBe("y2026");
    expect((screen.getByLabelText("Term") as HTMLSelectElement).value).toBe("t2");
    expect(caption()).toContain("Showing 2026 · Term 2.");
    expect(withPeriod("/assessments", "y2025", "t1")).toHaveLength(0);
  });

  it.each([
    ["School Admin", () => <SchoolAdministratorDashboardPage />],
    ["Deputy Headteacher", () => <DeputyHeadteacherDashboardPage />],
    ["/dashboard", () => <DashboardPage />],
  ])("selects the same current period on %s", async (_label, page) => {
    render_(page());

    await waitFor(() => expect(withPeriod("/reports/academics", "y2026", "t2")).toHaveLength(1));
    expect((screen.getByLabelText("Term") as HTMLSelectElement).value).toBe("t2");
  });
});

describe("Standalone and other roles keep their own selection", () => {
  it("keeps the standalone panel's own selectors without the optional prop", async () => {
    render_(<AssessmentStagesPanel />);

    expect(await screen.findByLabelText("Assessment academic year")).toBeTruthy();
    await waitFor(() => expect(withPeriod("/assessments", "year-1", "term-1")).toHaveLength(4));
    expect(screen.queryByTestId("assessment-stages-period")).toBeNull();
  });

  it.each([
    ["/dashboard", () => <DashboardPage />],
    ["School Admin", () => <SchoolAdministratorDashboardPage />],
  ])("%s keeps its own School report selection and no panel", async (_label, page) => {
    render_(page());

    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-1", "term-1")).toHaveLength(1),
    );
    expect(screen.getAllByLabelText("Academic year")).toHaveLength(1);
    expect(screen.queryByText("Assessments by stage")).toBeNull();
    expect(requests("/assessments")).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Term"), { target: { value: "term-2" } });
    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-1", "term-2")).toHaveLength(1),
    );
  });
});

describe("Admissions sections on role dashboards", () => {
  const admissionsBlocks = () => ({
    card: screen.queryByText("Applications received by this school"),
    pipeline: screen.queryByRole("heading", { name: "Admissions pipeline" }),
    recent: screen.queryByText("Recent admissions"),
  });

  it.each([
    ["Headteacher", () => <PrincipalHeadteacherDashboardPage />],
    ["Deputy Headteacher", () => <DeputyHeadteacherDashboardPage />],
  ])("%s without admissions access sees no admissions sections", async (_label, page) => {
    render_(page());

    await waitFor(() =>
      expect(withPeriod("/reports/academics", "year-1", "term-1")).toHaveLength(1),
    );
    expect(admissionsBlocks()).toEqual({ card: null, pipeline: null, recent: null });
    expect(requests("/admission-applications")).toHaveLength(0);
  });

  it("School Admin with admissions access sees all three admissions sections", async () => {
    render_(<SchoolAdministratorDashboardPage />, [
      ...headteacherPermissions,
      "admissions.application.read",
    ]);

    await waitFor(() => expect(requests("/admission-applications").length).toBeGreaterThan(0));
    const blocks = admissionsBlocks();
    expect(blocks.card).not.toBeNull();
    expect(blocks.pipeline).not.toBeNull();
    expect(blocks.recent).not.toBeNull();
  });
});
