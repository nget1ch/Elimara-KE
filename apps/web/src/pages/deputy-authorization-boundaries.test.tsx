import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, configure, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssessmentLifecycle } from "@/components/examinations/assessment-lifecycle";
import type { Assessment, AssessmentStatus } from "@/components/examinations/assessment-types";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";
import { jsonResponse } from "@/test-utils/mock-response";
import { FinancePage } from "./finance-page";
import { DeputyHeadteacherDashboardPage } from "./role-dashboards";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

// The full Deputy dashboard renders here; its first render can exceed the 1 s default wait.
configure({ asyncUtilTimeout: 4000 });

/**
 * Test fixture only: the recorded TD-3 Deputy Headteacher baseline (rbac-redesign-design.md §2,
 * with the TD-2 student and outgoing-transfer keys). It is not activated or granted anywhere.
 * `timetable.publish`, `results.finalize` and `results.publish` are denied to every role.
 */
const deputyBaseline = [
  "academics.configuration.read",
  "academics.configuration.manage",
  "timetable.read",
  "timetable.manage",
  "assessments.read",
  "assessments.manage",
  "results.moderate",
  "staff.profile.read",
  "staff.assignment.read",
  "staff.assignment.manage",
  "attendance.register.read",
  "reports.attendance.read",
  "reports.academics.read",
  "students.profile.read",
  "students.placement.manage",
  "students.transfer.read",
  "students.transfer.outgoing.initiate",
  "students.transfer.outgoing.review",
  "students.transfer.complete",
  "students.transfer.cancel",
];

const fetchMock = vi.fn<typeof fetch>();

function setPermissions(permissions: readonly string[]) {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions },
  });
}

function renderPage(element: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const requestedPaths = () =>
  fetchMock.mock.calls.map(([input]) => new URL(String(input), "http://local").pathname);

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () =>
    jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } }),
  );
  vi.stubGlobal("fetch", fetchMock);
  setPermissions(deputyBaseline);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Deputy Headteacher authorization boundaries: navigation", () => {
  it("hides the Registrar dashboard from the Deputy when the school has not enabled Registrar", () => {
    const hrefs = getVisibleSchoolNavigationItems({ permissions: deputyBaseline }).map(
      (item) => item.href,
    );

    expect(hrefs).not.toContain("/registrar");
    expect(hrefs).toContain("/students");
  });

  it("shows the Deputy's school modules and no finance, library, admissions or settings", () => {
    // School with the optional Registrar portal provisioned.
    const hrefs = getVisibleSchoolNavigationItems(
      { permissions: deputyBaseline },
      [],
      ["registrar"],
    ).map((item) => item.href);

    for (const href of [
      "/dashboard",
      "/students",
      "/academics",
      "/attendance",
      "/examinations",
      "/staff",
      "/timetable",
      "/reports",
      // Opened by `students.transfer.read`, held for the TD-2 outgoing-transfer duties.
      "/registrar",
    ]) {
      expect(hrefs).toContain(href);
    }
    for (const href of ["/finance", "/library", "/admissions", "/settings"]) {
      expect(hrefs).not.toContain(href);
    }
    expect(hrefs.some((href) => typeof href === "string" && href.startsWith("/superadmin"))).toBe(
      false,
    );
  });

  it("does not turn branch-only Deputy permissions into school-wide modules", () => {
    const hrefs = getVisibleSchoolNavigationItems({ permissions: [] }, deputyBaseline).map(
      (item) => item.href,
    );

    for (const href of [
      "/students",
      "/academics",
      "/attendance",
      "/examinations",
      "/staff",
      "/timetable",
      "/reports",
      "/finance",
    ]) {
      expect(hrefs).not.toContain(href);
    }
  });
});

describe("Deputy Headteacher authorization boundaries: finance", () => {
  it("cannot open finance and requests no finance data", async () => {
    renderPage(<FinancePage />);

    expect(await screen.findByText("Finance access unavailable")).toBeTruthy();
    expect(requestedPaths().filter((path) => path.includes("/finance"))).toHaveLength(0);
  });

  it("makes no finance, platform or dashboard-report request from the Deputy dashboard", async () => {
    renderPage(<DeputyHeadteacherDashboardPage />);

    expect(await screen.findByRole("region", { name: "Staff follow-up" })).toBeTruthy();
    await waitFor(() => expect(requestedPaths().length).toBeGreaterThan(0));
    expect(
      requestedPaths().filter((path) =>
        /\/finance|\/platform|\/superadmin|\/reports\/dashboard|\/reports\/finance/.test(path),
      ),
    ).toEqual([]);
    expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(
      true,
    );
  });
});

describe("Deputy Headteacher authorization boundaries: official results", () => {
  const assessmentIn = (status: AssessmentStatus): Assessment => ({
    id: `assessment-${status}`,
    academicYearId: "year-1",
    termId: "term-1",
    classId: "class-1",
    streamId: null,
    classSubjectAssignmentId: "csa-1",
    subjectId: "math",
    subjectName: "Mathematics",
    gradingScaleId: "scale-1",
    name: "Mid-term Mathematics",
    startsOn: "2026-11-02",
    endsOn: "2026-11-06",
    maximumScore: "100",
    status,
    eligibleCount: 30,
    enteredCount: 30,
    missingCount: 0,
  });

  it("cannot finalize results in moderation without results.finalize", () => {
    renderPage(
      <AssessmentLifecycle assessment={assessmentIn("MODERATION")} onMessage={() => {}} />,
    );

    expect(screen.queryByRole("button", { name: "Finalize results" })).toBeNull();
    expect(screen.getByText("Read-only: finalization permission required.")).toBeTruthy();
  });

  it("cannot publish finalized results without results.publish", () => {
    renderPage(<AssessmentLifecycle assessment={assessmentIn("FINALIZED")} onMessage={() => {}} />);

    expect(screen.queryByRole("button", { name: "Publish results" })).toBeNull();
    expect(screen.getByText("Read-only: publication permission required.")).toBeTruthy();
  });

  it("offers finalization only when the server explicitly grants it", () => {
    setPermissions([...deputyBaseline, "results.finalize"]);
    renderPage(
      <AssessmentLifecycle assessment={assessmentIn("MODERATION")} onMessage={() => {}} />,
    );

    expect(screen.getByRole("button", { name: "Finalize results" })).toBeTruthy();
  });
});
