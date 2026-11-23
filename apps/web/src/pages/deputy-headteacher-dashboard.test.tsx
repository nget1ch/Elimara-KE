import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils/mock-response";
import { DeputyHeadteacherDashboardPage } from "./role-dashboards";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();

// The whole Deputy dashboard renders here (five sections); under a loaded full-suite run its
// first render can exceed the 1 s default wait. Assertions are unchanged.
configure({ asyncUtilTimeout: 4000 });

/**
 * Test fixture only: the Deputy Headteacher baseline recorded in rbac-redesign-design.md §2
 * (TD-3, not activated). The dashboard must behave correctly for whatever the server returns.
 */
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
  "students.transfer.read",
];

/** The 12-key read-only Headteacher baseline (T1), used here as a read-only permission set. */
const readOnlyPermissions = [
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

type Overrides = Partial<{
  moderation: number;
  missing: number;
  timetables: Array<{ status: string }>;
  studentRows: Array<{ date: string; status: string; total: number }>;
  staffRows: Array<{ date: string; status: string; total: number }>;
  fail: (url: URL) => number | null;
}>;

function respond(overrides: Overrides = {}) {
  const {
    moderation = 2,
    missing = 3,
    timetables = [{ status: "DRAFT" }, { status: "PUBLISHED" }],
    studentRows = [
      { date: "2026-11-17", status: "ABSENT", total: 4 },
      { date: "2026-11-17", status: "LATE", total: 1 },
      { date: "2026-11-17", status: "PRESENT", total: 40 },
    ],
    staffRows = [{ date: "2026-11-17", status: "PRESENT", total: 12 }],
    fail,
  } = overrides;
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input), "http://local");
    const path = url.pathname;
    const failure = fail?.(url);
    if (failure) return jsonResponse(failure, { error: { message: "Unavailable" } });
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
    if (path.endsWith("/assessments")) {
      const total = url.searchParams.get("status") === "MODERATION" ? moderation : 0;
      return jsonResponse(200, { data: [], meta: { total, limit: 1, offset: 0 } });
    }
    if (path.endsWith("/reports/academics")) {
      return jsonResponse(200, {
        data: {
          assessmentCount: 5,
          eligibleCount: 10,
          enteredCount: 10 - missing,
          missingCount: missing,
          publishedCount: 0,
        },
      });
    }
    if (path.endsWith("/reports/attendance")) {
      const type = url.searchParams.get("type");
      if (type === "STUDENT_DAILY") return jsonResponse(200, { data: studentRows });
      if (type === "STAFF_DAILY") return jsonResponse(200, { data: staffRows });
      return jsonResponse(200, { data: [] });
    }
    if (path.endsWith("/timetables")) return jsonResponse(200, { data: timetables });
    if (path.endsWith("/staff")) {
      return jsonResponse(200, { data: [], meta: { total: 14, limit: 1, offset: 0 } });
    }
    if (path.endsWith("/departments")) {
      return jsonResponse(200, { data: [], meta: { total: 4, limit: 1, offset: 0 } });
    }
    return jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } });
  });
}

function renderDashboard(permissions: readonly string[] = deputyPermissions) {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DeputyHeadteacherDashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const requests = (pathEnd: string) =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input), "http://local"))
    .filter((url) => url.pathname.endsWith(pathEnd));

const section = (name: string) => screen.getByRole("region", { name });
const flaggedIds = () =>
  Array.from(document.querySelectorAll("[data-attention]")).map((item) =>
    item.getAttribute("data-attention"),
  );
const linkHrefs = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  respond();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Deputy Headteacher dashboard: needs attention", () => {
  it("flags only non-zero record-based items, with review links", async () => {
    renderDashboard();

    await waitFor(() =>
      expect(flaggedIds()).toEqual([
        "moderation",
        "missing-results",
        "draft-timetables",
        "student-absences",
      ]),
    );
    const attention = section("Needs attention");
    expect(
      within(attention).getByText("2 assessments are awaiting moderation this term."),
    ).toBeTruthy();
    expect(
      within(attention).getByText("3 expected results have not been entered this term."),
    ).toBeTruthy();
    expect(
      within(attention).getByText("1 timetable is still in draft for this academic year."),
    ).toBeTruthy();
    expect(
      within(attention).getByText(
        "4 student absences were marked on daily registers in the last 7 days.",
      ),
    ).toBeTruthy();
    // Zero staff absences are not flagged.
    expect(within(attention).queryByText(/staff absence/)).toBeNull();
    expect(
      within(attention).getByRole("link", { name: "Review: unpublished timetables" }),
    ).toBeTruthy();
  });

  it("counts student and staff absences from their own register types", async () => {
    renderDashboard();

    await waitFor(() => expect(requests("/reports/attendance").length).toBeGreaterThanOrEqual(2));
    const types = requests("/reports/attendance").map((url) => url.searchParams.get("type"));
    expect(types).toContain("STUDENT_DAILY");
    expect(types).toContain("STAFF_DAILY");
  });

  it("shares the moderation request with the Assessments by stage panel", async () => {
    renderDashboard();

    await waitFor(() => expect(flaggedIds()).toContain("moderation"));
    await waitFor(() =>
      expect(screen.getByTestId("assessment-stages-period").textContent).toContain(
        "Showing 2026 · Term 1.",
      ),
    );
    const moderation = requests("/assessments").filter(
      (url) => url.searchParams.get("status") === "MODERATION",
    );
    expect(moderation).toHaveLength(1);
    expect(moderation[0]?.searchParams.get("academicYearId")).toBe("year-1");
    expect(moderation[0]?.searchParams.get("termId")).toBe("term-1");
  });

  it("says nothing is flagged when every check returns zero", async () => {
    respond({
      moderation: 0,
      missing: 0,
      timetables: [{ status: "PUBLISHED" }],
      studentRows: [{ date: "2026-11-17", status: "PRESENT", total: 40 }],
    });
    renderDashboard();

    expect(await screen.findByText("Nothing is flagged in the records you can see.")).toBeTruthy();
    expect(screen.getByTestId("deputy-briefing-count").textContent).toBe(
      "No record-based matters are flagged right now.",
    );
  });

  it("reports a failed check with a retry instead of a number", async () => {
    let failStaffAttendance = true;
    respond({
      fail: (url) =>
        failStaffAttendance && url.searchParams.get("type") === "STAFF_DAILY" ? 503 : null,
    });
    renderDashboard();

    const attention = section("Needs attention");
    const retry = await within(attention).findByRole("button", { name: "Retry staff absences" });
    expect(within(attention).getByRole("alert").textContent).toContain("staff absences");

    failStaffAttendance = false;
    fireEvent.click(retry);

    await waitFor(() =>
      expect(within(attention).queryByRole("button", { name: "Retry staff absences" })).toBeNull(),
    );
  });

  it("shows a 403 as not authorized, never as zero", async () => {
    respond({ fail: (url) => (url.pathname.endsWith("/departments") ? 403 : null) });
    renderDashboard();

    const staff = section("Staff coordination");
    await waitFor(() =>
      expect(
        within(staff)
          .getByText("Active departments")
          .closest("[data-signal-state]")
          ?.getAttribute("data-signal-state"),
      ).toBe("restricted"),
    );
    expect(within(staff).getByText("Not authorized")).toBeTruthy();
  });

  it("lists the flagged matters for the Headteacher briefing", async () => {
    renderDashboard();

    await waitFor(() =>
      expect(screen.getByTestId("deputy-briefing-count").textContent).toBe(
        "4 matters are flagged under Needs attention: assessments awaiting moderation, results not yet entered, unpublished timetables, student absences.",
      ),
    );
  });
});

describe("Deputy Headteacher dashboard: authorized actions versus read-only", () => {
  it("labels modules the Deputy can change as actions", async () => {
    renderDashboard();

    await waitFor(() => expect(flaggedIds().length).toBeGreaterThan(0));
    const actionRow = (name: string) => screen.getByRole("link", { name }).closest("li");
    for (const name of [
      "Coordinate assessments",
      "Manage academic configuration",
      "Manage teaching assignments",
      "Prepare the timetable",
    ]) {
      expect(within(actionRow(name) as HTMLElement).getByText("You can act")).toBeTruthy();
    }
    // The TD-3 baseline has no register-marking or student-record write permission.
    expect(
      within(actionRow("Review attendance registers") as HTMLElement).getByText("Read-only"),
    ).toBeTruthy();
    expect(within(actionRow("View students") as HTMLElement).getByText("Read-only")).toBeTruthy();
    expect(
      screen.getByText(
        "Publishing a timetable needs the timetable publish permission, which this workspace does not hold.",
      ),
    ).toBeTruthy();
  });

  it("offers no actions to a read-only permission set", async () => {
    renderDashboard(readOnlyPermissions);

    await waitFor(() => expect(requests("/timetables").length).toBeGreaterThan(0));
    expect(screen.queryByText("You can act")).toBeNull();
    for (const name of [
      "Coordinate assessments",
      "Manage academic configuration",
      "Manage teaching assignments",
      "Prepare the timetable",
      "Take or update registers",
      "Manage student records",
    ]) {
      expect(screen.queryByRole("link", { name })).toBeNull();
    }
    for (const name of [
      "Review assessments",
      "View academic configuration",
      "View staff and assignments",
      "View the timetable",
      "Review attendance registers",
      "View students",
    ]) {
      expect(screen.getByRole("link", { name })).toBeTruthy();
    }
  });

  it("mentions publishing as allowed only when the server returns the publish permission", async () => {
    renderDashboard([...deputyPermissions, "timetable.publish"]);

    expect(
      await screen.findByText("Your permissions also allow publishing timetables."),
    ).toBeTruthy();
  });
});

describe("Deputy Headteacher dashboard: permission-based visibility", () => {
  it("links the School timetable and Students modules when permitted", async () => {
    renderDashboard();

    expect(await screen.findByRole("link", { name: "Open school timetable" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open students" })).toBeTruthy();
  });

  it("exposes no module link, action or request without the matching permissions", async () => {
    renderDashboard([]);

    expect(
      await screen.findByText(
        "No attention checks can run with the current permissions and period.",
      ),
    ).toBeTruthy();
    const hrefs = linkHrefs();
    for (const href of [
      "/timetable",
      "/students",
      "/academics",
      "/examinations",
      "/attendance",
      "/staff",
      "/reports",
    ]) {
      expect(hrefs).not.toContain(href);
    }
    expect(screen.queryByText("You can act")).toBeNull();
    expect(screen.queryByText("Read-only")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Assessments by stage" })).toBeNull();
    // Unpermitted modules show as unavailable, without a link.
    expect(screen.getByRole("heading", { name: "School timetable" })).toBeTruthy();
    for (const path of [
      "/assessments",
      "/reports/academics",
      "/reports/attendance",
      "/timetables",
      "/staff",
      "/departments",
      "/academic-years",
    ]) {
      expect(requests(path)).toHaveLength(0);
    }
  });

  it("does not request timetables without academic configuration access", async () => {
    renderDashboard(["timetable.read"]);

    expect(await screen.findByRole("link", { name: "View the timetable" })).toBeTruthy();
    const timetable = section("Timetable and school activities");
    expect(within(timetable).getAllByText("Not available")).toHaveLength(2);
    expect(requests("/timetables")).toHaveLength(0);
  });

  it("links the timetable card to the school calendar only with calendar.read", async () => {
    renderDashboard([...deputyPermissions, "calendar.read", "calendar.manage"]);
    const timetable = section("Timetable and school activities");
    const link = await within(timetable).findByRole("link", { name: "Prepare school events" });
    expect(link.getAttribute("href")).toBe("/calendar");
    expect(within(timetable).queryByText(/not available in Elimara yet/)).toBeNull();
    cleanup();

    renderDashboard();
    const closed = section("Timetable and school activities");
    expect(
      within(closed).getByText(/School events need the calendar read permission/),
    ).toBeTruthy();
    expect(
      within(closed).queryByRole("link", { name: /school events|school calendar/i }),
    ).toBeNull();
  });

  it("states that Headteacher-only actions are not offered", () => {
    renderDashboard();
    expect(
      screen.getByText(
        /Timetable publication, grading configuration, and results finalization and publication belong to the Headteacher/,
      ),
    ).toBeTruthy();
  });

  it("explains missing task and reporting access, and that welfare cases are not recorded", async () => {
    renderDashboard();

    expect(
      within(section("Delegated tasks and follow-ups")).getByText(
        /Delegated tasks need the task permission/,
      ),
    ).toBeTruthy();
    expect(
      within(section("Student attendance and welfare")).getByText(
        /Discipline, counselling and welfare cases are not recorded/,
      ),
    ).toBeTruthy();
    expect(
      within(section("Reports and Headteacher briefing")).getByText(
        /Reporting to the Headteacher needs the leadership report or matter permissions/,
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: /delegated tasks|raise a matter/i })).toBeNull();
  });

  it("links delegated tasks, reports and matters when the leadership keys are granted", async () => {
    renderDashboard([
      ...deputyPermissions,
      "leadership.reports.submit",
      "leadership.tasks.work",
      "leadership.matters.raise",
    ]);

    const tasks = await within(section("Delegated tasks and follow-ups")).findByRole("link", {
      name: "Open your delegated tasks",
    });
    expect(tasks.getAttribute("href")).toBe("/leadership-coordination");
    const briefing = within(section("Reports and Headteacher briefing")).getByRole("link", {
      name: "Prepare a report or raise a matter with the Headteacher",
    });
    expect(briefing.getAttribute("href")).toBe("/leadership-coordination");
  });
});
