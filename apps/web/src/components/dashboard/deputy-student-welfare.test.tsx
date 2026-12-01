import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import { DeputyHeadteacherDashboardPage } from "@/pages/role-dashboards";
import { jsonResponse } from "@/test-utils/mock-response";
import { DeputyStudentWelfare } from "./deputy-student-welfare";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

/** Test fixture only: the recorded TD-3 Deputy baseline keys this view uses (not activated). */
const deputyPermissions = [
  "academics.configuration.read",
  "attendance.register.read",
  "students.profile.read",
  "reports.attendance.read",
];

const row = (id: string, name: string, days: string[], className = "Grade 7") => ({
  student: { id, admissionNumber: `ADM-${id}`, givenName: name, familyName: "Odhiambo" },
  classId: className === "Grade 7" ? "class-7" : "class-8",
  className,
  branchId: null,
  absentDays: days.length,
  absentDates: days,
});

type SchoolFixture = {
  summary: Array<{ date: string; status: string; total: number }>;
  rows: ReturnType<typeof row>[];
  total?: number;
  setting: { absentDaysThreshold: number; windowSchoolDays: number; isDefault: boolean };
  window: { from: string | null; to: string | null; schoolDays: number; complete: boolean };
  classes: Array<{ id: string; name: string }>;
};

const fixtures: Record<string, SchoolFixture> = {
  "school-1": {
    summary: [
      { date: "2026-11-17", status: "PRESENT", total: 40 },
      { date: "2026-11-17", status: "ABSENT", total: 3 },
      { date: "2026-11-18", status: "PRESENT", total: 38 },
      { date: "2026-11-18", status: "ABSENT", total: 4 },
      { date: "2026-11-18", status: "LATE", total: 2 },
    ],
    rows: [
      row("st1", "Amina", ["2026-11-03", "2026-11-10", "2026-11-17", "2026-11-18"]),
      row("st2", "Brian", ["2026-11-04", "2026-11-05", "2026-11-12"], "Grade 8"),
    ],
    setting: { absentDaysThreshold: 3, windowSchoolDays: 20, isDefault: true },
    window: { from: "2026-10-21", to: "2026-11-18", schoolDays: 20, complete: true },
    classes: [
      { id: "class-7", name: "Grade 7" },
      { id: "class-8", name: "Grade 8" },
    ],
  },
  "school-2": {
    summary: [],
    rows: [row("z1", "Zawadi", ["2026-11-16", "2026-11-17", "2026-11-18"], "Form 1")],
    setting: { absentDaysThreshold: 3, windowSchoolDays: 20, isDefault: false },
    window: { from: "2026-10-21", to: "2026-11-18", schoolDays: 20, complete: true },
    classes: [],
  },
};

const fetchMock = vi.fn<typeof fetch>();
let failRepeated: number | null = null;
let malformedRepeated = false;

function respond() {
  fetchMock.mockImplementation(async (input, init) => {
    if (init?.method && init.method !== "GET") {
      return jsonResponse(500, { error: { message: "Unexpected write" } });
    }
    const url = new URL(String(input), "http://local");
    const match = /\/schools\/([^/]+)(\/.*)$/.exec(url.pathname);
    const data = fixtures[match?.[1] ?? ""];
    const path = match?.[2] ?? "";
    if (!data) return jsonResponse(404, { error: { message: "Unknown school" } });
    const page = (rows: unknown[]) =>
      jsonResponse(200, { data: rows, meta: { total: rows.length, limit: 100, offset: 0 } });
    if (path === "/academic-years") return page([{ id: "year-1", name: "2026", status: "ACTIVE" }]);
    if (path === "/terms") return page([{ id: "term-1", name: "Term 3", status: "ACTIVE" }]);
    if (path === "/classes") return page(data.classes);
    if (path === "/attendance/summary") return jsonResponse(200, { data: data.summary });
    if (path === "/attendance/repeated-absence") {
      if (failRepeated) return jsonResponse(failRepeated, { error: { message: "No" } });
      if (malformedRepeated) return jsonResponse(200, { data: [], meta: { total: 0 } });
      const classId = url.searchParams.get("classId");
      const rows = data.rows.filter((item) => !classId || item.classId === classId);
      return jsonResponse(200, {
        data: rows,
        meta: {
          total: data.total ?? rows.length,
          limit: 100,
          offset: 0,
          setting: { ...data.setting, updatedAt: null },
          window: data.window,
        },
      });
    }
    return page([]);
  });
}

function Harness() {
  const period = useAcademicPeriodSelection(
    Boolean(useAuthMock().school?.permissions.includes("academics.configuration.read")),
  );
  return <DeputyStudentWelfare academicPeriod={period} />;
}

function setSchool(id: string, permissions: readonly string[]) {
  useAuthMock.mockReturnValue({ school: { id, name: `School ${id}`, permissions } });
}

function renderWith(
  element: () => ReactNode = () => <Harness />,
  permissions: readonly string[] = deputyPermissions,
) {
  setSchool("school-1", permissions);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{element()}</MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree());
  return {
    rerenderAs: (schoolId: string) => {
      setSchool(schoolId, permissions);
      view.rerender(tree());
    },
  };
}

const calls = () => fetchMock.mock.calls.map(([input]) => new URL(String(input), "http://local"));
const requests = (pattern: RegExp) => calls().filter((url) => pattern.test(url.pathname));
const panel = (name: string) => screen.getByRole("region", { name });
const absenceTable = () => screen.getByRole("table", { name: /^Students absent on at least/ });
const listedStudents = () =>
  [...absenceTable().querySelectorAll("tr[data-student]")].map((item) =>
    item.getAttribute("data-student"),
  );

beforeEach(() => {
  // Wednesday 18 November 2026. Only Date is faked, so request timing stays real.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 18, 9, 0));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  failRepeated = null;
  malformedRepeated = false;
  delete fixtures["school-1"]?.total;
  if (fixtures["school-1"]) {
    fixtures["school-1"].window = {
      from: "2026-10-21",
      to: "2026-11-18",
      schoolDays: 20,
      complete: true,
    };
  }
  respond();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Deputy student attendance: daily totals", () => {
  it("shows daily totals without identifying any student", async () => {
    renderWith();

    const table = await screen.findByRole("table", {
      name: "Student daily attendance, 2026-11-05 to 2026-11-18",
    });
    const cells = (item: HTMLElement) =>
      [...item.querySelectorAll("th, td")].map((cell) => cell.textContent);
    expect(within(table).getAllByRole("row").slice(1).map(cells)).toEqual([
      ["2026-11-18", "38", "4", "2", "0"],
      ["2026-11-17", "40", "3", "0", "0"],
    ]);
  });

  it("changes the period of the daily totals", async () => {
    renderWith();
    await screen.findByRole("table", { name: /Student daily attendance/ });

    fireEvent.change(screen.getByLabelText("Daily totals period"), { target: { value: "30" } });

    expect(
      await screen.findByRole("table", {
        name: "Student daily attendance, 2026-10-20 to 2026-11-18",
      }),
    ).toBeTruthy();
  });
});

describe("Deputy student attendance: repeated absences (TD-9 Stage 3a)", () => {
  it("lists students from the server report with the school's setting and window", async () => {
    renderWith();

    await waitFor(() => expect(listedStudents()).toEqual(["st1", "st2"]));
    expect(absenceTable().getAttribute("aria-label") ?? absenceTable().textContent).toBeTruthy();
    expect(
      screen.getByRole("table", {
        name: "Students absent on at least 3 of the last 20 school days",
      }),
    ).toBeTruthy();
    expect(screen.getByTestId("repeated-absence-window").textContent).toBe(
      "Counting 20 school days from 2026-10-21 to 2026-11-18.",
    );
    expect(within(panel("Repeated absences")).getByText(/school default/)).toBeTruthy();
    const first = absenceTable().querySelector('tr[data-student="st1"]') as HTMLElement;
    expect([...first.querySelectorAll("td")].map((cell) => cell.textContent)).toEqual([
      "Grade 7",
      "4",
      "2026-11-03, 2026-11-10, 2026-11-17, 2026-11-18",
    ]);
    expect(within(first).getByRole("link").getAttribute("href")).toBe("/students?q=ADM-st1");
    const request = requests(/\/attendance\/repeated-absence$/)[0];
    expect(request?.searchParams.get("limit")).toBe("100");
    expect(request?.searchParams.has("classId")).toBe(false);
  });

  it("narrows the report to one class", async () => {
    renderWith();
    fireEvent.change(await screen.findByLabelText("Class"), { target: { value: "class-8" } });

    await waitFor(() => expect(listedStudents()).toEqual(["st2"]));
    expect(
      requests(/\/attendance\/repeated-absence$/)
        .at(-1)
        ?.searchParams.get("classId"),
    ).toBe("class-8");
  });

  it("says when the window is incomplete or the list is truncated", async () => {
    const school = fixtures["school-1"] as SchoolFixture;
    school.window = { from: "2026-11-16", to: "2026-11-18", schoolDays: 3, complete: false };
    school.total = 150;
    renderWith();

    expect(
      await screen.findByText(/Fewer school days have registers than the 20-day window/),
    ).toBeTruthy();
    expect(screen.getByText(/Showing the first 2 of 150 students/)).toBeTruthy();
  });

  it("does not guess from a report in an unexpected format", async () => {
    malformedRepeated = true;
    renderWith();

    expect(
      await within(panel("Repeated absences")).findByText(
        "The server returned the report in an unexpected format.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("table", { name: /^Students absent on at least/ })).toBeNull();
  });

  it("shows a refused report as not authorized and retries a failure", async () => {
    failRepeated = 403;
    renderWith();
    expect(
      await within(panel("Repeated absences")).findByText(
        "The server did not authorize this information for this workspace.",
      ),
    ).toBeTruthy();
    cleanup();

    failRepeated = 503;
    renderWith();
    const retry = await screen.findByRole("button", { name: "Retry repeated absences" });
    failRepeated = null;
    fireEvent.click(retry);
    await waitFor(() => expect(listedStudents()).toEqual(["st1", "st2"]));
  });
});

describe("Deputy student attendance: privacy and authority", () => {
  it("never requests absence reasons or individual student records", async () => {
    renderWith();
    await waitFor(() => expect(listedStudents()).toHaveLength(2));

    expect(requests(/\/attendance\/reasons|\/students\/|\/attendance\/registers/)).toHaveLength(0);
    expect(screen.queryByText(/medical/i)).toBeNull();
  });

  it("requests no student-level data without students.profile.read", async () => {
    renderWith(undefined, ["attendance.register.read", "academics.configuration.read"]);

    expect(
      await screen.findByText(/Identifying individual students needs student record read access/),
    ).toBeTruthy();
    await screen.findByRole("table", { name: /Student daily attendance/ });
    expect(requests(/\/attendance\/repeated-absence|\/students|\/classes/)).toHaveLength(0);
  });

  it("is not shown and requests nothing without attendance.register.read", async () => {
    renderWith(
      undefined,
      deputyPermissions.filter((key) => key !== "attendance.register.read"),
    );

    await waitFor(() => expect(requests(/\/academic-years$/).length).toBeGreaterThan(0));
    expect(screen.queryByRole("region", { name: "Student attendance follow-up" })).toBeNull();
    expect(requests(/\/attendance/)).toHaveLength(0);
  });

  it("makes no writes and offers no disciplinary, suspension or status action", async () => {
    renderWith();
    await waitFor(() => expect(listedStudents()).toHaveLength(2));

    expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(
      true,
    );
    for (const name of [/suspend/i, /expel/i, /punish/i, /record (an )?incident/i, /escalate/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
      expect(screen.queryByRole("link", { name })).toBeNull();
    }
  });

  it("names the welfare and discipline features that need an approved design", async () => {
    renderWith();

    const list = await screen.findByTestId("welfare-not-available");
    expect(within(list).getByText(/conduct or disciplinary incidents/)).toBeTruthy();
    expect(within(list).getByText(/Escalating serious incidents to the Headteacher/)).toBeTruthy();
  });
});

describe("Deputy student attendance: school isolation", () => {
  it("requests only the selected school and replaces its students on a school change", async () => {
    const view = renderWith();
    await waitFor(() => expect(listedStudents()).toEqual(["st1", "st2"]));
    expect(calls().every((url) => url.pathname.includes("/schools/school-1/"))).toBe(true);
    const before = calls().length;

    view.rerenderAs("school-2");

    await waitFor(() => expect(listedStudents()).toEqual(["z1"]));
    expect(screen.queryByText(/Amina|Brian/)).toBeNull();
    expect(within(panel("Repeated absences")).getByText(/set by the school/)).toBeTruthy();
    expect(
      calls()
        .slice(before)
        .every((url) => url.pathname.includes("/schools/school-2/")),
    ).toBe(true);
  });
});

describe("Deputy Headteacher dashboard integration", () => {
  it("shows student attendance follow-up on the Deputy dashboard", async () => {
    renderWith(() => <DeputyHeadteacherDashboardPage />);

    expect(
      await screen.findByRole(
        "region",
        { name: "Student attendance follow-up" },
        { timeout: 4000 },
      ),
    ).toBeTruthy();
  });
});
