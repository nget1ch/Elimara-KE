import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import { DeputyHeadteacherDashboardPage } from "@/pages/role-dashboards";
import { jsonResponse } from "@/test-utils/mock-response";
import { DeputyAcademicSupervision } from "./deputy-academic-supervision";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

/** Test fixture only: the recorded TD-3 Deputy baseline (not activated). */
const deputyPermissions = [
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
];

const assessment = (
  classId: string,
  subjectId: string,
  subjectName: string,
  status: string,
  eligibleCount: number,
  enteredCount: number,
) => ({
  id: `${classId}-${subjectId}-${status}`,
  academicYearId: "year-1",
  termId: "term-1",
  classId,
  streamId: null,
  classSubjectAssignmentId: `csa-${classId}-${subjectId}`,
  subjectId,
  subjectName,
  gradingScaleId: "scale-1",
  name: `${subjectName} ${status}`,
  startsOn: "2026-02-01",
  endsOn: "2026-02-10",
  maximumScore: "100",
  status,
  eligibleCount,
  enteredCount,
  missingCount: eligibleCount - enteredCount,
});

const schoolData: Record<string, { classes: unknown[]; assessments: unknown[] }> = {
  "school-1": {
    classes: [
      { id: "class-7", name: "Grade 7", status: "ACTIVE" },
      { id: "class-8", name: "Grade 8", status: "ACTIVE" },
    ],
    assessments: [
      assessment("class-7", "math", "Mathematics", "OPEN", 30, 20),
      assessment("class-7", "english", "English", "PUBLISHED", 30, 30),
      assessment("class-8", "math", "Mathematics", "MODERATION", 25, 25),
    ],
  },
  "school-2": {
    classes: [{ id: "class-x", name: "Form 1", status: "ACTIVE" }],
    assessments: [assessment("class-x", "kiswahili", "Kiswahili", "DRAFT", 40, 0)],
  },
};

let assessmentTotalOverride: number | null = null;
let failAssessments: number | null = null;

function respond() {
  fetchMock.mockImplementation(async (input, init) => {
    if (init?.method && init.method !== "GET") {
      return jsonResponse(500, { error: { message: "Unexpected write" } });
    }
    const url = new URL(String(input), "http://local");
    const path = url.pathname;
    const schoolId = /\/schools\/([^/]+)\//.exec(path)?.[1] ?? "";
    const data = schoolData[schoolId];
    if (!data) return jsonResponse(404, { error: { message: "Unknown school" } });
    if (path.endsWith("/academic-years")) {
      return jsonResponse(200, {
        data: [{ id: "year-1", name: "2026", status: "ACTIVE" }],
        meta: { total: 1, limit: 100, offset: 0 },
      });
    }
    if (path.endsWith("/terms")) {
      return jsonResponse(200, {
        data: [{ id: "term-1", name: "Term 1", status: "ACTIVE" }],
        meta: { total: 1, limit: 100, offset: 0 },
      });
    }
    if (path.endsWith("/classes")) {
      return jsonResponse(200, {
        data: data.classes,
        meta: { total: data.classes.length, limit: 100, offset: 0 },
      });
    }
    if (path.endsWith("/assessments")) {
      if (failAssessments) return jsonResponse(failAssessments, { error: { message: "No" } });
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 25);
      if (assessmentTotalOverride !== null) {
        const count = Math.max(0, Math.min(limit, assessmentTotalOverride - offset));
        return jsonResponse(200, {
          data: Array.from({ length: count }, (_, index) =>
            assessment("class-7", `subject-${offset + index}`, "Subject", "OPEN", 1, 1),
          ),
          meta: { total: assessmentTotalOverride, limit, offset },
        });
      }
      return jsonResponse(200, {
        data: data.assessments.slice(offset, offset + limit),
        meta: { total: data.assessments.length, limit, offset },
      });
    }
    return jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } });
  });
}

function Harness() {
  const period = useAcademicPeriodSelection(
    Boolean(useAuthMock().school?.permissions.includes("academics.configuration.read")),
  );
  return <DeputyAcademicSupervision academicPeriod={period} />;
}

function setSchool(id: string, permissions: readonly string[]) {
  useAuthMock.mockReturnValue({ school: { id, name: `School ${id}`, permissions } });
}

function renderWith(element: () => ReactNode, permissions: readonly string[] = deputyPermissions) {
  setSchool("school-1", permissions);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{element()}</MemoryRouter>
    </QueryClientProvider>,
  );
  return {
    ...view,
    // A fresh element, so React re-renders with the newly selected school.
    rerenderAs: (schoolId: string) => {
      setSchool(schoolId, permissions);
      view.rerender(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>{element()}</MemoryRouter>
        </QueryClientProvider>,
      );
    },
  };
}

const harness = () => <Harness />;

const calls = () => fetchMock.mock.calls.map(([input]) => new URL(String(input), "http://local"));
const requests = (pathEnd: string) => calls().filter((url) => url.pathname.endsWith(pathEnd));
const table = (name: string) => screen.getByRole("table", { name });
const rowLabels = (name: string) =>
  within(table(name))
    .getAllByRole("rowheader")
    .map((cell) => cell.textContent);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  assessmentTotalOverride = null;
  failAssessments = null;
  respond();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Deputy academic progress monitoring", () => {
  it("groups the term's assessments by class and subject, most missing results first", async () => {
    renderWith(harness);

    await waitFor(() =>
      expect(rowLabels("Assessment completion by class")).toEqual([
        "Grade 7Needs attention",
        "Grade 8",
      ]),
    );
    expect(rowLabels("Assessment progress by subject")).toEqual([
      "MathematicsNeeds attention",
      "English",
    ]);
    const grade7 = within(table("Assessment completion by class"))
      .getByRole("rowheader", { name: /Grade 7/ })
      .closest("tr") as HTMLElement;
    const cells = within(grade7)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    // Assessments, Draft, Open, In moderation, Finalized, Published, Expected, Entered, Missing.
    expect(cells.slice(0, 9)).toEqual(["2", "0", "1", "0", "0", "1", "60", "50", "10"]);
  });

  it("requests only the selected term and reads no marks or report cards", async () => {
    renderWith(harness);

    await waitFor(() => expect(screen.getByRole("table", { name: /by class/ })).toBeTruthy());
    for (const url of requests("/assessments")) {
      expect(url.searchParams.get("academicYearId")).toBe("year-1");
      expect(url.searchParams.get("termId")).toBe("term-1");
    }
    expect(calls().some((url) => /\/marks|\/report-card|\/results/.test(url.pathname))).toBe(false);
    expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(
      true,
    );
  });

  it("links follow-up to the existing Examinations list with filters", async () => {
    renderWith(harness);

    const review = await screen.findByRole("link", { name: "Review Grade 7 assessments" });
    expect(review.getAttribute("href")).toBe("/examinations?classId=class-7&termId=term-1");
    expect(
      screen.getByRole("link", { name: "Review in moderation assessments" }).getAttribute("href"),
    ).toBe("/examinations?status=MODERATION&termId=term-1");
    expect(screen.getByRole("link", { name: "Review open assessments" }).getAttribute("href")).toBe(
      "/examinations?status=OPEN&termId=term-1",
    );
    expect(screen.getByRole("link", { name: "Open academic reports" })).toBeTruthy();
  });

  // Reads ten pages of 100 assessments by design, so it needs more than the default 5 s under a
  // loaded full-suite run.
  it("reports a term larger than the read limit as partial", { timeout: 15_000 }, async () => {
    assessmentTotalOverride = 1500;
    renderWith(harness);

    expect(
      await screen.findByText(
        /Counts cover the first 1000 of 1500 assessments this term/,
        {},
        { timeout: 10_000 },
      ),
    ).toBeTruthy();
    expect(requests("/assessments")).toHaveLength(10);
  });

  it("states that it is monitoring only and offers no lifecycle action", async () => {
    renderWith(harness);

    await waitFor(() => expect(screen.getByRole("table", { name: /by class/ })).toBeTruthy());
    expect(screen.getByTestId("supervision-authority").textContent).toContain(
      "Finalizing and publishing results need permissions this workspace does not hold.",
    );
    for (const name of [/finali[sz]e/i, /publish/i, /moderate/i, /submit/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it("does not claim approval authority even when the server returns it", async () => {
    renderWith(harness, [...deputyPermissions, "results.finalize"]);

    await waitFor(() =>
      expect(screen.getByTestId("supervision-authority").textContent).toContain(
        "remain separate actions on the Examinations page",
      ),
    );
    expect(screen.queryByRole("button", { name: /finali[sz]e|publish/i })).toBeNull();
  });

  it("names the capabilities Elimara does not support instead of inventing them", async () => {
    renderWith(harness);

    expect(
      await screen.findByText("Syllabus coverage is not recorded in Elimara yet."),
    ).toBeTruthy();
    expect(screen.getByText(/Performance averages are not calculated/)).toBeTruthy();
    expect(screen.getByText(/Subjects are not linked to departments/)).toBeTruthy();
    // Stage 1 leadership coordination exists, so concerns are routed there, not "awaiting approval".
    expect(
      screen.getByText(/Academic concerns are not recorded as individual records/),
    ).toBeTruthy();
    expect(screen.getByText(/report or a matter under Leadership coordination/)).toBeTruthy();
    expect(screen.queryByText(/awaiting approval/)).toBeNull();
  });
});

describe("Deputy academic progress: permissions and failures", () => {
  it("is not offered and requests nothing without assessments.read", async () => {
    renderWith(
      harness,
      deputyPermissions.filter((key) => key !== "assessments.read"),
    );

    await waitFor(() => expect(requests("/academic-years").length).toBeGreaterThan(0));
    expect(screen.queryByRole("region", { name: "Academic progress monitoring" })).toBeNull();
    expect(requests("/assessments")).toHaveLength(0);
  });

  it("requests nothing without academic configuration access", async () => {
    renderWith(harness, ["assessments.read"]);

    expect(await screen.findByText(/cannot list them/)).toBeTruthy();
    expect(calls()).toHaveLength(0);
  });

  it("shows a 403 as not authorized, not as an empty term", async () => {
    failAssessments = 403;
    renderWith(harness);

    expect(
      await screen.findByText(
        "The server did not authorize the assessment list for this workspace.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("No assessments are scheduled for this term.")).toBeNull();
  });

  it("retries a failed load", async () => {
    failAssessments = 503;
    renderWith(harness);

    const retry = await screen.findByRole("button", { name: "Retry academic progress" });
    failAssessments = null;
    fireEvent.click(retry);

    await waitFor(() => expect(screen.getByRole("table", { name: /by class/ })).toBeTruthy());
  });
});

describe("Deputy academic progress: school isolation", () => {
  it("requests only the selected school's records", async () => {
    renderWith(harness);

    await waitFor(() => expect(screen.getByRole("table", { name: /by class/ })).toBeTruthy());
    expect(calls().length).toBeGreaterThan(0);
    expect(calls().every((url) => url.pathname.includes("/schools/school-1/"))).toBe(true);
  });

  it("replaces every figure when the selected school changes", async () => {
    const view = renderWith(harness);
    await waitFor(() =>
      expect(rowLabels("Assessment completion by class")[0]).toContain("Grade 7"),
    );

    view.rerenderAs("school-2");

    await waitFor(() =>
      expect(rowLabels("Assessment completion by class")).toEqual(["Form 1Needs attention"]),
    );
    expect(rowLabels("Assessment progress by subject")).toEqual(["KiswahiliNeeds attention"]);
    expect(screen.queryByText(/Grade 7|Mathematics/)).toBeNull();
    expect(
      requests("/assessments").some((url) => url.pathname.includes("/schools/school-2/")),
    ).toBe(true);
  });
});

describe("Deputy Headteacher dashboard integration", () => {
  it("shows the progress view and the read-only stage panel on the Deputy dashboard", async () => {
    renderWith(() => <DeputyHeadteacherDashboardPage />);

    expect(
      await screen.findByRole("region", { name: "Academic progress monitoring" }),
    ).toBeTruthy();
    expect(await screen.findByRole("region", { name: "Assessments by stage" })).toBeTruthy();
    expect(screen.getByText(/Counts of assessments in each lifecycle stage/).textContent).toContain(
      "Read-only",
    );
  });
});
