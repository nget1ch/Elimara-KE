import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import { DeputyHeadteacherDashboardPage } from "@/pages/role-dashboards";
import { jsonResponse } from "@/test-utils/mock-response";
import { DeputyStaffCoordination } from "./deputy-staff-coordination";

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
  "staff.profile.read",
  "staff.assignment.read",
  "staff.assignment.manage",
  "attendance.register.read",
  "reports.attendance.read",
];
const readOnlyPermissions = deputyPermissions.filter((key) => !key.endsWith(".manage"));

type SchoolFixture = {
  staff: Array<{ id: string; givenName: string; familyName: string; status: string }>;
  registers: Array<{ id: string; date: string }>;
  records: Record<string, Array<{ staffId: string; status: string }>>;
  lessons: Record<string, unknown[]>;
  timetables: Array<{ id: string; status: string }>;
  classes: Array<{ id: string; name: string }>;
  subjects: Array<{ id: string; name: string }>;
  classSubjects: Record<string, Array<{ id: string; classId: string; subjectId: string }>>;
  assignments: Record<string, unknown[]>;
};

const lesson = (id: string, classId: string, staffId: string, weekday: string) => ({
  id,
  classId,
  staffId,
  weekday,
  startPeriodId: "p1",
  endPeriodId: "p1",
  classSubjectAssignmentId: "cs",
  streamId: null,
  roomId: null,
});

const fixtures: Record<string, SchoolFixture> = {
  "school-1": {
    staff: [
      { id: "s1", givenName: "Jane", familyName: "Achieng", status: "ACTIVE" },
      { id: "s2", givenName: "Peter", familyName: "Otieno", status: "ACTIVE" },
      { id: "s3", givenName: "Mary", familyName: "Wanjiku", status: "ACTIVE" },
    ],
    registers: [
      { id: "r-17", date: "2026-11-17" },
      { id: "r-18", date: "2026-11-18" },
    ],
    records: {
      "r-17": [
        { staffId: "s1", status: "LATE" },
        { staffId: "s2", status: "PRESENT" },
        { staffId: "s3", status: "PRESENT" },
      ],
      "r-18": [
        { staffId: "s1", status: "PRESENT" },
        { staffId: "s2", status: "ABSENT" },
        { staffId: "s3", status: "EARLY_DEPARTURE" },
      ],
    },
    timetables: [
      { id: "tt-1", status: "PUBLISHED" },
      { id: "tt-0", status: "DRAFT" },
    ],
    lessons: {
      "tt-1": [
        lesson("l1", "class-7", "s2", "WEDNESDAY"),
        lesson("l2", "class-8", "s2", "THURSDAY"),
        lesson("l3", "class-7", "s1", "WEDNESDAY"),
      ],
      "tt-0": [lesson("l4", "class-8", "s2", "WEDNESDAY")],
    },
    classes: [
      { id: "class-7", name: "Grade 7" },
      { id: "class-8", name: "Grade 8" },
    ],
    subjects: [
      { id: "math", name: "Mathematics" },
      { id: "eng", name: "English" },
    ],
    classSubjects: {
      "class-7": [
        { id: "cs-7m", classId: "class-7", subjectId: "math" },
        { id: "cs-7e", classId: "class-7", subjectId: "eng" },
      ],
      "class-8": [{ id: "cs-8m", classId: "class-8", subjectId: "math" }],
    },
    assignments: {
      s1: [
        { kind: "SUBJECT", id: "a1", classSubjectAssignmentId: "cs-7m", endedAt: null },
        {
          kind: "CLASS",
          id: "a2",
          classId: "class-7",
          classSubjectAssignmentId: null,
          endedAt: null,
        },
      ],
      // An ended assignment does not cover English.
      s2: [
        {
          kind: "SUBJECT",
          id: "a3",
          classSubjectAssignmentId: "cs-7e",
          endedAt: "2026-10-01T00:00:00.000Z",
        },
      ],
      s3: [{ kind: "SUBJECT", id: "a4", classSubjectAssignmentId: "cs-8m", endedAt: null }],
    },
  },
  "school-2": {
    staff: [{ id: "t9", givenName: "Ali", familyName: "Hassan", status: "ACTIVE" }],
    registers: [{ id: "r-x", date: "2026-11-18" }],
    records: { "r-x": [{ staffId: "t9", status: "ABSENT" }] },
    timetables: [],
    lessons: {},
    classes: [],
    subjects: [],
    classSubjects: {},
    assignments: {},
  },
};

let failRegisters: number | null = null;
let assignmentTotalOverride: number | null = null;

const page = (rows: unknown[], url: URL) => {
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? 25);
  return jsonResponse(200, {
    data: rows.slice(offset, offset + limit),
    meta: { total: rows.length, limit, offset },
  });
};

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
    if (path === "/academic-years")
      return page([{ id: "year-1", name: "2026", status: "ACTIVE" }], url);
    if (path === "/terms") return page([{ id: "term-1", name: "Term 1", status: "ACTIVE" }], url);
    if (path === "/staff") return page(data.staff, url);
    if (path === "/attendance/registers") {
      if (failRegisters) return jsonResponse(failRegisters, { error: { message: "No" } });
      return page(data.registers, url);
    }
    const records = /^\/attendance\/registers\/([^/]+)\/records$/.exec(path);
    if (records) {
      return jsonResponse(200, {
        data: (data.records[records[1] ?? ""] ?? []).map((record, index) => ({
          id: `${records[1]}-${index}`,
          registerId: records[1],
          studentId: null,
          ...record,
        })),
      });
    }
    if (path === "/academic-years/year-1/timetables") {
      return jsonResponse(200, { data: data.timetables });
    }
    const lessons = /^\/timetables\/([^/]+)\/lessons$/.exec(path);
    if (lessons) return jsonResponse(200, { data: data.lessons[lessons[1] ?? ""] ?? [] });
    if (path === "/timetable-periods") {
      return jsonResponse(200, { data: [{ id: "p1", name: "Period 1", position: 1 }] });
    }
    if (path === "/classes") return page(data.classes, url);
    if (path === "/subjects") return page(data.subjects, url);
    if (path === "/class-subjects") {
      return page(data.classSubjects[url.searchParams.get("classId") ?? ""] ?? [], url);
    }
    const assignments = /^\/staff\/([^/]+)\/assignments$/.exec(path);
    if (assignments) {
      const rows = data.assignments[assignments[1] ?? ""] ?? [];
      if (assignmentTotalOverride !== null) {
        const offset = Number(url.searchParams.get("offset") ?? 0);
        return jsonResponse(200, {
          data: Array.from({ length: 100 }, () => rows[0]),
          meta: { total: assignmentTotalOverride, limit: 100, offset },
        });
      }
      return page(rows, url);
    }
    return jsonResponse(200, { data: [], meta: { total: 0, limit: 100, offset: 0 } });
  });
}

function Harness() {
  const period = useAcademicPeriodSelection(
    Boolean(useAuthMock().school?.permissions.includes("academics.configuration.read")),
  );
  return <DeputyStaffCoordination academicPeriod={period} />;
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
const rowLabels = (name: string) =>
  within(screen.getByRole("table", { name }))
    .getAllByRole("rowheader")
    .map((cell) => cell.textContent);
const panel = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  // Wednesday 18 November 2026. Only Date is faked, so request timing stays real.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 18, 9, 0));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  failRegisters = null;
  assignmentTotalOverride = null;
  respond();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Deputy staff follow-up: attendance and punctuality", () => {
  it("lists staff with absences, late arrivals or early departures in the last 7 days", async () => {
    renderWith();

    await waitFor(() =>
      expect(rowLabels("Staff absences and punctuality, last 7 days")).toEqual([
        "Peter Otieno",
        "Jane Achieng",
        "Mary Wanjiku",
      ]),
    );
    const registers = requests(/\/attendance\/registers$/);
    expect(registers[0]?.searchParams.get("type")).toBe("STAFF_DAILY");
    expect(registers[0]?.searchParams.get("from")).toBe("2026-11-12");
    expect(registers[0]?.searchParams.get("to")).toBe("2026-11-18");
    expect(screen.getByRole("link", { name: "Review staff registers" })).toBeTruthy();
  });

  it("shows a refused register list as not authorized", async () => {
    failRegisters = 403;
    renderWith();

    expect(
      await within(panel("Staff attendance and punctuality")).findByText(
        "The server did not authorize this information for this workspace.",
      ),
    ).toBeTruthy();
  });

  it("retries a failed register list", async () => {
    failRegisters = 503;
    renderWith();

    const retry = await screen.findByRole("button", { name: "Retry staff attendance" });
    failRegisters = null;
    fireEvent.click(retry);

    await waitFor(() => expect(screen.getByRole("table", { name: /Staff absences/ })).toBeTruthy());
  });
});

describe("Deputy staff follow-up: lessons needing cover", () => {
  it("lists today's published lessons whose teacher is marked absent", async () => {
    renderWith();

    await waitFor(() => expect(rowLabels("Lessons needing cover today")).toEqual(["Grade 7"]));
    const row = screen.getByRole("rowheader", { name: "Grade 7" }).closest("tr") as HTMLElement;
    expect(within(row).getByText("Period 1")).toBeTruthy();
    expect(within(row).getByText("Peter Otieno")).toBeTruthy();
    // Draft timetables are never read.
    expect(requests(/\/timetables\/tt-0\/lessons$/)).toHaveLength(0);
    expect(
      within(panel("Lessons needing cover today")).getByText(/does not record substitute/),
    ).toBeTruthy();
  });

  it("says when today's staff register has not been taken", async () => {
    fixtures["school-1"].registers.pop();
    try {
      renderWith();
      expect(
        await screen.findByText("Today's staff register has not been taken yet."),
      ).toBeTruthy();
    } finally {
      fixtures["school-1"].registers.push({ id: "r-18", date: "2026-11-18" });
    }
  });
});

describe("Deputy staff follow-up: teaching coverage", () => {
  it("runs only on request and lists class subjects without an active teacher", async () => {
    renderWith();

    const check = await screen.findByRole("button", { name: "Check teaching coverage" });
    expect(requests(/\/assignments$/)).toHaveLength(0);
    fireEvent.click(check);

    await waitFor(() =>
      expect(rowLabels("Class subjects without an active teacher")).toEqual(["Grade 7"]),
    );
    expect(screen.getByText("English")).toBeTruthy();
    expect(requests(/\/staff\/[^/]+\/assignments$/)).toHaveLength(3);
    for (const url of requests(/\/class-subjects$/)) {
      expect(url.searchParams.get("status")).toBe("ACTIVE");
    }
  });

  it("reports no gaps it cannot prove when a read limit is reached", async () => {
    assignmentTotalOverride = 600;
    renderWith();

    fireEvent.click(await screen.findByRole("button", { name: "Check teaching coverage" }));

    expect(
      await screen.findByText(/cannot confirm which class subjects lack a teacher/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("table", { name: "Class subjects without an active teacher" }),
    ).toBeNull();
  });
});

describe("Deputy staff follow-up: authority and permissions", () => {
  it("labels assigning teachers as an action only with staff.assignment.manage", async () => {
    renderWith();
    const link = await screen.findByRole("link", { name: "Assign teachers on the Staff page" });
    expect(within(link.parentElement as HTMLElement).getByText("You can act")).toBeTruthy();
    cleanup();

    renderWith(undefined, readOnlyPermissions);
    const view = await screen.findByRole("link", {
      name: "Review teaching assignments on the Staff page",
    });
    expect(within(view.parentElement as HTMLElement).getByText("Read-only")).toBeTruthy();
    expect(screen.queryByText("You can act")).toBeNull();
  });

  it("offers no staff record, employment or status action and makes no writes", async () => {
    renderWith();

    await waitFor(() => expect(screen.getByRole("table", { name: /Staff absences/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Check teaching coverage" }));
    await waitFor(() =>
      expect(screen.getByRole("table", { name: /without an active teacher/ })).toBeTruthy(),
    );

    expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(
      true,
    );
    expect(requests(/\/employments|\/status$|\/end$/)).toHaveLength(0);
    for (const name of [/appoint/i, /terminat/i, /promot/i, /deactivat/i, /payroll/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
      expect(screen.queryByRole("link", { name })).toBeNull();
    }
  });

  it("is not offered and requests nothing without staff.profile.read", async () => {
    renderWith(
      undefined,
      deputyPermissions.filter((key) => key !== "staff.profile.read"),
    );

    await waitFor(() => expect(requests(/\/academic-years$/).length).toBeGreaterThan(0));
    expect(screen.queryByRole("region", { name: "Staff follow-up" })).toBeNull();
    expect(requests(/\/staff|\/attendance/)).toHaveLength(0);
  });

  it("requests no attendance, lessons or assignments without their permissions", async () => {
    renderWith(undefined, ["staff.profile.read"]);

    expect(
      await screen.findByText("Staff attendance needs attendance register read access."),
    ).toBeTruthy();
    expect(
      screen.getByText("Needs staff assignment and academic configuration read access."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check teaching coverage" })).toBeNull();
    expect(calls()).toHaveLength(0);
  });

  it("names the features that need approval", async () => {
    renderWith();

    const unavailable = await screen.findByRole("region", { name: "Not available yet" });
    expect(
      within(unavailable).getByText(/Class Teacher designation is designed under TD-3/),
    ).toBeTruthy();
    expect(within(unavailable).getByText(/Substitute \(cover\) arrangements/)).toBeTruthy();
    expect(within(unavailable).getByText(/Recording staff concerns/)).toBeTruthy();
  });
});

describe("Deputy staff follow-up: school isolation", () => {
  it("requests only the selected school and replaces its data on a school change", async () => {
    const view = renderWith();
    await waitFor(() =>
      expect(rowLabels("Staff absences and punctuality, last 7 days")[0]).toBe("Peter Otieno"),
    );
    expect(calls().every((url) => url.pathname.includes("/schools/school-1/"))).toBe(true);

    view.rerenderAs("school-2");

    await waitFor(() =>
      expect(rowLabels("Staff absences and punctuality, last 7 days")).toEqual(["Ali Hassan"]),
    );
    expect(screen.queryByText(/Peter Otieno|Jane Achieng/)).toBeNull();
    expect(
      requests(/\/attendance\/registers$/).some((url) =>
        url.pathname.includes("/schools/school-2/"),
      ),
    ).toBe(true);
  });
});

describe("Deputy Headteacher dashboard integration", () => {
  it("shows staff follow-up on the Deputy dashboard", async () => {
    renderWith(() => <DeputyHeadteacherDashboardPage />);

    expect(await screen.findByRole("region", { name: "Staff follow-up" })).toBeTruthy();
  });
});
